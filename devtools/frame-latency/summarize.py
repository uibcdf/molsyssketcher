"""Summarize captured-frame timing sessions from one host and staged site."""

import argparse
import json
from collections import Counter
from hashlib import sha256
from math import ceil, isfinite
from pathlib import Path
from statistics import median

FIELDS = ("inputToFrameMs", "inputToCommitMs")
TIMING_FIELDS = ("commitToAnimationCallbackMs", "frameTimestampToListenerMs", "listenerToDecodedMs")
EVENT_TIMING_FIELDS = ("inputToNextPaintMs", "inputDelayMs", "processingMs")
BUDGET_ENDPOINTS = {
    "frame-timestamp": "inputToFrameMs",
    "frame-receipt": "inputToFrameReceiptMs",
    "decoded-frame": "inputToDecodedFrameMs",
}
PROFILE_FIELDS = (
    "captureEvidence",
    "interactionProfile",
    "interactionLayout",
    "layoutLifetime",
    "pointerSceneLifetime",
    "denseProfile",
    "samplingIntervalUs",
)
LAYOUT_ORDER = ("rail", "column", "column", "rail")


def nearest_rank_p95(ordered):
    return ordered[ceil(0.95 * len(ordered)) - 1]


def statistics(values):
    ordered = sorted(values)
    return {
        "median": round(median(ordered), 4),
        "p95": round(nearest_rank_p95(ordered), 4),
        "min": round(ordered[0], 4),
        "max": round(ordered[-1], 4),
    }


def receive(directory, *, require_bound_receipts=False):
    receipt = json.loads((directory / "receipt.json").read_bytes())
    raw = (directory / "frame-latency.json").read_bytes()
    digest = sha256(raw).hexdigest()
    bound = "frameLatencySha256" in receipt
    if bound and receipt["frameLatencySha256"] != digest:
        raise ValueError(f"Timing file digest differs from the host receipt in {directory}")
    if require_bound_receipts and not bound:
        raise ValueError(f"The host receipt does not identify its timing file in {directory}")
    measurement = json.loads(raw)
    if (
        receipt.get("state", "passed") != "passed"
        or receipt["errors"]
        or not all(receipt["checks"].values())
        or not receipt["checks"].get("trusted_input_and_changed_svg_pixels")
        or measurement["schemaVersion"] != 1
    ):
        raise ValueError(f"Incomplete or failed receiver in {directory}")
    identity = {
        field: receipt[field]
        for field in (
            "browser",
            "manifestSha256",
            "hostHead",
            "hostModuleSha256",
            "displayProfile",
            "desktopContext",
            "chromiumCompositing",
        )
        if field in receipt
    }
    identity["measurementProfile"] = {
        field: measurement[field] for field in PROFILE_FIELDS if field in measurement
    }
    if measurement.get("timingBreakdown"):
        identity["timingBreakdown"] = True
    if "resources" in measurement:
        identity["frameResourceLimits"] = measurement["resources"]["limits"]
    return identity, measurement, digest, bound


