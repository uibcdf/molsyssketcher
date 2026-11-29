"""Receive the exact three-reference MolSysMT handoff without recomputing science."""

import argparse
import json
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from devtools.rdkit_adapter import prepare_source

from .investigation import generate
from .ligand_contacts import SOURCE_DIR, _load_inputs
from .projection import project_interactions, project_pair_diagram

ARCHIVE_SHA = "b1f63c61b0bbc6e88ba27234f9c87b1c2daa9f61f34717146d875d4b24d9b427"
ANALYSES = {
    "temporal-presence": "temporal_presence_reference",
    "1iep-cation-pi": "1IEP_cation_pi_rdkit_charge_model",
    "1brs-ionic": "1BRS_ARG83_ASP39_ionic_interface",
}


def _receive(path):
    with Path(path).open("rb") as handle:
        raw = handle.read(340_001)
    if len(raw) > 340_000 or sha256(raw).hexdigest() != ARCHIVE_SHA:
        raise ValueError("Supply the exact MolSysMT #662 reference ZIP.")
    with ZipFile(BytesIO(raw)) as archive:
        names = archive.namelist()
        files = {}
        for line in archive.read("SHA256SUMS").decode("ascii").splitlines():
            digest, name = line.split()
            if (
                name in files
                or name != Path(name).name
                or archive.getinfo(name).file_size > 2_000_000
            ):
                raise ValueError("Unexpected reference archive member.")
            content = archive.read(name)
            if sha256(content).hexdigest() != digest:
                raise ValueError("Reference member checksum mismatch.")
            files[name] = content
        if len(names) != 12 or len(files) != 11 or set(names) != {*files, "SHA256SUMS"}:
            raise ValueError("Unexpected reference archive inventory.")
    return files


def _summary(parent, label, atoms, reason, provenance):
    return {
        "parentIndex": parent,
        "label": label,
        "summary": {
            "kind": "source-summary",
            "atomIds": [atom["atomId"] for atom in atoms],
            "reason": reason,
            "provenance": provenance,
        },
    }


def _context(ref, name, frame, chemical_state):
    return {
        "molecule": ref | {"id": name},
        "chemicalState": chemical_state,
        "structure": frame,
        "preparation": ref | {"id": f"{name}/source-summary"},
    }


def _temporal(report, native, ref):
    assert report["analysis"] == ref["id"] and report["source_id"] == native.source_id
    assert report["method"] == native.method and report["parameters"] == native.parameters
    assert report["software"] == native.software and report["units"] == native.measure_units
    assert report["evaluation_mode"] == native.evaluation_scope["mode"]
    assert report["evaluated_atom_indices"] == native.evaluation_scope["atom_indices"].tolist()
    assert report["evaluated_structure_indices"] == native.evaluated_structure_indices.tolist()
    frames = []
    for row in report["structures"]:
        frame = row["structure_index"]
        frame_id = f"temporal-presence/structure-{row['source_structure_index']}"
        original = native.query(structure_indices=[frame]).to_page(limit=2)
        assert row["source_structure_index"] == native.structure_source_indices[frame]
        assert row["occurrence_indices"] == original["occurrence_indices"].tolist()
        evaluated = bool(original["evaluated_structure_indices"].size)
        assert row["status"] == (
            "with_occurrences"
            if original["total_count"]
            else "evaluated_empty"
            if evaluated
            else "unevaluated"
        )
        contexts, parents, bindings = [], [], []
        for p, (label, indices) in enumerate((("Donor side", (0, 1)), ("Acceptor side", (2,)))):
            contexts.append(_context(ref, label, frame_id, "analytical-reference"))
            atoms = [
                {
                    "index": i,
                    "sourceIndex": int(native.atom_source_indices[i]),
                    "parentIndex": p,
                    "atomId": f"atom:{native.atom_source_indices[i]}",
                }
                for i in indices
            ]
            parents.append(
                _summary(
                    p, label, atoms, "Owner-declared analytical role scope.", {"bindings": atoms}
                )
            )
            bindings.extend(atoms)
        frames.append(
            project_pair_diagram(
                native, ref, f"temporal-frame-{frame}", frame, parents, contexts, bindings, limit=2
            )
        )
    (row,) = report["relations"]
    relation = native.relation(row["relation_index"])
    assert relation["interaction_type"] == row["interaction_type"]
    for supplied, part in zip(row["participants"], relation["participants"], strict=True):
        assert supplied == {
            "role": part["role"],
            "atom_indices": part["atom_indices"].tolist(),
            "source_atom_indices": native.atom_source_indices[part["atom_indices"]].tolist(),
        }
    assert row["uniform"] == {"numerator": 1.0, "denominator": 2.0, "fraction": 0.5}
    assert row["weighted"] == {"numerator": 2.0, "denominator": 3.0, "fraction": 2 / 3}
    return {
        "summary": {
            "schemaVersion": 1,
            "kind": "interaction-temporal-summary",
            "source": ref,
            "report": report,
        },
        "frames": frames,
    }


