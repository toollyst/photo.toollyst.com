#!/bin/bash
# R-01's real Photoshop files: 161 from the tests of psd-tools (MIT),
# KImageFormats and pytoshop (BSD). For measuring only: never in the
# repository. They go to $DEV_OUT/psd/files. From Ubuntu's archive, which the
# cloud containers reach too (Debian's they don't).
set -e
source "$(dirname "$0")/../env.sh"
mkdir -p "$DEV_OUT/psd/dl" "$DEV_OUT/psd/files"
cd "$DEV_OUT/psd"
take() { # name, address, SHA-256
  [ -f "dl/$1" ] || curl -sfL --max-time 110 -o "dl/$1" "$2"
  echo "$3  dl/$1" | sha256sum -c -
  mkdir -p "src/$1"
  tar xf "dl/$1" -C "src/$1"
}
take psdtools http://archive.ubuntu.com/ubuntu/pool/universe/p/psd-tools/psd-tools_1.17.4+dfsg.1.orig.tar.xz 1161a323055b560209bff1fa3a2a8db5b1ca2111be3ddef87f306ed941a0f4d3
take kde http://archive.ubuntu.com/ubuntu/pool/universe/k/kf6-kimageformats/kf6-kimageformats_6.30.0.orig.tar.xz f74ea9ede7877afb66f4d7dea567f074bf63d806a824c87a9d9067d05848a316
take pytoshop https://files.pythonhosted.org/packages/0e/54/5b83be9965d81225dfe6817e2f33c5bc532b4bfef8a0ef948e93b892fc19/pytoshop-1.2.1.tar.gz d13820196596171815db55b2af4ba76a85b4c828f504aaa1f3faf040d097732b
python3 -I - <<'P'
import hashlib
import os
import shutil

seen = set()
for source in ("psdtools", "kde", "pytoshop"):
    root = "src/" + source
    for folder, _, files in sorted(os.walk(root)):
        for file in sorted(files):
            if not file.lower().endswith((".psd", ".psb")):
                continue
            path = os.path.join(folder, file)
            digest = hashlib.sha256(open(path, "rb").read()).hexdigest()
            if digest in seen:
                continue
            seen.add(digest)
            name = os.path.relpath(path, root).split("psd_files/")[-1].split("/psd/")[-1]
            name = name.replace("/", "_").replace(" ", "_")
            shutil.copy(path, f"files/{source}__{name}")
            # Multichannel has no colors of its own to read: KDE's pictures of them.
            if name.startswith("mch"):
                shutil.copy(path[:-4] + ".png", f"files/{source}__{name}.reference.png")
print(len(seen), "files")
P
