"""Bind one named analysis to the stored axes needed by the sketcher.

MolSysMT validates H5MSM link encodings and target bounds. This profile
joins the three atom maps at topology, keeping source indices independent.
"""

from .arguments import NATIVE_ATOM_LIMIT, NATIVE_STRUCTURE_LIMIT, integer
from .smonitor import CorrespondenceError, UnsupportedProfileError

TOPOLOGY = ("topology", None)
STRUCTURES = ("structures", None)
CHEMISTRY = ("chemical_states", None)


def _edge(links, axis, source, target):
    for link in links:
        if (
            link["axis"] == axis
            and (link["source"], link["source_name"]) == source
            and (link["target"], link["target_name"]) == target
        ):
            return link["indices"]
    return None


def _identity(mapping):
    if not isinstance(mapping, str):
        return False
    if mapping != "identity":
        raise UnsupportedProfileError(reason="association encoding")
    return True


def _at(mapping, index):
    value = index if _identity(mapping) else int(mapping[index])
    if value < 0:
        raise CorrespondenceError()
    return value


def _project(links, axis, source, target, indices):
    """Project the selected indices. Invert only a unique known correspondence."""
    direct = _edge(links, axis, source, target)
    if direct is not None:
        return [_at(direct, i) for i in indices]
    reverse = _edge(links, axis, target, source)
    if reverse is None:
        return None
    if _identity(reverse):
        return list(indices)
    wanted = set(indices)
    inverse = {}
    for i, value in enumerate(reverse):
        value = int(value)
        if value in wanted:
            if value in inverse:
                raise CorrespondenceError()
            inverse[value] = i
    if inverse.keys() != wanted:
        raise CorrespondenceError()
    return [inverse[i] for i in indices]


def _atom_maps(links, analysis, count):
    local = list(range(count))
    topology = _project(links, "atom", analysis, TOPOLOGY, local)
    if topology is None:
        return None
    axes = {analysis: local, TOPOLOGY: topology}
    for domain in (STRUCTURES, CHEMISTRY):
        mapped = _project(links, "atom", TOPOLOGY, domain, topology)
        if mapped is None:
            return None
        axes[domain] = mapped

    # Additional direct declarations must agree even if the file only
    # states each edge in one direction.
    for link in links:
        source = (link["source"], link["source_name"])
        target = (link["target"], link["target_name"])
        if link["axis"] == "atom" and source in axes and target in axes:
            if [_at(link["indices"], i) for i in axes[source]] != axes[target]:
                raise CorrespondenceError()
    return axes


def resolve_attachment(msm, path, sizes, native, window, request):
    """Return a complete window binding, or explain why no attachment is offered."""
    expected = request.get("preparation")

    def unattached(reason):
        if expected is not None:
            raise CorrespondenceError()
        return {"status": "unattached", "reason": reason}

    ref = window["analysis"]
    analysis = ("interactions", ref["id"])
    for domain in (TOPOLOGY, STRUCTURES, CHEMISTRY):
        count = sizes.get((*domain, "atom"))
        if count is None:
            return unattached("missing-atom-axis")
        if count > NATIVE_ATOM_LIMIT:
            raise UnsupportedProfileError(reason="prepared atom axis extent")
    frame_count = sizes.get((*STRUCTURES, "structure"), 0)
    state_count = sizes.get((*CHEMISTRY, "state"), 0)
    if not frame_count or not state_count:
        return unattached("missing-structure-or-state-axis")
    if max(frame_count, state_count) > NATIVE_STRUCTURE_LIMIT:
        raise UnsupportedProfileError(reason="prepared structure or state axis extent")

    links = msm.h5msm.read_layers(path, layers="associations")["associations"] or []
    atoms = _atom_maps(links, analysis, native.n_atoms)
    if atoms is None:
        return unattached("missing-topology-link")
    frames = _project(links, "structure", analysis, STRUCTURES, range(native.n_structures))
    if frames is None:
        return unattached("missing-structure-link")
    reverse = _edge(links, "structure", STRUCTURES, analysis)
    if reverse is not None and any(_at(reverse, frame) != i for i, frame in enumerate(frames)):
        raise CorrespondenceError()

    states, evidence = _state_map(msm, path, sizes, links, frames)
    if states is None:
        return unattached("missing-structure-state-link")
    _check_states(links, analysis, native, states, state_count)

    rows = []
    for row in window["structures"]:
        state = states[row["index"]]
        # The current file generation and state identify the stored preparation.
        # Historical operation indices cannot authenticate live atom identities.
        preparation = {
            "owner": "MolSysMT",
            "id": f"chemical_states/{state}",
            "generation": ref["generation"],
        }
        if expected is not None and expected != preparation:
            raise CorrespondenceError()
        rows.append(
            {
                "analysisIndex": row["index"],
                "sourceIndex": row["sourceIndex"],
                "structureIndex": frames[row["index"]],
                "chemicalStateIndex": state,
                "preparation": preparation,
            }
        )

    return {
        "status": "attached",
        "stateEvidence": evidence,
        "atoms": {
            "sourceIndices": native.atom_source_indices,
            "topologyIndices": atoms[TOPOLOGY],
            "structureAtomIndices": atoms[STRUCTURES],
            "chemicalAtomIndices": atoms[CHEMISTRY],
        },
        "frames": rows,
    }


def _state_map(msm, path, sizes, links, frames):
    mapping = _edge(links, "structure_state", STRUCTURES, CHEMISTRY)
    if mapping is not None:
        return [_at(mapping, frame) for frame in frames], "explicit"

    # Use the owner's single-state resolution only on axes admitted by
    # its joint file query. An analysis may sample the same structure twice.
    if sizes[*CHEMISTRY, "state"] != 1 or not _shared_atom_axis(links, sizes):
        return None, None
    indices = sorted(set(frames))
    states = msm.get(path, structure_indices=indices, structure_chemical_state_index=True)
    if states is None or len(states) != len(indices):
        raise CorrespondenceError()
    by_frame = dict(zip(indices, states, strict=True))
    return [by_frame[frame] for frame in frames], "implicit-single-state"


def _check_states(links, analysis, native, states, state_count):
    # A page boundary must not hide a hole or a conflict elsewhere in the same map.
    analysis_states = _edge(links, "structure_state", analysis, CHEMISTRY)
    declared = native.parameters.get("chemical_state_index")
    for i, state in enumerate(states):
        if not integer(state, state_count - 1):
            raise CorrespondenceError()
        if declared is not None and (not integer(declared) or declared != state):
            raise CorrespondenceError()
        if analysis_states is not None and _at(analysis_states, i) != state:
            raise CorrespondenceError()


def _shared_atom_axis(links, sizes):
    """A whole-file state query needs one explicit identity-connected atom axis."""
    neighbors = {(layer, name): set() for layer, name, axis in sizes if axis == "atom"}
    for link in links:
        if link["axis"] != "atom":
            continue
        if not _identity(link["indices"]):
            return False
        source = (link["source"], link["source_name"])
        target = (link["target"], link["target_name"])
        neighbors[source].add(target)
        neighbors[target].add(source)
    remaining = set(neighbors)
    pending = [TOPOLOGY]
    while pending:
        current = pending.pop()
        if current in remaining:
            remaining.remove(current)
            pending.extend(neighbors[current])
    return not remaining
