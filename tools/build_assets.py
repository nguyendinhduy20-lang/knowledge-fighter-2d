#!/usr/bin/env python3
"""Asset pipeline: scan GAME MOI, classify & optimise images, emit raw catalog.

Usage:
    python3 tools/build_assets.py <GAME_MOI_ROOT> [--sheets <dir>]

Classification:
  * wide, fully opaque PNG (~16:9)                        -> arena background
  * square PNG with transparent bg & tall standing bbox   -> character sprite
  * remaining transparent PNGs (beams & slashes)          -> VFX texture

Outputs (relative to repo root):
  client/public/assets/fields/<field>/{chars,avatars,arenas,vfx}/*.webp
  client/public/data/questions/<field>.json
  client/public/assets/ui/**/*.svg
  tools/out/raw_catalog.json
"""
import glob
import json
import os
import re
import shutil
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, "client", "public")

FIELDS = {
    "school": ("school", "Kho_Cau_Hoi_Hoc_Duong_THPT_1000_Cau"),
    "vietnam": ("Vietnam", "Kho_Cau_Hoi_Van_Hoa_Viet_Nam_1000_Cau"),
    "movie": ("Movie", "Kho_Cau_Hoi_Dien_Anh_San_Khau_1000_Cau"),
    "music": ("music", "Kho_Cau_Hoi_Am_Nhac_1000_Cau"),
    "food": ("food", "Kho_Cau_Hoi_Am_Thuc_FB_1000_Cau"),
    "sport": ("sport", "Kho_Cau_Hoi_The_Thao_1000_Cau"),
    "medical": ("medical", "Kho_Cau_Hoi_Y_Te_Suc_Khoe_1000_Cau"),
    "science": ("Sciene", "Kho_Cau_Hoi_Khoa_Hoc_Cong_Nghe_1000_Cau"),  # sic: "Sciene" on Drive
}

ARENA_W, ARENA_H = 1920, 909  # exact 19:9 full-HD wide stage


def erase_sparkle(im):
    """Remove the generator sparkle watermark in the bottom-right corner."""
    w, h = im.size
    a = np.array(im)
    y0, y1 = max(0, h - int(h * 0.095)), max(0, h - int(h * 0.02))
    x0, x1 = max(0, w - int(w * 0.095)), max(0, w - int(w * 0.02))
    a[y0:y1, x0:x1, 3] = 0
    return Image.fromarray(a)


def dominant_color(rgba):
    a = np.asarray(rgba).reshape(-1, 4).astype(np.float32)
    m = a[:, 3] > 128
    px = a[m][:, :3] / 255.0
    if len(px) == 0:
        return "#888888", 0.0
    mx, mn = px.max(1), px.min(1)
    sat = mx - mn
    wgt = sat ** 2 + 1e-3
    hx = np.arctan2(
        ((px[:, 1] - px[:, 2]) * np.sqrt(3) / 2 * wgt).sum(),
        ((px[:, 0] - (px[:, 1] + px[:, 2]) / 2) * wgt).sum(),
    )
    hue = (np.degrees(hx) + 360) % 360
    mean = (px * wgt[:, None]).sum(0) / wgt.sum()
    r, g, b = [int(max(0, min(255, c * 255))) for c in mean]
    return "#%02x%02x%02x" % (r, g, b), float(hue)


def save_webp(im, path, q=82):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "WEBP", quality=q, method=5)


def classify(path):
    im = Image.open(path)
    w, h = im.size
    small_a = np.asarray(im.convert("RGBA").resize((96, 96)))[:, :, 3].copy()
    cover = float((small_a > 20).mean())
    if w / h > 1.3 and cover > 0.985:
        return "arena", cover
    # Erase bottom-right sparkle before measuring silhouette bbox
    small_a[82:95, 82:95] = 0
    bb = Image.fromarray(small_a).point(lambda v: 255 if v > 20 else 0).getbbox()
    if bb and abs(w / h - 1) < 0.15:
        bw, bh = bb[2] - bb[0], bb[3] - bb[1]
        # Standing fighter touches near bottom and is taller than wide (or nearly square with grounded feet)
        bottom_frac = bb[3] / 96.0
        if bh > bw * 0.95 and bottom_frac > 0.85:
            return "char", cover
    return "vfx", cover


