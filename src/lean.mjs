// Comes before everything else in server.mjs. V8 lets the room for short-lived things grow to 3 x 16 MB on a computer with much memory and keeps it. This server makes little garbage, so the room stays as small as it begins: 40 MB less, and no more processor time (bench/README.md).
import { setFlagsFromString } from 'node:v8';
setFlagsFromString('--semi-space-growth-factor=1');
