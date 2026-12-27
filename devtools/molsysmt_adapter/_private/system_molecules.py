"""Resolve topology identities on one prepared frame and delegate drawings to RDKit."""

import json
from hashlib import sha256

from .smonitor import CorrespondenceError, UnsupportedProfileError
from .system_attachment import CHEMISTRY, TOPOLOGY, _project

# The retained open-fragment route needs a deposited map and cut-bond evidence.
# Only the exact received MolSysMT #662 carrier and report have that contract.
IONIC_CARRIER = "e7063fca8e15018fe70e2eb3a1423527c924cfd8160c5baf6bf89ce1fdd11751"
IONIC_REPORT = "f0a85f558d87840c3e929d2566d93fda1ca2917dd810c9276bfffbec634e49cb"


def _names(table, key):
    return [
        "" if missing else str(value)
        for value, missing in zip(table[key], table[key].isna(), strict=True)
    ]


def _targets(topology):
    """Project public atom membership, including atoms without groups."""
    chains = _names(topology.chains, "chain_id")
    group_ids = _names(topology.groups, "group_id")
    chain_indices = topology.get(element="atom", chain_index=True)
    for kind, table in (
        ("molecule", topology.molecules),
        ("chain", topology.chains),
        ("group", topology.groups),
    ):
        if not len(table):
            continue
        names = _names(table, kind + "_name")
        members = {}
        indices = (
            chain_indices
            if kind == "chain"
            else topology.get(element="atom", **{kind + "_index": True})
        )
        for i, index in enumerate(indices):
            if index is not None:
                members.setdefault(int(index), []).append(i)
        for index, atoms in sorted(members.items()):
            name = names[index]
            if kind == "group":
                owners = {chain_indices[i] for i in atoms}
                chain = (
                    chains[next(iter(owners))] if len(owners) == 1 and None not in owners else ""
                )
                name = f"{name} {chain}{group_ids[index]}".strip()
            elif kind == "chain":
                name = chains[index] or name
            if len(name) > 180:
                raise UnsupportedProfileError(reason="topology label extent")
            yield {"kind": kind, "index": index, "name": name, "topologyIndices": atoms}


def ionic_report(chemistry, analysis, frame):
    """Admit a deposited map only on the received output axes and revision."""
    report = chemistry.get_preparation_history()[-1]["report"] | {
        "output_sha256": analysis["generation"]
    }
    data = (json.dumps(report, indent=2) + "\n").encode()
    if (
        analysis["generation"] != IONIC_CARRIER
        or sha256(data).hexdigest() != IONIC_REPORT
        or report["name"] != analysis["id"]
        or report["output_chemical_state_index"] != frame["chemicalStateIndex"]
        or report["output_structure_index"] != frame["structureIndex"]
    ):
        raise CorrespondenceError()
    return report, data


def _ionic(msm, path, analysis, frame, indices):
    """Use the existing open-residue provider for the exact preparation."""
    import numpy as np
    import pyunitwizard as puw

    from ..ionic_fragments import prepare_ionic_fragments

    model = msm.h5msm.read(path)
    report, data = ionic_report(model.chemical_states, analysis, frame)
    documents, _ = prepare_ionic_fragments(model, report, data, analysis, msm, puw, np)
    for document in documents:
        if [atom["providerIndex"] for atom in document["atoms"]] == indices:
            if len(document["depiction"]["covalentContinuations"]["cuts"]) != 2:
                raise CorrespondenceError()
            return document
    raise CorrespondenceError()


def _bond_signature(graph):
    return sorted(
        (sorted((b.GetBeginAtomIdx(), b.GetEndAtomIdx())), str(b.GetBondType()), str(b.GetStereo()))
        for b in graph.GetBonds()
    )


def _closed(msm, topology, chemistry, indices, context):
    """Convert a complete component without feeding spatial coordinates to the drawing route."""
    from molsysmt.native import MolSys
    from rdkit import Chem

    from devtools.rdkit_adapter import prepare_source

    # Both layers have the same declared atom axis. No structures are copied.
    model = MolSys(n_atoms=len(topology.atoms))
    model.topology = topology
    model.chemical_states = chemistry
    graph = msm.convert(model, to_form="rdkit.Mol", selection=indices)
    if graph.GetNumAtoms() != len(indices):
        raise CorrespondenceError()
    isotopes = topology.atoms.isotope.fillna(0)
    for atom, i in zip(graph.GetAtoms(), indices, strict=True):
        row = topology.atoms.iloc[i]
        if (
            atom.GetIsotope() != isotopes.iloc[i]
            or atom.GetSymbol() != row["atom_type"]
            or atom.GetProp("_MolSysMTAtomID") != str(row["atom_id"])
        ):
            raise CorrespondenceError()
    block = Chem.MolToMolBlock(graph, forceV3000=True)
    # Only admit exports which retain the indexed chemical graph through MOL.
    readback = Chem.MolFromMolBlock(block, removeHs=False)
    if (
        readback is None
        or Chem.MolToSmiles(readback) != Chem.MolToSmiles(graph)
        or _bond_signature(graph) != _bond_signature(readback)
    ):
        raise CorrespondenceError()
    if any(
        (a.GetAtomicNum(), a.GetFormalCharge(), a.GetIsotope())
        != (b.GetAtomicNum(), b.GetFormalCharge(), b.GetIsotope())
        for a, b in zip(graph.GetAtoms(), readback.GetAtoms(), strict=True)
    ):
        raise CorrespondenceError()
    source = {
        "owner": "MolSysMT",
        "id": context["molecule"]["id"],
        "generation": sha256(block.encode()).hexdigest(),
    }
    return prepare_source(
        {
            "schemaVersion": 1,
            "kind": "molecular-preparation-request",
            "documentId": context["molecule"]["id"],
            "context": context,
            "original": {"format": "mol", "data": block, "source": source},
        }
    )["document"]


