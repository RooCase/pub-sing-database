#!/bin/bash
# Runs every test file side by side. Each run gets its own temporary folder, which is removed at the end,
# because /tmp on the Pi is held in memory and leftover test databases once filled it.
#   bash scripts/test.sh            every file
#   bash scripts/test.sh roud who   just those
cd "$(dirname "$0")/.." || exit 1
R=$(mktemp -d -t pubsings-run.XXXXXX) || exit 1; trap 'rm -rf "$R"' EXIT; mkdir "$R/tmp"
files=(); if [ $# -gt 0 ]; then for f in "$@"; do files+=("test/$f.test.js"); done; else files=(test/*.test.js); fi
for f in "${files[@]}"; do (TMPDIR="$R/tmp" timeout 110 node --test "$f" > "$R/$(basename "$f").out" 2>&1 || echo "$f" >> "$R/bad") & done; wait
echo "$(cat "$R"/*.out | awk '/^# pass/ {s+=$3} END {print s+0}') tests pass in ${#files[@]} files"
if [ -s "$R/bad" ] || grep -qE '^not ok|^# fail [1-9]' "$R"/*.out; then
  echo 'Failed or ran out of time:'; cat "$R/bad" 2>/dev/null
  grep -h -A18 '^not ok' "$R"/*.out | grep -vE 'duration|type:|---|failureType|code:|name:' | cut -c1-300 | head -60; exit 1
fi
