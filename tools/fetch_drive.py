#!/usr/bin/env python3
"""Recursively mirror the "GAME MOI" Google Drive folder to a local directory.

Uses the `gdrive` CLI (readonly namespace only). Usage:
    python3 tools/fetch_drive.py <FOLDER_ID> <OUT_DIR> [--skip-zip]
Already-downloaded files with matching size are skipped, so it is resumable.
"""
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

FOLDER_MIME = "application/vnd.google-apps.folder"


def ls(folder_id):
    out = subprocess.run(["gdrive", "readonly", "ls", folder_id, "--json"],
                         capture_output=True, text=True, check=True).stdout
    return json.loads(out or "[]")


def walk(folder_id, rel, jobs, skip_zip):
    for item in ls(folder_id):
        path = os.path.join(rel, item["name"])
        if item["mimeType"] == FOLDER_MIME:
            walk(item["id"], path, jobs, skip_zip)
        elif item["mimeType"].startswith("application/vnd.google-apps"):
            continue  # native docs not needed
        else:
            if skip_zip and item["name"].endswith(".zip"):
                continue
            jobs.append((item["id"], path, int(item.get("size", 0))))


def download(job, out_dir):
    fid, rel, size = job
    dst = os.path.join(out_dir, rel)
    if os.path.exists(dst) and (size == 0 or os.path.getsize(dst) == size):
        return "skip"
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    for _ in range(3):
        r = subprocess.run(["gdrive", "readonly", "download", fid, "--out", dst],
                           capture_output=True, text=True)
        if r.returncode == 0:
            return "ok"
    print("FAILED", rel, r.stderr[:200], file=sys.stderr)
    return "fail"


def main():
    folder_id, out_dir = sys.argv[1], sys.argv[2]
    skip_zip = "--skip-zip" in sys.argv
    jobs = []
    walk(folder_id, "", jobs, skip_zip)
    print(f"{len(jobs)} files, {sum(j[2] for j in jobs) / 1e9:.2f} GB")
    with ThreadPoolExecutor(8) as ex:
        res = list(ex.map(lambda j: download(j, out_dir), jobs))
    print({k: res.count(k) for k in set(res)})


if __name__ == "__main__":
    main()
