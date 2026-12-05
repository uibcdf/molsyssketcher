"""Delegate parsing, 2D layout, wedging and native references to RDKit."""

from io import BytesIO

from argdigest import arg_digest
from depdigest import check_dependency
from smonitor import METADATA_ONLY, signal

from ._private.arguments import MAX_ATOMS  # registers the request pipeline
from ._private.smonitor import (
    MalformedInputError,
    MissingEngineError,
    PreparationError,
    UnsupportedFeatureError,
)

ATOM_ORIGIN = "_MolSysSketcherAtomOrigin"
BOND_ORIGIN = "_MolSysSketcherBondOrigin"
MAX_CIP_ITERATIONS = 100_000
PARSER_OPTIONS = {"sanitize": True, "removeHs": False, "parseName": False, "allowCXSMILES": False}
BLOCK_OPTIONS = {"sanitize": True, "removeHs": False, "strictParsing": True}
LAYOUT_OPTIONS = {
    "canonOrient": True,
    "clearConfs": True,
    "nFlipsPerSample": 0,
    "nSample": 0,
    "sampleSeed": 0,
    "permuteDeg4Nodes": False,
    "bondLength": -1.0,
    "forceRDKit": True,
    "useRingTemplates": False,
    "usePathAngleExpansion": True,
}
DRAWING_OPTIONS = {
    "kekulize": True,
    "addChiralHs": False,
    "wedgeBonds": True,
    "forceCoords": False,
    "wavyBonds": False,
}


def _label(atom):
    symbol = atom.GetSymbol()
    isotope, charge = atom.GetIsotope(), atom.GetFormalCharge()
    radical = atom.GetNumRadicalElectrons()
    if symbol == "C" and not isotope and not charge and not radical:
        return ""
    hydrogens = atom.GetTotalNumHs(includeNeighbors=False)
    label = (str(isotope) if isotope else "") + symbol
    if hydrogens:
        label += "H" + (str(hydrogens) if hydrogens != 1 else "")
    if charge:
        label += (str(abs(charge)) if abs(charge) != 1 else "") + ("+" if charge > 0 else "-")
    return label + "•" * radical


def _unknown_double_bonds(molecule, Chem):
    return {
        bond.GetIdx()
        for bond in molecule.GetBonds()
        if bond.GetBondType() == Chem.BondType.DOUBLE
        and (
            bond.GetStereo() == Chem.BondStereo.STEREOANY
            or bond.GetBondDir() == Chem.BondDir.EITHERDOUBLE
        )
    }


def _assigned_double_stereo(molecule, Chem, labeler):
    relative_atoms = _relative_stereo_component_atoms(molecule, Chem)
    candidates = [
        bond.GetIdx()
        for bond in molecule.GetBonds()
        if bond.GetBondType() == Chem.BondType.DOUBLE
        and bond.GetStereo() > Chem.BondStereo.STEREOANY
        and bond.GetBondDir() != Chem.BondDir.EITHERDOUBLE
        and bond.GetBeginAtomIdx() not in relative_atoms
    ]
    if not candidates:
        return {}
    owned = Chem.Mol(molecule)
    for index in candidates:
        owned.GetBondWithIdx(index).ClearProp("_CIPCode")
    try:
        labeler.AssignCIPLabels(
            owned,
            atomsToLabel=[],
            bondsToLabel=candidates,
            maxRecursiveIterations=MAX_CIP_ITERATIONS,
        )
    except RuntimeError as error:
        raise PreparationError(stage="double-bond CIP assignment") from error
    assignments = {}
    for index in candidates:
        bond = owned.GetBondWithIdx(index)
        if bond.HasProp("_CIPCode"):
            label = bond.GetProp("_CIPCode")
            if label in ("E", "Z", "e", "z"):
                assignments[index] = label
    return assignments


def _relative_stereo_component_atoms(molecule, Chem):
    relative_centers = {
        atom.GetIdx()
        for group in molecule.GetStereoGroups()
        if group.GetGroupType() != Chem.StereoGroupType.STEREO_ABSOLUTE
        for atom in group.GetAtoms()
    }
    # CIP priorities can depend on other stereocenters in the same component.
    if not relative_centers:
        return set()
    return {
        index
        for component in Chem.GetMolFrags(molecule)
        if relative_centers.intersection(component)
        for index in component
    }


