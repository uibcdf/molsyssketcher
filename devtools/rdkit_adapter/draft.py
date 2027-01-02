"""Read a source graph and prepare an explicit draft through native RDKit."""

from argdigest import arg_digest
from smonitor import METADATA_ONLY, signal

from ._private.arguments import DRAFT_ELEMENTS, DRAFT_HALOGENS, MAX_DRAFT_ATOMS, MAX_DRAFT_BONDS
from ._private.smonitor import (
    MalformedInputError,
    PreparationError,
    UnsupportedDraftStereoError,
    UnsupportedFeatureError,
)
from .preparation import _prepare, _read_molecule, _require_rdkit


def _orders(Chem):
    return {1: Chem.BondType.SINGLE, 2: Chem.BondType.DOUBLE, 3: Chem.BondType.TRIPLE}


def _native_graph(molecule, Chem, atom_ids, bond_ids, version):
    if (
        molecule.GetStereoGroups()
        or Chem.FindPotentialStereo(molecule, cleanIt=False, flagPossible=True)
        or any(
            atom.GetChiralTag() != Chem.ChiralType.CHI_UNSPECIFIED for atom in molecule.GetAtoms()
        )
        or any(
            bond.GetStereo() != Chem.BondStereo.STEREONONE or bond.GetBondDir() != Chem.BondDir.NONE
            for bond in molecule.GetBonds()
        )
    ):
        raise UnsupportedDraftStereoError()
    if (
        not 0 < molecule.GetNumAtoms() <= MAX_DRAFT_ATOMS
        or molecule.GetNumBonds() > MAX_DRAFT_BONDS
    ):
        raise UnsupportedFeatureError(reason="the initial molecular draft scope")
    atoms = []
    for index, atom in enumerate(molecule.GetAtoms()):
        symbol = atom.GetSymbol()
        if symbol in DRAFT_HALOGENS and version == 2:
            if (
                atom.GetDegree() != 1
                or atom.GetBonds()[0].GetBondType() != Chem.BondType.SINGLE
                or atom.GetNeighbors()[0].GetSymbol() not in DRAFT_ELEMENTS
            ):
                raise UnsupportedFeatureError(
                    reason="a halogen requires one single bond to C, N or O"
                )
        elif symbol not in DRAFT_ELEMENTS:
            raise UnsupportedFeatureError(reason="element outside this draft version")
        if (
            atom.GetIsotope()
            or atom.GetFormalCharge()
            or atom.GetAtomMapNum()
            or atom.GetNumRadicalElectrons()
            or atom.GetNumExplicitHs()
            or atom.GetNoImplicit()
            or atom.GetIsAromatic()
        ):
            raise UnsupportedFeatureError(
                reason="atoms outside the neutral implicit-H draft profile"
            )
        atoms.append(
            {"id": atom_ids[index], "element": atom.GetSymbol(), "isotope": None, "formalCharge": 0}
        )
    orders = {kind: order for order, kind in _orders(Chem).items()}
    bonds = []
    for index, bond in enumerate(molecule.GetBonds()):
        order = orders.get(bond.GetBondType())
        if order is None or bond.GetIsAromatic():
            raise UnsupportedFeatureError(
                reason="bonds outside the nonaromatic, unspecified-stereo profile"
            )
        bonds.append(
            {
                "id": bond_ids[index],
                "atoms": [atom_ids[bond.GetBeginAtomIdx()], atom_ids[bond.GetEndAtomIdx()]],
                "order": order,
            }
        )
    return {"atoms": atoms, "bonds": bonds}


def _allocated(identifier, kind):
    # The workspace counter must still have room for the next safe integer.
    prefix = f"draft-{kind}:"
    if not identifier.startswith(prefix):
        return False
    ordinal = identifier[len(prefix) :]
    return (
        ordinal.isascii()
        and ordinal.isdecimal()
        and not ordinal.startswith("0")
        and int(ordinal) < 2**53 - 1
    )


def _check_lineage(graph, source):
    atoms = {atom["id"]: atom for atom in source["atoms"]}
    bonds = {bond["id"]: set(bond["atoms"]) for bond in source["bonds"]}
    for atom in graph["atoms"]:
        identifier = atom["id"]
        if identifier in atoms:
            if atoms[identifier] != atom:
                raise UnsupportedFeatureError(reason="reassigning a retained source atom")
        elif not _allocated(identifier, "atom"):
            raise UnsupportedFeatureError(reason="unknown draft atom identity")
    for bond in graph["bonds"]:
        identifier = bond["id"]
        if identifier in bonds:
            if bonds[identifier] != set(bond["atoms"]):
                raise UnsupportedFeatureError(reason="reassigning a retained source bond")
        elif not _allocated(identifier, "bond"):
            raise UnsupportedFeatureError(reason="unknown draft bond identity")


