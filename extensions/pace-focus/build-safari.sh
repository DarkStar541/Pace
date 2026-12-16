#!/bin/bash
set -euo pipefail
if ! command -v xcrun >/dev/null; then
  echo "Safari packaging requires a Mac with Xcode." >&2
  exit 1
fi

extension_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
output_dir="${1:-$PWD/pace-safari-build}"
mkdir -p "$output_dir"
output_dir="$(cd -- "$output_dir" && pwd)"
source_dir="$(mktemp -d)"
trap 'rm -rf -- "$source_dir"' EXIT

cp "$extension_dir"/{background.js,safari-bridge.js,outside.html,popup.html,popup.js,window.css} "$source_dir"
cp "$extension_dir/manifest.safari.json" "$source_dir/manifest.json"
xcrun safari-web-extension-converter "$source_dir" \
  --app-name "Pace Focus" --bundle-identifier "app.lovable.paces.focus" \
  --project-location "$output_dir" --macos-only --copy-resources --no-open --no-prompt
