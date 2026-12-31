"""Present native H5MSM observations as indexed source summaries."""

from hashlib import sha256

from ..projection import _json, project_pair_diagram
from .smonitor import CorrespondenceError, UnsupportedProfileError
from .system_molecules import IONIC_CARRIER, ionic_report

PAGE_SIZE = 8
ATOM_LIMIT = 128
CHARGE_CARRIER = "71787b4917e2c84cf547cf87766daa8ec2bb5eb8b25c9deff6feb0993602e78c"


def _context(msm, path, ref, frame):
    """A history entry alone cannot establish a live atom map or charge model."""
    if ref["generation"] not in (CHARGE_CARRIER, IONIC_CARRIER):
        return {}, {}, ()
    chemistry = msm.h5msm.read_layers(path, layers="chemical_states")["chemical_states"]
    if ref["generation"] == CHARGE_CARRIER:
        report = chemistry.get_preparation_history()[-1]["report"]
        receptor, ligand = report["source_parts"]
        if (
            report["name"] != ref["id"]
            or report["output_structure_index"] != frame["structureIndex"]
            or report["output_chemical_state_index"] != frame["chemicalStateIndex"]
            or receptor["chemistry"] != "rdkit_pdb_perception"
            or ligand["chemistry"] != "sdf_declared"
        ):
            raise CorrespondenceError()
        note = (
            f"Net formal charges under this model: receptor {receptor['net_formal_charge']:+d} "
            f"(RDKit PDB perception), STI {ligand['net_formal_charge']:+d} (SDF declaration)."
        )
        return {"preparationNote": note}, {}, ("1IEP receptor", "STI ligand")
    report, _ = ionic_report(chemistry, ref, frame)
    deposited = {
        i: atom
        for part in report["fragments"]
        for i, atom in zip(part["output_atom_indices"], part["source_atoms"], strict=True)
    }
    return (
        {
            "preparationNote": "1BRS ionic model with four peptide boundaries. The historical hydrogen bonds use a separate preparation.",
            "depositedSource": {"uri": report["source_uri"], "sha256": report["source_sha256"]},
        },
        deposited,
        ("Barnase · ARG A83", "Barstar · ASP D39"),
    )


def _atom(table, binding, topology_index, deposited):
    row = table.iloc[topology_index]
    missing = row.isna()

    def label(column):
        return None if missing[column] else str(row[column]).strip() or None

    atom = dict(
        index=binding["index"],
        sourceIndex=binding["sourceIndex"],
        topologyIndex=topology_index,
        name=label("atom_name"),
        element=label("atom_type"),
        isotope=None if missing["isotope"] else int(row.isotope),
        depositedIndex=None,
    )
    if deposited:
        original = deposited[topology_index]
        if original["atom_name"] != atom["name"]:
            raise CorrespondenceError()
        atom["depositedIndex"] = original["atom_index"]
    return atom


def _groups(topology, window, members):
    """Use declared search sides or exact topology groups, never distances."""
    scope = window["evaluationScope"]
    if scope["mode"] == "between":
        groups = []
        remaining = set(members)
        axes = window["attachment"]["atoms"]["topologyIndices"]
        molecules = topology.molecules
        if len(molecules):
            owners = topology.get(element="atom", molecule_index=True)
        for key, label in (("atom_indices", "Selection A"), ("atom_indices_b", "Selection B")):
            side = set(map(int, scope[key]))
            if not side:
                raise UnsupportedProfileError(reason="empty search side")
            remaining.difference_update(side)
            # A single observed atom cannot name a whole search side. Check
            # every selected atom through the resolved topology axis.
            if len(molecules):
                indices = {owners[axes[i]] for i in side}
                if len(indices) == 1 and None not in indices:
                    molecule = molecules.iloc[int(indices.pop())]
                    if not molecule.isna()["molecule_name"]:
                        name = str(molecule["molecule_name"]).strip()
                        if name and len(name) <= 96:
                            label += f" · {name}"
            # On large axes retain observed atoms, or one explicit identity anchor.
            selected = side if len(side) <= 48 else members & side or {min(side)}
            groups.append((label, sorted(selected), len(side)))
        if remaining:
            groups.append(("Other participants", sorted(remaining), len(remaining)))
        return groups

    selected = scope["atom_indices"]
    if selected is None:
        selected = scope["universe_indices"]
    indices = set(members)
    if selected is not None and len(selected) <= ATOM_LIMIT:
        indices.update(map(int, selected))
    if not 2 <= len(indices) <= ATOM_LIMIT:
        raise UnsupportedProfileError(reason="bounded source summary")
    mapping = window["attachment"]["atoms"]
    grouped = {}
    for i in sorted(indices):
        if len(topology.groups):
            group = int(topology.atoms.iloc[mapping["topologyIndices"][i]]["group_index"])
            if not 0 <= group < len(topology.groups):
                raise CorrespondenceError()
            label = f"Group {group} · {topology.groups.iloc[group]['group_name']}"
        else:
            # Analytical systems without groups have individual indexed atoms.
            label = f"Source atom {mapping['sourceIndices'][i]}"
        grouped.setdefault(label, []).append(i)
    if len(grouped) == 1:
        grouped = {f"Source atom {mapping['sourceIndices'][i]}": [i] for i in sorted(indices)}
    return [(label, indices, len(indices)) for label, indices in grouped.items()]


