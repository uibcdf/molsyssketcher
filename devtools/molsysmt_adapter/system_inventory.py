"""List analyses, inspect coverage or resolve prepared axes in a trusted local H5MSM file."""

import argparse
import json
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from argdigest import arg_digest
from depdigest import check_dependency
from smonitor import METADATA_ONLY, signal

from devtools._quantity_provider import quantity_provider

from ._private.arguments import (
    H5MSM_FILE_LIMIT,
    NATIVE_ATOM_LIMIT,
    NATIVE_STRUCTURE_LIMIT,
    STRUCTURE_WINDOW_LIMIT,
    identifier,
)
from ._private.profiles import LIMIT_METHODS, physical_fields
from ._private.smonitor import (
    AdapterError,
    ArgumentError,
    CorrespondenceError,
    MissingProviderError,
    ProviderError,
    ReaderError,
    UnsupportedProfileError,
)
from ._private.system_attachment import resolve_attachment
from ._private.system_diagram import project_structure
from ._private.system_geometry import check_coordinates
from ._private.system_presence import OCCURRENCE_LIMIT, read_presence
from .projection import _json, _page_records


def _catalogue(reader, path, generation, sizes):
    names = {name for layer, name, _ in sizes if layer == "interactions"}
    if len(names) > 64 or not all(identifier(name) for name in names):
        raise UnsupportedProfileError(reason="interaction analysis inventory")
    entries = []
    for name in sorted(names):
        entries.append(
            {
                "analysis": {"owner": "MolSysMT", "id": name, "generation": generation},
                "nAtoms": sizes["interactions", name, "atom"],
                "nStructures": sizes["interactions", name, "structure"],
            }
        )
    state = "named"
    if not entries:
        # Neither an absent nor an explicitly empty layer declares an axis.
        layer = reader.read_layers(path, layers="interactions")["interactions"]
        if layer:
            raise CorrespondenceError()
        state = "absent" if layer is None else "empty"
    return {
        "schemaVersion": 1,
        "kind": "h5msm-analysis-inventory",
        "fileSha256": generation,
        "interactionLayer": state,
        "analyses": entries,
    }


def _window(msm, path, entries, request, sizes):
    ref = request["analysis"]
    entry = next((row for row in entries if row["analysis"] == ref), None)
    if entry is None:
        raise CorrespondenceError()
    if (
        not 0 < entry["nAtoms"] <= NATIVE_ATOM_LIMIT
        or entry["nStructures"] > NATIVE_STRUCTURE_LIMIT
    ):
        raise UnsupportedProfileError(reason="native axis extent")
    if "presence" in request:
        sample = request["presence"]
        weights = sample["weights"]
        if max(sample["indices"]) >= entry["nStructures"] or (
            weights is not None and len(weights) != entry["nStructures"]
        ):
            raise ArgumentError(reason="sample or weights outside the analysis structure axis")
        indices = list(dict.fromkeys(sample["indices"]))
        next_offset = None
    else:
        start = request["offset"]
        if start >= entry["nStructures"]:
            raise ArgumentError(reason="structure window starts outside the named analysis")
        stop = min(start + request["limit"], entry["nStructures"])
        indices = range(start, stop)
        next_offset = stop if stop < entry["nStructures"] else None
    layer = msm.h5msm.read_layers(path, layers="interactions", analysis_names=[ref["id"]])
    native = layer["interactions"][ref["id"]]
    if (native.n_atoms, native.n_structures) != (entry["nAtoms"], entry["nStructures"]):
        raise CorrespondenceError()
    structures = []
    for index in indices:
        page = native.query(structure_indices=[index]).to_page(
            limit=OCCURRENCE_LIMIT if "presence" in request else 0
        )
        if page["schema"] != "molsysmt.interactions.page@1":
            raise UnsupportedProfileError(reason="native page schema")
        evaluated = page["evaluated_structure_indices"].tolist()
        count = page["total_count"]
        if evaluated not in ([], [index]) or (count and not evaluated):
            raise CorrespondenceError()
        coverage = "evaluated" if count else "evaluated-empty" if evaluated else "unevaluated"
        structures.append(
            {
                "index": index,
                "sourceIndex": page["structure_source_indices"][index],
                "coverage": coverage,
                "occurrenceCount": count,
            }
        )
        if "presence" in request:
            if count > OCCURRENCE_LIMIT:
                raise UnsupportedProfileError(reason="incomplete temporal structure")
            # Validate the full sample, even if the user never opens this frame.
            if native.method in LIMIT_METHODS:
                _page_records(page, physical_fields(native.method, native.parameters))
            structures[-1]["occurrenceIndices"] = page["occurrence_indices"]
            structures[-1]["relationIndices"] = page["relation_indices"]
    window = {
        "analysis": ref,
        "sourceId": native.source_id,
        "method": native.method,
        "software": native.software,
        "parameters": native.parameters,
        "measureUnits": native.measure_units,
        "evaluationScope": native.evaluation_scope,
        "structures": structures,
        "nextOffset": next_offset,
    }
    if request.get("resolve") or "presence" in request:
        window["attachment"] = resolve_attachment(msm, path, sizes, native, window, request)
    if "presence" in request and window["attachment"]["status"] == "attached":
        window["presence"] = read_presence(native, window, request["presence"])
    if "pageOffset" in request and window["attachment"]["status"] == "attached":
        window["diagram"], original = project_structure(
            msm, path, native, window, request["pageOffset"]
        )
        window["coordinateCheck"] = check_coordinates(msm, path, sizes, native, window, original)
    if "viewer" in request and window["attachment"]["status"] == "attached":
        from ._private.system_viewer import prepare_viewer

        window["viewer"] = prepare_viewer(msm, path, sizes, window)
    if ("targets" in request or "target" in request) and window["attachment"][
        "status"
    ] == "attached":
        from ._private.system_molecules import inspect_targets

        inspect_targets(msm, path, window, request.get("target"))
    return window


