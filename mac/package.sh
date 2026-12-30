#!/bin/zsh
set -e
SRC=${0:A:h:h}
cd ${0:A:h}
OUT=${1:-$SRC/dist}
[[ $(uname -m) == arm64 ]] || { echo "This package currently supports Apple Silicon only."; exit 1 }
W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT
[[ -d $SRC/node_modules ]] || (cd $SRC && npm ci)
[[ -f $SRC/public/vendor/visual.js && -f $SRC/public/vendor/term.js && -f $SRC/public/vendor/editor.js && -f $SRC/public/vendor/mcp.mjs && -d $SRC/public/vendor/node-pty ]] || (cd $SRC && npm run -s build)
zsh "$SRC/mac/build.sh" "$W/app"
mkdir -p "$W/Huddl/workspace/bin" "$OUT"
for f in package.json package-lock.json server.mjs "Open Huddl.command"; do ditto "$SRC/$f" "$W/Huddl/workspace/$f"; done
for d in src public mac; do ditto "$SRC/$d" "$W/Huddl/workspace/$d"; done
ditto "$(command -v node)" "$W/Huddl/workspace/bin/node"
swiftc -O -swift-version 5 "$SRC/mac/pdf.swift" -o "$W/Huddl/workspace/bin/huddl-pdf"
swiftc -O -swift-version 5 "$SRC/mac/quiet.swift" -o "$W/Huddl/workspace/bin/huddl-quiet"
ditto "$W/app/Huddl.app" "$W/Huddl/Huddl.app"
ditto "$SRC/mac/install.command" "$W/Huddl/Install Huddl.command"
ditto "$SRC/mac/INSTALL.txt" "$W/Huddl/READ ME.txt"
chmod +x "$W/Huddl/Install Huddl.command" "$W/Huddl/workspace/Open Huddl.command" "$W/Huddl/workspace/bin/node" "$W/Huddl/workspace/bin/huddl-pdf" "$W/Huddl/workspace/bin/huddl-quiet"
rm -f "$OUT/Huddl-Mac-arm64.zip"
(cd "$W" && ditto -c -k --sequesterRsrc --keepParent Huddl "$OUT/Huddl-Mac-arm64.zip")
echo "Built $OUT/Huddl-Mac-arm64.zip"