def project_structure(msm, path, native, window, offset):
    """Bind one owner page to the resolved preparation of this exact file."""
    import numpy as np

    ref = window["analysis"]
    (row,) = window["structures"]
    attachment = window["attachment"]
    (frame,) = attachment["frames"]
    index = row["index"]
    if offset and offset >= row["occurrenceCount"]:
        raise CorrespondenceError()
    query = native.query(structure_indices=[index])
    original = query.to_page(offset=offset, limit=PAGE_SIZE, max_participant_atoms=2048)
    members = set(map(int, original["participant_atoms"]))
    topology = msm.h5msm.read_layers(path, layers="topology")["topology"]
    groups = _groups(topology, window, members)
    if not 2 <= len(groups) <= 8 or sum(len(g[1]) for g in groups) > ATOM_LIMIT:
        raise UnsupportedProfileError(reason="diagram summary extent")
    generation = ref["generation"]
    identity = sha256(ref["id"].encode()).hexdigest()
    identifier = f"h5msm/{identity}/structure/{index}"
    details, deposited, labels = _context(msm, path, ref, frame)
    parameters = window["parameters"]
    if (
        isinstance(parameters, dict)
        and parameters.get("method") == "baker_hubbard"
        and parameters.get("assume_complete_connectivity") is True
    ):
        details["preparationNote"] = "This Baker–Hubbard analysis assumes complete connectivity."
    contexts, parents, bindings = [], [], []
    for p, (label, indices, count) in enumerate(groups):
        atoms = []
        for i in indices:
            source = int(native.atom_source_indices[i])
            atoms.append(
                {"index": i, "sourceIndex": source, "parentIndex": p, "atomId": f"atom:{source}"}
            )
        bindings.extend(atoms)
        # Membership belongs to the analysis. The frame is already identified
        # by the diagram and structure context. Two pages can share a parent
        # only when the same ordered native atoms make up that summary.
        membership = sha256(",".join(map(str, indices)).encode("ascii")).hexdigest()
        contexts.append(
            {
                "molecule": {
                    "owner": "MolSysSketcher",
                    "id": f"h5msm/{identity}/summary/{p}/{membership}",
                    "generation": generation,
                },
                "chemicalState": frame["preparation"]["id"],
                "structure": f"structure {index} · source {row['sourceIndex']} · stored {frame['structureIndex']}",
                "preparation": frame["preparation"],
            }
        )
        topology_indices = [int(attachment["atoms"]["topologyIndices"][i]) for i in indices]
        parents.append(
            {
                "parentIndex": p,
                "label": labels[p] if p < len(labels) else label,
                "summary": {
                    "kind": "source-summary",
                    "atomIds": [a["atomId"] for a in atoms],
                    "reason": f"Indexed summary of {len(atoms)} of {count} atoms. Open a matching source in Molecular View to inspect its atoms.",
                    "provenance": {
                        "frame": frame,
                        "stateEvidence": attachment["stateEvidence"],
                        "topologyIndices": topology_indices,
                        "h5msmAtoms": [
                            _atom(topology.atoms, a, j, deposited)
                            for a, j in zip(atoms, topology_indices, strict=True)
                        ],
                        **details,
                    },
                },
            }
        )
    diagram = project_pair_diagram(
        native, ref, identifier, index, parents, contexts, bindings, limit=PAGE_SIZE, offset=offset
    )
    diagram["composition"]["right"] = list(range(1, len(groups)))
    page = diagram["page"]["native"]["page"]
    if (
        page["total_count"] != row["occurrenceCount"]
        or page != _json(original, np)
        or page["structure_source_indices"][index] != row["sourceIndex"]
    ):
        raise CorrespondenceError()
    return diagram, original