@signal(tags=["molsyssketcher", "molsysmt", "inventory"], capture_policy=METADATA_ONLY)
@arg_digest(
    config="devtools.molsysmt_adapter._argdigest",
    capture_policy=METADATA_ONLY,
    map={
        "payload": {"kind": "molsyssketcher_molsysmt", "rules": ["h5msm_file"]},
        "request": {"kind": "molsyssketcher_molsysmt", "rules": ["structure_window"]},
    },
)
def inspect_h5msm(payload, request):
    """List named axes for {} or read a window for an exact catalogue reference.

    Inputs are trusted local file bytes and a request containing analysis, offset
    and limit. All structure indices belong to the selected analysis. Its source
    indices do not imply a map to another layer, chemical state or 3D model.
    Set resolve=True to request a prepared-system attachment. An optional
    preparation reference must match every requested frame.
    A pageOffset asks for a bounded, verified diagram of one resolved structure.
    Set targets=True to list topology members for one resolved structure.
    Pass target={kind, index} with its exact preparation to request a drawing.
    Pass viewer=True with its preparation to request a MolSysViewer model.
    Alternatively pass just analysis and presence={indices, weights} for an
    owner summary. Weights are null or indexed by the entire local axis.
    """
    generation = sha256(payload).hexdigest()
    if request and (
        generation != request["analysis"]["generation"]
        or ("preparation" in request and generation != request["preparation"]["generation"])
    ):
        raise CorrespondenceError()
    check_dependency(
        "molsysmt",
        caller="molsyssketcher.molsysmt.inspect_h5msm",
        conda_name="molsysmt",
        conda_channel="uibcdf",
        exception_class=MissingProviderError,
    )
    quantity_provider("molsyssketcher.molsysmt.inspect_h5msm", ReaderError)
    import molsysmt as msm
    import numpy as np

    reader = msm.h5msm
    if not callable(getattr(reader, "read_axis_sizes", None)):
        raise UnsupportedProfileError(reason="MolSysMT H5MSM axis metadata reader")
    try:
        # Read the same immutable bytes for discovery and selection, even if
        # the original file is replaced during an inspection.
        with TemporaryDirectory(prefix="sketcher-inventory-") as directory:
            path = Path(directory) / "source.h5msm"
            path.write_bytes(payload)
            sizes = reader.read_axis_sizes(path)
            result = _catalogue(reader, path, generation, sizes)
            if request:
                result["window"] = _window(msm, path, result["analyses"], request, sizes)
        result["reader"] = {"name": "MolSysMT", "version": msm.__version__}
        result = _json(result, np)
        if len(json.dumps(result, allow_nan=False)) > 1_000_000:
            raise UnsupportedProfileError(reason="serialized inventory extent")
        return result
    except AdapterError:
        raise
    except Exception as error:
        raise ProviderError() from error


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--analysis", help="Exact analysis name from the inventory")
    parser.add_argument("--sha256", help="File generation from the same inventory")
    parser.add_argument("--offset", type=int)
    parser.add_argument("--limit", type=int)
    parser.add_argument(
        "--resolve",
        action="store_true",
        help="Resolve prepared layer and state links for the selected analysis",
    )
    args = parser.parse_args()
    request = {}
    if args.resolve or any(
        v is not None for v in (args.analysis, args.sha256, args.offset, args.limit)
    ):
        if not args.analysis or not args.sha256:
            parser.error("Provide --analysis and --sha256 together.")
        request = {
            "analysis": {"owner": "MolSysMT", "id": args.analysis, "generation": args.sha256},
            "offset": 0 if args.offset is None else args.offset,
            "limit": STRUCTURE_WINDOW_LIMIT if args.limit is None else args.limit,
            "resolve": args.resolve,
        }
    try:
        with args.file.open("rb") as stream:
            result = inspect_h5msm(stream.read(H5MSM_FILE_LIMIT + 1), request)
    except (AdapterError, OSError) as error:
        parser.exit(1, f"Inventory refused. {error}\n")
    print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
