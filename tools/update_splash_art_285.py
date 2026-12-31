#!/usr/bin/env python3
"""
Downloads all 285 character Splash Art posters from Google Drive folder "Splash Art"
(13Z0HjvAYAFh5nZNVSN8fTbRlR-5NeiGx), maps every single Splash Art 1-to-1 to its exact
character in client/public/data/assets_catalog.json (via manifest_avatars_all_12_themes.json
+ tools/out/raw_catalog.json for the 8 original fields, and verified slot+name for the 11
newer fields), converts to crisp 480x640 WebP (quality=82, method=6), writes them to
client/public/assets/fields/<field>/splash/c<NN>.webp, and updates `splash` in assets_catalog.json.
"""
import json
import os
import re
import subprocess
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

ROOT_FOLDER_ID = "13Z0HjvAYAFh5nZNVSN8fTbRlR-5NeiGx"
DL_DIR = "/home/antigravity/GAME_MOI/SPLASH_ART_285"
AVATAR_MANIFEST = "/home/antigravity/GAME_MOI/AVATARS_180/manifest_avatars_all_12_themes.json"
REPO = "/home/antigravity/knowledge-fighter"
PUB = os.path.join(REPO, "client", "public")
CATALOG_PATH = os.path.join(PUB, "data", "assets_catalog.json")
RAW_CATALOG_PATH = os.path.join(REPO, "tools", "out", "raw_catalog.json")

TARGET_MAX_W = 480
TARGET_MAX_H = 640
WEBP_QUALITY = 82

FOLDER_TO_FIELD = {
    "anime": "anime",
    "fasion": "fashion",
    "finance": "finance",
    "food": "food",
    "geo": "geo",
    "giaothong": "vehicles",
    "history": "history",
    "math": "math",
    "medical": "medical",
    "movie": "movie",
    "music": "music",
    "myth": "mythology",
    "ocean": "ocean",
    "school": "school",
    "science": "science",
    "sport": "sport",
    "vanhoc": "literature",
    "vietnam": "vietnam",
    "wildlife": "wildlife",
}

ORIGINAL_8_FIELDS = {"school", "vietnam", "movie", "music", "food", "sport", "medical", "science"}

# Visually verified Drive-slot (1-based) -> catalog character ID overrides for fields
# whose Drive Splash Art batch ordering differed from manifest_avatars_all_12_themes.json:
# - music: Drive batches are 4bce (01-05), fd42 (06-10), bb38 (11-20)
# - food:  Drive batches are 16ec (01-05), e3ec (06-10), 55d8 (11-15)
EXPLICIT_SLOT_TO_CID = {
    ("music", 1): "music:c05",
    ("music", 2): "music:c01",
    ("music", 3): "music:c02",
    ("music", 4): "music:c03",
    ("music", 5): "music:c04",
    ("music", 6): "music:c20",
    ("music", 7): "music:c16",
    ("music", 8): "music:c17",
    ("music", 9): "music:c18",
    ("music", 10): "music:c19",
    ("music", 11): "music:c15",
    ("music", 12): "music:c06",
    ("music", 13): "music:c07",
    ("music", 14): "music:c08",
    ("music", 15): "music:c09",
    ("music", 16): "music:c10",
    ("music", 17): "music:c11",
    ("music", 18): "music:c12",
    ("music", 19): "music:c13",
    ("music", 20): "music:c14",
    ("food", 1): "food:c05",
    ("food", 2): "food:c01",
    ("food", 3): "food:c02",
    ("food", 4): "food:c03",
    ("food", 5): "food:c04",
    ("food", 6): "food:c15",
    ("food", 7): "food:c11",
    ("food", 8): "food:c12",
    ("food", 9): "food:c13",
    ("food", 10): "food:c14",
    ("food", 11): "food:c10",
    ("food", 12): "food:c06",
    ("food", 13): "food:c07",
    ("food", 14): "food:c08",
    ("food", 15): "food:c09",
}


def norm_vi(s: str) -> str:
    s = s.replace("đ", "d").replace("Đ", "D")
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "", s)


def gdrive_ls(folder_id: str):
    out = subprocess.check_output(["gdrive", "readonly", "ls", folder_id, "--json"], text=True)
    return json.loads(out)


