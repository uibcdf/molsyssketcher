"""The input request pipeline; no scientific interpretation is implemented here."""

from copy import deepcopy

from argdigest import register_pipeline

from .smonitor import ArgumentError

MAX_SMILES_LENGTH = 4096
MAX_BLOCK_LENGTH = 131072
MAX_ATOMS = 256
MAX_DRAFT_ATOMS = 32
MAX_DRAFT_BONDS = 64
DRAFT_ELEMENTS = ("C", "N", "O")
DRAFT_HALOGENS = ("F", "Cl", "Br", "I")


def _unicode_text(value):
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True


def _identifier(value):
    return (
        isinstance(value, str)
        and bool(value.strip())
        and len(value) <= 256
        and _unicode_text(value)
    )


def _reference(value):
    return (
        type(value) is dict
        and set(value) == {"owner", "id", "generation"}
        and all(_identifier(item) for item in value.values())
    )


@register_pipeline(kind="molsyssketcher_rdkit", name="request")
def validate_request(value, ctx):
    if type(value) is not dict or set(value) != {"smiles", "documentId", "source", "context"}:
        raise ArgumentError(reason="expected smiles, documentId, source and context")
    smiles = value["smiles"]
    if (
        not isinstance(smiles, str)
        or not 0 < len(smiles) <= MAX_SMILES_LENGTH
        or len(smiles.split()) != 1
        or not _unicode_text(smiles)
    ):
        raise ArgumentError(reason="expected one nonempty SMILES token within the size limit")
    _validate_scope(value["documentId"], value["source"], value["context"])
    return deepcopy(value)


@register_pipeline(kind="molsyssketcher_rdkit", name="source_request")
def validate_source_request(value, ctx):
    if (
        type(value) is not dict
        or set(value) != {"schemaVersion", "kind", "documentId", "original", "context"}
        or type(value["schemaVersion"]) is not int
        or value["schemaVersion"] != 1
        or value["kind"] != "molecular-preparation-request"
    ):
        raise ArgumentError(reason="expected a versioned molecular source request")
    original = value["original"]
    if type(original) is not dict or set(original) != {"format", "data", "source"}:
        raise ArgumentError(reason="expected the original format, text and source reference")
    format_name, data = original["format"], original["data"]
    if format_name not in ("smiles", "mol", "sdf"):
        raise ArgumentError(reason="the declared format is not SMILES, MOL or SDF")
    limit = MAX_SMILES_LENGTH if format_name == "smiles" else MAX_BLOCK_LENGTH
    if not isinstance(data, str) or not data.strip() or len(data) > limit or "\x00" in data:
        raise ArgumentError(reason="expected nonempty text within the declared format's limit")
    try:
        units = len(data.encode("utf-16-le")) // 2
    except UnicodeEncodeError as error:
        raise ArgumentError(reason="expected Unicode source text") from error
    if units > limit:
        raise ArgumentError(reason="expected nonempty text within the declared format's limit")
    if format_name == "smiles" and len(data.split()) != 1:
        raise ArgumentError(reason="expected one nonempty SMILES token within the size limit")
    _validate_scope(value["documentId"], original["source"], value["context"])
    return deepcopy(value)


@register_pipeline(kind="molsyssketcher_rdkit", name="draft_request")
def validate_draft_request(value, ctx):
    if (
        type(value) is not dict
        or set(value) != {"schemaVersion", "kind", "revision", "source", "graph"}
        or type(value["schemaVersion"]) is not int
        or value["schemaVersion"] not in (1, 2)
        or value["kind"] != "molecular-draft-request"
        or not _identifier(value["revision"])
        or len(value["revision"]) > 64
    ):
        raise ArgumentError(reason="expected a versioned molecular draft request")
    validate_source_request(value["source"], ctx)
    graph = value["graph"]
    if graph is None:
        return deepcopy(value)
    if (
        type(graph) is not dict
        or set(graph) != {"atoms", "bonds"}
        or not isinstance(graph["atoms"], list)
        or not isinstance(graph["bonds"], list)
        or len(graph["atoms"]) > MAX_DRAFT_ATOMS
        or len(graph["bonds"]) > MAX_DRAFT_BONDS
    ):
        raise ArgumentError(reason="expected a bounded draft atom and bond graph")
    elements = DRAFT_ELEMENTS if value["schemaVersion"] == 1 else DRAFT_ELEMENTS + DRAFT_HALOGENS
    atoms = set()
    for atom in graph["atoms"]:
        if (
            type(atom) is not dict
            or set(atom) != {"id", "element", "isotope", "formalCharge"}
            or not _identifier(atom["id"])
            or atom["id"] in atoms
            or atom["element"] not in elements
            or atom["isotope"] is not None
            or type(atom["formalCharge"]) is not int
            or atom["formalCharge"] != 0
        ):
            raise ArgumentError(reason="expected uniquely identified neutral draft atoms")
        atoms.add(atom["id"])
    bonds = set()
    endpoints = set()
    for bond in graph["bonds"]:
        if (
            type(bond) is not dict
            or set(bond) != {"id", "atoms", "order"}
            or not _identifier(bond["id"])
            or bond["id"] in bonds
            or type(bond["atoms"]) is not list
            or len(bond["atoms"]) != 2
            or not all(_identifier(atom) and atom in atoms for atom in bond["atoms"])
            or bond["atoms"][0] == bond["atoms"][1]
            or type(bond["order"]) is not int
            or bond["order"] not in (1, 2, 3)
        ):
            raise ArgumentError(
                reason="expected uniquely identified draft bonds with exact endpoints"
            )
        pair = frozenset(bond["atoms"])
        if pair in endpoints:
            raise ArgumentError(reason="draft bond endpoints must be unique")
        bonds.add(bond["id"])
        endpoints.add(pair)
    return deepcopy(value)


def _validate_scope(document_id, source, context):
    if not _identifier(document_id) or not _reference(source):
        raise ArgumentError(reason="invalid document or original-source reference")
    if (
        type(context) is not dict
        or set(context) != {"molecule", "chemicalState", "structure", "preparation"}
        or not _reference(context["molecule"])
        or not _reference(context["preparation"])
        or not _identifier(context["chemicalState"])
        or not _identifier(context["structure"])
    ):
        raise ArgumentError(reason="invalid molecular state/structure/preparation context")
