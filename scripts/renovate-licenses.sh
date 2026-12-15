#!/bin/sh
# Regenerate docs/THIRD_PARTY_LICENSES.md and docs/sbom.cdx.json after a
# Renovate dependency upgrade (postUpgradeTasks in renovate.json5, [D-356]),
# so the PR carries what CI's `task licenses -- --check` compares against.
#
# The runner's toolchain is not the repo's: GOTOOLCHAIN forces go.mod's
# pinned toolchain (third-party-licenses.mjs refuses any other Go, and the
# SBOM pins the stdlib to it), and pnpm runs at the Dockerfile's pin via npx.
# No standard tool reads those pins and regenerates the notice.
# POSIX sh, as ci-image-tag.sh; the runner allows exactly this command.
set -eu
cd "$(dirname "$0")/.."
GOTOOLCHAIN=$(sed -n 's/^toolchain //p' backend/go.mod)
export GOTOOLCHAIN
pnpm=$(sed -n 's/^RUN npm install -g pnpm@\([^ ]*\).*/\1/p' .devcontainer/Dockerfile)
# An empty pin would make npx fetch the latest pnpm, and set -u lets "" pass.
: "${GOTOOLCHAIN:?no toolchain line in backend/go.mod}" "${pnpm:?no pnpm pin in .devcontainer/Dockerfile}"
echo "renovate-licenses: toolchain $GOTOOLCHAIN, pnpm $pnpm"
# The root's packages too: third-party-licenses.mjs imports spdx-satisfies.
npx --yes "pnpm@$pnpm" install --frozen-lockfile
npx --yes "pnpm@$pnpm" -C frontend install --frozen-lockfile
node scripts/third-party-licenses.mjs
