#!/bin/sh
# `git fetch -q "$@"` for CI, with the rest of a shallow clone's history. Five
# tries over two and a half minutes, as Codeberg answers with a 504 now and
# then, and a stalled transfer counts as failed: git repeats neither itself.
#
#   scripts/ci-fetch.sh --tags origin
set -eu
export GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=60

# Whole commits: Woodpecker's clone leaves out the trees and files of older ones,
# and git would ask for them later, one request at a time, wherever it reads one.
fetch() {
	if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
		git fetch -q --no-filter --unshallow "$@"
	else
		git fetch -q --no-filter "$@"
	fi
}

for pause in 10 20 40 80; do
	if fetch "$@"; then exit 0; fi
	echo "git fetch $* failed, trying again in $pause s" >&2
	sleep "$pause"
done
fetch "$@"
