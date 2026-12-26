"""Present native H5MSM observations as indexed source summaries."""

from hashlib import sha256

from ..projection import _json, project_pair_diagram
from .smonitor import CorrespondenceError, UnsupportedProfileError

PAGE_SIZE = 8
ATOM_LIMIT = 128


def _groups(msm, path, window, members):
    """Use declared search sides or exact topology groups, never distances."""
    scope = window["evaluationScope"]
    if scope["mode"] == "between":
        groups = []
        remaining = set(members)
        for key, label in (("atom_indices", "Selection A"), ("atom_indices_b", "Selection B")):
            side = set(map(int, scope[key]))
            if not side:
                raise UnsupportedProfileError(reason="empty search side")
            remaining.difference_update(side)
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
    topology = msm.h5msm.read_layers(path, layers="topology")["topology"]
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
    groups = _groups(msm, path, window, members)
    if not 2 <= len(groups) <= 8 or sum(len(g[1]) for g in groups) > ATOM_LIMIT:
        raise UnsupportedProfileError(reason="diagram summary extent")
    generation = ref["generation"]
    identity = sha256(ref["id"].encode()).hexdigest()
    identifier = f"h5msm/{identity}/structure/{index}"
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
        parents.append(
            {
                "parentIndex": p,
                "label": label,
                "summary": {
                    "kind": "source-summary",
                    "atomIds": [a["atomId"] for a in atoms],
                    "reason": f"Indexed summary of {len(atoms)} of {count} atoms. Open a matching source in Molecular View to inspect its atoms.",
                    "provenance": {
                        "frame": frame,
                        "stateEvidence": attachment["stateEvidence"],
                        "topologyIndices": [
                            int(attachment["atoms"]["topologyIndices"][i]) for i in indices
                        ],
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
    return diagram