def summarize(directories, spike_ms, *, p95_budget=None, require_bound_receipts=False):
    identity = None
    budget_design = None
    groups = {}
    digests = set()
    for directory in directories:
        current, measurement, digest, bound = receive(
            directory, require_bound_receipts=require_bound_receipts
        )
        if identity is not None and current != identity:
            mismatches = ", ".join(
                field
                for field in sorted(identity.keys() | current.keys())
                if identity.get(field) != current.get(field)
            )
            raise ValueError(f"Incompatible timing sessions in {directory}: {mismatches}")
        identity = current
        if digest in digests:
            raise ValueError(f"Duplicate timing receipt in {directory}")
        digests.add(digest)
        if p95_budget is not None:
            design = (
                measurement["warmups"],
                measurement["measured"],
                tuple((cell["scenario"], cell["operation"]) for cell in measurement["workloads"]),
            )
            if budget_design is not None and design != budget_design:
                raise ValueError(
                    f"Different workload order or sample counts in budget session {directory}"
                )
            budget_design = design
        seen = set()
        for cell in measurement["workloads"]:
            key = (cell["scenario"], cell["operation"])
            if (
                key in seen
                or not cell["samples"]
                or len(cell["samples"]) != measurement["measured"]
            ):
                raise ValueError(f"Unexpected samples for {key} in {directory}")
            seen.add(key)
            group = groups.setdefault(
                key,
                {
                    "viewport": cell["viewport"],
                    "target": cell["samples"][0].get("target"),
                    "sessions": [],
                },
            )
            if group["viewport"] != cell["viewport"]:
                raise ValueError(f"Viewport changed for {key} in {directory}")
            samples = []
            timing_samples = []
            event_timings = []
            for sample in cell["samples"]:
                if sample.get("target") != group["target"]:
                    raise ValueError(f"Target changed for {key} in {directory}")
                frame, commit = (sample[field] for field in FIELDS)
                hashes = list(zip(sample["baselinePixels"], sample["updatedPixels"], strict=True))
                if (
                    not all(isfinite(value) and value >= 0 for value in (frame, commit))
                    or len(hashes) != (2 if cell["scenario"] == "combined" else 1)
                    or any(
                        len(before) != 64 or len(after) != 64 or before == after
                        for before, after in hashes
                    )
                ):
                    raise ValueError(
                        f"Invalid timing or pixel observation for {key} in {directory}"
                    )
                if measurement.get(
                    "captureEvidence"
                ) == "changed-drawing-and-pointer-neighborhood@1" and cell["operation"] in {
                    "hover",
                    "pointer-select",
                }:
                    pointer = sample.get("pointerPixels", {})
                    before, after = pointer.get("before"), pointer.get("after")
                    if (
                        not isinstance(before, str)
                        or not isinstance(after, str)
                        or len(before) != 64
                        or len(after) != 64
                        or before == after
                    ):
                        raise ValueError(f"Missing changed pointer pixels for {key} in {directory}")
                samples.append([frame, commit])
                if current.get("timingBreakdown"):
                    timing = sample.get("timingBreakdown", {})
                    if any(
                        field not in timing or not isfinite(timing[field])
                        for field in TIMING_FIELDS
                    ):
                        raise ValueError(f"Incomplete diagnostic timing for {key} in {directory}")
                    parts = [timing[field] for field in TIMING_FIELDS]
                    animation, delivery, decode = parts
                    receipt_time = frame + delivery
                    if any(
                        not isfinite(value) or value < 0
                        for value in (animation, receipt_time, decode, receipt_time + decode)
                    ):
                        raise ValueError(
                            f"Invalid capture delivery timing for {key} in {directory}"
                        )
                    timing_samples.append(parts)
                    event_timing = timing.get("eventTiming")
                    if event_timing is not None:
                        event_timings.append(event_timing)
            frames = [frame for frame, _ in samples]
            group["sessions"].append(
                {
                    "name": directory.name,
                    "frameReceiptSha256": digest,
                    "frameReceiptBound": bound,
                    "warmups": measurement["warmups"],
                    "medianFrameMs": round(median(frames), 4),
                    "maxFrameMs": round(max(frames), 4),
                    "overSpikeCount": sum(frame > spike_ms for frame in frames),
                    "samplesMs": samples,
                    **(
                        {"resources": {**measurement["resources"], **cell["resources"]}}
                        if "resources" in measurement
                        else {}
                    ),
                    **({"timingSamplesMs": timing_samples} if timing_samples else {}),
                    **({"eventTimingSamples": event_timings} if event_timings else {}),
                }
            )

    if p95_budget is not None:
        budget_scenario, budget_operation, endpoint, limit = p95_budget
        budget_workload = (budget_scenario, budget_operation)
        if endpoint not in BUDGET_ENDPOINTS:
            raise ValueError("Supply a supported p95 budget endpoint")
        if not isfinite(limit) or limit <= 0:
            raise ValueError("Supply a positive finite p95 budget")
        if budget_workload not in groups:
            raise ValueError(f"No timing samples for budget workload {budget_workload}")
    workloads = []
    budget_result = None
    for (scenario, operation), group in sorted(groups.items()):
        samples = [row for session in group["sessions"] for row in session["samplesMs"]]
        frame, commit = zip(*samples, strict=True)
        after_commit = [visual - dom for visual, dom in samples]
        timing_samples = [
            row for session in group["sessions"] for row in session.get("timingSamplesMs", [])
        ]
        endpoints = {"inputToFrameMs": frame}
        if timing_samples:
            delivery = [
                stamp + parts[1] for stamp, parts in zip(frame, timing_samples, strict=True)
            ]
            endpoints["inputToFrameReceiptMs"] = delivery
            endpoints["inputToDecodedFrameMs"] = [
                elapsed + parts[2] for elapsed, parts in zip(delivery, timing_samples, strict=True)
            ]
        if p95_budget is not None and (scenario, operation) == budget_workload:
            samples_at_endpoint = endpoints.get(BUDGET_ENDPOINTS[endpoint])
            if samples_at_endpoint is None:
                raise ValueError(f"The {endpoint} budget requires timing-breakdown samples")
            received = nearest_rank_p95(sorted(samples_at_endpoint))
            budget_result = {
                "scenario": scenario,
                "operation": operation,
                "endpoint": endpoint,
                "sampleCount": len(samples_at_endpoint),
                "limitMs": limit,
                "observedP95Ms": received,
                "withinLimit": received <= limit,
            }
        event_timings = [
            event
            for session in group["sessions"]
            for event in session.get("eventTimingSamples", [])
        ]
        recorded_events = [event for event in event_timings if event["status"] == "recorded"]
        event_timing_summary = {
            "statusCounts": dict(Counter(event["status"] for event in event_timings)),
            **{
                field: statistics([event[field] for event in recorded_events])
                for field in EVENT_TIMING_FIELDS
                if recorded_events
            },
        }
        workloads.append(
            {
                "scenario": scenario,
                "operation": operation,
                "sampleCount": len(samples),
                **{field: statistics(values) for field, values in endpoints.items()},
                "inputToCommitMs": statistics(commit),
                "commitToCaptureMs": statistics(after_commit),
                "captureTimestampPrecedesCommitCount": sum(value < 0 for value in after_commit),
                "overSpikeCount": sum(value > spike_ms for value in frame),
                "sessionsWithSpikes": sum(
                    session["overSpikeCount"] > 0 for session in group["sessions"]
                ),
                **(
                    {
                        "timingBreakdownMs": {
                            field: statistics(column)
                            for field, column in zip(
                                TIMING_FIELDS, zip(*timing_samples, strict=True), strict=True
                            )
                        }
                    }
                    if timing_samples
                    else {}
                ),
                **({"eventTiming": event_timing_summary} if event_timings else {}),
                **group,
            }
        )
    return {
        "runtime": identity,
        "percentileMethod": "Nearest rank for p95, middle value or average for the median",
        "spikeThresholdMs": spike_ms,
        "sampleFields": list(FIELDS),
        **({"timingSampleFields": list(TIMING_FIELDS)} if identity.get("timingBreakdown") else {}),
        **({"p95Budget": budget_result} if budget_result is not None else {}),
        "workloads": workloads,
    }