def _assigned_tetrahedral_stereo(molecule, Chem, labeler):
    relative_atoms = _relative_stereo_component_atoms(molecule, Chem)
    candidates = [
        atom.GetIdx()
        for atom in molecule.GetAtoms()
        if atom.GetChiralTag()
        in (Chem.ChiralType.CHI_TETRAHEDRAL_CW, Chem.ChiralType.CHI_TETRAHEDRAL_CCW)
        and atom.GetIdx() not in relative_atoms
    ]
    if not candidates:
        return {}
    owned = Chem.Mol(molecule)
    for index in candidates:
        owned.GetAtomWithIdx(index).ClearProp("_CIPCode")
    try:
        labeler.AssignCIPLabels(
            owned,
            atomsToLabel=candidates,
            bondsToLabel=[],
            maxRecursiveIterations=MAX_CIP_ITERATIONS,
        )
    except RuntimeError as error:
        raise PreparationError(stage="tetrahedral CIP assignment") from error
    assignments = {}
    for index in candidates:
        atom = owned.GetAtomWithIdx(index)
        if atom.HasProp("_CIPCode"):
            label = atom.GetProp("_CIPCode")
            if label in ("R", "S", "r", "s"):
                assignments[index] = label
    return assignments


def _unknown_stereo(molecule, Chem):
    # The native reader can clear directions while assigning stereo.
    declared = Chem.Mol(molecule)
    Chem.ReapplyMolBlockWedging(declared)
    declared_double = _unknown_double_bonds(molecule, Chem) | _unknown_double_bonds(declared, Chem)
    potential_double, potential_tetrahedral = set(), set()
    assigned_tetrahedral = set()
    for stereo in Chem.FindPotentialStereo(molecule, cleanIt=False, flagPossible=True):
        if stereo.type not in (Chem.StereoType.Atom_Tetrahedral, Chem.StereoType.Bond_Double):
            raise UnsupportedFeatureError(reason="the supplied stereochemical class")
        if stereo.specified == Chem.StereoSpecified.Specified:
            if stereo.type == Chem.StereoType.Atom_Tetrahedral:
                assigned_tetrahedral.add(stereo.centeredOn)
            continue
        if stereo.specified != Chem.StereoSpecified.Unknown:
            raise UnsupportedFeatureError(reason="stereochemistry without a supported declaration")
        if stereo.type == Chem.StereoType.Bond_Double:
            potential_double.add(stereo.centeredOn)
        else:
            potential_tetrahedral.add(stereo.centeredOn)
    if declared_double != potential_double:
        raise UnsupportedFeatureError(
            reason="an unknown declaration outside explicit double stereo"
        )

    single = {}
    for bond in declared.GetBonds():
        direction = bond.GetBondDir()
        if direction in (Chem.BondDir.BEGINWEDGE, Chem.BondDir.BEGINDASH) and (
            bond.GetBondType() != Chem.BondType.SINGLE
            or bond.GetBeginAtomIdx() not in assigned_tetrahedral
        ):
            raise UnsupportedFeatureError(
                reason="a wedged bond without an assigned tetrahedral center at its origin"
            )
        if direction == Chem.BondDir.EITHERDOUBLE and bond.GetBondType() != Chem.BondType.DOUBLE:
            raise UnsupportedFeatureError(
                reason="an unknown double stereo marker on another bond type"
            )
        if direction != Chem.BondDir.UNKNOWN:
            continue
        endpoints = {bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()}
        centers = endpoints & potential_tetrahedral
        if bond.GetBondType() != Chem.BondType.SINGLE or not centers:
            raise UnsupportedFeatureError(
                reason="an unknown single bond without an explicit tetrahedral center"
            )
        single[bond.GetIdx()] = tuple(sorted(centers))
    if {center for centers in single.values() for center in centers} != potential_tetrahedral:
        raise UnsupportedFeatureError(
            reason="unknown tetrahedral stereo without a mapped single-bond marker"
        )
    return declared_double, single


def _received_unknown_stereo(molecule, Chem, stage):
    try:
        return _unknown_stereo(molecule, Chem)
    except UnsupportedFeatureError as error:
        raise PreparationError(stage=stage) from error


