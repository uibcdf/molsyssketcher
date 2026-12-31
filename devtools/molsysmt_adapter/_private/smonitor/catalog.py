"""Metadata-only source-adapter diagnostics; no native payload interpolation."""

from pathlib import Path

PACKAGE_ROOT = Path(__file__).resolve().parents[2]
META = {"issues_url": "https://github.com/uibcdf/molsyssketcher/issues/7"}
CATALOG = {
    name: {
        "code": f"MSS-MSM-{name.upper()}",
        "source": "molsyssketcher.molsysmt",
        "category": category,
        "level": "ERROR",
    }
    for name, category in {
        "argument": "argument",
        "missing": "dependency",
        "unsupported": "capability",
        "correspondence": "identity",
        "draft": "argument",
        "draft-topology": "identity",
        "quantity": "unit",
        "reader": "dependency",
        "negative-length": "measurement",
        "charge-sign": "measurement",
        "angle-unit": "unit",
        "angle-range": "measurement",
        "criteria": "measurement",
        "ionic-distance": "measurement",
        "hydrogen-distance": "measurement",
        "hydrogen-angle": "measurement",
        "geometry": "measurement",
        "geometry-unavailable": "capability",
        "execution": "provider",
    }.items()
}
CODES = {
    "MSS-MSM-ARGUMENT": {
        "message": "Invalid native-page request: {reason}.",
        "hint": "Use the finite documented frame/page and correspondence profile.",
    },
    "MSS-MSM-MISSING": {
        "message": "The requested MolSysMT provider is unavailable.",
        "hint": "Provision the explicitly selected source/provider route.",
    },
    "MSS-MSM-UNSUPPORTED": {
        "message": "Unsupported native-page profile: {reason}.",
        "hint": "Retain the native result and select a received method/schema.",
    },
    "MSS-MSM-CORRESPONDENCE": {
        "message": "The declared native correspondence does not match the page.",
        "hint": "Supply exact parent/analysis generations and explicit atom/frame links.",
    },
    "MSS-MSM-DRAFT": {
        "message": "Invalid validated draft: {reason}.",
        "hint": "Export the current draft after an accepted RDKit validation.",
    },
    "MSS-MSM-DRAFT-TOPOLOGY": {
        "message": "The MolSysMT topology differs from the validated draft.",
        "hint": "Check the native atom and bond labels, topology and zero-structure scope.",
    },
    "MSS-MSM-READER": {
        "message": "A compatible measurement reader is required.",
        "hint": "Check PyUnitWizard 0.29.8 or later and the requested MolSysMT interaction checks.",
    },
    "MSS-MSM-QUANTITY": {
        "message": "Native physical columns failed the declared unit/record handshake.",
        "hint": "Preserve field names, native units and sealed records; no default unit is assumed.",
    },
    "MSS-MSM-NEGATIVE-LENGTH": {
        "message": "A geometric length is negative.",
        "hint": "Check distances, offsets, heights and deviations against the original analysis.",
    },
    "MSS-MSM-CHARGE-SIGN": {
        "message": "A charge conflicts with its participant role.",
        "hint": "Check the positive and negative centers in the prepared chemical state.",
    },
    "MSS-MSM-ANGLE-UNIT": {
        "message": "An angle lacks a supported angular unit.",
        "hint": "Supply radians or degrees in both the native column and the quantity record.",
    },
    "MSS-MSM-ANGLE-RANGE": {
        "message": "An angle is outside the range of its declared method.",
        "hint": "Check the original angle and its unit before reopening.",
    },
    "MSS-MSM-CRITERIA": {
        "message": "The declared limits do not match the native method profile.",
        "hint": "Check the threshold values, units, reference atoms and comparison rules.",
    },
    "MSS-MSM-IONIC-DISTANCE": {
        "message": "An ionic distance exceeds the declared maximum.",
        "hint": "Check the minimum reference-atom distance and the ionic cutoff.",
    },
    "MSS-MSM-HYDROGEN-DISTANCE": {
        "message": "An H–A distance reaches or exceeds the Baker–Hubbard limit.",
        "hint": "Check the hydrogen-to-acceptor distance on each hydrogen bond.",
    },
    "MSS-MSM-HYDROGEN-ANGLE": {
        "message": "A D–H–A angle is at or below the Baker–Hubbard limit.",
        "hint": "Check the angle at the hydrogen on each hydrogen bond.",
    },
    "MSS-MSM-GEOMETRY": {
        "message": "Measurements disagree with the stored structure or participant roles.",
        "hint": "Check the stored coordinates, chemical state and atom mapping for this analysis.",
    },
    "MSS-MSM-GEOMETRY-UNAVAILABLE": {
        "message": "The stored structure could not be checked for this observation page.",
        "hint": "Check the coordinate layer, its size and the links to the chemical state.",
    },
    "MSS-MSM-EXECUTION": {
        "message": "The native page operation failed.",
        "hint": "Inspect the preserved provider cause; no fallback calculation was selected.",
    },
}
for value in CODES.values():
    value["metadata_message"] = (
        value["message"].split(":")[0].replace("{reason}", "the admitted scope")
    )
SIGNALS = {}
