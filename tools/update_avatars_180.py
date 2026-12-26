#!/usr/bin/env python3
"""
Downloads all 180 Neo-Comic 256x256 character avatars from Google Drive folder
`avatars_tong_hop_12_chu_de_180_nhan_vat_chuan_drive` (1CazJsVpu_o-SfDXaSxbeorSg6mMEMGN4),
matches every avatar 1-to-1 with its exact character in client/public/data/assets_catalog.json
(via exact original Drive sprite filename in tools/out/raw_catalog.json for the 8 original
fields and exact (field, slot, name) for the 4 new fields), converts cleanly to crisp 256x256
WebP, and overwrites client/public/assets/fields/<field>/avatars/c<NN>.webp.
"""
import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

ROOT_FOLDER_ID = "1CazJsVpu_o-SfDXaSxbeorSg6mMEMGN4"
DL_DIR = "/home/antigravity/GAME_MOI/AVATARS_180"
REPO = "/home/antigravity/knowledge-fighter"
PUB = os.path.join(REPO, "client", "public")

THEME_MAP = {
    "01_school": "school",
    "02_vietnam": "vietnam",
    "03_movie": "movie",
    "04_music": "music",
    "05_food": "food",
    "06_sport": "sport",
    "07_medical": "medical",
    "08_science": "science",
    "09_ocean": "ocean",
    "10_wildlife": "wildlife",
    "11_mythology": "mythology",
    "12_finance": "finance",
}


def gdrive_ls(folder_id):
    out = subprocess.check_output(["gdrive", "readonly", "ls", folder_id, "--json"], text=True)
    return json.loads(out)


def main():
    os.makedirs(os.path.join(DL_DIR, "png256"), exist_ok=True)
    manifest = json.load(open(os.path.join(DL_DIR, "manifest_avatars_all_12_themes.json"), encoding="utf-8"))
    raw = json.load(open(os.path.join(REPO, "tools", "out", "raw_catalog.json"), encoding="utf-8"))
    cat = json.load(open(os.path.join(PUB, "data", "assets_catalog.json"), encoding="utf-8"))

    # 1. Build exact 180-to-180 mapping: (theme_folder, png_basename) -> target catalog character
    cat_by_image = {c["image"]: c for c in cat["characters"]}
    raw_char_by_src = {}
    for item in raw:
        if item.get("kind") == "char":
            raw_char_by_src[(item["field"], os.path.basename(item["src"]))] = cat_by_image[item["file"]]

    cat_by_field_slot = {}
    for c in cat["characters"]:
        idx = int(c["id"].split(":c")[1])
        cat_by_field_slot[(c["field"], idx)] = c

    # Index Drive folder tree: theme_folder -> 256x256 folder -> filename -> file_id
    print("Listing 12 theme folders & 256x256 subfolders on Drive...", flush=True)
    top_items = {x["name"]: x["id"] for x in gdrive_ls(ROOT_FOLDER_ID) if x["mimeType"].endswith(".folder")}

    def list_256_for_theme(folder_name):
        sub_items = {x["name"]: x["id"] for x in gdrive_ls(top_items[folder_name])}
        f256_id = sub_items["256x256"]
        files = gdrive_ls(f256_id)
        return folder_name, {f["name"]: f["id"] for f in files}

    drive_index = {}
    with ThreadPoolExecutor(max_workers=6) as ex:
        for fname, fmap in ex.map(list_256_for_theme, [th["folder"] for th in manifest["themes"]]):
            drive_index[fname] = fmap
    print(f"Indexed {sum(len(v) for v in drive_index.values())} Drive 256x256 avatar files ✓", flush=True)

    jobs = []
    seen_char_ids = set()
    for th in manifest["themes"]:
        fid = THEME_MAP[th["theme_id"]]
        folder_name = th["folder"]
        fmap = drive_index[folder_name]
        for av in th["avatars"]:
            if fid in ("ocean", "wildlife", "mythology", "finance"):
                target = cat_by_field_slot[(fid, int(av["slot"]))]
                assert target["name"].lower() == av["name_vi"].lower(), (
                    f"Mismatch in {fid}: {target['name']} vs {av['name_vi']}"
                )
            else:
                src_sprite = os.path.basename(av["source_drive_sprite"])
                target = raw_char_by_src[(fid, src_sprite)]

            cid = target["id"]
            assert cid not in seen_char_ids, f"Duplicate target char {cid}"
            seen_char_ids.add(cid)

            png_name = os.path.basename(av["file_256"])
            assert png_name in fmap, f"Missing Drive file {folder_name}/256x256/{png_name}"
            jobs.append({
                "cid": cid,
                "field": fid,
                "char_name": target["name"],
                "manifest_name": av["name_vi"],
                "drive_id": fmap[png_name],
                "local_png": os.path.join(DL_DIR, "png256", f"{fid}_{cid.split(':')[1]}_{png_name}"),
                "out_webp": os.path.join(PUB, target["avatar"]),
            })

    assert len(jobs) == 180, f"Expected 180 avatar jobs, got {len(jobs)}"
    print(f"Verified 180/180 unique character mappings! Downloading & converting to WebP...", flush=True)

    def gdrive_download_with_retry(drive_id, out_path):
        import time
        for attempt in range(6):
            r = subprocess.run(
                ["gdrive", "readonly", "download", drive_id, "--out", out_path],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                text=True,
            )
            if r.returncode == 0 and os.path.exists(out_path) and os.path.getsize(out_path) >= 1000:
                return
            wait = min(30, 3 * (2 ** attempt))
            print(f"  [retry {attempt+1}] {os.path.basename(out_path)} waiting {wait}s...", flush=True)
            time.sleep(wait)
        raise RuntimeError(f"Failed downloading {drive_id} -> {out_path}")

    def fetch_and_convert(job):
        if not os.path.exists(job["local_png"]) or os.path.getsize(job["local_png"]) < 1000:
            gdrive_download_with_retry(job["drive_id"], job["local_png"])
        im = Image.open(job["local_png"]).convert("RGBA")
        if im.size != (256, 256):
            im = im.resize((256, 256), Image.LANCZOS)
        # Convert opaque portraits to RGB for lean, crisp WebP (preserves alpha if any transparent pixels exist)
        a_min = im.getchannel("A").getextrema()[0]
        if a_min == 255:
            im = im.convert("RGB")
        os.makedirs(os.path.dirname(job["out_webp"]), exist_ok=True)
        im.save(job["out_webp"], "WEBP", quality=88, method=5)
        return os.path.getsize(job["out_webp"])

    total_bytes = 0
    done = 0
    with ThreadPoolExecutor(max_workers=3) as ex:
        for sz in ex.map(fetch_and_convert, jobs):
            total_bytes += sz
            done += 1
            if done % 30 == 0 or done == 180:
                print(f"  progress: {done}/180 avatars converted ({total_bytes / 1048576:.2f} MB total)", flush=True)

    print(f"ALL 180 AVATARS UPDATED SUCCESSFULLY ({total_bytes / 1048576:.2f} MB) ✓", flush=True)


if __name__ == "__main__":
    main()