def _bond_endpoints(molecule, index):
    bond = molecule.GetBondWithIdx(index)
    return frozenset((bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()))


def _stereo_groups(molecule, Chem):
    types = {
        Chem.StereoGroupType.STEREO_ABSOLUTE: "absolute",
        Chem.StereoGroupType.STEREO_AND: "and",
        Chem.StereoGroupType.STEREO_OR: "or",
    }
    groups = []
    member_indices = set()
    identifiers = set()
    for group in molecule.GetStereoGroups():
        kind = types.get(group.GetGroupType())
        number = group.GetReadId()
        atoms = list(group.GetAtoms())
        if (
            kind is None
            or not atoms
            or group.GetBonds()
            or (kind != "absolute" and number < 1)
            or any(
                atom.GetChiralTag()
                not in (Chem.ChiralType.CHI_TETRAHEDRAL_CW, Chem.ChiralType.CHI_TETRAHEDRAL_CCW)
                for atom in atoms
            )
        ):
            raise UnsupportedFeatureError(
                reason="stereo groups outside specified tetrahedral atoms"
            )
        indices = tuple(sorted(atom.GetIdx() for atom in atoms))
        identity = (kind, 0 if kind == "absolute" else number)
        if (
            member_indices.intersection(indices)
            or len(indices) != len(set(indices))
            or identity in identifiers
        ):
            raise UnsupportedFeatureError(reason="ambiguous enhanced stereo groups")
        member_indices.update(indices)
        identifiers.add(identity)
        groups.append((*identity, indices))
    return sorted(groups)


def _admit_molecule(molecule, Chem):
    if not 0 < molecule.GetNumAtoms() <= MAX_ATOMS:
        raise UnsupportedFeatureError(reason="the admitted atom-count range")
    if Chem.GetMolSubstanceGroups(molecule):
        raise UnsupportedFeatureError(
            reason="structure groups requiring additional depiction semantics"
        )
    for atom in molecule.GetAtoms():
        if atom.HasQuery() or atom.GetAtomicNum() == 0:
            raise UnsupportedFeatureError(reason="queries or dummy atoms")
        if atom.GetNumRadicalElectrons() > 2:
            raise UnsupportedFeatureError(reason="more than two unpaired electrons on an atom")
        if atom.GetAtomMapNum() < 0:
            raise UnsupportedFeatureError(reason="a negative atom-map number")
        if atom.GetChiralTag() not in (
            Chem.ChiralType.CHI_UNSPECIFIED,
            Chem.ChiralType.CHI_TETRAHEDRAL_CW,
            Chem.ChiralType.CHI_TETRAHEDRAL_CCW,
        ):
            raise UnsupportedFeatureError(reason="non-tetrahedral atom stereochemistry")
    for bond in molecule.GetBonds():
        if bond.HasQuery() or bond.GetBondType() not in (
            Chem.BondType.SINGLE,
            Chem.BondType.DOUBLE,
            Chem.BondType.TRIPLE,
            Chem.BondType.AROMATIC,
            Chem.BondType.DATIVE,
        ):
            raise UnsupportedFeatureError(reason="the supplied bond type")
    return _unknown_stereo(molecule, Chem)


def _mapped_objects(interpreted, prepared):
    """Read actual retained origin properties rather than equating array positions."""
    maps = []
    for objects, origin, count in (
        (prepared.GetAtoms(), ATOM_ORIGIN, interpreted.GetNumAtoms()),
        (prepared.GetBonds(), BOND_ORIGIN, interpreted.GetNumBonds()),
    ):
        mapping = {}
        for item in objects:
            if not item.HasProp(origin):
                raise UnsupportedFeatureError(
                    reason="generated drawing objects without semantic correspondence"
                )
            semantic = item.GetIntProp(origin)
            if semantic in mapping:
                raise UnsupportedFeatureError(reason="non-bijective drawing correspondence")
            mapping[semantic] = item.GetIdx()
        if set(mapping) != set(range(count)):
            raise UnsupportedFeatureError(reason="incomplete drawing correspondence")
        maps.append(mapping)
    return maps


