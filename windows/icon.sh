#!/bin/zsh
# Makes icon.ico and icon.png, the same icon as the Mac app's. The project keeps the result; run this when the icon changes.
set -e; cd "${0:h}"
# Drawn by mac/icon.mjs, every size for its own pixels: the look chosen there, or the one HUDDL_ICON names (signal, glow, halo).
LOOK=${HUDDL_ICON:-chosen}; if [[ $LOOK != svg ]]; then node ../mac/icon.mjs $LOOK . --windows; exit; fi
# HUDDL_ICON=svg: the old yellow tile, scaled down from one drawing. It needs a Mac.
[[ $LOOK == svg ]] && T=$(mktemp -d) && swift ../mac/icon.swift ../mac/icon.svg "$T"
python3 -I - "$T" <<'P'
import sys,struct,glob,os,subprocess
d=sys.argv[1]; src=max(glob.glob(d+'/*.png'),key=os.path.getsize); out=[]
for s in (16,24,32,48,64,128,256):
    f=f'{d}/w{s}.png'; subprocess.run(['sips','-z',str(s),str(s),src,'--out',f],capture_output=True,check=True); out.append((s,open(f,'rb').read()))
h=struct.pack('<HHH',0,1,len(out)); off=6+16*len(out); body=b''
for s,b in out: h+=struct.pack('<BBBBHHII',s%256,s%256,0,0,1,32,len(b),off); off+=len(b); body+=b
open('icon.ico','wb').write(h+body); open('icon.png','wb').write(out[-1][1])
P
