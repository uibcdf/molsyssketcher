# Conda resource package

The maintainer selected Conda as the public distribution route. The current
TypeScript-only payload uses `noarch: generic`, with ESM, declarations,
license, metadata and an integrity manifest below
`$PREFIX/share/molsyssketcher`. Node is a build/test tool; browser consumption
does not require installing Node or an unused Python facade.

The suite accepts the generic-resource artifact profile under MolSysSuite #199.
The versioned producer recipe has been exercised with the private development
archive documented below. Exact public-candidate work remains under component
[Forgejo #1](https://git.uibcdf.org/MolI/molsyssketcher/issues/1).
[Shared generic-resource profile](https://git.uibcdf.org/MolI/MolSysSuite/src/commit/b23caf00d17fa6afb6bd4babfce3d9121be3db90/devguide/generic_resource_conda.md)

`npm run pack:conda:check` tests resource staging, relocation, file digests,
canonical version identity and ESM imports from a staged prefix. The temporary
Rattler-Build archive and Sabueso Card/Deck prototype are earlier separate
controls. [Linked profile](../../devguide/LINKED_VIEW_PROFILE.md)

The Node recipe test verifies the complete resource inventory, both public
entries and the package export metadata before importing the ESM entry.
The local layout check also rejects an omitted entry, a duplicate manifest
member, an unlisted file, a symlink and an export targeting another module.
The suite's prefix inspector confirms the generic inventory controls.
The recipe test and visual example staging share the installed resource
reader. A missing README or an unlisted module now prevents staging. The
historical and current valid prefixes keep byte-identical BTS sites.
Chromium and Sabueso Qt also open both views from the relocated current
development layout using this reader.
[Shared receiving receipt](../../devguide/evidence/conda_shared_inventory_receiving_20261130.json)

The prepared BTS and 1BRS Node consumer also uses this reader before
importing the installed module. The original 59-file private prefix and its
relocated copy return identical receipts. The current 85-file staged prefix
returns the same prepared identities. The local layout check includes seven
refusal cases across the two Node consumers and visual staging, including a
missing README and a changed declaration.
[Prepared inventory receipt](../../devguide/evidence/conda_prepared_inventory_20261130.json)

The current local layout passes after relocation with 85 manifested files.
The historical 59-file private install passes the test from its original
archive. Its entry point predates the workspace API required by the current
recipe. The current check exercised the layout without creating an archive.
[Inventory and compatibility receipt](../../devguide/evidence/conda_recipe_inventory_20261130.json)

### TypeScript declarations in the relocated prefix

Removing `dist/types.d.ts` and its manifest entry let both JavaScript
receivers accept the staged prefix. An independent TypeScript 5.9.3 consumer
could no longer import `PreparedMolecule` through the package name. The shared
reader now requires the public types module and checks each JavaScript module
against its declaration counterpart. The recipe test, prepared receiver and
visual staging reject all three new omission cases, including a removed pair
for the public types module. All ten refusal cases pass across the three
readers.

The layout check compiles a separate TypeScript consumer against the relocated
prefix with NodeNext resolution. It imports the prepared molecule and workspace
snapshot types, exercises the workspace factory's signature and checks that the
original source declaration is typed as immutable. The prepared Node receiver
also accepts the intact historical private prefix and the current staged layout.

The stager now verifies its output before reporting success. With a missing
`workspace.d.ts`, the previous stager emitted an incomplete resource tree.
The current stager refuses it and removes the resource directory it created.
A sibling resource remains available, and retrying the same prefix with the
restored declaration passes the recipe receiver.
[Focused validation](../../devguide/evidence/remote_acceptance_controls_20261130.json)

## Build and test the private recipe

The recipe requires an explicit `MOLSYSSKETCHER_VERSION` in canonical
`X.Y.Z`, equal to `package.json`; `0.0.0` remains the private development
placeholder. In the build prefix, Node 24.22.1/npm 11.19.1 compile the locked
TypeScript source and Python 3.14 runs developer report checks. The empty host
prefix receives only the resource tree. Separate prefixes prevent build-tool
exports from becoming installed runtime dependencies.

The private check uses Conda and conda-build 25.11.1 with libmamba. Provide an
exact source export at `$RECIPE_SOURCE`, a bounded channel with the declared
build and test inputs at the local file URI `$RECIPE_CHANNEL`, and task-owned
output paths. Place the build and test work directories outside any ancestor
`node_modules` that could supply undeclared ambient TypeScript types. Provide
the locked npm dependencies in a task-owned cache. Conda-build adds its own
output directory as a channel, so seed both local channels before running
libmamba offline. Refresh the output index cache after the archive is written.
[Builder preflight](../../devguide/evidence/conda_builder_preflight_20261130.json)

```bash
export MOLSYSSKETCHER_VERSION=0.0.0
export MOLSYSSKETCHER_NPM_CACHE="$RECIPE_NPM_CACHE"
export CONDA_PKGS_DIRS="$RECIPE_CONDA_CACHE"
recipe_output_channel="file://$RECIPE_OUTPUT"
export CONDA_CHANNELS="$recipe_output_channel,$RECIPE_CHANNEL"
export CONDA_REPODATA_FNS=repodata.json CONDA_LOCAL_REPODATA_TTL=0
mkdir -p "$RECIPE_OUTPUT"/{linux-64,noarch}
conda index "$RECIPE_OUTPUT"
CONDA_OFFLINE=false CONDA_NO_PLUGINS=true CONDA_SOLVER=classic conda search \
  --override-channels -c "$recipe_output_channel" -c "$RECIPE_CHANNEL" \
  --repodata-fn repodata.json "nodejs=24.22.1"
export npm_config_offline=true CONDA_OFFLINE=true CONDA_SOLVER=libmamba
conda-build "$RECIPE_SOURCE/devtools/conda-build" \
  --override-channels -c "$RECIPE_CHANNEL" --croot "$RECIPE_WORK" \
  --output-folder "$RECIPE_OUTPUT" --package-format .tar.bz2 \
  --no-anaconda-upload --no-test
CONDA_OFFLINE=false CONDA_NO_PLUGINS=true CONDA_SOLVER=classic conda search \
  --override-channels -c "$recipe_output_channel" -c "$RECIPE_CHANNEL" \
  --repodata-fn repodata.json "molsyssketcher=0.0.0"
conda-build --test "$RECIPE_OUTPUT/noarch/molsyssketcher-0.0.0-res_0.tar.bz2" \
  --override-channels -c "$RECIPE_CHANNEL" --croot "$RECIPE_TEST_WORK" \
  --output-folder "$RECIPE_OUTPUT" --no-anaconda-upload
```

Compare the original archive's SHA-256 before and after testing. Inspect its
generic resource payload with MolSysSuite, install the original archive in a
fresh prefix, and run the separate Node and visual consumers on that prefix.
[Conda-build command reference](https://docs.conda.io/projects/conda-build/en/latest/resources/commands/conda-build.html)

The Nauta rehearsal uses this sequence with the frozen `baf92f5` recipe. The
builder with only the input channel seeded failed while libmamba reloaded the
output channel. After seeding both channels, the first build under the home
directory picked up unrelated `@types/node` declarations. The same source and
recipe completed in isolated scratch.
[Exact archive rehearsal](../../devguide/evidence/nauta_exact_conda_rehearsal_20261203.json)

The D49 turn verifies the private archive from the frozen source on Ixtlilton.
Installation of that exact archive passes the prepared Node consumer and the
Chromium and Qt file journeys on Nauta. The public staging/promotion plan, installed
checks for the exact public candidate, and selected release scope remain pending.
Public tags and release titles use exactly `X.Y.Z`.
[D49 qualification](../../devguide/evidence/ixtlilton_candidate_qualification_20261203.json) ·
[Versioned recipe receiving](../../devguide/evidence/conda_recipe_20261124.json)
