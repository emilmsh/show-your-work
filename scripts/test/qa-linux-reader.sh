#!/bin/bash
set -eu
"$QA_PDF_EXE" --no-sandbox --disable-gpu >"$RUNNER_TEMP/reader.log" 2>&1 &
reader=$!
trap 'kill "$reader" 2>/dev/null || true' EXIT
for step in $(seq 1 20); do
  if find "$XDG_CONFIG_HOME/PDF Scholar" -iname '*token*' | grep -q .; then break; fi
  sleep 1
done
if ! claude plugin test "$RUNNER_TEMP/plugin-under-test"; then
  tail -40 "$RUNNER_TEMP/reader.log"
  exit 1
fi
