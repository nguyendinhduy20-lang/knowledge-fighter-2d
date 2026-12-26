#!/usr/bin/env python3
"""
Ingests the 4 new knowledge fields (finance, mythology, ocean, wildlife) from
/home/antigravity/GAME_MOI/UPDATE_GAME_MOI into client/public/ and merges them
idempotently into client/public/data/assets_catalog.json.
"""
import json
import os
import shutil
from collections import Counter, deque
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageFilter

REPO = "/home/antigravity/knowledge-fighter"
PUB = os.path.join(REPO, "client", "public")
DL_ROOT = "/home/antigravity/GAME_MOI/UPDATE_GAME_MOI"

ARENA_W, ARENA_H = 1600, 758  # exact 19:9 crisp stage

FIELD_SPECS = {
    "finance": {
        "base": "Finance/Finance",
        "mp3": "Finance/Apex Ticker.mp3",
        "manifest": "Finance__Finance__manifest_finance.json",
        "domain_label": "Kinh Tế & Tài Chính",
        "passive_prefix": "Đòn Bẩy",
        "tactical_prefix": "Chiến Lược",
    },
    "mythology": {
        "base": "Mythology/Mythology",
        "mp3": "Mythology/Mythic Duel.mp3",
        "manifest": "Mythology__Mythology__manifest_mythology.json",
        "domain_label": "Thần Thoại & Truyền Thuyết",
        "passive_prefix": "Thần Lực",
        "tactical_prefix": "Khải Huyền",
    },
    "ocean": {
        "base": "Ocean/Ocean",
        "mp3": "Ocean/Oceanic Arena.mp3",
        "manifest": "Ocean__Ocean__manifest_ocean.json",
        "domain_label": "Hải Dương Học",
        "passive_prefix": "Hải Triều",
        "tactical_prefix": "Độc Chiêu Biển",
    },
    "wildlife": {
        "base": "Wildlife/Wildlife",
        "mp3": "Wildlife/Jungle Clash.mp3",
        "manifest": "Wildlife__Wildlife__manifest_wildlife.json",
        "domain_label": "Thế Giới Hoang Dã",
        "passive_prefix": "Bản Năng",
        "tactical_prefix": "Sinh Tồn",
    },
}

ROLE_TO_ARCHETYPE = {
    "bruiser": "Đấu Sĩ",
    "tech_bruiser": "Đấu Sĩ",
    "all_rounder": "Đấu Sĩ",
    "balanced_legend": "Đấu Sĩ",
    "tank": "Đỡ Đòn",
    "juggernaut": "Đỡ Đòn",
    "vanguard": "Đỡ Đòn",
    "assassin": "Sát Thủ",
    "speedster": "Sát Thủ",
    "trickster": "Sát Thủ",
    "burst": "Xạ Thủ",
    "marksman": "Xạ Thủ",
    "nuker": "Xạ Thủ",
    "mage": "Pháp Sư",
    "control": "Pháp Sư",
    "controller": "Pháp Sư",
    "zoner": "Pháp Sư",
    "scholar": "Pháp Sư",
    "support": "Hỗ Trợ",
    "support_burst": "Hỗ Trợ",
    "sustain": "Hỗ Trợ",
    "tactician": "Hỗ Trợ",
    "tactical": "Hỗ Trợ",
}

ARCHETYPE_STATS = {
    "Đấu Sĩ": {"atk": 88, "def": 79, "spd": 81, "iq": 81},
    "Pháp Sư": {"atk": 83, "def": 74, "spd": 78, "iq": 92},
    "Sát Thủ": {"atk": 87, "def": 71, "spd": 92, "iq": 80},
    "Xạ Thủ": {"atk": 88, "def": 73, "spd": 86, "iq": 84},
    "Đỡ Đòn": {"atk": 79, "def": 92, "spd": 74, "iq": 82},
    "Hỗ Trợ": {"atk": 77, "def": 84, "spd": 80, "iq": 90},
}


def save_webp(im, path, q=82):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "WEBP", quality=q, method=5)