def _ligand(report, model, native, ref, paths, declarations):
    assert [p["sha256"] for p in report["source_parts"]] == [
        declarations[key]["sha256"] for key in ("receptor", "ligand")
    ]
    receptor, ligand = report["source_to_output_atom_indices"]
    assert receptor == list(range(4412)) and ligand == list(range(4412, 4481))
    assert native.atom_source_indices.tolist() == receptor + ligand
    assert native.n_interactions == 0 and native.evaluated_structure_indices.tolist() == [0]
    assert native.method == report["method"] and native.parameters == report["parameters"]
    assert native.measure_units == report["measurement_units"]
    assert int(native.parameters["chemical_state_index"]) == report["output_chemical_state_index"]
    charges = model.get(formal_charge=True)
    assert [sum(charges[i] for i in axis) for axis in (receptor, ligand)] == [37, 1]
    frame = "1IEP/rdkit-charge-model/structure-0"
    ligand_source = {
        "owner": "BindingMT 1IEP reference",
        "id": "STI/explicit-hydrogens",
        "generation": declarations["ligand"]["sha256"],
    }
    ligand_context = _context(ligand_source, "STI", frame, "retained-SDF-charges")
    ligand_context["preparation"] = ligand_source | {
        "owner": "RDKit",
        "id": "STI-explicit-hydrogens-2d",
    }
    molecule = prepare_source(
        {
            "schemaVersion": 1,
            "kind": "molecular-preparation-request",
            "documentId": "1iep-cation-pi-ligand",
            "context": ligand_context,
            "original": {
                "format": "sdf",
                "data": paths["ligand"].read_bytes().decode("utf-8"),
                "source": ligand_source,
            },
        }
    )["document"]
    assert len(molecule["atoms"]) == len(ligand)
    assert [a["formalCharge"] for a in molecule["atoms"]] == [charges[i] for i in ligand]
    receptor_context = _context(ref, "1IEP receptor", frame, "RDKit-declared-receptor-charge-model")
    contexts = [ligand_context, receptor_context]
    # One exact receptor anchor identifies the summary. The native coverage keeps the full axis.
    anchor = {
        "index": receptor[0],
        "sourceIndex": receptor[0],
        "parentIndex": 1,
        "atomId": "receptor-atom:0",
    }
    bindings = [
        {"index": i, "sourceIndex": i, "parentIndex": 0, "atomId": a["id"]}
        for i, a in zip(ligand, molecule["atoms"], strict=True)
    ]
    bindings.append(anchor)
    identifier = "1iep-cation-pi-evaluated-empty"
    page = project_interactions(
        native,
        {
            "analysis": ref,
            "structureIndex": 0,
            "limit": 1,
            "offset": 0,
            "document": {
                "schemaVersion": 1,
                "kind": "interaction-document",
                "id": identifier,
                "mode": "ligand-centered",
                "parents": contexts,
                "analyses": [{"result": ref, "parents": contexts}],
            },
            "correspondence": {
                "authority": "caller-declared@1",
                "atoms": bindings,
                "frames": [
                    {"parentIndex": p, "index": 0, "sourceIndex": 0, "structure": frame}
                    for p in (0, 1)
                ],
            },
        },
    )
    return {
        "schemaVersion": 2,
        "kind": "interaction-diagram",
        "id": identifier,
        "page": page,
        "parents": [
            {"parentIndex": 0, "label": "STI · 1IEP ligand", "molecule": molecule},
            _summary(
                1,
                "1IEP receptor · RDKit charge model",
                [anchor],
                "Source context with one identity anchor. The native scope retains the receptor axis.",
                {
                    "retainedSourceAtoms": len(receptor),
                    "receptorScope": report["receptor_scope"],
                    "hydrogenPolicy": report["hydrogen_policy"],
                    "sourceParts": report["source_parts"],
                },
            ),
        ],
        "composition": {"mode": "ligand-centered", "focusParentIndex": 0},
        "groups": [],
    }