@signal(tags=["molsyssketcher", "rdkit", "preparation"], capture_policy=METADATA_ONLY)
@arg_digest(
    config="devtools.rdkit_adapter._argdigest",
    capture_policy=METADATA_ONLY,
    map={"request": {"kind": "molsyssketcher_rdkit", "rules": ["request"]}},
)
def prepare_smiles(request):
    """Preparing one bounded SMILES input with explicit context and exact maps.

    Parameters
    ----------
    request : dict
        Original SMILES, documentId, source reference and exact molecular context.

    Returns
    -------
    dict
        Prepared-molecule document plus native RDKit MOL/SVG/SMILES references.

    Raises
    ------
    ArgumentError, MalformedInputError, UnsupportedFeatureError, PreparationError
        Invalid requests, malformed/unsupported chemistry or a failed provider operation.
    MissingEngineError
        The explicitly requested RDKit engine is unavailable.

    Notes
    -----
    This source-development route is serial and does not implement a host service.
    Drawing coordinates have no physical length unit. No unit policy is configured.
    """
    original = {"format": "smiles", "data": request["smiles"], "source": request["source"]}
    return _prepare(request, original, include_svg=True)


@signal(tags=["molsyssketcher", "rdkit", "preparation"], capture_policy=METADATA_ONLY)
@arg_digest(
    config="devtools.rdkit_adapter._argdigest",
    capture_policy=METADATA_ONLY,
    map={"request": {"kind": "molsyssketcher_rdkit", "rules": ["source_request"]}},
)
def prepare_source(request):
    """Prepare one declared SMILES, MOL block or single SDF record using RDKit."""
    result = _prepare(request, request["original"], include_svg=False)
    return {
        "schemaVersion": 1,
        "kind": "molecular-preparation-result",
        "document": result["document"],
        "exports": {
            "smiles": result["reference"]["isomericSmiles"],
            "mol": result["reference"]["molBlock"],
        },
    }


def _check_smiles_stereo(text, declared, interpreted, Chem):
    if declared is None or declared.GetNumAtoms() != interpreted.GetNumAtoms():
        raise PreparationError(stage="SMILES stereo declaration readback")
    tetrahedral = {
        Chem.ChiralType.CHI_TETRAHEDRAL_CW,
        Chem.ChiralType.CHI_TETRAHEDRAL_CCW,
    }
    marked_atoms = [
        atom
        for atom in declared.GetAtoms()
        if atom.GetChiralTag() != Chem.ChiralType.CHI_UNSPECIFIED
    ]
    # After native syntax validation, @ and @@ each declare one atomic center.
    # RDKit can drop non-tetrahedral tags on intake under its host setting.
    if len(marked_atoms) != text.count("@") - text.count("@@"):
        raise UnsupportedFeatureError(reason="an atom stereo marker discarded by the native reader")
    for atom in marked_atoms:
        tag = atom.GetChiralTag()
        if tag not in tetrahedral:
            raise UnsupportedFeatureError(reason="non-tetrahedral atom stereochemistry")
        if interpreted.GetAtomWithIdx(atom.GetIdx()).GetChiralTag() != tag:
            raise UnsupportedFeatureError(
                reason="a tetrahedral marker not preserved by native stereo assignment"
            )

    directions = {Chem.BondDir.ENDUPRIGHT, Chem.BondDir.ENDDOWNRIGHT}
    directed = {
        _bond_endpoints(declared, bond.GetIdx())
        for bond in declared.GetBonds()
        if bond.GetBondDir() in directions
    }
    if not directed:
        return
    assigned = {
        Chem.BondStereo.STEREOE,
        Chem.BondStereo.STEREOZ,
        Chem.BondStereo.STEREOCIS,
        Chem.BondStereo.STEREOTRANS,
    }
    received = {
        _bond_endpoints(interpreted, neighbor.GetIdx())
        for bond in interpreted.GetBonds()
        if bond.GetBondType() == Chem.BondType.DOUBLE and bond.GetStereo() in assigned
        for atom in (bond.GetBeginAtom(), bond.GetEndAtom())
        for neighbor in atom.GetBonds()
        if neighbor.GetBondType() == Chem.BondType.SINGLE
    }
    if not directed <= received:
        raise UnsupportedFeatureError(reason="a directional bond without a received E/Z assignment")


