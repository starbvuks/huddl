#!/bin/zsh
# Builds "Huddl.app" into the folder given (default: Applications).
set -e; cd ${0:A:h}; TO=${1:-/Applications}; W=$(mktemp -d); A="$W/Huddl.app"
mkdir -p "$A/Contents/MacOS" "$A/Contents/Resources" $W/i.iconset
swiftc -O -swift-version 5 main.swift -o "$A/Contents/MacOS/Huddl" & P1=$!; swiftc icon.swift -o $W/icon & P2=$!; wait $P1; wait $P2
# The icon is drawn by icon.mjs: the look chosen there, or the one HUDDL_ICON names (signal, glow, halo). HUDDL_ICON=svg draws the old yellow tile.
LOOK=${HUDDL_ICON:-chosen}; if [[ $LOOK == svg ]]; then $W/icon icon.svg $W/i.iconset; else node icon.mjs $LOOK $W/i.iconset; fi
iconutil -c icns $W/i.iconset -o "$A/Contents/Resources/Icon.icns"
cat > "$A/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Huddl</string><key>CFBundleIdentifier</key><string>com.idea-room.app</string><key>CFBundleExecutable</key><string>Huddl</string>
<key>CFBundleIconFile</key><string>Icon</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>0.4</string><key>CFBundleVersion</key><string>4</string>
<key>LSMinimumSystemVersion</key><string>14.0</string><key>NSHighResolutionCapable</key><true/><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
P
codesign --force --sign - "$A"
[[ -d "$TO/Idea Room.app" && ! -d "$TO/Huddl.app" ]] && mv "$TO/Idea Room.app" "$TO/Huddl.app" # its name until 27 December 2026
rm -rf "$TO/Huddl.app"; ditto "$A" "$TO/Huddl.app"; rm -rf $W; echo "Built $TO/Huddl.app"
