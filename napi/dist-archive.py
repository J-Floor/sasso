#!/usr/bin/env python3
"""Deterministic distribution archives and their J-OS pin rows.

  dist-archive.py archive <directory> <out.tar.gz>
      One top-level directory, entries sorted, owner 0:0, mtime 0, modes
      0644/0755, gzip without name or time: the bytes depend on the content only.
  dist-archive.py pin-row <archive.tar.gz> <binary-file-name>
      The archive's SHA-256, the binary's SHA-256 and the file-tree digest
      J-OS checks (packages/native: each relative path, NUL, size, NUL, bytes,
      in path order), as JSON.
"""
import gzip
import hashlib
import io
import json
import os
import sys
import tarfile


def files_under(directory):
    found = []
    for root, _dirs, names in os.walk(directory):
        for name in names:
            path = os.path.join(root, name)
            found.append(os.path.relpath(path, directory).replace(os.sep, "/"))
    return sorted(found)


def archive(directory, out):
    directory = os.path.abspath(directory)
    top = os.path.basename(directory)
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w", format=tarfile.USTAR_FORMAT) as tar:
        def add(path, arcname, is_dir):
            info = tar.gettarinfo(path, arcname)
            info.uid = info.gid = 0
            info.uname = info.gname = ""
            info.mtime = 0
            executable = is_dir or os.access(path, os.X_OK)
            info.mode = 0o755 if executable else 0o644
            if is_dir:
                tar.addfile(info)
            else:
                with open(path, "rb") as handle:
                    tar.addfile(info, handle)

        add(directory, top, True)
        for relative in files_under(directory):
            add(os.path.join(directory, relative), f"{top}/{relative}", False)
    with open(out, "wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0, compresslevel=9) as gz:
            gz.write(buffer.getvalue())


def pin_row(archive_path, binary_name):
    with open(archive_path, "rb") as handle:
        archive_bytes = handle.read()
    tree = hashlib.sha256()
    binary_sha = None
    with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r:gz") as tar:
        members = sorted((m for m in tar.getmembers() if m.isfile()), key=lambda m: m.name)
        for member in members:
            relative = member.name.split("/", 1)[1]
            data = tar.extractfile(member).read()
            tree.update(f"{relative}\0{len(data)}\0".encode())
            tree.update(data)
            if relative == binary_name:
                binary_sha = hashlib.sha256(data).hexdigest()
    if binary_sha is None:
        raise SystemExit(f"{archive_path} has no {binary_name}")
    return {
        "asset": os.path.basename(archive_path),
        "sha256": hashlib.sha256(archive_bytes).hexdigest(),
        "binary": binary_name,
        "binarySha256": binary_sha,
        "treeSha256": tree.hexdigest(),
    }


if __name__ == "__main__":
    command, *args = sys.argv[1:]
    if command == "archive":
        archive(*args)
    elif command == "pin-row":
        print(json.dumps(pin_row(*args), indent=2))
    else:
        raise SystemExit(__doc__)
