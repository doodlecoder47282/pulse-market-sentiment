#!/usr/bin/env bash
# The commit a branch's checks compare it with: the newest commit of main that the branch itself contains.
#
# It was main's tip. Two checks then blamed a branch for a change that had reached main after the branch last took
# main in: on Dec 28, 2026 "customize models: default differs" failed on two branches by exactly the px #395 had added to
# main (60 and 16.5 at 390 px, 44.25 at 1920 px), and passed on every branch that held the main it was compared with.
# With the branch's own base, every difference is the branch's. On main itself it is the pushed commit, as before.
# usage: base-sha.sh [main ref]   (prints one sha; needs the full history)
set -euo pipefail
MAIN="${1:-origin/main}"
git merge-base "$MAIN" HEAD || { echo "no commit in common with $MAIN: using its tip" >&2; git rev-parse --verify "$MAIN^{commit}"; }
