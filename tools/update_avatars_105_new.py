#!/usr/bin/env python3
"""
Downloads all 105 Neo-Comic 256x256 character avatars for themes 13-19
(math, history, geo, anime, literature, fashion, vehicles) from Google Drive
folder `avatar` (1u_rDwWIIuOysY91CSp-jVNp26K3Zx70s), verifies 105/105 mapping
against client/public/data/assets_catalog.json, converts cleanly to crisp
256x256 WebP, overwrites client/public/assets/fields/<field>/avatars/c<NN>.webp,
and builds side-by-side (New Avatar vs Character Sprite) visual audit sheets in
/tmp/avatar_audit/<field>_compare.jpg.
"""
import json
import os
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor

from PIL import Image, ImageDraw, ImageFont

THEMES = [
    ("math", "manifest_avatars_math.json", "1ibh38vmYQ2XouCkomENPlBPtU6ZcArAK", "1F1FeK4PiGz4K4al8p-YUXJXdijXQyWl5"),
    ("history", "manifest_avatars_world_history.json", "1T3pphupQ7O8wky80K0PQITTwnEqQGdcP", "1iZ1UExWkA96WNYG0StxIFBaXB5XU_bw3"),
    ("geo", "manifest_avatars_geo.json", "1WVevWLcEJVxqUNLWqLh0yVENwvkQRpAh", "140Mgu4-fPUjadgJiNzuKA2A3OLnBuiTY"),
    ("anime", "manifest_avatars_anime.json", "1rC2QSSxKsIv1wRv6i6wUCDcPMe28fkIc", "1-cEEefq6_77m9a67Q3uhA1rXojL_oTEY"),
    ("literature", "manifest_avatars_vanhoc.json", "1r5ItW4DKVR6tGzI7LLwMU5dtQT-9cp5h", "13ZK1KOW-NZdD8V3YYxtGEbwWWI0Gnw45"),
    ("fashion", "manifest_avatars_fashion.json", "1gfe7W4xswqYv9oZEfMobxe0og5uKQEze", "1HPrLtXgzVveHNCRoqfCKlyqWLm9znYOy"),
    ("vehicles", "manifest_avatars_giaothong.json", "1aKlEBG_LlOr2ZglxFK1MwUpJojXiQq1F", "1-SPSGvA2Z1kJksgaygfN87lWgpd2n8GI"),
]

DL_DIR = "/home/antigravity/GAME_MOI/AVATARS_105_NEW"
AUDIT_DIR = "/tmp/avatar_audit"
REPO = "/home/antigravity/knowledge-fighter"
PUB = os.path.join(REPO, "client", "public")


def gdrive_ls(folder_id: str):
    for attempt in range(5):
        r = subprocess.run(
            ["gdrive", "readonly", "ls", folder_id, "--json"],
            capture_output=True,
            text=True,
        )
        if r.returncode == 0:
            return json.loads(r.stdout)
        wait = min(20, 2 * (2**attempt))
        print(f"  [ls retry {attempt+1}] {folder_id} waiting {wait}s...", flush=True)
        time.sleep(wait)
    raise RuntimeError(f"Failed listing Drive folder {folder_id}")


def gdrive_download_with_retry(drive_id: str, out_path: str):
    for attempt in range(6):
        r = subprocess.run(
            ["gdrive", "readonly", "download", drive_id, "--out", out_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
        )
        if r.returncode == 0 and os.path.exists(out_path) and os.path.getsize(out_path) >= 2000:
            return
        wait = min(30, 3 * (2**attempt))
        print(f"  [dl retry {attempt+1}] {os.path.basename(out_path)} waiting {wait}s...", flush=True)
        time.sleep(wait)
    raise RuntimeError(f"Failed downloading {drive_id} -> {out_path}")


def build_compare_sheet(field: str, jobs: list[dict]):
    """Build a 5-col x 3-row visual audit sheet: [New Avatar | Existing Sprite] for all 15 chars."""
    os.makedirs(AUDIT_DIR, exist_ok=True)
    cell_w, cell_h = 310, 175
    cols, rows = 5, 3
    sheet = Image.new("RGB", (cols * cell_w + 20, rows * cell_h + 50), (14, 19, 34))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 14)
        title_font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 20)
    except Exception:
        font = ImageFont.load_default()
        title_font = font

    draw.text((14, 12), f"{field.upper()} — NEW AVATAR (LEFT) vs EXISTING SPRITE (RIGHT)", fill=(255, 214, 0), font=title_font)

    for idx, job in enumerate(jobs):
        r, c = divmod(idx, cols)
        x0 = 10 + c * cell_w
        y0 = 46 + r * cell_h
        draw.rectangle([x0 + 2, y0 + 2, x0 + cell_w - 4, y0 + cell_h - 4], fill=(24, 33, 56), outline=(0, 229, 255), width=2)

        # Left: new avatar (136x136)
        av = Image.open(job["out_webp"]).convert("RGBA").resize((136, 136), Image.LANCZOS)
        sheet.paste(av, (x0 + 8, y0 + 8), av)

        # Right: existing sprite fitted inside 136x136
        sp = Image.open(job["sprite_webp"]).convert("RGBA")
        sp.thumbnail((136, 136), Image.LANCZOS)
        sx = x0 + 154 + (136 - sp.width) // 2
        sy = y0 + 8 + (136 - sp.height) // 2
        sheet.paste(sp, (sx, sy), sp)

        label = f"{job['cid'].split(':')[1]} {job['char_name'][:24]}"
        draw.text((x0 + 8, y0 + 148), label, fill=(245, 248, 255), font=font)

    out_jpg = os.path.join(AUDIT_DIR, f"{field}_compare.jpg")
    sheet.save(out_jpg, "JPEG", quality=88)
    return out_jpg


