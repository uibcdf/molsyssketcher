# Draft Conda resource package

The maintainer selected Conda as the public distribution route. The current
TypeScript-only payload uses `noarch: generic`, with ESM, declarations,
license, metadata and an integrity manifest below
`$PREFIX/share/molsyssketcher`. Node is a build/test tool; browser consumption
does not require installing Node or an unused Python facade.

The suite accepts the generic-resource artifact profile under MolSysSuite #199.
The original producer recipe and public route remain under component
[Forgejo #1](https://git.uibcdf.org/MolI/molsyssketcher/issues/1).
[Shared generic-resource profile](https://git.uibcdf.org/MolI/MolSysSuite/src/commit/b23caf00d17fa6afb6bd4babfce3d9121be3db90/devguide/generic_resource_conda.md)

`npm run pack:conda:check` tests resource staging, relocation, file digests,
canonical version identity and ESM imports from a staged prefix. A separate
private control built and installed an actual `0.0.0` Conda archive. It used
the checked-in build script from an exact commit and a temporary Rattler-Build
recipe. Both visual examples subsequently ran in Qt using the manifest-verified
files from a fresh actual installation. The
[linked profile](../../devguide/LINKED_VIEW_PROFILE.md) identifies the retained
archive, the visual selectors and the Card/Deck owner-review control.

The draft recipe requires an explicit `MOLSYSSKETCHER_VERSION` in canonical
`X.Y.Z`, equal to `package.json`; `0.0.0` remains the private development
placeholder. Node 24.22.1/npm 11.19.1 and the committed npm lockfile are build
inputs. Before a public release, pin the producer and publication tools, build
and test the exact archive outside source, verify the claimed hosts/assets and
public dependency closure, and receive the staging/promotion plan with the
required independent verification. Public tags and release titles use exactly
`X.Y.Z`.
