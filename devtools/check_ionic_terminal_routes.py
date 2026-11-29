"""Compare painted role paths in two exports of the exact 1BRS ionic reference."""

import argparse
import json
from math import dist
from pathlib import Path
from xml.etree import ElementTree

SVG = "{http://www.w3.org/2000/svg}"


def _points(text):
    return [tuple(map(float, pair.split(","))) for pair in text.split()]


def _segments(group, dx, dy):
    return [
        tuple(
            (float(line.attrib[f"x{end}"]) + dx, float(line.attrib[f"y{end}"]) + dy)
            for end in (1, 2)
        )
        for line in group.findall(f"{SVG}line")
    ]


def _contact(a, b, c, d):
    """Use line parameters for exact intersections and projection for clearance."""
    ax, ay = b[0] - a[0], b[1] - a[1]
    bx, by = d[0] - c[0], d[1] - c[1]
    dx, dy = c[0] - a[0], c[1] - a[1]
    denominator = ax * by - ay * bx
    if abs(denominator) > 1e-12:
        t = (dx * by - dy * bx) / denominator
        u = (dx * ay - dy * ax) / denominator
        if 0 < t < 1 and 0 < u < 1:
            return 0.0

    def nearest(point, start, end):
        delta = tuple(y - x for x, y in zip(start, end, strict=True))
        norm = sum(x * x for x in delta)
        if norm == 0:
            return dist(point, start)
        t = sum((p - x) * v for p, x, v in zip(point, start, delta, strict=True)) / norm
        t = min(1.0, max(0.0, t))
        return dist(point, tuple(x + v * t for x, v in zip(start, delta, strict=True)))

    return min(nearest(a, c, d), nearest(b, c, d), nearest(c, a, b), nearest(d, a, b))


def _receive(path):
    entry = json.loads(path.read_text())["pages"]["1brs-ionic"]
    svg = ElementTree.fromstring(entry["svg"])
    figures = svg.findall('.//*[@data-layer="molecular-fragments"]/*')
    frames = svg.findall('.//*[@data-layer="parent-frames"]/*')
    paths = svg.findall('.//*[@data-layer="native-connections"]/*')
    results = {}
    for role, path, frame, figure in zip(
        ("positive", "negative"), paths, frames, figures, strict=True
    ):
        assert path.attrib["data-role"] == role
        x, y = map(float, figure.attrib["viewBox"].split()[:2])
        dx, dy = float(figure.attrib["x"]) - x, float(figure.attrib["y"]) - y
        marks = {
            group.attrib[key]: _segments(group, dx, dy)
            for key in ("data-bond-id", "data-source-bond-index")
            for group in figure.findall(f".//*[@{key}]")
        }
        route = _points(path.attrib["points"])
        rect = frame[0].attrib
        bottom = float(rect["y"]) + float(rect["height"])
        left, right = float(rect["x"]), float(rect["x"]) + float(rect["width"])
        (index,) = (i for i, (x, y) in enumerate(route) if y == bottom and left < x < right)
        terminal = route[index:]
        length = sum(dist(a, b) for a, b in zip(terminal, terminal[1:]))
        a, b = terminal[-2:]
        amount = (dist(a, b) - 7) / dist(a, b)
        trimmed = [*terminal[:-1], tuple(x + (y - x) * amount for x, y in zip(a, b, strict=True))]
        clearances = {
            mark: min(
                _contact(a, b, c, d) for a, b in zip(trimmed, trimmed[1:]) for c, d in segments
            )
            for mark, segments in marks.items()
        }
        results[role] = {
            "prefix": route[: index + 1],
            "anchor": route[-1],
            "atomCount": path.attrib["data-constituents"],
            "marks": marks,
            "contacts": {mark: gap for mark, gap in clearances.items() if gap < 3},
            "length": length,
        }
    return entry["snapshot"], results


def compare(before, after):
    original, reference = _receive(before)
    candidate, replacement = _receive(after)
    assert original == candidate
    result = {}
    for role, expected in (("positive", "bond:7"), ("negative", "bond:16")):
        old, new = reference[role], replacement[role]
        for field in ("prefix", "anchor", "atomCount", "marks"):
            assert old[field] == new[field], field
        assert set(old["contacts"]) == {expected} and not new["contacts"]
        assert new["length"] <= old["length"] * 1.35
        result[role] = {
            "before": old["contacts"],
            "after": new["contacts"],
            "terminalLengthBefore": old["length"],
            "terminalLengthAfter": new["length"],
        }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    opts = parser.parse_args()
    print(json.dumps(compare(opts.before, opts.after), indent=2))


if __name__ == "__main__":
    main()
