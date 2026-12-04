"""Compare the complete and prepared connected Qt Card/Deck lifetime runs."""

import argparse
import json
import re
from hashlib import sha256
from math import isfinite
from pathlib import Path

from summarize import nearest_rank_p95, statistics

MODES = ("complete", "prepared")
WALL_TIMINGS = ("openToReadyMs", "sourceBackMs", "closeMs")
DOM_COUNTERS = ("documents", "nodes", "jsEventListeners")
UNIT_EVENTS = ("taskLimitEvents", "memoryHighEvents", "outOfMemoryEvents", "outOfMemoryKills")
DOM_ENDPOINT = "Trusted click to primary reading view reference commit"


def read_json(path):
    raw = path.read_bytes()
    return json.loads(raw), sha256(raw).hexdigest()


def duration(value):
    if type(value) not in (int, float) or not isfinite(value) or value < 0:
        raise ValueError("Expected a finite nonnegative duration in milliseconds")
    return value


def counter(value):
    if type(value) is not int or value < 0:
        raise ValueError("Expected a nonnegative integer counter")
    return value


def navigation_durations(samples, endpoint):
    traces = [sample.get("sourceNavigation") for sample in samples]
    if endpoint is None and all(trace is None for trace in traces):
        return {}
    if endpoint != DOM_ENDPOINT:
        raise ValueError("Unexpected Source/Back DOM endpoint")
    visits, returns, references = [], [], set()
    for trace in traces:
        if not isinstance(trace, list) or len(trace) != 2:
            raise ValueError("Expected both Source/Back DOM commits in every cycle")
        visit, back = trace
        card, source = visit["from"], visit["to"]
        if (
            visit["button"] != "Open retained 1BRS reference"
            or back["button"] != "Back"
            or not all(isinstance(ref, str) and ref for ref in (card, source))
            or source == card
            or (back["from"], back["to"]) != (source, card)
        ):
            raise ValueError("Source/Back DOM commits do not restore the exact Card")
        references.add((card, source))
        visits.append(duration(visit["clickToCommitMs"]))
        returns.append(duration(back["clickToCommitMs"]))
    if len(references) != 1:
        raise ValueError("Source/Back DOM commits changed the measured view references")
    return {
        "openSourceClickToCommitMs": visits,
        "backClickToCommitMs": returns,
        "sourceBackCommitsMs": [visit + back for visit, back in zip(visits, returns, strict=True)],
    }


def checkpoints(samples, cycles):
    numbers = [counter(sample["completedCycles"]) for sample in samples]
    if not numbers or numbers != sorted(set(numbers)) or numbers[0] != 0 or numbers[-1] != cycles:
        raise ValueError("Expected ordered lifetime checkpoints from baseline to the final cycle")
    dom = [
        {field: counter(sample["afterCollection"][field]) for field in DOM_COUNTERS}
        for sample in samples
    ]
    anonymous = [counter(sample["unitAfterCollection"]["anonymousBytes"]) for sample in samples]
    unit = [
        sample[field]
        for sample in samples
        for field in ("unitBeforeCollection", "unitAfterCollection")
    ]
    result = {
        "samples": [
            {"completedCycles": cycle, "postCollectionDom": counters, "anonymousBytes": memory}
            for cycle, counters, memory in zip(numbers, dom, anonymous, strict=True)
        ],
        "postCollectionDomRestored": all(counters == dom[0] for counters in dom),
        "anonymousChangeBytes": anonymous[-1] - anonymous[0],
        "peakMemoryBytes": max(counter(point["peakMemoryBytes"]) for point in unit),
        "peakTasks": max(counter(point["peakTasks"]) for point in unit),
        "unitEvents": {
            field: max(counter(point[field]) for point in unit if field in point)
            for field in UNIT_EVENTS
            if any(field in point for point in unit)
        },
    }
    if cycles - 12 in numbers:
        result["anonymousChangeLast12CyclesBytes"] = (
            anonymous[-1] - anonymous[numbers.index(cycles - 12)]
        )
    return result