def _interface(report, model, native, ref, puw, np):
    observation = report["observation"]
    assert native.n_interactions == 1 and native.evaluated_structure_indices.tolist() == [0]
    assert native.method == observation["method"] and native.parameters == observation["parameters"]
    assert native.measure_units == observation["measurement_units"]
    relation = native.relation(observation["relation_index"])
    assert relation["interaction_type"] == "ionic_contact"
    parents, contexts, bindings, source_atoms = [], [], [], {}
    frame = "1BRS/ionic-fragments/structure-0"
    for p, data in enumerate(report["fragments"]):
        label = ("Barnase · ARG A83", "Barstar · ASP D39")[p]
        contexts.append(_context(ref, label, frame, "owner-prepared-state-0"))
        atoms = []
        for i, origin in zip(data["output_atom_indices"], data["source_atoms"], strict=True):
            assert str(model.topology.atoms.loc[i, "atom_id"]) == origin["atom_id"]
            source_atoms[i] = origin
            atoms.append(
                {
                    "index": i,
                    "sourceIndex": int(native.atom_source_indices[i]),
                    "parentIndex": p,
                    "atomId": origin["atom_name"],
                }
            )
        bindings.extend(atoms)
        assert len(data["cut_bonds"]) == 2
        for cut in data["cut_bonds"]:
            assert cut["relationship"] == "covalent" and cut["order"] == 1
            assert sum(endpoint in data["source_atoms"] for endpoint in cut["source_atoms"]) == 1
        parents.append(
            _summary(
                p,
                label,
                atoms,
                "Exact source identities and peptide boundaries. A mapped chemical drawing is pending.",
                data
                | {
                    "sourceSha256": report["source_sha256"],
                    "chemicalStateIndex": report["output_chemical_state_index"],
                },
            )
        )
    for declared, part in zip(observation["participants"], relation["participants"], strict=True):
        assert {
            "role": part["role"],
            "output_atom_indices": part["atom_indices"].tolist(),
            "source_atom_indices": [source_atoms[i]["atom_index"] for i in part["atom_indices"]],
        } == declared
    for key, value in observation["measurements"].items():
        assert native.measurements[key].tolist() == [value]
    nm = puw.get_value(model.get(coordinates=True), to_unit="nm")[0]
    endpoints = [
        next(i for i, origin in source_atoms.items() if origin["atom_name"] == name)
        for name in ("NH2", "OD1")
    ]
    np.testing.assert_allclose(
        np.linalg.norm(nm[endpoints[0]] - nm[endpoints[1]]),
        observation["measurements"]["distance"],
        rtol=0,
        atol=1e-12,
    )
    return project_pair_diagram(
        native, ref, "1brs-owner-ionic-interface", 0, parents, contexts, bindings, limit=1
    )


def receive_references(archive, source_directory):
    import molsysmt as msm
    import numpy as np
    import pyunitwizard as puw

    files = _receive(archive)
    paths, declarations = _load_inputs(source_directory)
    references = {}
    with TemporaryDirectory(prefix="sketcher-owner-references-") as temporary:
        for name, analysis in ANALYSES.items():
            filename = f"{name}.h5msm"
            data = files[filename]
            digest = sha256(data).hexdigest()
            path = Path(temporary) / filename
            path.write_bytes(data)
            report = json.loads(files[f"{name}.json"])
            model = msm.h5msm.read(path)
            native = model.interactions[analysis]
            ref = {"owner": "MolSysMT", "id": analysis, "generation": digest}
            if name == "temporal-presence":
                references[name] = _temporal(report, native, ref)
                continue
            assert report["output_sha256"] == digest and report["name"] == analysis
            history = model.chemical_states.get_preparation_history()[-1]["report"]
            assert history == {k: v for k, v in report.items() if k != "output_sha256"}
            assert (
                model.get(structure_chemical_state_index=True)[0]
                == report["output_chemical_state_index"]
            )
            references[name] = (
                _ligand(report, model, native, ref, paths, declarations)
                if name == "1iep-cation-pi"
                else _interface(report, model, native, ref, puw, np)
            )
    return references


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source-directory", type=Path, default=SOURCE_DIR)
    args = parser.parse_args()
    references = receive_references(args.archive, args.source_directory)
    with args.output.open("x", encoding="utf-8") as handle:
        json.dump(generate() | {"references": references}, handle, allow_nan=False)
        handle.write("\n")


if __name__ == "__main__":
    main()