def read_layout_site(directory, layout):
    raw_manifest = (directory / "handoff-manifest.json").read_bytes()
    manifest = json.loads(raw_manifest)
    entries = manifest.pop("files")
    files = {entry["path"]: entry["sha256"] for entry in entries}
    if manifest.get("kind") != "frame-latency-example" or len(files) != len(entries):
        raise ValueError(f"Invalid frame-latency manifest in {directory}")
    raw_input = (directory / "inputs.json").read_bytes()
    if sha256(raw_input).hexdigest() != files.pop("inputs.json", None):
        raise ValueError(f"Staged input digest differs from the manifest in {directory}")
    inputs = json.loads(raw_input)
    interaction = inputs["interaction"]
    if interaction.pop("layout", None) != layout or interaction["profile"] != "native-1brs-dense":
        raise ValueError(f"Expected the dense 1BRS {layout} site in {directory}")
    normalized = json.dumps(inputs, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return sha256(raw_manifest).hexdigest(), (manifest, files), normalized


def compare_layouts(
    directories, sites, spike_ms, *, require_bound_receipts=False, require_desktop_context=False
):
    if len(directories) != len(LAYOUT_ORDER) or len(set(directories)) != len(LAYOUT_ORDER):
        raise ValueError("Supply four distinct sessions in rail, column, column, rail order")
    expected = None
    sampling = []
    results = {}
    for layout, site in zip(("rail", "column"), sites, strict=True):
        manifest_digest, assets, inputs = read_layout_site(site, layout)
        current = (assets, inputs)
        if expected is not None and current != expected:
            raise ValueError("Layout sites differ outside the selected presentation")
        expected = current
        selected = [
            directory
            for directory, planned in zip(directories, LAYOUT_ORDER, strict=True)
            if planned == layout
        ]
        summary = summarize(selected, spike_ms, require_bound_receipts=require_bound_receipts)
        runtime = summary["runtime"].copy()
        if require_desktop_context:
            desktop = runtime.get("desktopContext", {})
            endpoints = desktop.get("displayEndpoints", {})
            if (
                runtime.get("displayProfile") != "existing-desktop"
                or not desktop.get("workstation")
                or not (endpoints.get("x11") or endpoints.get("wayland"))
            ):
                raise ValueError(f"The {layout} sessions need a recorded workstation and display")
        profile = runtime.pop("measurementProfile").copy()
        if (
            runtime.pop("manifestSha256", None) != manifest_digest
            or profile.pop("interactionLayout", None) != layout
        ):
            raise ValueError(f"The {layout} sessions must use their exact staged site")
        workloads = summary["workloads"]
        if (
            [(cell["scenario"], cell["operation"]) for cell in workloads]
            != [("interaction", "replace")]
            or profile.get("layoutLifetime") != "fresh-view-per-trial"
            or profile.get("interactionProfile") != "native-1brs-dense"
        ):
            raise ValueError(f"The {layout} sessions need the fresh dense 1BRS replacement")
        cell = workloads[0]
        if layout == "rail":
            rail_context = (runtime, profile, cell["viewport"], cell["target"])
        elif (runtime, profile, cell["viewport"], cell["target"]) != rail_context:
            raise ValueError("Layouts used different host, capture context, viewport or target")
        sampling.extend((s["warmups"], len(s["samplesMs"])) for s in cell["sessions"])
        results[layout] = summary
    if len(set(sampling)) != 1:
        raise ValueError("Layout sessions used different warmup or measured sample counts")
    return {
        "layoutOrder": list(LAYOUT_ORDER),
        "stagedInputsWithoutLayoutSha256": sha256(inputs.encode("utf-8")).hexdigest(),
        "layouts": results,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directories", nargs="+", type=Path)
    parser.add_argument("--spike-ms", type=float, default=100)
    parser.add_argument(
        "--require-bound-receipts",
        action="store_true",
        help="Require every host receipt to identify its exact timing file",
    )
    parser.add_argument(
        "--compare-layouts",
        nargs=2,
        type=Path,
        metavar=("RAIL_SITE", "COLUMN_SITE"),
        help="Compare four dense 1BRS replacements in rail, column, column, rail order",
    )
    parser.add_argument(
        "--require-desktop-context",
        action="store_true",
        help="Require a recorded workstation and display for paired layout comparison",
    )
    parser.add_argument(
        "--p95-budget",
        nargs=4,
        metavar=("SCENARIO", "OPERATION", "ENDPOINT", "MS"),
        help="Assess a workload's p95 for frame-timestamp, frame-receipt or decoded-frame",
    )
    args = parser.parse_args()
    directories = [path.resolve(strict=True) for path in args.directories]
    if len(directories) != len(set(directories)):
        parser.error("supply each session once")
    if not isfinite(args.spike_ms) or args.spike_ms <= 0:
        parser.error("supply a positive finite spike threshold")
    if args.require_desktop_context and not args.compare_layouts:
        parser.error("--require-desktop-context requires --compare-layouts")
    budget = None
    if args.p95_budget:
        if args.compare_layouts:
            parser.error("assess the budget separately from the paired layout comparison")
        scenario, operation, endpoint, raw_limit = args.p95_budget
        try:
            limit = float(raw_limit)
        except ValueError:
            parser.error("supply a positive finite p95 budget")
        budget = (scenario, operation, endpoint, limit)
    try:
        if args.compare_layouts:
            result = compare_layouts(
                directories,
                args.compare_layouts,
                args.spike_ms,
                require_bound_receipts=args.require_bound_receipts,
                require_desktop_context=args.require_desktop_context,
            )
        else:
            result = summarize(
                directories,
                args.spike_ms,
                p95_budget=budget,
                require_bound_receipts=args.require_bound_receipts,
            )
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(result, indent=2, allow_nan=False))
    return int("p95Budget" in result and not result["p95Budget"]["withinLimit"])


if __name__ == "__main__":
    raise SystemExit(main())