def process(job):
    field, kind, src, idx = job
    out = os.path.join(PUB, "assets", "fields", field)
    im = Image.open(src).convert("RGBA")
    rec = {"src": os.path.basename(src), "idx": idx}
    if kind == "char":
        im = erase_sparkle(im)
        bbox = im.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox()
        im = im.crop(bbox)
        scale = min(1.0, 720 / im.height)
        full = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
        name = f"c{idx:02d}"
        save_webp(full, f"{out}/chars/{name}.webp", 85)
        # Avatar: square portrait around the head (top ~30% of the silhouette)
        a = np.asarray(full)[:, :, 3]
        top = a[: int(full.height * 0.22)]
        cols = np.nonzero(top.sum(0) > 0)[0]
        cx = int(cols.mean()) if len(cols) else full.width // 2
        rows = np.nonzero(a.sum(1) > 0)[0]
        y0 = int(rows[0]) if len(rows) else 0
        size = int(full.height * 0.30)
        box = (cx - size // 2, max(0, y0 - size // 12), cx + size // 2, max(0, y0 - size // 12) + size)
        av = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        av.paste(full.crop(box), (0, 0))
        av = av.resize((220, 220), Image.LANCZOS)
        save_webp(av, f"{out}/avatars/{name}.webp", 86)
        color, hue = dominant_color(full.resize((128, max(1, int(128 * full.height / full.width)))))
        rec.update(
            file=f"assets/fields/{field}/chars/{name}.webp",
            fileHalf=f"assets/fields/{field}/chars/{name}.webp",
            avatar=f"assets/fields/{field}/avatars/{name}.webp",
            w=full.width,
            h=full.height,
            color=color,
            hue=hue,
        )
    elif kind == "arena":
        w, h = im.size
        # Crop bottom strip first on source resolution to cleanly exclude bottom-right watermark
        crop_bot = round(h * 0.11)
        target_src_h = round(w * ARENA_H / ARENA_W)
        top = max(0, h - crop_bot - target_src_h)
        cropped = im.convert("RGB").crop((0, top, w, min(h, top + target_src_h)))
        full = cropped.resize((ARENA_W, ARENA_H), Image.LANCZOS)
        name = f"a{idx:02d}"
        save_webp(full, f"{out}/arenas/{name}.webp", 80)
        thumb = full.resize((480, round(480 * ARENA_H / ARENA_W)), Image.LANCZOS)
        save_webp(thumb, f"{out}/arenas/{name}_thumb.webp", 76)
        lum = float(np.asarray(full.resize((64, 30)).convert("L")).mean() / 255)
        color, hue = dominant_color(full.resize((96, 45)).convert("RGBA"))
        rec.update(
            file=f"assets/fields/{field}/arenas/{name}.webp",
            fileHalf=f"assets/fields/{field}/arenas/{name}_thumb.webp",
            thumb=f"assets/fields/{field}/arenas/{name}_thumb.webp",
            lum=round(lum, 3),
            color=color,
            hue=round(hue, 1),
        )
    else:
        im = erase_sparkle(im)
        bbox = im.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox()
        if not bbox:
            return None
        im = im.crop(bbox)
        scale = min(1.0, 768 / max(im.width, im.height))
        im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
        name = f"v{idx:02d}"
        save_webp(im, f"{out}/vfx/{name}.webp", 82)
        color, hue = dominant_color(im.resize((96, max(1, int(96 * im.height / im.width)))))
        rec.update(
            file=f"assets/fields/{field}/vfx/{name}.webp",
            w=im.width,
            h=im.height,
            shape="beam" if im.width / max(1, im.height) > 2.0 else "slash",
            color=color,
            hue=round(hue, 1),
        )
    rec["kind"] = kind
    rec["field"] = field
    return rec


def normalise_questions(src_root):
    out_dir = os.path.join(PUB, "data", "questions")
    os.makedirs(out_dir, exist_ok=True)
    stats = {}
    for field, (_, qdir) in FIELDS.items():
        data = json.load(open(os.path.join(src_root, qdir, "all_1000_questions.json"), encoding="utf-8"))
        qs = data["questions"] if isinstance(data, dict) else data
        clean, seen = [], set()
        for q in qs:
            opts = q.get("options") or []
            ci = q.get("correct_index")
            if len(opts) != 4 or not isinstance(ci, int) or not 0 <= ci < 4 or q["id"] in seen:
                continue
            seen.add(q["id"])
            clean.append(
                {
                    k: q.get(k)
                    for k in (
                        "id",
                        "theme",
                        "subject_id",
                        "subject_name",
                        "region",
                        "difficulty",
                        "question",
                        "options",
                        "correct_index",
                        "explanation",
                    )
                }
            )
        json.dump(
            clean,
            open(os.path.join(out_dir, f"{field}.json"), "w", encoding="utf-8"),
            ensure_ascii=False,
            separators=(",", ":"),
        )
        stats[field] = len(clean)
    return stats


def contact_sheet(recs, path, kind):
    th = 180 if kind == "char" else 220
    tw = th if kind == "char" else int(th * 19 / 9)
    cols = 5
    rows = (len(recs) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tw, rows * (th + 26)), (36, 38, 46))
    d = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 18)
    except OSError:
        font = ImageFont.load_default()
    for i, r in enumerate(recs):
        im = Image.open(os.path.join(PUB, r["file"])).convert("RGBA")
        im.thumbnail((tw, th))
        x, y = (i % cols) * tw, (i // cols) * (th + 26)
        sheet.paste(im, (x + (tw - im.width) // 2, y + 26), im)
        d.text((x + 6, y + 3), f"#{r['idx']}", fill=(255, 220, 80), font=font)
    sheet.save(path, quality=78)


def hash_group_key(path):
    return re.sub(r"( \(\d+\))?\.png$", "", os.path.basename(path))


def main():
    src_root = sys.argv[1]
    sheets = sys.argv[sys.argv.index("--sheets") + 1] if "--sheets" in sys.argv else None
    only_field = sys.argv[sys.argv.index("--only-field") + 1] if "--only-field" in sys.argv else None
    target_fields = {only_field: FIELDS[only_field]} if only_field else FIELDS

    jobs = []
    for field, (folder, _) in target_fields.items():
        files = sorted(glob.glob(os.path.join(src_root, "GAME MOI", folder, "*.png")))
        counters = {"char": 0, "arena": 0, "vfx": 0}
        with ProcessPoolExecutor() as ex:
            kinds = [k for k, _ in ex.map(classify, files)]
        # Generation batches share a hash prefix: apply majority vote among transparent (char/vfx) items
        group_votes = {}
        for f, k in zip(files, kinds):
            if k in ("char", "vfx"):
                group_votes.setdefault(hash_group_key(f), Counter())[k] += 1
        refined = []
        for f, k in zip(files, kinds):
            if k in ("char", "vfx"):
                votes = group_votes[hash_group_key(f)]
                if len(votes) > 1:
                    k = votes.most_common(1)[0][0]
            refined.append(k)
        for f, k in zip(files, refined):
            counters[k] += 1
            jobs.append((field, k, f, counters[k]))
        print(field, counters, flush=True)

    for field in target_fields:
        shutil.rmtree(os.path.join(PUB, "assets", "fields", field), ignore_errors=True)
    with ProcessPoolExecutor() as ex:
        new_recs = [r for r in ex.map(process, jobs, chunksize=2) if r]

    raw_path = os.path.join(ROOT, "tools", "out", "raw_catalog.json")
    os.makedirs(os.path.dirname(raw_path), exist_ok=True)
    if only_field and os.path.exists(raw_path):
        existing = json.load(open(raw_path, encoding="utf-8"))
        recs = [r for r in existing if r["field"] != only_field] + new_recs
    else:
        recs = new_recs
    json.dump(recs, open(raw_path, "w", encoding="utf-8"), indent=1)

    if not only_field:
        print("questions:", normalise_questions(src_root), flush=True)
        ui_src = os.path.join(src_root, "ui_assets_quiz_fighting_19_9", "ui_assets_quiz_fighting_19_9")
        ui_dst = os.path.join(PUB, "assets", "ui")
        shutil.rmtree(ui_dst, ignore_errors=True)
        shutil.copytree(ui_src, ui_dst, ignore=shutil.ignore_patterns("*.html", "README.md", "mockup_*"))

    if sheets:
        os.makedirs(sheets, exist_ok=True)
        for field in target_fields:
            for kind in ("char", "arena"):
                rs = [r for r in recs if r["field"] == field and r["kind"] == kind]
                if rs:
                    contact_sheet(rs, os.path.join(sheets, f"{field}_{kind}.jpg"), kind)
    print("done", len(recs), flush=True)


if __name__ == "__main__":
    main()