def _read_molecule(format_name, data, Chem):
    if format_name == "smiles":
        parameters = Chem.SmilesParserParams()
        for key, value in PARSER_OPTIONS.items():
            setattr(parameters, key, value)
        text = data.strip()
        molecule = Chem.MolFromSmiles(text, parameters)
        if molecule is not None and any(marker in text for marker in ("@", "/", "\\")):
            # Read the same atom order before RDKit's stereo cleanup.
            parameters.sanitize = False
            _check_smiles_stereo(text, Chem.MolFromSmiles(text, parameters), molecule, Chem)
        return molecule, PARSER_OPTIONS

    lines = data.splitlines()
    ends = [i for i, line in enumerate(lines) if line.rstrip() == "M  END"]
    if len(ends) != 1:
        raise UnsupportedFeatureError(reason="anything other than one complete MDL molecule")
    if format_name == "mol":
        if any(line.strip() for line in lines[ends[0] + 1 :]):
            raise UnsupportedFeatureError(reason="extra records or trailing MOL content")
        return Chem.MolFromMolBlock(data, **BLOCK_OPTIONS), BLOCK_OPTIONS

    boundaries = [i for i, line in enumerate(lines) if line == "$$$$"]
    if (
        len(boundaries) != 1
        or boundaries[0] <= ends[0]
        or any(line.strip() for line in lines[boundaries[0] + 1 :])
    ):
        raise UnsupportedFeatureError(
            reason="anything other than one explicitly terminated SDF record"
        )
    supplier = Chem.ForwardSDMolSupplier(BytesIO(data.encode("utf-8")), **BLOCK_OPTIONS)
    supplier.SetProcessPropertyLists(False)
    return next(supplier, None), {**BLOCK_OPTIONS, "processPropertyLists": False}


def _require_rdkit(caller):
    check_dependency(
        "rdkit",
        caller=caller,
        conda_name="rdkit",
        conda_channel="conda-forge",
        exception_class=MissingEngineError,
    )