def main():
    os.makedirs(os.path.join(DL_DIR, "png256"), exist_ok=True)
    os.makedirs(os.path.join(DL_DIR, "manifests"), exist_ok=True)

    cat = json.load(open(os.path.join(PUB, "data", "assets_catalog.json"), encoding="utf-8"))
    cat_by_field_slot = {}
    for c in cat["characters"]:
        idx = int(c["id"].split(":c")[1])
        cat_by_field_slot[(c["field"], idx)] = c

    jobs = []
    seen_cids = set()

    print("Indexing 256x256 Drive folders for themes 13-19...", flush=True)
    for field, manifest_name, _theme_fid, f256_id in THEMES:
        manifest_path = os.path.join(DL_DIR, "manifests", manifest_name)
        manifest = json.load(open(manifest_path, encoding="utf-8"))
        files = gdrive_ls(f256_id)
        fmap = {f["name"]: f["id"] for f in files}
        assert len(manifest["characters"]) == 15, f"Expected 15 chars in {manifest_name}"

        for slot, entry in enumerate(manifest["characters"], start=1):
            target = cat_by_field_slot[(field, slot)]
            cid = target["id"]
            assert cid not in seen_cids, f"Duplicate cid {cid}"
            seen_cids.add(cid)

            png_name = os.path.basename(entry["hud_256"])
            assert png_name in fmap, f"Missing {png_name} in Drive folder {f256_id} for {field}"
            jobs.append(
                {
                    "cid": cid,
                    "field": field,
                    "slot": slot,
                    "char_name": target["name"],
                    "manifest_name": entry.get("name", ""),
                    "drive_id": fmap[png_name],
                    "local_png": os.path.join(DL_DIR, "png256", f"{field}_c{slot:02d}_{png_name}"),
                    "out_webp": os.path.join(PUB, target["avatar"]),
                    "sprite_webp": os.path.join(PUB, target["image"]),
                }
            )
        time.sleep(0.2)

    assert len(jobs) == 105, f"Expected 105 avatar jobs, got {len(jobs)}"
    print("Verified 105/105 unique mappings! Downloading & converting to crisp 256x256 WebP...", flush=True)

    def fetch_and_convert(job):
        if not os.path.exists(job["local_png"]) or os.path.getsize(job["local_png"]) < 2000:
            gdrive_download_with_retry(job["drive_id"], job["local_png"])
        im = Image.open(job["local_png"]).convert("RGBA")
        if im.size != (256, 256):
            im = im.resize((256, 256), Image.LANCZOS)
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
            if done % 15 == 0 or done == len(jobs):
                print(f"  progress: {done}/105 avatars converted ({total_bytes / 1048576:.2f} MiB total)", flush=True)

    print("Generating 7 side-by-side visual audit sheets...", flush=True)
    by_field_jobs = {}
    for j in jobs:
        by_field_jobs.setdefault(j["field"], []).append(j)
    for field, fjobs in by_field_jobs.items():
        out_jpg = build_compare_sheet(field, fjobs)
        print(f"  audit sheet: {out_jpg}", flush=True)

    print(f"ALL 105 AVATARS UPDATED SUCCESSFULLY ({total_bytes / 1048576:.2f} MiB) ✓", flush=True)


if __name__ == "__main__":
    main()
