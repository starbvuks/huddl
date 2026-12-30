#!/bin/bash
# Makes the installers that updating is tried out with, in the folder given: 1.4.0 to begin with, a good one, one whose room does not start, one that does not start at all, and a good one again.
# They are signed with a key that is made here and thrown away. It changes the sources while it builds, so it only runs on a throwaway computer.
set -euo pipefail
[ -n "${CI:-}" ] || { echo "Only for a throwaway computer."; exit 1; }
mkdir -p "$1"
TO=$(cd "$1" && pwd)
cd "$(dirname "$0")"
node -e '
const c = require("node:crypto"), f = require("node:fs"), k = c.generateKeyPairSync("ed25519");
f.writeFileSync(process.argv[1] + "/key", k.privateKey.export({ type: "pkcs8", format: "pem" }));
f.writeFileSync(process.argv[1] + "/pub", k.publicKey.export({ type: "spki", format: "der" }).toString("base64"));
' "$TO"
export HUDDL_FEED=http://127.0.0.1:48791/huddl.json HUDDL_KEY=$(cat "$TO/pub")
make() {
  HUDDL_VERSION=$1 node build.mjs > "$TO/$1.log" 2>&1 || { tail -30 "$TO/$1.log"; exit 1; }
  mv "out/app/Huddl-Setup-$1.exe" "$TO/"
  node --input-type=module -e '
    import { list } from "./release.mjs";
    import { readFileSync as r, writeFileSync as w } from "node:fs";
    import { createPrivateKey } from "node:crypto";
    const [, to, v] = process.argv, exe = `Huddl-Setup-${v}.exe`;
    w(`${to}/${v}.json`, list({ version: v, notes: ["Something better"], url: `http://127.0.0.1:48791/${exe}`, file: r(`${to}/${exe}`), key: createPrivateKey(r(`${to}/key`)) }));
  ' "$TO" "$1"
  echo "made $1"
}
make 1.4.0
make 1.4.1
make 1.4.4
cp ../server.mjs server.keep
echo 'throw new Error("broken on purpose");' > ../server.mjs
make 1.4.2
mv server.keep ../server.mjs
cp main.cjs main.keep
echo 'process.exit(1);' > main.cjs
make 1.4.3
mv main.keep main.cjs