def receive(directory, mode, require_bound):
    host, host_digest = read_json(directory / "receipt.json")
    raw, raw_digest = read_json(directory / "installed-linked-memory.json")
    bound = host.get("linkedLifetimeSha256")
    if bound is not None and bound != raw_digest:
        raise ValueError(f"{mode} timing file digest differs from its host receipt")
    if require_bound and bound is None:
        raise ValueError(f"{mode} host receipt does not identify its timing file")
    dock = mode == "prepared"
    if (
        host.get("format") != "sabueso.deck_explorer_journey@1"
        or host.get("state") != "passed"
        or host.get("displayProfile") != "existing-wayland-desktop"
        or host["errors"] != []
        or not all(check is True for check in host["checks"].values())
        or host["checks"].get("actual_native_capture") is not True
        or host["checks"].get("linked_preview_retires_after_each_source_return") is not True
        or (
            dock and host["checks"].get("independent_model_survives_every_linked_close") is not True
        )
    ):
        raise ValueError(f"{mode} requires a passing connected Qt Card/Deck receipt")
    if (
        raw["schemaVersion"] != 1
        or raw["mode"] != mode
        or raw.get("closeMode", "normal") != "normal"
        or raw["networkRecording"] is not False
        or raw["independentModel"] is not dock
    ):
        raise ValueError(f"Unexpected {mode} lifetime measurement profile")
    cycles = counter(raw["measuredCycles"])
    samples = raw["timingsMs"]
    if cycles == 0 or len(samples) != cycles:
        raise ValueError(f"Incomplete {mode} lifetime timing samples")
    timings = {field: [duration(sample[field]) for sample in samples] for field in WALL_TIMINGS}
    endpoint = raw.get("sourceNavigationEndpoint")
    timings.update(navigation_durations(samples, endpoint))
    deck = host["input_sha256"]
    if not re.fullmatch(r"[0-9a-f]{64}", deck):
        raise ValueError(f"{mode} host receipt does not identify its exact Deck")
    identity = {
        "deckSha256": deck,
        "displayProfile": host["displayProfile"],
        "warmupCycles": counter(raw["warmupCycles"]),
        "measuredCycles": cycles,
        "unitLimits": raw["unitLimits"],
        **(
            {"linkedBindingSha256": host["linkedBindingSha256"]}
            if "linkedBindingSha256" in host
            else {}
        ),
        **({"sourceNavigationEndpoint": endpoint} if endpoint else {}),
    }
    summary = {
        "hostReceiptSha256": host_digest,
        "timingSha256": raw_digest,
        "timingReceiptBound": bound is not None,
        "independentDock": dock,
        "timingsMs": {field: statistics(values) for field, values in timings.items()},
        "resources": checkpoints(raw["samples"], cycles),
    }
    return identity, summary, timings


def compare_proposal(path, identity, summary, timings):
    proposal, digest = read_json(path)
    if (
        proposal.get("schemaVersion") != 1
        or proposal.get("status") != "diagnostic-proposal-before-repeat"
        or proposal["warmupCycles"] != identity["warmupCycles"]
        or proposal["measuredCycles"] != identity["measuredCycles"]
        or proposal["independentDock"] is not summary["independentDock"]
        or proposal["networkRecording"] is not False
        or set(proposal["metrics"]) != set(WALL_TIMINGS)
    ):
        raise ValueError(f"Proposal does not match the lifetime measurement design in {path}")
    metrics = {}
    for field in WALL_TIMINGS:
        measured = nearest_rank_p95(sorted(timings[field]))
        limit = duration(proposal["metrics"][field]["proposedP95Ms"])
        if limit == 0:
            raise ValueError("Expected a positive diagnostic timing proposal")
        metrics[field] = {
            "measuredP95Ms": measured,
            "proposedP95Ms": limit,
            "withinProposal": measured <= limit,
        }
    return {"proposalSha256": digest, "metrics": metrics}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("complete", type=Path)
    parser.add_argument("prepared", type=Path)
    parser.add_argument("--proposals", nargs=2, type=Path, metavar=("COMPLETE", "PREPARED"))
    parser.add_argument("--require-bound-receipts", action="store_true")
    args = parser.parse_args()
    try:
        completed = {}
        shared_identity = None
        for index, mode in enumerate(MODES):
            identity, summary, timings = receive(
                getattr(args, mode), mode, args.require_bound_receipts
            )
            if shared_identity is not None and identity != shared_identity:
                raise ValueError(
                    "Complete and prepared runs use different Deck or measurement profiles"
                )
            shared_identity = identity
            if args.proposals:
                summary["timingProposal"] = compare_proposal(
                    args.proposals[index], identity, summary, timings
                )
            completed[mode] = summary
    except (
        OSError,
        KeyError,
        ValueError,
        TypeError,
        IndexError,
        AttributeError,
        OverflowError,
    ) as error:
        parser.error(str(error))
    print(
        json.dumps(
            {"schemaVersion": 1, "profile": shared_identity, "runs": completed},
            indent=2,
            allow_nan=False,
        )
    )
    return int(
        any(
            not metric["withinProposal"]
            for summary in completed.values()
            for metric in summary.get("timingProposal", {}).get("metrics", {}).values()
        )
    )


if __name__ == "__main__":
    raise SystemExit(main())