def gdrive_download_with_retry(drive_id: str, out_path: str):
    for attempt in range(7):
        r = subprocess.run(
            ["gdrive", "readonly", "download", drive_id, "--out", out_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
        )
        if r.returncode == 0 and os.path.exists(out_path) and os.path.getsize(out_path) >= 5000:
            return
        wait = min(30, 2 * (2 ** attempt))
        print(f"  [retry {attempt + 1}] {os.path.basename(out_path)} waiting {wait}s...", flush=True)
        time.sleep(wait)
    raise RuntimeError(f"Failed downloading {drive_id} -> {out_path}")


def main():
    os.makedirs(DL_DIR, exist_ok=True)
    cat = json.load(open(CATALOG_PATH, encoding="utf-8"))
    raw = json.load(open(RAW_CATALOG_PATH, encoding="utf-8"))
    avatar_man = json.load(open(AVATAR_MANIFEST, encoding="utf-8"))

    # 1. Build exact lookup maps for catalog characters
    cat_by_id = {c["id"]: c for c in cat["characters"]}
    cat_by_image = {c["image"]: c for c in cat["characters"]}
    cat_by_field_slot = {}
    for c in cat["characters"]:
        slot_num = int(c["id"].split(":c")[1])
        cat_by_field_slot[(c["field"], slot_num)] = c

    raw_char_by_src = {}
    for item in raw:
        if item.get("kind") == "char":
            raw_char_by_src[(item["field"], os.path.basename(item["src"]))] = cat_by_image[item["file"]]

    orig8_slot_to_char = {}
    for th in avatar_man["themes"]:
        fid = th["theme_id"].split("_", 1)[1]
        if fid not in ORIGINAL_8_FIELDS:
            continue
        for idx, av in enumerate(th["avatars"]):
            src_sprite = os.path.basename(av["source_drive_sprite"])
            orig8_slot_to_char[(fid, idx + 1)] = raw_char_by_src[(fid, src_sprite)]

    # 2. Index all 19 Splash Art Drive folders in parallel
    print("Listing all 19 Splash Art subfolders on Google Drive...", flush=True)
    top_folders = [x for x in gdrive_ls(ROOT_FOLDER_ID) if x.get("mimeType", "").endswith(".folder")]

    def list_folder(f):
        items = gdrive_ls(f["id"])
        imgs = [x for x in items if x.get("mimeType", "").startswith("image/")]
        imgs.sort(key=lambda x: x["name"])
        return f["name"], imgs

    drive_by_folder = {}
    with ThreadPoolExecutor(max_workers=6) as ex:
        for fname, imgs in ex.map(list_folder, top_folders):
            drive_by_folder[fname] = imgs

    # 3. Build & assert 285/285 unique 1-to-1 character mappings
    jobs = []
    seen_cids = set()
    for folder_name, field in sorted(FOLDER_TO_FIELD.items()):
        assert folder_name in drive_by_folder, f"Missing Drive folder: {folder_name}"
        imgs = drive_by_folder[folder_name]
        expected_count = sum(1 for c in cat["characters"] if c["field"] == field)
        assert len(imgs) == expected_count, (
            f"Folder {folder_name} ({field}) has {len(imgs)} images, expected {expected_count}"
        )

        for idx, img in enumerate(imgs):
            slot_1based = idx + 1
            m = re.match(r"^(\d+)_", img["name"])
            assert m and int(m.group(1)) == slot_1based, (
                f"Unexpected numbering in {folder_name}: index {slot_1based} got {img['name']}"
            )
            if (field, slot_1based) in EXPLICIT_SLOT_TO_CID:
                target = cat_by_id[EXPLICIT_SLOT_TO_CID[(field, slot_1based)]]
            elif field in ORIGINAL_8_FIELDS:
                target = orig8_slot_to_char[(field, slot_1based)]
            else:
                target = cat_by_field_slot[(field, slot_1based)]
                # Sanity check normalized name similarity (allow minor wording variant like Nu Kiem Si vs Nu Chien Binh)
                sp_norm = norm_vi(img["name"])
                ch_norm = norm_vi(target["name"])
                if ch_norm not in sp_norm and ch_norm[:10] not in sp_norm:
                    print(f"  [name-note] {target['id']}: catalog='{target['name']}' vs file='{img['name']}'", flush=True)

            cid = target["id"]
            assert cid not in seen_cids, f"Duplicate mapping for {cid}"
            seen_cids.add(cid)
            slot_code = cid.split(":")[1]  # e.g. c01..c20
            rel_splash = f"assets/fields/{field}/splash/{slot_code}.webp"
            jobs.append({
                "cid": cid,
                "field": field,
                "slot_code": slot_code,
                "char_name": target["name"],
                "drive_id": img["id"],
                "drive_name": img["name"],
                "local_png": os.path.join(DL_DIR, field, img["name"]),
                "rel_splash": rel_splash,
                "out_webp": os.path.join(PUB, rel_splash),
            })

    assert len(jobs) == len(cat["characters"]) == 285, f"Expected 285 splash jobs, got {len(jobs)}"
    print("Verified 285/285 unique 1-to-1 Splash Art mappings! Downloading & converting to crisp 480x640 WebP...", flush=True)

    # 4. Download & convert cleanly to 480x640 RGB WebP
    def process_one(job):
        os.makedirs(os.path.dirname(job["local_png"]), exist_ok=True)
        if not os.path.exists(job["local_png"]) or os.path.getsize(job["local_png"]) < 5000:
            gdrive_download_with_retry(job["drive_id"], job["local_png"])
        im = Image.open(job["local_png"]).convert("RGB")
        w, h = im.size
        scale = min(TARGET_MAX_W / w, TARGET_MAX_H / h, 1.0)
        nw, nh = round(w * scale), round(h * scale)
        if (nw, nh) != (w, h):
            im = im.resize((nw, nh), Image.LANCZOS)
        os.makedirs(os.path.dirname(job["out_webp"]), exist_ok=True)
        im.save(job["out_webp"], "WEBP", quality=WEBP_QUALITY, method=6)
        return os.path.getsize(job["out_webp"])

    total_bytes = 0
    done = 0
    with ThreadPoolExecutor(max_workers=4) as ex:
        for sz in ex.map(process_one, jobs):
            total_bytes += sz
            done += 1
            if done % 30 == 0 or done == len(jobs):
                print(
                    f"  progress: {done}/{len(jobs)} splash arts converted ({total_bytes / 1048576:.2f} MiB total)",
                    flush=True,
                )

    # 5. Update `splash` property on every CharacterDef in client/public/data/assets_catalog.json
    splash_by_cid = {j["cid"]: j["rel_splash"] for j in jobs}
    for c in cat["characters"]:
        c["splash"] = splash_by_cid[c["id"]]
    with open(CATALOG_PATH, "w", encoding="utf-8") as f:
        json.dump(cat, f, indent=2, ensure_ascii=False)
        f.write("\n")

    print(
        f"\nALL 285 SPLASH ARTS UPDATED & WIRED INTO assets_catalog.json ({total_bytes / 1048576:.2f} MiB total, avg {total_bytes / 285 / 1024:.1f} KB/img) ✓",
        flush=True,
    )


if __name__ == "__main__":
    main()
