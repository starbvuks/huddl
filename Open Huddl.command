#!/bin/zsh -l
# Double-click to start (or update) the room and open it. It runs as its own macOS background service,
# so closing a terminal or an agent session does not stop it. It does not start by itself at login.
#   --no-open  start without opening the page      --restart  load code changes      --stop  shut it down
SRC=${0:A:h}; ID=com.idea-room.workspace; APP="$HOME/Library/Application Support/idea-room/workspace-app"; LOG=~/Library/Logs/idea-room/workspace
PLIST="$HOME/Library/Application Support/idea-room/$ID.plist"; URL=http://127.0.0.1:4749/; D=gui/$(id -u)
up() { curl -s -m 2 --noproxy '*' -o /dev/null $URL }
# The running copy lives in Application Support, so editing the source never disturbs an open room. It is made ready beside the old one first, so a restart takes a moment only.
NEXT="$APP/.next"; ready() {
  [[ -f $SRC/public/vendor/visual.js && -f $SRC/public/vendor/term.js && -f $SRC/public/vendor/editor.js && -f $SRC/public/vendor/mcp.mjs && -d $SRC/public/vendor/node-pty ]] || (cd $SRC && npm ci --silent && npm run -s build) # the drawing library, the terminal and the code view
  mkdir -p "$APP"; rm -rf "$NEXT"; mkdir "$NEXT"; cp -R $SRC/{package.json,server.mjs,src,public} "$NEXT/"
}
if [[ $1 = --restart ]]; then ready; fi
if [[ $1 = --stop || $1 = --restart ]]; then launchctl bootout $D/$ID 2>/dev/null; for i in {1..60}; do up || break; sleep 0.1; done; [[ $1 = --stop ]] && exit; fi
if ! up; then
  launchctl bootout $D/$ID 2>/dev/null; mkdir -p "$APP" $LOG; [[ $1 = --restart && -d $NEXT ]] || ready
  rm -rf "$APP/public" "$APP/src"; mv -f "$NEXT"/{package.json,server.mjs,src,public} "$APP/"; rmdir "$NEXT"
  # The small program that makes PDFs (mac/pdf.swift). Without it everything else still works.
  if [[ ! -x "$APP/bin/huddl-pdf" || $SRC/mac/pdf.swift -nt "$APP/bin/huddl-pdf" ]]; then mkdir -p "$APP/bin"; swiftc -O -swift-version 5 "$SRC/mac/pdf.swift" -o "$APP/bin/huddl-pdf" || echo "PDFs are off until Xcode's command line tools are installed."; fi
  # The one that keeps the windows of their work off the screen (mac/quiet.swift). Without it they show.
  if [[ ! -x "$APP/bin/huddl-quiet" || $SRC/mac/quiet.swift -nt "$APP/bin/huddl-quiet" ]]; then mkdir -p "$APP/bin"; swiftc -O -swift-version 5 "$SRC/mac/quiet.swift" -o "$APP/bin/huddl-quiet" || true; fi
  python3 -I - "$PLIST" $ID "$(node -p process.execPath)" "$APP" "$LOG/server.log" "$PATH" <<'PY'
import plistlib, sys
out, label, node, app, log, path = sys.argv[1:]
plistlib.dump(dict(Label=label, ProgramArguments=[node, app + '/server.mjs'], WorkingDirectory=app, RunAtLoad=True, KeepAlive=dict(SuccessfulExit=False),
                   EnvironmentVariables=dict(PATH=path), StandardOutPath=log, StandardErrorPath=log), open(out, 'wb'))
PY
  for i in {1..20}; do launchctl bootstrap $D "$PLIST" 2>/dev/null && break; sleep 0.1; done; for i in {1..180}; do up && break; sleep 0.1; done
fi
if up; then [[ $1 = --no-open || $1 = --restart ]] || open $URL; else echo "The room didn't start. Details: $LOG/server.log"; tail -5 $LOG/server.log; exit 1; fi