def _prepare(request, original, *, include_svg, interpreted=None):
    _require_rdkit(
        "molsyssketcher.rdkit.prepare_smiles"
        if include_svg
        else "molsyssketcher.rdkit.prepare_source"
    )
    # The selected engine is loaded only for this operation. Broken imports propagate.
    from rdkit import Chem, rdBase
    from rdkit.Chem import rdCIPLabeler, rdDepictor
    from rdkit.Chem.Draw import rdMolDraw2D

    if interpreted is None:
        # Scoped RDKit logs keep the declared source out of native diagnostics.
        with rdBase.BlockLogs():
            interpreted, parser = _read_molecule(original["format"], original["data"], Chem)
        if interpreted is None:
            raise MalformedInputError()
    else:
        parser = {"input": "native-draft-graph"}
    unknown_double, unknown_single = _admit_molecule(interpreted, Chem)
    assigned_double = _assigned_double_stereo(interpreted, Chem, rdCIPLabeler)
    assigned_tetrahedral = _assigned_tetrahedral_stereo(interpreted, Chem, rdCIPLabeler)
    stereo_groups = _stereo_groups(interpreted, Chem)
    canonical = Chem.MolToSmiles(interpreted, isomericSmiles=True)
    for atom in interpreted.GetAtoms():
        atom.SetIntProp(ATOM_ORIGIN, atom.GetIdx())
    for bond in interpreted.GetBonds():
        bond.SetIntProp(BOND_ORIGIN, bond.GetIdx())

    try:
        rdDepictor.Compute2DCoords(interpreted, **LAYOUT_OPTIONS)
        prepared = rdMolDraw2D.PrepareMolForDrawing(interpreted, **DRAWING_OPTIONS)
    except Exception as error:
        raise PreparationError(stage="2D layout/drawing preparation") from error
    atom_map, bond_map = _mapped_objects(interpreted, prepared)
    for semantic in unknown_single:
        bond = prepared.GetBondWithIdx(bond_map[semantic])
        if bond.GetBondType() != Chem.BondType.SINGLE or bond.GetBondDir() not in (
            Chem.BondDir.NONE,
            Chem.BondDir.UNKNOWN,
        ):
            raise PreparationError(stage="unknown tetrahedral drawing preservation")
        bond.SetBondDir(Chem.BondDir.UNKNOWN)
    # A kekulized drawing copy can have different canonical traversal/ranking.
    # Re-perceive only an owned verification copy before comparing chemistry.
    verification_copy = Chem.Mol(prepared)
    Chem.SanitizeMol(verification_copy)
    if Chem.MolToSmiles(verification_copy, isomericSmiles=True) != canonical:
        raise PreparationError(stage="chemical interpretation preservation")
    mapped_groups = sorted(
        (kind, number, tuple(sorted(atom_map[index] for index in indices)))
        for kind, number, indices in stereo_groups
    )
    if _stereo_groups(verification_copy, Chem) != mapped_groups:
        raise PreparationError(stage="enhanced stereochemistry correspondence")
    mapped_assigned = {bond_map[index]: label for index, label in assigned_double.items()}
    if _assigned_double_stereo(verification_copy, Chem, rdCIPLabeler) != mapped_assigned:
        raise PreparationError(stage="assigned double-bond stereochemistry correspondence")
    mapped_tetrahedral = {atom_map[index]: label for index, label in assigned_tetrahedral.items()}
    if _assigned_tetrahedral_stereo(verification_copy, Chem, rdCIPLabeler) != mapped_tetrahedral:
        raise PreparationError(stage="assigned tetrahedral stereochemistry correspondence")
    radicals = [atom.GetNumRadicalElectrons() for atom in verification_copy.GetAtoms()]
    if any(
        radicals[display] != interpreted.GetAtomWithIdx(semantic).GetNumRadicalElectrons()
        for semantic, display in atom_map.items()
    ):
        raise PreparationError(stage="radical electron correspondence")
    atom_map_numbers = [atom.GetAtomMapNum() for atom in verification_copy.GetAtoms()]
    if any(
        atom_map_numbers[display] != interpreted.GetAtomWithIdx(semantic).GetAtomMapNum()
        for semantic, display in atom_map.items()
    ):
        raise PreparationError(stage="atom-map number correspondence")
    mapped_double = {bond_map[index] for index in unknown_double}
    mapped_single = {
        bond_map[index]: tuple(sorted(atom_map[center] for center in centers))
        for index, centers in unknown_single.items()
    }
    if _received_unknown_stereo(
        verification_copy, Chem, "unknown stereochemistry preservation"
    ) != (mapped_double, mapped_single):
        raise PreparationError(stage="unknown stereochemistry preservation")
    atom_ids = {i: f"atom:{i}" for i in atom_map}
    bond_ids = {i: f"bond:{i}" for i in bond_map}
    inverse_atoms = {display: semantic for semantic, display in atom_map.items()}
    display_atoms = {i: f"display-atom:{i}" for i in inverse_atoms}
    conformer = prepared.GetConformer()
    atoms = [
        {
            "id": atom_ids[atom.GetIdx()],
            "providerIndex": atom.GetIdx(),
            "element": atom.GetSymbol(),
            "isotope": atom.GetIsotope() or None,
            "formalCharge": atom.GetFormalCharge(),
            "hydrogenCount": atom.GetTotalNumHs(includeNeighbors=False),
            **({"atomMapNumber": atom.GetAtomMapNum()} if atom.GetAtomMapNum() else {}),
            **(
                {"assignedTetrahedralStereo": assigned_tetrahedral[atom.GetIdx()]}
                if atom.GetIdx() in assigned_tetrahedral
                else {}
            ),
            **(
                {"radicalElectrons": atom.GetNumRadicalElectrons()}
                if atom.GetNumRadicalElectrons()
                else {}
            ),
        }
        for atom in interpreted.GetAtoms()
    ]
    bonds = [
        {
            "id": bond_ids[bond.GetIdx()],
            "providerIndex": bond.GetIdx(),
            "atoms": [atom_ids[bond.GetBeginAtomIdx()], atom_ids[bond.GetEndAtomIdx()]],
            **(
                {"dativeFrom": atom_ids[bond.GetBeginAtomIdx()]}
                if bond.GetBondType() == Chem.BondType.DATIVE
                else {}
            ),
            **({"unknownDoubleStereo": True} if bond.GetIdx() in unknown_double else {}),
            **(
                {"assignedDoubleStereo": assigned_double[bond.GetIdx()]}
                if bond.GetIdx() in assigned_double
                else {}
            ),
            **(
                {"unknownTetrahedralAtoms": [atom_ids[i] for i in unknown_single[bond.GetIdx()]]}
                if bond.GetIdx() in unknown_single
                else {}
            ),
        }
        for bond in interpreted.GetBonds()
    ]
    depiction_atoms = []
    for semantic, display in atom_map.items():
        position = conformer.GetAtomPosition(display)
        depiction_atoms.append(
            {
                "id": display_atoms[display],
                "atomId": atom_ids[semantic],
                "origin": "mapped",
                "x": position.x,
                "y": position.y,
                "label": _label(prepared.GetAtomWithIdx(display)),
            }
        )
    depiction_bonds = []
    styles = {
        Chem.BondType.SINGLE: "single",
        Chem.BondType.DOUBLE: "double",
        Chem.BondType.TRIPLE: "triple",
        Chem.BondType.DATIVE: "dative",
    }
    for semantic, display in bond_map.items():
        bond = prepared.GetBondWithIdx(display)
        original_bond = interpreted.GetBondWithIdx(semantic)
        if {inverse_atoms[bond.GetBeginAtomIdx()], inverse_atoms[bond.GetEndAtomIdx()]} != {
            original_bond.GetBeginAtomIdx(),
            original_bond.GetEndAtomIdx(),
        }:
            raise PreparationError(stage="bond endpoint correspondence")
        style = styles.get(bond.GetBondType())
        if style is None:
            raise UnsupportedFeatureError(reason="the prepared bond representation")
        dative = original_bond.GetBondType() == Chem.BondType.DATIVE
        if (style == "dative") != dative or (
            dative and inverse_atoms[bond.GetBeginAtomIdx()] != original_bond.GetBeginAtomIdx()
        ):
            raise PreparationError(stage="dative bond direction preservation")
        direction = bond.GetBondDir()
        if (direction == Chem.BondDir.UNKNOWN and semantic not in unknown_single) or (
            direction == Chem.BondDir.EITHERDOUBLE and semantic not in unknown_double
        ):
            raise UnsupportedFeatureError(reason="unknown drawing-bond stereochemistry")
        entry = {
            "id": f"display-bond:{display}",
            "bondId": bond_ids[semantic],
            "atoms": [display_atoms[bond.GetBeginAtomIdx()], display_atoms[bond.GetEndAtomIdx()]],
            "style": style,
        }
        if dative:
            if direction != Chem.BondDir.NONE:
                raise UnsupportedFeatureError(reason="directional stereo on a dative bond")
            entry["from"] = display_atoms[bond.GetBeginAtomIdx()]
        elif semantic in unknown_double:
            if style != "double" or direction not in (Chem.BondDir.NONE, Chem.BondDir.EITHERDOUBLE):
                raise PreparationError(stage="crossed double-bond drawing preservation")
            entry["style"] = "crossed-double"
        elif semantic in unknown_single:
            entry["style"] = "wavy"
        elif direction in (Chem.BondDir.BEGINWEDGE, Chem.BondDir.BEGINDASH):
            entry.update(
                style="solid-wedge" if direction == Chem.BondDir.BEGINWEDGE else "hashed-wedge",
                **{"from": display_atoms[bond.GetBeginAtomIdx()]},
            )
        depiction_bonds.append(entry)

    # Only V3000 carries enhanced stereo groups or atom maps above 999.
    mol_options = {"kekulize": True}
    if stereo_groups or any(number > 999 for number in atom_map_numbers):
        mol_options["forceV3000"] = True
    if stereo_groups:
        Chem.ForwardStereoGroupIds(verification_copy)
    references = {
        "isomericSmiles": None if unknown_double or unknown_single or stereo_groups else canonical,
        "molBlock": Chem.MolToMolBlock(verification_copy, **mol_options),
    }
    if include_svg:
        drawer = rdMolDraw2D.MolDraw2DSVG(400, 300)
        drawer.drawOptions().prepareMolsBeforeDrawing = False
        drawer.DrawMolecule(prepared)
        drawer.FinishDrawing()
        references["svg"] = drawer.GetDrawingText()
    else:
        with rdBase.BlockLogs():
            exported = Chem.MolFromMolBlock(references["molBlock"], **BLOCK_OPTIONS)
            if any(atom_map_numbers) and references["isomericSmiles"] is not None:
                reread, _ = _read_molecule("smiles", canonical, Chem)
                if reread is None or Chem.MolToSmiles(reread, isomericSmiles=True) != canonical:
                    raise PreparationError(stage="owner SMILES export of atom-map numbers")
        if exported is None or Chem.MolToSmiles(exported, isomericSmiles=True) != canonical:
            raise PreparationError(stage="owner MOL export verification")
        if [atom.GetNumRadicalElectrons() for atom in exported.GetAtoms()] != radicals:
            raise PreparationError(stage="owner MOL export of radical electron counts")
        if [atom.GetAtomMapNum() for atom in exported.GetAtoms()] != atom_map_numbers:
            raise PreparationError(stage="owner MOL export of atom-map numbers")
        if _stereo_groups(exported, Chem) != mapped_groups:
            raise PreparationError(stage="owner MOL export of enhanced stereochemistry")
        if _assigned_tetrahedral_stereo(exported, Chem, rdCIPLabeler) != mapped_tetrahedral:
            raise PreparationError(stage="owner MOL export of assigned tetrahedral stereochemistry")

        # The writer can change bond traversal. Compare the assigned and unknown endpoints.
        exported_assigned = _assigned_double_stereo(exported, Chem, rdCIPLabeler)
        if {
            _bond_endpoints(exported, index): label for index, label in exported_assigned.items()
        } != {
            _bond_endpoints(verification_copy, index): label
            for index, label in mapped_assigned.items()
        }:
            raise PreparationError(stage="owner MOL export of assigned double-bond stereochemistry")
        exported_double, exported_single = _received_unknown_stereo(
            exported, Chem, "owner MOL export of unknown stereochemistry"
        )
        if {_bond_endpoints(exported, index) for index in exported_double} != {
            _bond_endpoints(verification_copy, index) for index in mapped_double
        }:
            raise PreparationError(stage="owner MOL export of unknown double-bond stereochemistry")

        def bindings(molecule, markers):
            return {
                (_bond_endpoints(molecule, index), centers) for index, centers in markers.items()
            }

        if bindings(exported, exported_single) != bindings(verification_copy, mapped_single):
            raise PreparationError(stage="owner MOL export of unknown tetrahedral stereochemistry")
    document = {
        "schemaVersion": 1,
        "kind": "prepared-molecule",
        "id": request["documentId"],
        "original": original,
        "context": request["context"],
        "provider": {
            "name": "RDKit",
            "version": rdBase.rdkitVersion,
            "build": rdBase.rdkitBuild,
            "route": "python-rdkit-source",
            "options": {
                "parser": dict(parser),
                "layout": dict(LAYOUT_OPTIONS),
                "preparation": dict(DRAWING_OPTIONS),
                "drawingCoordinates": "nonphysical",
                "verification": "sanitized-owned-drawing-copy",
                "molBlockExport": {"basis": "sanitized-owned-drawing-copy", **mol_options},
                **(
                    {
                        "assignedDoubleStereo": {
                            "method": "AssignCIPLabels",
                            "maxRecursiveIterations": MAX_CIP_ITERATIONS,
                        }
                    }
                    if assigned_double
                    else {}
                ),
                **(
                    {
                        "assignedTetrahedralStereo": {
                            "method": "AssignCIPLabels",
                            "maxRecursiveIterations": MAX_CIP_ITERATIONS,
                        }
                    }
                    if assigned_tetrahedral
                    else {}
                ),
                "maxAtoms": MAX_ATOMS,
            },
        },
        "atoms": atoms,
        "bonds": bonds,
        **(
            {
                "stereoGroups": [
                    {
                        "kind": kind,
                        "atomIds": [atom_ids[index] for index in indices],
                        **({"number": number} if number else {}),
                    }
                    for kind, number, indices in stereo_groups
                ]
            }
            if stereo_groups
            else {}
        ),
        "depiction": {
            "generation": request["context"]["preparation"]["generation"],
            "profile": "supplied-bijective@1",
            "coordinates": "drawing",
            "axes": "x-right-y-up",
            "atoms": depiction_atoms,
            "bonds": depiction_bonds,
            "coverage": {"status": "complete", "missing": []},
        },
    }
    return {
        "schemaVersion": 1,
        "kind": "rdkit-preparation",
        "document": document,
        "reference": references,
    }