def dominant_color(rgba):
    a = np.asarray(rgba).reshape(-1, 4).astype(np.float32)
    m = a[:, 3] > 128
    px = a[m][:, :3] / 255.0
    if len(px) == 0:
        return "#888888"
    mx, mn = px.max(1), px.min(1)
    sat = mx - mn
    wgt = sat ** 2 + 1e-3
    mean = (px * wgt[:, None]).sum(0) / wgt.sum()
    r, g, b = [int(max(0, min(255, c * 255))) for c in mean]
    return "#%02x%02x%02x" % (r, g, b)


def key_black_vfx_to_rgba(im):
    """
    Converts an additive VFX image on a solid black background into a crisp transparent RGBA sprite:
    - Removes bottom-right generator sparkle first
    - Converts all exterior & interior black voids smoothly to transparent alpha via brightness/saturation energy
    - Protects thin interior dark comic ink strokes sandwiched inside bright artwork (e.g. rocks, animal stripes)
    - Applies a soft edge feather only on image borders where energy touches the frame so beams/flames never show rectangular cuts
    - Unpremultiplies semi-transparent glow pixels so colors stay vivid over bright arenas
    """
    arr = np.array(im.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape

    # Erase bottom-right sparkle watermark on black bg
    arr[int(h * 0.80):, int(w * 0.87):] = 0.0

    max_c = arr.max(axis=2)
    min_c = arr.min(axis=2)
    sat = max_c - min_c
    energy = np.maximum(max_c, sat * 1.15)

    # Protect thin comic ink strokes inside bright solid matter (morphological closing at half-res bridges ~10px strokes
    # while leaving larger black voids between rings/trails completely un-bridged!)
    sh, sw = max(1, h // 2), max(1, w // 2)
    e_small = np.array(Image.fromarray(np.clip(energy, 0, 255).astype(np.uint8)).resize((sw, sh), Image.BILINEAR))
    bright = (e_small > 80).astype(np.uint8) * 255
    closed_img = Image.fromarray(bright).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))
    ink_protect = (np.asarray(closed_img.resize((w, h), Image.BILINEAR)) > 128) & (energy < 45)
    # Never protect pixels near frame borders so edge-clipped flames cannot leave black rectangles
    ink_protect[:24, :] = False
    ink_protect[-24:, :] = False
    ink_protect[:, :24] = False
    ink_protect[:, -24:] = False

    # Smooth energy-to-alpha mapping
    a = np.clip((energy - 12.0) / 108.0, 0.0, 1.0) ** 0.72
    a = np.where(ink_protect, np.maximum(a, 0.92), a)

    # Soft border feather on any edge touched by visible energy
    edge_fade = np.ones((h, w), dtype=np.float32)
    fpx = 44
    ramp_e = np.linspace(0.0, 1.0, fpx, dtype=np.float32) ** 0.8
    if (energy[:, :4] > 28).mean() > 0.03:
        edge_fade[:, :fpx] *= ramp_e[None, :]
    if (energy[:, -4:] > 28).mean() > 0.03:
        edge_fade[:, -fpx:] *= ramp_e[::-1][None, :]
    if (energy[:4, :] > 28).mean() > 0.03:
        edge_fade[:fpx, :] *= ramp_e[:, None]
    if (energy[-4:, :] > 28).mean() > 0.03:
        edge_fade[-fpx:, :] *= ramp_e[::-1, None]
    a *= edge_fade

    # Unpremultiply RGB in semi-transparent glow pixels so neon/fire colors stay vivid with zero dark fringe
    unpremul = (~ink_protect) & (a > 0.01) & (a < 0.99)
    denom = np.maximum(a, 0.16)[..., None]
    rgb = np.where(unpremul[..., None], np.clip(arr / denom, 0.0, 255.0), arr)

    out = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), np.clip(a * 255.0, 0, 255).astype(np.uint8)])
    return Image.fromarray(out, "RGBA")


