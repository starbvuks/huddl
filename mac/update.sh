#!/bin/zsh
# Puts the code of this folder live once the user would not notice: Huddl is not the window in front for 40 seconds in a row.
# Teams that are at work are told, end the step they are at, and carry on by themselves in the new version. --quiet waits until none works.
SRC=${0:A:h:h}; T="$HOME/Library/Application Support/idea-room/workspace/threads"; URL=http://127.0.0.1:4749
busy() { curl -s -m 3 -H 'sec-fetch-site: same-origin' --noproxy '*' $URL/api/state | python3 -I -c "import json,sys;print(sum(bool(t['busy']) for t in json.load(sys.stdin)['threads']))" 2>/dev/null || echo unknown }
# Checks that are running are let through to their end, for up to a quarter of an hour: cut off, they start again from nothing.
checks() { curl -s -m 3 -H 'sec-fetch-site: same-origin' --noproxy '*' $URL/api/state | python3 -I -c "import json,sys;print(json.load(sys.stdin).get('checks',0))" 2>/dev/null || echo 0 }
front() { lsappinfo info -only name $(lsappinfo front) | grep -q '"Huddl"' }
# Only the look changed: the page is read from disk each time it opens, so the new files are simply put there. Nobody is stopped, nothing restarts.
# A file of the page that the program itself uses too (src/ imports some) does not count as look.
LIVE=${HUDDL_LIVE:-"$HOME/Library/Application Support/idea-room/workspace-app"}
look() {
  [[ -d $LIVE/public ]] || return 1; local f; for f in server.mjs package.json src; do diff -rq "$SRC/$f" "$LIVE/$f" >/dev/null || return 1; done
  diff -rq "$SRC/public/vendor" "$LIVE/public/vendor" >/dev/null || return 1
  local -aU used=($(grep -rhoE "public/[A-Za-z0-9_-]+\.m?js" "$SRC/server.mjs" "$SRC/src")); local -i n=0
  while (( n < $#used )); do n=$#used; used+=($(cd "$SRC"; grep -hoE "from '\./[A-Za-z0-9_-]+\.js'" $used 2>/dev/null | sed "s#from './#public/#; s#'##")); done
  for f in $used; do [[ ! -e $SRC/$f ]] || cmp -s "$SRC/$f" "$LIVE/$f" || return 1; done
}
if look; then diff -rq "$SRC/public" "$LIVE/public" >/dev/null && { echo "Nothing new."; exit }; rsync -a "$SRC/public/" "$LIVE/public/" || exit 1; echo "Only the look changed: it is in, nothing was stopped. Open Huddl again to see it."; exit; fi
[[ $1 = --what ]] && { echo "This one needs a restart."; exit }
# With the app closed nobody is looking, and the user waits to open it again: checks that are running start over by themselves.
shut() { ! pgrep -qf '^[^ ]*Huddl[.]app/Contents/MacOS/Huddl' }
calm=0; for i in {1..3300}; do shut && [[ $1 != --quiet ]] && { calm=20; break }; b=$(busy); [[ $1 = --quiet ]] || b=0; if [[ $b = 0 ]] && ! front && { (( i > 450 )) || [[ $(checks) = 0 ]] }; then calm=$((calm+1)); else calm=0; fi; [[ $calm -ge 20 ]] && break; sleep 2; done
[[ $calm -ge 20 ]] || { echo "Not updated: it was in use the whole time."; exit 1 }
# Up to two minutes for the step everybody is at. Whoever is still in a long one goes on from the note they left.
[[ $(busy) = 0 ]] || { curl -s -m 5 --noproxy '*' -X POST -H "origin: $URL" -o /dev/null $URL/api/breathe; for i in {1..60}; do [[ $(busy) = 0 ]] && break; sleep 2; done }
count() { echo "$(cat $T/*.jsonl | wc -l | tr -d ' ') lines in $(ls $T/*.jsonl | wc -l | tr -d ' ') threads" }
echo "before: $(count)"; "$SRC/Open Huddl.command" --restart || exit 1; echo "after: $(count)"
echo "answers: $(curl -s -o /dev/null -w '%{http_code}' --noproxy '*' $URL/), busy: $(busy)"; cmp "$SRC/server.mjs" "$HOME/Library/Application Support/idea-room/workspace-app/server.mjs" && echo "live is what is here"