def _prepare_graph(graph, revision, Chem, rdBase, version):
    if not graph["atoms"]:
        raise MalformedInputError()
    native = Chem.RWMol()
    indices = {atom["id"]: native.AddAtom(Chem.Atom(atom["element"])) for atom in graph["atoms"]}
    orders = _orders(Chem)
    for bond in graph["bonds"]:
        first, second = (indices[atom] for atom in bond["atoms"])
        native.AddBond(first, second, orders[bond["order"]])
    molecule = native.GetMol()
    with rdBase.BlockLogs():
        try:
            Chem.SanitizeMol(molecule)
        except Chem.MolSanitizeException as error:
            raise MalformedInputError() from error
    atom_ids = list(indices)
    bond_ids = [bond["id"] for bond in graph["bonds"]]
    if _native_graph(molecule, Chem, atom_ids, bond_ids, version) != graph:
        raise PreparationError(stage="draft graph correspondence")

    ref = {"owner": "molsyssketcher", "id": "molecular-draft", "generation": revision}
    original = {"format": "mol", "data": Chem.MolToMolBlock(molecule), "source": ref}
    context = {
        "molecule": ref,
        "chemicalState": revision,
        "structure": "no-physical-structure",
        "preparation": ref,
    }
    result = _prepare(
        {"documentId": "molecular-draft", "context": context},
        original,
        include_svg=False,
        interpreted=molecule,
    )
    prepared = result["document"]
    prepared["provider"]["route"] = "python-rdkit-draft"
    atoms = {atom["id"]: atom_ids[atom["providerIndex"]] for atom in prepared["atoms"]}
    bonds = {bond["id"]: bond_ids[bond["providerIndex"]] for bond in prepared["bonds"]}
    for atom in prepared["atoms"]:
        atom["id"] = atoms[atom["id"]]
    for bond in prepared["bonds"]:
        bond["id"] = bonds[bond["id"]]
        bond["atoms"] = [atoms[atom] for atom in bond["atoms"]]
    native_atoms = {
        atom_id: molecule.GetAtomWithIdx(index) for index, atom_id in enumerate(atom_ids)
    }
    for atom in prepared["depiction"]["atoms"]:
        atom["atomId"] = atoms[atom["atomId"]]
        native_atom = native_atoms[atom["atomId"]]
        if not atom["label"] and native_atom.GetDegree() == 0:
            count = native_atom.GetTotalNumHs()
            atom["label"] = (
                f"{native_atom.GetSymbol()}H{count}" if count else native_atom.GetSymbol()
            )
    for bond in prepared["depiction"]["bonds"]:
        bond["bondId"] = bonds[bond["bondId"]]
    smiles = result["reference"]["isomericSmiles"]
    if not isinstance(smiles, str):
        raise UnsupportedDraftStereoError()
    return prepared, {"smiles": smiles, "mol": result["reference"]["molBlock"]}


def _check_exports(graph, exports, version, Chem, rdBase):
    """Verify both owner files and the ordered native axis before exposing them."""
    with rdBase.BlockLogs():
        smiles, _ = _read_molecule("smiles", exports["smiles"], Chem)
        molecule, _ = _read_molecule("mol", exports["mol"], Chem)
    if smiles is None or Chem.MolToSmiles(smiles, isomericSmiles=True) != exports["smiles"]:
        raise PreparationError(stage="draft SMILES correspondence")
    atom_ids = [atom["id"] for atom in graph["atoms"]]
    bond_ids = [bond["id"] for bond in graph["bonds"]]
    if (
        molecule is None
        or molecule.GetNumAtoms() != len(atom_ids)
        or molecule.GetNumBonds() != len(bond_ids)
        or Chem.MolToSmiles(molecule, isomericSmiles=True) != exports["smiles"]
        or _native_graph(molecule, Chem, atom_ids, bond_ids, version) != graph
    ):
        raise PreparationError(stage="draft MOL correspondence")
    return molecule


@signal(tags=["molsyssketcher", "rdkit", "draft"], capture_policy=METADATA_ONLY)
@arg_digest(
    config="devtools.rdkit_adapter._argdigest",
    capture_policy=METADATA_ONLY,
    map={"request": {"kind": "molsyssketcher_rdkit", "rules": ["draft_request"]}},
)
def prepare_draft(request):
    """Read the retained source or validate and depict the exact submitted draft."""
    _require_rdkit("molsyssketcher.rdkit.prepare_draft")
    from rdkit import Chem, rdBase

    original = request["source"]["original"]
    if original["format"] != "smiles":
        raise UnsupportedFeatureError(reason="drafts from sources other than SMILES")
    graph = request["graph"]
    version = request["schemaVersion"]
    revision = request["revision"]
    with rdBase.BlockLogs():
        molecule, _ = _read_molecule("smiles", original["data"], Chem)
    if molecule is None:
        raise MalformedInputError()
    source_graph = _native_graph(
        molecule,
        Chem,
        [f"atom:{i}" for i in range(molecule.GetNumAtoms())],
        [f"bond:{i}" for i in range(molecule.GetNumBonds())],
        version,
    )
    contains_halogen = any(
        atom["element"] in DRAFT_HALOGENS
        for item in (source_graph, graph)
        if item is not None
        for atom in item["atoms"]
    )
    if (version == 2) != contains_halogen:
        raise UnsupportedFeatureError(reason="draft version and element profile disagree")
    document = None
    exports = None
    if graph is not None:
        _check_lineage(graph, source_graph)
        document, exports = _prepare_graph(graph, revision, Chem, rdBase, version)
        _check_exports(graph, exports, version, Chem, rdBase)
    return {
        "schemaVersion": version,
        "kind": "molecular-draft-result",
        "revision": revision,
        "provider": {"name": "RDKit", "version": rdBase.rdkitVersion},
        "graph": source_graph if graph is None else graph,
        "document": document,
        "exports": exports,
    }


@signal(tags=["molsyssketcher", "rdkit", "draft"], capture_policy=METADATA_ONLY)
def receive_draft_molecule(request, exports):
    """Recheck the submitted draft chemistry and return its conformer-free molecule."""
    validation = prepare_draft(request)
    if not validation["exports"] or exports["smiles"] != validation["exports"]["smiles"]:
        raise PreparationError(stage="submitted draft SMILES correspondence")

    from rdkit import Chem, rdBase

    molecule = _check_exports(validation["graph"], exports, request["schemaVersion"], Chem, rdBase)
    molecule.RemoveAllConformers()
    return molecule, validation["provider"]
