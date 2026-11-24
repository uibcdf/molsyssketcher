# Retained BTS molecular example

`bts-source.json` preserves the exact 511-byte PDB CCD/RCSB JSON record retained
by Sabueso in `temp_data/pdb_ccd/BTS.json`. SHA256:
`12ec33e38ebf5a0fbfaf0d960610807228a279b7d3bca531cd035fe4afb3a5c8`.
Credit RCSB PDB and the wwPDB Chemical Component Dictionary. Sabueso's reviewed
public fixture notice records source data as CC0-1.0; this is source-data credit,
not a licence claim for other records or libraries. The original acquisition time
and native record revision are absent from these bytes and remain unknown.
No network acquisition was made for this example.

`bts-request.json` selects `/rcsb_chem_comp_descriptor/SMILES_stereo` verbatim.
Its source generation is an explicit SHA256 integrity token for these supplied
bytes, not a native revision or an authentication assertion. The molecule is the
source-declared CCD component BTS. No physical structure or CCD atom-name mapping
is supplied. Atom/bond IDs refer to the provider-interpreted retained SMILES;
origin properties carry the complete semantic/display preparation mapping.

`bts-prepared.json` is the frozen output of the existing RDKit source-development
adapter for that request (RDKit 2026.09.2): 17 atoms, 18 bonds, original declaration,
provider/options and native reference outputs. Generated positions are schematic.
Regenerate to a new caller-owned file with:

```bash
python -m devtools.rdkit_adapter examples/data/bts-request.json /tmp/new-bts-prepared.json
```

This is a provider example over a retained public declaration. It is not a saved
Sabueso Card or Deck, a 3D mapping, biological activity or consumer product
integration. Sabueso supplies its own immutable Card revision/reading occurrence
as optional opaque consumer context when staging the example.