def process_image_job(job):
    kind = job["kind"]
    field = job["field"]
    src = job["src"]
    out_dir = os.path.join(PUB, "assets", "fields", field)

    if kind == "char":
        im = Image.open(src).convert("RGBA")
        bbox = im.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox()
        if bbox:
            im = im.crop(bbox)
        scale = min(1.0, 720 / max(1, im.height))
        full = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
        name = f"c{job['idx']:02d}"
        save_webp(full, f"{out_dir}/chars/{name}.webp", 82)

        # Head-centered square avatar (top ~30%)
        a = np.asarray(full)[:, :, 3]
        top = a[: max(1, int(full.height * 0.24))]
        cols = np.nonzero(top.sum(0) > 0)[0]
        cx = int(cols.mean()) if len(cols) else full.width // 2
        rows = np.nonzero(a.sum(1) > 0)[0]
        y0 = int(rows[0]) if len(rows) else 0
        size = max(64, int(full.height * 0.31))
        box = (cx - size // 2, max(0, y0 - size // 12), cx + size // 2, max(0, y0 - size // 12) + size)
        av = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        av.paste(full.crop(box), (0, 0))
        av = av.resize((220, 220), Image.LANCZOS)
        save_webp(av, f"{out_dir}/avatars/{name}.webp", 84)
        color = dominant_color(full.resize((128, max(1, int(128 * full.height / max(1, full.width))))))
        return {
            "kind": "char",
            "field": field,
            "idx": job["idx"],
            "file": f"assets/fields/{field}/chars/{name}.webp",
            "avatar": f"assets/fields/{field}/avatars/{name}.webp",
            "color": color,
        }

    if kind == "vfx":
        im = Image.open(src)
        rgba = key_black_vfx_to_rgba(im)
        bbox = rgba.getchannel("A").point(lambda v: 255 if v > 14 else 0).getbbox()
        if bbox:
            rgba = rgba.crop(bbox)
        scale = min(1.0, 720 / max(1, rgba.width, rgba.height))
        rgba = rgba.resize((max(1, round(rgba.width * scale)), max(1, round(rgba.height * scale))), Image.LANCZOS)
        name = f"v{job['vidx']:02d}"
        save_webp(rgba, f"{out_dir}/vfx/{name}.webp", 80)
        color = dominant_color(rgba.resize((96, max(1, int(96 * rgba.height / max(1, rgba.width))))))
        shape = "beam" if (job["slot"] == 1 or rgba.width / max(1, rgba.height) > 1.8) else "slash"
        return {
            "kind": "vfx",
            "field": field,
            "idx": job["idx"],
            "slot": job["slot"],
            "file": f"assets/fields/{field}/vfx/{name}.webp",
            "shape": shape,
            "color": color,
        }

    if kind == "arena":
        im = Image.open(src).convert("RGB")
        w, h = im.size
        # Source is 21:9 (1493x640) with sparkle in bottom-right; crop left-aligned 19:9 to keep 100% floor & remove sparkle!
        target_w = min(w, round(h * ARENA_W / ARENA_H))
        cropped = im.crop((0, 0, target_w, h))
        full = cropped.resize((ARENA_W, ARENA_H), Image.LANCZOS)
        name = f"a{job['idx']:02d}"
        save_webp(full, f"{out_dir}/arenas/{name}.webp", 78)
        thumb = full.resize((480, round(480 * ARENA_H / ARENA_W)), Image.LANCZOS)
        save_webp(thumb, f"{out_dir}/arenas/{name}_thumb.webp", 74)
        lum = float(np.asarray(full.resize((64, 30)).convert("L")).mean() / 255)
        color = dominant_color(full.resize((96, 45)).convert("RGBA"))
        return {
            "kind": "arena",
            "field": field,
            "idx": job["idx"],
            "file": f"assets/fields/{field}/arenas/{name}.webp",
            "thumb": f"assets/fields/{field}/arenas/{name}_thumb.webp",
            "lum": round(lum, 3),
            "color": color,
        }

    if kind == "cover":
        im = Image.open(src).convert("RGB")
        w, h = im.size
        # Crop cleanly to 4:3 (trimming right side slightly if 16:9 to drop any corner sparkle)
        target_ratio = 4 / 3
        if w / h > target_ratio:
            nw = round(h * target_ratio)
            # Slightly left-of-center to avoid bottom-right sparkle on 16:9 images
            x0 = max(0, min(w - nw, round((w - nw) * 0.35)))
            im = im.crop((x0, 0, x0 + nw, h))
        else:
            nh = round(w / target_ratio)
            im = im.crop((0, 0, w, min(h, nh)))
        im = im.resize((960, 720), Image.LANCZOS)
        save_webp(im, os.path.join(PUB, "assets", "neo_comic", "covers", f"{field}.webp"), 82)
        return {"kind": "cover", "field": field}

    if kind == "icon":
        im = Image.open(src).convert("RGBA")
        ia = np.array(im, dtype=np.uint8)
        ih, iw, _ = ia.shape
        # Remove tiny pale-grey generator sparkle sitting outside the rounded icon in the bottom-right corner
        cy0, cx0 = int(ih * 0.84), int(iw * 0.84)
        corner = ia[cy0:, cx0:]
        c_max = corner[:, :, :3].max(axis=2)
        c_min = corner[:, :, :3].min(axis=2)
        sparkle = (c_min > 175) & ((c_max - c_min) < 40)
        corner[sparkle, 3] = 0
        ia[cy0:, cx0:] = corner
        im = Image.fromarray(ia, "RGBA")
        bbox = im.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox()
        if bbox:
            im = im.crop(bbox)
        canvas = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        im.thumbnail((236, 236), Image.LANCZOS)
        canvas.paste(im, ((256 - im.width) // 2, (256 - im.height) // 2), im)
        save_webp(canvas, os.path.join(PUB, "assets", "neo_comic", "icons", f"{field}.webp"), 88)
        return {"kind": "icon", "field": field}

    raise ValueError(f"Unknown job kind: {kind}")


def main():
    jobs = []
    manifests = {}
    q_keys = ("id", "theme", "subject_id", "subject_name", "region", "difficulty", "question", "options", "correct_index", "explanation")

    for field, spec in FIELD_SPECS.items():
        mf = json.load(open(os.path.join(DL_ROOT, "meta", spec["manifest"]), encoding="utf-8"))
        manifests[field] = mf
        base_fs = os.path.join(DL_ROOT, "files", spec["base"])

        # Copy battle MP3
        mp3_src = os.path.join(DL_ROOT, "files", spec["mp3"])
        mp3_dst = os.path.join(PUB, "assets", "music", f"{field}.mp3")
        os.makedirs(os.path.dirname(mp3_dst), exist_ok=True)
        shutil.copy2(mp3_src, mp3_dst)

        # Normalize & validate 5,000 questions
        q_src = os.path.join(base_fs, mf["ngan_hang_cau_hoi"]["tong_hop_json"])
        raw_q = json.load(open(q_src, encoding="utf-8"))
        qs = raw_q["questions"] if isinstance(raw_q, dict) else raw_q
        clean_qs, seen_ids = [], set()
        for q in qs:
            qid = q.get("id")
            opts = q.get("options") or []
            ci = q.get("correct_index")
            diff = q.get("difficulty")
            assert qid and qid not in seen_ids, f"{field}: dup/missing id {qid}"
            assert len(opts) == 4 and all(isinstance(o, str) and o.strip() for o in opts), f"{field}: bad opts {qid}"
            assert len(set(o.strip().lower() for o in opts)) == 4, f"{field}: dup opts {qid}"
            assert ci in (0, 1, 2, 3), f"{field}: bad correct_index {qid}"
            assert diff in ("easy", "medium", "hard"), f"{field}: bad diff {qid}"
            seen_ids.add(qid)
            clean_qs.append({k: q.get(k) for k in q_keys})
        assert len(clean_qs) == 5000, f"{field}: expected 5000 qs, got {len(clean_qs)}"
        q_out = os.path.join(PUB, "data", "questions", f"{field}.json")
        with open(q_out, "w", encoding="utf-8") as wf:
            json.dump(clean_qs, wf, ensure_ascii=False, separators=(",", ":"))
        print(f"[Q] {field:9s}: 5,000 validated questions -> {os.path.getsize(q_out)/1048576:.2f} MB", flush=True)

        # Queue image processing jobs
        jobs.append({"kind": "cover", "field": field, "src": os.path.join(base_fs, mf["giao_dien"]["anh_dai_dien"])})
        jobs.append({"kind": "icon", "field": field, "src": os.path.join(base_fs, mf["giao_dien"]["icon_512"])})

        for ch in mf["danh_sach_nhan_vat_va_san_dau"]:
            idx = int(ch["stt"])
            jobs.append({"kind": "char", "field": field, "idx": idx, "src": os.path.join(base_fs, ch["anh_nhan_vat"])})
            jobs.append({"kind": "vfx", "field": field, "idx": idx, "slot": 0, "vidx": idx * 2 - 1, "src": os.path.join(base_fs, ch["danh_thuong"]["tep_hieu_ung"])})
            jobs.append({"kind": "vfx", "field": field, "idx": idx, "slot": 1, "vidx": idx * 2, "src": os.path.join(base_fs, ch["tuyet_chieu"]["tep_hieu_ung"])})
            jobs.append({"kind": "arena", "field": field, "idx": idx, "src": os.path.join(base_fs, ch["san_dau"]["tep_anh"])})

    print(f"Processing {len(jobs)} images in parallel...", flush=True)
    results = []
    with ProcessPoolExecutor(max_workers=4) as ex:
        for res in ex.map(process_image_job, jobs):
            results.append(res)
    print(f"Processed all {len(results)} WebP images ✓", flush=True)

    # Index processed results
    char_res = {(r["field"], r["idx"]): r for r in results if r["kind"] == "char"}
    arena_res = {(r["field"], r["idx"]): r for r in results if r["kind"] == "arena"}
    vfx_res = {(r["field"], r["idx"], r["slot"]): r for r in results if r["kind"] == "vfx"}

    # Load existing assets_catalog.json and preserve all 8 existing fields untouched
    cat_path = os.path.join(PUB, "data", "assets_catalog.json")
    catalog = json.load(open(cat_path, encoding="utf-8"))
    new_field_set = set(FIELD_SPECS.keys())
    catalog["characters"] = [c for c in catalog["characters"] if c["field"] not in new_field_set]
    catalog["arenas"] = [a for a in catalog["arenas"] if a["field"] not in new_field_set]
    for nf in new_field_set:
        catalog["vfx"].pop(nf, None)

    MYTHOLOGY_MOVES = {
        1: ("Thiết Quyền Lôi Động", "Liệt Hỏa Phù Đổng"),
        2: ("Địa Chấn Tản Viên", "Dời Non Lấp Bể"),
        3: ("Long Trảo Cuộn Sóng", "Thủy Long Lạc Việt"),
        4: ("Tia Chớp Olympus", "Lôi Đình Phán Quyết"),
        5: ("Quang Thuẫn Trí Tuệ", "Ánh Sáng Aegis"),
        6: ("Độc Ảnh Bạch Xà", "Ánh Nhìn Hóa Đá"),
        7: ("Mũi Băng Phương Bắc", "Bão Tuyết Vĩnh Cửu"),
        8: ("Lông Vũ Ánh Sáng", "Đôi Cánh Valhalla"),
        9: ("Nanh Băng Xé Xích", "Hoàng Hôn Chư Thần"),
        10: ("Cán Cân Linh Hồn", "Phán Quyết Minh Giới"),
        11: ("Nhật Quang Thiêu Đốt", "Vòng Tròn Mặt Trời Vĩnh Cửu"),
        12: ("Móng Vuốt Hoàng Sa", "Vũ Điệu Cát Vàng"),
        13: ("Cân Đẩu Vân Kích", "Đại Náo Thiên Cung"),
        14: ("Nhật Luân Chiếu Rọi", "Thái Dương Khai Thiên"),
        15: ("Lông Lửa Tái Sinh", "Niết Bàn Hỏa Vũ"),
    }

    # Build clean catalog entries for all 4 new fields
    for field, spec in FIELD_SPECS.items():
        mf = manifests[field]
        field_vfx_list = []
        for ch in mf["danh_sach_nhan_vat_va_san_dau"]:
            idx = int(ch["stt"])
            name = ch["ten_tieng_viet"]
            role_raw = str(ch.get("vai_tro", "bruiser")).lower()
            archetype = ROLE_TO_ARCHETYPE.get(role_raw, "Đấu Sĩ")
            base_s = ARCHETYPE_STATS[archetype]
            # Slight deterministic per-fighter variation keeping balanced stats (70..96)
            jit = ((idx * 7) % 5) - 2
            stats = {
                "atk": max(70, min(96, base_s["atk"] + jit)),
                "def": max(70, min(96, base_s["def"] - jit)),
                "spd": max(70, min(96, base_s["spd"] + ((idx * 3) % 5) - 2)),
                "iq": max(72, min(96, base_s["iq"] + ((idx * 5) % 5) - 2)),
            }

            fallback_moves = MYTHOLOGY_MOVES.get(idx) if field == "mythology" else None
            basic_move = (ch["danh_thuong"].get("ten") or (fallback_moves[0] if fallback_moves else f"Liên Kích {name}")).strip()
            ult_move = (ch["tuyet_chieu"].get("ten") or (fallback_moves[1] if fallback_moves else f"Tuyệt Kỹ {name}")).strip()
            assert basic_move and ult_move and "None" not in basic_move and "None" not in ult_move, f"Bad moves for {field}:{idx}"
            mid_move = f"Liên Hoàn {basic_move}"
            heavy_move = f"Phá Giáp {basic_move}"

            context_tag = (
                ch.get("nhom_linh_vuc")
                or ch.get("nen_than_thoai")
                or ch.get("nen_van_hoa")
                or ch.get("vung_bien")
                or ch.get("sinh_canh")
                or spec["domain_label"]
            )

            cr = char_res[(field, idx)]
            v0 = vfx_res[(field, idx, 0)]
            v1 = vfx_res[(field, idx, 1)]
            ar = arena_res[(field, idx)]

            field_vfx_list.append({"file": v0["file"], "shape": v0["shape"], "color": v0["color"]})
            field_vfx_list.append({"file": v1["file"], "shape": v1["shape"], "color": v1["color"]})

            catalog["characters"].append({
                "id": f"{field}:c{idx:02d}",
                "field": field,
                "name": name,
                "title": archetype,
                "bio": f"Chiến binh {archetype.lower()} đại diện nhánh {context_tag} thuộc {spec['domain_label']}.",
                "skill": basic_move,
                "ultimate": ult_move,
                "moveset": [basic_move, mid_move, heavy_move, ult_move],
                "skills": {
                    "passive": {
                        "name": f"{spec['passive_prefix']} {name.split()[-1]}",
                        "desc": f"Tăng khí thế và sát thương chuẩn xác theo chuỗi Combo trong đấu trường {spec['domain_label']}.",
                    },
                    "tactical": {
                        "name": f"{spec['tactical_prefix']} {context_tag.split('&')[0].strip()}",
                        "desc": f"Tích Nộ nhanh khi trả lời PERFECT (<30% thời gian) để tung {ult_move}.",
                    },
                },
                "stats": stats,
                "image": cr["file"],
                "imageHalf": cr["file"],
                "avatar": cr["avatar"],
                "color": cr["color"],
                "vfx": [v0["file"], v1["file"]],
                "free": idx <= 4,
                "price": 0 if idx <= 4 else 350,
            })

            arena_name = ch["san_dau"]["ten"]
            catalog["arenas"].append({
                "id": f"{field}:a{idx:02d}",
                "field": field,
                "name": arena_name,
                "desc": f"Đấu trường đặc trưng của {name} — nhánh {context_tag} ({spec['domain_label']}).",
                "image": ar["file"],
                "imageHalf": ar["thumb"],
                "thumb": ar["thumb"],
                "lum": ar["lum"],
                "color": ar["color"],
                "free": idx <= 4,
                "price": 0 if idx <= 4 else 250,
            })

        catalog["vfx"][field] = field_vfx_list

    catalog["version"] = max(5, int(catalog.get("version", 5)))
    with open(cat_path, "w", encoding="utf-8") as wf:
        json.dump(catalog, wf, ensure_ascii=False, indent=2)

    free_c = sum(1 for c in catalog["characters"] if c["free"])
    free_a = sum(1 for a in catalog["arenas"] if a["free"])
    print(
        f"\nCATALOG UPDATED (v{catalog['version']}): "
        f"{len(catalog['characters'])} chars ({free_c} free), "
        f"{len(catalog['arenas'])} arenas ({free_a} free), "
        f"{len(catalog['vfx'])} fields VFX ✓",
    )


if __name__ == "__main__":
    main()
