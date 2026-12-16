#!/bin/bash
set -eu
if [ "$(uname)" = Linux ]; then
  "$QA_PDF_EXE" --no-sandbox --disable-gpu >"$RUNNER_TEMP/reader.log" 2>&1 &
  export QA_EDITOR_RECORD="$RUNNER_TEMP/code-arguments"
  mkdir "$RUNNER_TEMP/fake-editor"
  { printf '%s\n' '#!/bin/sh'; printf 'printf "%%s\\n" "$@" > %q\n' "$QA_EDITOR_RECORD"; } > "$RUNNER_TEMP/fake-editor/code"
  if [ -n "${QA_CODE_BIN:-}" ]; then
    {
      printf 'export DISPLAY=%q\n' "$DISPLAY"
      printf 'exec %q --user-data-dir %q --extensions-dir %q --skip-welcome --skip-release-notes --disable-extensions --disable-gpu --no-sandbox "$@"\n'         "$QA_CODE_BIN" "$RUNNER_TEMP/vscode-profile" "$RUNNER_TEMP/vscode-extensions"
    } >> "$RUNNER_TEMP/fake-editor/code"
  fi
  chmod +x "$RUNNER_TEMP/fake-editor/code"
  export PATH="$RUNNER_TEMP/fake-editor:$PATH"
else
  "$QA_PDF_EXE" >"$RUNNER_TEMP/reader.log" 2>&1 &
fi
reader=$!
trap 'kill "$reader" 2>/dev/null || true' EXIT
for step in $(seq 1 20); do
  if find "$QA_PDF_DATA" -iname '*token*' | grep -q .; then break; fi
  sleep 1
done
if [ -n "${QA_CAPTURE_DIR:-}" ] && [ "$(uname)" = Linux ]; then
  ffmpeg -nostdin -hide_banner -loglevel error -y -f x11grab -video_size 1440x900 -framerate 12 -i "$DISPLAY" -c:v libx264 -preset ultrafast -pix_fmt yuv420p "$QA_CAPTURE_DIR/pdf-source-opening.mp4" &
  recorder=$!
fi
if ! node scripts/test/qa-codex-openers.mjs "$(command -v codex)" "$CODEX_HOME" "$QA_SOURCE_ROOT" openings; then
  tail -40 "$RUNNER_TEMP/reader.log"
  exit 1
fi
if [ -n "${QA_CAPTURE_DIR:-}" ]; then
  sleep 2
  if [ "$(uname)" = Linux ]; then
    ffmpeg -nostdin -hide_banner -loglevel error -y -f x11grab -video_size 1440x900 -i "$DISPLAY" -frames:v 1 "$QA_CAPTURE_DIR/pdf-source.png"
  else
    screencapture -x "$QA_CAPTURE_DIR/pdf-source.png" || echo 'Mac screen capture unavailable on this runner'
  fi
fi
