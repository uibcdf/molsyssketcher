#!/usr/bin/env bash
set -euo pipefail

test "$(node --version)" = "v24.22.1"
test "$(npm --version)" = "11.19.1"
export npm_config_update_notifier=false
npm ci --cache "${MOLSYSSKETCHER_NPM_CACHE:-${SRC_DIR}/.npm-cache}"
npm run check
node devtools/stage-conda-assets.mjs "${PREFIX}" "${PKG_VERSION}"
