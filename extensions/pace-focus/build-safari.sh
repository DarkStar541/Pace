#!/bin/bash
set -euo pipefail
if ! command -v xcrun >/dev/null; then
  echo "Safari packaging requires a Mac with Xcode." >&2
  exit 1
fi

# Command Line Tools alone do not ship the Safari converter. Prefer the
# selected Xcode, falling back for this process only on a standard Mac install.
if ! xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
  if [[ -z "${DEVELOPER_DIR:-}" && -d /Applications/Xcode.app/Contents/Developer ]]; then
    export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
  fi
  if ! xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
    echo "Open the full Xcode app and finish setup. If needed, set DEVELOPER_DIR to its Contents/Developer folder." >&2
    exit 1
  fi
fi

extension_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
output_dir="${1:-$PWD/pace-safari-build}"
mkdir -p "$output_dir"
output_dir="$(cd -- "$output_dir" && pwd)"
source_dir="$(mktemp -d)"
trap 'rm -rf -- "$source_dir"' EXIT

cp "$extension_dir"/{background.js,safari-bridge.js,outside.html,popup.html,popup.js,window.css} "$source_dir"
cp "$extension_dir"/../../public/pace-{192,512}.png "$source_dir"
cp "$extension_dir/manifest.safari.json" "$source_dir/manifest.json"
xcrun safari-web-extension-converter "$source_dir" \
  --app-name "Pace Focus" --bundle-identifier "app.lovable.paces.Pace-Focus" \
  --project-location "$output_dir" --macos-only --copy-resources --no-open --no-prompt
