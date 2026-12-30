#!/bin/zsh
set -e
HERE=${0:A:h}
SRC="$HERE/workspace"
TARGET="$HOME/Library/Application Support/idea-room/workspace-app"
mkdir -p "$HOME"
exec > >(tee "$HOME/install.log") 2>&1
[[ -f $SRC/server.mjs && -x $SRC/bin/node ]] || { echo "The Huddl package is incomplete. Keep Install Huddl.command beside workspace and try again."; exit 1 }
if [[ ! -f $TARGET/server.mjs ]]; then
  mkdir -p "$TARGET" "$HOME/Applications"
  for f in package.json package-lock.json server.mjs "Open Huddl.command"; do ditto "$SRC/$f" "$TARGET/$f"; done
  for d in src public mac bin; do ditto "$SRC/$d" "$TARGET/$d"; done
fi
[[ -d $HOME/Applications/Huddl.app ]] || { mkdir -p "$HOME/Applications"; ditto "$HERE/Huddl.app" "$HOME/Applications/Huddl.app" }
if [[ -n $HUDDL_INSTALL_TEST_PORT ]]; then
  mkdir -p "$HOME/test-data" "$HOME/test-none"
  export PATH="$TARGET/bin:/usr/bin:/bin" IDEA_ROOM_PORT="$HUDDL_INSTALL_TEST_PORT" IDEA_ROOM_DATA="$HOME/test-data" IDEA_ROOM_FIRST="$HOME/test-none" IDEA_ROOM_QUIET=1
  "$TARGET/bin/node" "$TARGET/server.mjs" > "$HOME/test-server.log" 2>&1 & P=$!
  trap 'kill $P 2>/dev/null; wait $P 2>/dev/null' EXIT
  code=000
  for i in {1..100}; do code=$(/usr/bin/curl -s -o /dev/null -w '%{http_code}' --max-time 1 "http://127.0.0.1:$HUDDL_INSTALL_TEST_PORT/" || true); [[ $code == 200 ]] && break; sleep 0.1; done
  [[ $code == 200 ]] || { cat "$HOME/test-server.log"; exit 1 }
  echo "INSTALL_TEST_OK $code"
  kill $P 2>/dev/null; wait $P 2>/dev/null
  trap - EXIT
  exit 0
fi
PATH="$TARGET/bin:$PATH" "$SRC/Open Huddl.command" --no-open
open "$HOME/Applications/Huddl.app"
echo "Huddl is installed in $HOME/Applications and its background service is running."