def _prepare(msm, path, topology, window, target):
    from devtools.rdkit_adapter._private.arguments import MAX_ATOMS
    from devtools.rdkit_adapter._private.smonitor import MissingEngineError
    from devtools.rdkit_adapter.preparation import _require_rdkit

    analysis = window["analysis"]
    attachment = window["attachment"]
    (frame,) = attachment["frames"]
    indices = target["topologyIndices"]
    if len(indices) > MAX_ATOMS:
        return {"status": "unavailable", "reason": "atom-limit"}
    axes = attachment["atoms"]
    reverse = {i: j for j, i in enumerate(axes["topologyIndices"])}
    if len(reverse) != len(axes["topologyIndices"]):
        raise CorrespondenceError()
    if any(i not in reverse for i in indices):
        return {"status": "unavailable", "reason": "incomplete-map"}
    layers = msm.h5msm.read_layers(path, layers=["chemical_states", "associations"])
    chemistry = layers["chemical_states"]
    state = frame["chemicalStateIndex"]
    label = f"{target['kind']} {target['index']}"
    if target["name"]:
        label = target["name"] + " · " + label
    context = {
        "molecule": analysis | {"id": label},
        "structure": f"structure {frame['analysisIndex']} · source {frame['sourceIndex']} · stored {frame['structureIndex']}",
        "chemicalState": frame["preparation"]["id"],
        "preparation": frame["preparation"],
    }
    ionic = analysis["generation"] == IONIC_CARRIER
    if not ionic:
        # Never fuse differently ordered layers or silently use the reference
        # state when the current structure declares another one.
        axis = list(range(len(topology.atoms)))
        if (
            chemistry.n_atoms != len(axis)
            or _project(layers["associations"], "atom", TOPOLOGY, CHEMISTRY, axis) != axis
        ):
            return {"status": "unavailable", "reason": "reordered-chemistry"}
        if state != chemistry.reference_chemical_state_index:
            return {"status": "unavailable", "reason": "other-state"}
        members = set(indices)
        bonds = chemistry.get_bonds(chemical_state=state)
        if any(
            (a in members) != (b in members)
            for a, b in zip(bonds.atom1_index, bonds.atom2_index, strict=True)
        ):
            return {"status": "unavailable", "reason": "open-boundary"}
        if chemistry.get(chemical_state=state, connectivity_completeness=True) != "complete":
            return {"status": "unavailable", "reason": "incomplete-chemistry"}
        selected = bonds[bonds.atom1_index.isin(indices)]
        properties = {}
        for key in (
            "formal_charge",
            "n_implicit_hydrogens",
            "n_explicit_hydrogens",
            "n_unpaired_electrons",
            "atom_stereochemistry",
        ):
            values = chemistry.get(chemical_state=state, selection=indices, **{key: True})
            if values is None or any(value is None for value in values):
                return {"status": "unavailable", "reason": "incomplete-chemistry"}
            properties[key] = values
        if (
            topology.atoms.iloc[indices][["atom_type", "atom_id"]].isna().any().any()
            or (selected.bond_order.isna() & ~selected.is_aromatic.fillna(False)).any()
        ):
            return {"status": "unavailable", "reason": "incomplete-chemistry"}
        if any(s != "unspecified" for s in properties["atom_stereochemistry"]) or (
            "stereochemistry" in selected
            and any(s != "unspecified" for s in selected.stereochemistry.dropna())
        ):
            return {"status": "unavailable", "reason": "unsupported-stereo"}
    try:
        _require_rdkit("molsyssketcher.molsysmt.inspect_h5msm")
    except MissingEngineError:
        return {"status": "unavailable", "reason": "missing-rdkit"}
    if ionic:
        document = _ionic(msm, path, analysis, frame, indices)
        document["context"] = context
        document["depiction"]["covalentContinuations"]["target"]["context"] = context
    else:
        document = _closed(msm, topology, chemistry, indices, context)
        if any(
            atom["formalCharge"] != properties["formal_charge"][j]
            or atom.get("radicalElectrons", 0) != properties["n_unpaired_electrons"][j]
            or atom["hydrogenCount"]
            != properties["n_implicit_hydrogens"][j] + properties["n_explicit_hydrogens"][j]
            for j, atom in enumerate(document["atoms"])
        ):
            raise CorrespondenceError()
    atoms = []
    for atom, i in zip(document["atoms"], indices, strict=True):
        j = reverse[i]
        atoms.append(
            {
                "atomId": atom["id"],
                "topologyIndex": i,
                "analysisIndex": j,
                "sourceIndex": int(axes["sourceIndices"][j]),
                "chemicalAtomIndex": axes["chemicalAtomIndices"][j],
                "structureAtomIndex": axes["structureAtomIndices"][j],
            }
        )
    document["provider"]["options"]["h5msm"] = {
        "schemaVersion": 1,
        "name": target["name"],
        "analysis": analysis,
        "frame": frame,
        "kind": target["kind"],
        "index": target["index"],
        "atoms": atoms,
    }
    return {"status": "prepared", "document": document}


def inspect_targets(msm, path, window, selection):
    """Resolve a target only by the topology kind and its exact row number."""
    topology = msm.h5msm.read_layers(path, layers="topology")["topology"]
    targets = _targets(topology)
    if selection is None:
        window["targets"] = list(targets)
        return
    for target in targets:
        if (target["kind"], target["index"]) == (selection["kind"], selection["index"]):
            window["selection"] = {
                "target": target,
                **_prepare(msm, path, topology, window, target),
            }
            return
    raise CorrespondenceError()
