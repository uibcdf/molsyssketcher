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
PROFILE_FIELDS = (
    "captureEvidence",
    "interactionProfile",
    "interactionLayout",
    "layoutLifetime",
    "pointerSceneLifetime",
    "denseProfile",
    "samplingIntervalUs",
)


def statistics(values):
    ordered = sorted(values)
    return {
        "median": round(median(ordered), 4),
        "p95": round(ordered[ceil(0.95 * len(ordered)) - 1], 4),
        "min": round(ordered[0], 4),
        "max": round(ordered[-1], 4),
    }


def receive(directory):
    receipt = json.loads((directory / "receipt.json").read_bytes())
    raw = (directory / "frame-latency.json").read_bytes()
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
    return identity, measurement, sha256(raw).hexdigest()


def summarize(directories, spike_ms):
    identity = None
    groups = {}
    digests = set()
    for directory in directories:
        current, measurement, digest = receive(directory)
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
                if (
                    measurement.get("captureEvidence") == "changed-drawing-and-pointer-neighborhood@1"
                    and cell["operation"] in {"hover", "pointer-select"}
                ):
                    pointer = sample.get("pointerPixels", {})
                    before, after = pointer.get("before"), pointer.get("after")
                    if (
                        not isinstance(before, str) or not isinstance(after, str)
                        or len(before) != 64 or len(after) != 64 or before == after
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
                    timing_samples.append([timing[field] for field in TIMING_FIELDS])
                    event_timing = timing.get("eventTiming")
                    if event_timing is not None:
                        event_timings.append(event_timing)
            frames = [frame for frame, _ in samples]
            group["sessions"].append(
                {
                    "name": directory.name,
                    "frameReceiptSha256": digest,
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

    workloads = []
    for (scenario, operation), group in sorted(groups.items()):
        samples = [row for session in group["sessions"] for row in session["samplesMs"]]
        frame, commit = zip(*samples, strict=True)
        after_commit = [visual - dom for visual, dom in samples]
        timing_samples = [
            row for session in group["sessions"] for row in session.get("timingSamplesMs", [])
        ]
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
                "inputToFrameMs": statistics(frame),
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
        "workloads": workloads,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directories", nargs="+", type=Path)
    parser.add_argument("--spike-ms", type=float, default=100)
    args = parser.parse_args()
    directories = [path.resolve(strict=True) for path in args.directories]
    if len(directories) != len(set(directories)):
        parser.error("supply each session once")
    if not isfinite(args.spike_ms) or args.spike_ms <= 0:
        parser.error("supply a positive finite spike threshold")
    try:
        result = summarize(directories, args.spike_ms)
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
