#!/usr/bin/env python3
"""
Process complete Theme #14 (World History -> 'history') and Theme #15 (Geography & Wonders -> 'geo')
from Google Drive masters into production WebP, MP3, JSON questions, and assets_catalog.json.
"""
import collections
import glob
import json
import os
import subprocess
import time
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = "/home/antigravity/knowledge-fighter"
WH_RAW = "/home/antigravity/GAME_MOI/WorldHistory"
GEO_RAW = "/home/antigravity/GAME_MOI/Geo"
MAN_DIR = "/home/antigravity/GAME_MOI/History_Geo_manifests"
MATH_VFX_RAW = "/home/antigravity/GAME_MOI/Math_45_assets/vfx_raw"
CATALOG_PATH = os.path.join(ROOT, "client/public/data/assets_catalog.json")
QA_DIR = "/tmp/hg_audit"

SOLID_OUTLINE_STYLES = {3, 15}  # 1930s Cartoon (#03) & Claymation (#15)
PIXEL_ART_STYLES = {1}          # Pixel Art (#01)

HISTORY_PALETTE = [
    "#F59E0B", "#DC2626", "#16A34A", "#38BDF8", "#0284C7",
    "#F472B6", "#FACC15", "#D97706", "#0EA5E9", "#F97316",
    "#EF4444", "#B91C1C", "#22C55E", "#60A5FA", "#A855F7",
]
GEO_PALETTE = [
    "#10B981", "#F59E0B", "#0EA5E9", "#38BDF8", "#EA580C",
    "#F43F5E", "#60A5FA", "#D97706", "#06B6D4", "#F97316",
    "#EAB308", "#93C5FD", "#34D399", "#22C55E", "#14B8A6",
]


def extract_star_alpha(ref_path: str, y0: int, y1: int, x0: int, x1: int, noise_floor: float = 0.015) -> np.ndarray:
    arr = np.array(Image.open(ref_path).convert("RGB"), dtype=np.float32)
    patch = arr[y0:y1, x0:x1]
    alpha = patch.mean(axis=2) / 255.0
    alpha[alpha < noise_floor] = 0.0
    return np.clip(alpha, 0.0, 0.92)


def unblend_star_rgb(arr_f: np.ndarray, star_alpha: np.ndarray, y0: int, y1: int, x0: int, x1: int) -> np.ndarray:
    out = arr_f.copy()
    patch = out[y0:y1, x0:x1]
    a = star_alpha[:, :, None]
    mask = a > 0.0
    restored = (patch - 255.0 * a) / np.maximum(1.0 - a, 0.08)
    out[y0:y1, x0:x1] = np.where(mask, np.clip(restored, 0.0, 255.0), patch)
    return out


def remove_rgba_star(im: Image.Image, star_alpha: np.ndarray, y0: int, y1: int, x0: int, x1: int) -> Image.Image:
    """Removes a bottom-right Gemini star from an RGBA sprite/VFX cleanly (erasing transparent star or unblending if over art)."""
    arr = np.array(im.convert("RGBA"), dtype=np.float32)
    patch = arr[y0:y1, x0:x1]
    a_star = star_alpha
    # Where underlying image was transparent, pixel alpha is closely proportional to star alpha (<= 160); wipe to 0
    # Where underlying artwork exists (alpha > 165), mathematically unblend the white star!
    is_star = a_star > 0.015
    a_obs = patch[:, :, 3] / 255.0
    over_empty = is_star & (a_obs < 0.62)
    over_art = is_star & (~over_empty)

    # Wipe empty-zone star pixels
    patch[:, :, 3] = np.where(over_empty, 0.0, patch[:, :, 3])
    # Unblend star over solid artwork
    a3 = a_star[:, :, None]
    restored_rgb = (patch[:, :, :3] - 255.0 * a3) / np.maximum(1.0 - a3, 0.08)
    patch[:, :, :3] = np.where(over_art[:, :, None], np.clip(restored_rgb, 0.0, 255.0), patch[:, :, :3])
    arr[y0:y1, x0:x1] = patch
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")


def erase_corner_floating_star_rgba(im: Image.Image, corner_size: int = 120) -> Image.Image:
    """Erases any isolated floating component inside the bottom-right corner of an RGBA image."""
    arr = np.array(im.convert("RGBA"))
    h, w, _ = arr.shape
    y0 = max(0, h - corner_size)
    x0 = max(0, w - corner_size)
    roi = arr[y0:h, x0:w, 3] > 12
    # Keep only components touching the top or left boundary of the corner ROI (connected to main artwork)
    rh, rw = roi.shape
    keep = np.zeros_like(roi)
    q = collections.deque()
    for x in range(rw):
        if roi[0, x] and not keep[0, x]:
            keep[0, x] = True
            q.append((0, x))
    for y in range(rh):
        if roi[y, 0] and not keep[y, 0]:
            keep[y, 0] = True
            q.append((y, 0))
    while q:
        y, x = q.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < rh and 0 <= nx < rw and roi[ny, nx] and not keep[ny, nx]:
                keep[ny, nx] = True
                q.append((ny, nx))
    floating = roi & (~keep)
    arr[y0:h, x0:w, 3] = np.where(floating, 0, arr[y0:h, x0:w, 3])
    return Image.fromarray(arr, mode="RGBA")


def flood_fill_bg_color(rgb_u8: np.ndarray, dist_thresh: float = 30.0) -> np.ndarray:
    """Flood-fills uniform studio backdrop from the 4 edges using median border color."""
    h, w, _ = rgb_u8.shape
    border = np.concatenate([rgb_u8[0, :], rgb_u8[-1, :], rgb_u8[:, 0], rgb_u8[:, -1]], axis=0).astype(np.float32)
    ref = np.median(border, axis=0)
    diff = np.sqrt(np.sum((rgb_u8.astype(np.float32) - ref[None, None, :]) ** 2, axis=2))
    is_bg_cand = diff <= dist_thresh

    bg = np.zeros((h, w), dtype=bool)
    q = collections.deque()
    for x in range(w):
        if is_bg_cand[0, x] and not bg[0, x]:
            bg[0, x] = True
            q.append((0, x))
        if is_bg_cand[h - 1, x] and not bg[h - 1, x]:
            bg[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not bg[y, 0]:
            bg[y, 0] = True
            q.append((y, 0))
        if is_bg_cand[y, w - 1] and not bg[y, w - 1]:
            bg[y, w - 1] = True
            q.append((y, w - 1))
    while q:
        y, x = q.popleft()
        if y > 0 and is_bg_cand[y - 1, x] and not bg[y - 1, x]:
            bg[y - 1, x] = True
            q.append((y - 1, x))
        if y + 1 < h and is_bg_cand[y + 1, x] and not bg[y + 1, x]:
            bg[y + 1, x] = True
            q.append((y + 1, x))
        if x > 0 and is_bg_cand[y, x - 1] and not bg[y, x - 1]:
            bg[y, x - 1] = True
            q.append((y, x - 1))
        if x + 1 < w and is_bg_cand[y, x + 1] and not bg[y, x + 1]:
            bg[y, x + 1] = True
            q.append((y, x + 1))
    return bg


def key_slate_studio_bg(im: Image.Image, dist_thresh: float = 29.0) -> Image.Image:
    """Removes uniform studio slate backdrop from opaque fighter PNGs & erases floating bottom-right star."""
    rgb_u8 = np.array(im.convert("RGB"))
    bg = flood_fill_bg_color(rgb_u8, dist_thresh=dist_thresh)
    fg = (~bg).astype(np.uint8) * 255
    soft = np.array(Image.fromarray(fg, mode="L").filter(ImageFilter.GaussianBlur(radius=0.9)), dtype=np.float32) / 255.0
    alpha = np.where(bg, 0.0, np.clip(soft * 1.35, 0.0, 1.0))

    rgba = np.zeros((rgb_u8.shape[0], rgb_u8.shape[1], 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb_u8
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    out = Image.fromarray(rgba, mode="RGBA")
    # Erase any floating bottom-right Gemini star left behind after background removal!
    return erase_corner_floating_star_rgba(out, corner_size=150)


def key_black_solid_vfx(arr_f: np.ndarray) -> Image.Image:
    rgb_u8 = np.clip(arr_f, 0, 255).astype(np.uint8)
    h, w, _ = rgb_u8.shape
    dark = rgb_u8.max(axis=2) <= 24
    bg = np.zeros((h, w), dtype=bool)
    q = collections.deque()
    for x in range(w):
        if dark[0, x] and not bg[0, x]:
            bg[0, x] = True; q.append((0, x))
        if dark[h - 1, x] and not bg[h - 1, x]:
            bg[h - 1, x] = True; q.append((h - 1, x))
    for y in range(h):
        if dark[y, 0] and not bg[y, 0]:
            bg[y, 0] = True; q.append((y, 0))
        if dark[y, w - 1] and not bg[y, w - 1]:
            bg[y, w - 1] = True; q.append((y, w - 1))
    while q:
        y, x = q.popleft()
        if y > 0 and dark[y - 1, x] and not bg[y - 1, x]: bg[y - 1, x] = True; q.append((y - 1, x))
        if y + 1 < h and dark[y + 1, x] and not bg[y + 1, x]: bg[y + 1, x] = True; q.append((y + 1, x))
        if x > 0 and dark[y, x - 1] and not bg[y, x - 1]: bg[y, x - 1] = True; q.append((y, x - 1))
        if x + 1 < w and dark[y, x + 1] and not bg[y, x + 1]: bg[y, x + 1] = True; q.append((y, x + 1))

    fg = (~bg).astype(np.uint8) * 255
    soft = np.array(Image.fromarray(fg, mode="L").filter(ImageFilter.GaussianBlur(radius=1.1)), dtype=np.float32) / 255.0
    alpha = np.where(bg, 0.0, np.clip(soft * 1.35, 0.0, 1.0))
    lum = arr_f.max(axis=2) / 255.0
    edge_zone = (~bg) & (soft < 0.92) & (lum < 0.16)
    alpha = np.where(edge_zone, np.clip(lum / 0.16, 0.0, 1.0) * alpha, alpha)

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb_u8
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def key_black_luminous_vfx(arr_f: np.ndarray, edge_feather_px: int = 24) -> Image.Image:
    h, w, _ = arr_f.shape
    lum = arr_f.max(axis=2) / 255.0
    alpha = np.clip((lum - 0.032) / 0.45, 0.0, 1.0) ** 0.80
    if edge_feather_px > 0:
        fx = np.minimum(np.arange(w), np.arange(w - 1, -1, -1)).astype(np.float32)
        fy = np.minimum(np.arange(h), np.arange(h - 1, -1, -1)).astype(np.float32)
        alpha = alpha * (np.clip(fy / edge_feather_px, 0.0, 1.0)[:, None] * np.clip(fx / edge_feather_px, 0.0, 1.0)[None, :])
    rgb_vivid = np.clip(arr_f / np.maximum(alpha[:, :, None], 0.16), 0.0, 255.0)
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb_vivid.astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def tight_crop_rgba(im: Image.Image, pad: int = 8) -> Image.Image:
    a = np.array(im.getchannel("A"))
    ys, xs = np.where(a > 14)
    if len(xs) == 0:
        return im
    w, h = im.size
    return im.crop((max(0, int(xs.min()) - pad), max(0, int(ys.min()) - pad), min(w, int(xs.max()) + pad + 1), min(h, int(ys.max()) + pad + 1)))


def cover_crop(im: Image.Image, target_w: int, target_h: int, resample=Image.LANCZOS) -> Image.Image:
    w, h = im.size
    target_ar = target_w / target_h
    cur_ar = w / h
    if cur_ar > target_ar:
        new_w = round(h * target_ar)
        x0 = (w - new_w) // 2
        im = im.crop((x0, 0, x0 + new_w, h))
    elif cur_ar < target_ar:
        new_h = round(w / target_ar)
        y0 = (h - new_h) // 2
        im = im.crop((0, y0, w, y0 + new_h))
    return im.resize((target_w, target_h), resample)


def trim_black_letterbox(im: Image.Image, thresh: int = 20) -> Image.Image:
    arr = np.array(im.convert("RGB"))
    row_max = arr.max(axis=(1, 2))
    col_max = arr.max(axis=(0, 2))
    ys = np.where(row_max > thresh)[0]
    xs = np.where(col_max > thresh)[0]
    if len(ys) == 0 or len(xs) == 0:
        return im
    return im.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))


def crisp_sharpen(im: Image.Image, percent: int = 90) -> Image.Image:
    return im.filter(ImageFilter.UnsharpMask(radius=1.0, percent=percent, threshold=3))


def make_geo_avatar(char_rgba: Image.Image, accent_hex: str) -> Image.Image:
    """Builds a crisp 256x256 upper-body combat portrait from a transparent fighter sprite."""
    cropped = tight_crop_rgba(char_rgba, pad=4)
    cw, ch = cropped.size
    # Take upper ~52% (head, shoulders, chest/weapon crest) centered horizontally
    crop_h = max(1, int(ch * 0.54))
    upper = cropped.crop((0, 0, cw, crop_h))
    # Re-tighten horizontally on upper body so head is dead-center
    ua = np.array(upper.getchannel("A"))
    ys, xs = np.where(ua > 20)
    if len(xs):
        ux0 = max(0, int(xs.min()) - 10)
        ux1 = min(cw, int(xs.max()) + 10)
        uy0 = max(0, int(ys.min()) - 8)
        upper = upper.crop((ux0, uy0, ux1, crop_h))

    # Build vibrant radial comic vignette backdrop matching fighter accent
    r_c = int(accent_hex[1:3], 16)
    g_c = int(accent_hex[3:5], 16)
    b_c = int(accent_hex[5:7], 16)
    yy, xx = np.mgrid[0:256, 0:256]
    dist = np.sqrt(((xx - 128) / 138.0) ** 2 + ((yy - 115) / 138.0) ** 2)
    t = np.clip(1.0 - dist, 0.0, 1.0) ** 1.3
    bg_arr = np.zeros((256, 256, 4), dtype=np.uint8)
    bg_arr[:, :, 0] = np.clip(14 + t * r_c * 0.72, 0, 255).astype(np.uint8)
    bg_arr[:, :, 1] = np.clip(20 + t * g_c * 0.72, 0, 255).astype(np.uint8)
    bg_arr[:, :, 2] = np.clip(36 + t * b_c * 0.72, 0, 255).astype(np.uint8)
    bg_arr[:, :, 3] = 255
    bg = Image.fromarray(bg_arr, mode="RGBA")

    # Fit portrait cleanly inside 256x256 (slight zoom-in for crisp HUD readability)
    uw, uh = upper.size
    scale = max(236 / max(1, uw), 246 / max(1, uh))
    scale = min(scale, 272 / max(1, uh))
    nw, nh = max(1, round(uw * scale)), max(1, round(uh * scale))
    upper_r = upper.resize((nw, nh), Image.LANCZOS)
    px = (256 - nw) // 2
    py = max(-6, 10)
    bg.alpha_composite(upper_r, (px, py))
    return bg.convert("RGB")


def transcode_audio(src: str, dst: str, bitrate: str) -> None:
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + ".tmp.mp3"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", src, "-vn", "-c:a", "libmp3lame", "-b:a", bitrate, "-ar", "44100", "-ac", "2", tmp],
        check=True,
    )
    os.replace(tmp, dst)


def normalize_questions(raw_path: str, out_path: str, field_id: str) -> int:
    raw = json.load(open(raw_path, encoding="utf-8"))
    qs = raw if isinstance(raw, list) else raw.get("questions", raw.get("items", []))
    out = []
    seen = set()
    for i, q in enumerate(qs):
        qid = str(q.get("id") or f"{field_id}_{i+1:04d}").strip()
        if qid in seen:
            qid = f"{qid}_{i+1}"
        seen.add(qid)
        opts = [str(o).strip() for o in (q.get("options") or [])]
        assert len(opts) == 4 and len({o.lower() for o in opts}) == 4, f"Invalid options in {qid}: {opts}"
        ci = int(q["correct_index"])
        assert 0 <= ci <= 3, f"Invalid correct_index in {qid}: {ci}"
        diff = str(q.get("difficulty", "medium")).strip().lower()
        if diff not in ("easy", "medium", "hard"):
            diff = "medium"
        out.append({
            "id": qid,
            "theme": str(q.get("theme") or field_id),
            "subject_id": str(q.get("subject_id") or field_id),
            "subject_name": str(q.get("subject_name") or field_id),
            "region": str(q.get("region") or "world"),
            "difficulty": diff,
            "question": str(q["question"]).strip(),
            "options": opts,
            "correct_index": ci,
            "explanation": str(q.get("explanation") or "").strip(),
        })
    assert len(out) == 5000, f"Expected 5000 questions for {field_id}, got {len(out)}"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    return len(out)


def main() -> None:
    t0 = time.time()
    os.makedirs(QA_DIR, exist_ok=True)
    for fld in ("history", "geo"):
        for sub in ("chars", "avatars", "arenas", "vfx"):
            os.makedirs(os.path.join(ROOT, f"client/public/assets/fields/{fld}/{sub}"), exist_ok=True)

    # ================================================================
    # 1. AUDIO: Transcode new BGM + Ult SFX & optimize existing BGM to 96k (saves ~18MB for Cloud Run 250 MiB safety!)
    # ================================================================
    print("=== [1/5] Processing BGM (96k stereo) & Tier 3 Ultimate SFX (160k stereo) ===", flush=True)
    music_dir = os.path.join(ROOT, "client/public/assets/music")
    transcode_audio(os.path.join(WH_RAW, "audio/Timeline Clash.mp3"), os.path.join(music_dir, "history.mp3"), "96k")
    transcode_audio(os.path.join(GEO_RAW, "audio/bgm_15_dia_ly_ky_quan.mp3"), os.path.join(music_dir, "geo.mp3"), "96k")
    for mp3 in sorted(glob.glob(os.path.join(music_dir, "*.mp3"))):
        if os.path.basename(mp3) in ("history.mp3", "geo.mp3"):
            continue
        if os.path.getsize(mp3) > 2_000_000:
            transcode_audio(mp3, mp3, "96k")
    total_music_mb = sum(os.path.getsize(p) for p in glob.glob(os.path.join(music_dir, "*.mp3"))) / (1024 * 1024)
    print(f"  All 16 BGM tracks optimized -> {total_music_mb:.2f} MB total ✓", flush=True)

    transcode_audio(
        os.path.join(WH_RAW, "audio/history.wav"),
        os.path.join(ROOT, "client/public/assets/sfx/tier3/sfx_ult_14_lich_su_the_gioi.mp3"),
        "160k",
    )
    transcode_audio(
        os.path.join(GEO_RAW, "audio/sfx_ult_15_dia_ly_ky_quan.wav"),
        os.path.join(ROOT, "client/public/assets/sfx/tier3/sfx_ult_15_dia_ly_ky_quan.mp3"),
        "160k",
    )
    print("  Tier 3 Ult SFX 14 (history) & 15 (geo) encoded ✓", flush=True)

    # ================================================================
    # 2. QUESTIONS: Normalize 5,000 World History + 5,000 Geography
    # ================================================================
    print("=== [2/5] Normalizing 10,000 curated questions (5,000 History + 5,000 Geo) ===", flush=True)
    n_wh = normalize_questions(
        os.path.join(WH_RAW, "questions/lich_su_the_gioi_tong_hop_5000_cau.json"),
        os.path.join(ROOT, "client/public/data/questions/history.json"),
        "history",
    )
    n_geo = normalize_questions(
        os.path.join(GEO_RAW, "questions/dia_ly_ky_quan_5000_cau_hoan_chinh.json"),
        os.path.join(ROOT, "client/public/data/questions/geo.json"),
        "geo",
    )
    print(f"  Validated {n_wh} History + {n_geo} Geo questions ✓", flush=True)

    # ================================================================
    # 3. EXTRACT EXACT GROUND-TRUTH GEMINI STAR ALPHA MAPS
    # ================================================================
    wh_arena_star = extract_star_alpha(
        os.path.join(WH_RAW, "arenas/14_Bien_Tinh_Lang_Mat_Trang.png"), 830, 924, 2149, 2244
    )
    wh_basic_star = extract_star_alpha(
        os.path.join(MATH_VFX_RAW, "danh_thuong_04_Dac_Vu_Hinh_Hoc.png"), 408, 452, 863, 907
    )
    wh_ult_star = extract_star_alpha(
        os.path.join(MATH_VFX_RAW, "tuyet_chieu_04_Dac_Vu_Hinh_Hoc.png"), 874, 948, 1708, 1788
    )
    geo_2986_star = extract_star_alpha(
        os.path.join(GEO_RAW, "branding/loading_screen_15_dia_ly_ky_quan_persona_comic.png"), 1114, 1222, 2820, 2928
    )
    print(
        f"  Star templates: wh_arena={wh_arena_star.max():.3f}, wh_basic={wh_basic_star.max():.3f}, "
        f"wh_ult={wh_ult_star.max():.3f}, geo_2986={geo_2986_star.max():.3f}",
        flush=True,
    )

    # ================================================================
    # 4. PROCESS THEME #14: WORLD HISTORY ('history')
    # ================================================================
    print("=== [3/5] Processing Theme #14: World History (15 chars, 15 avatars, 30 VFX, 15 arenas, branding) ===", flush=True)
    wh_chars_raw = sorted(glob.glob(os.path.join(WH_RAW, "chars/nhan_vat_*.png")))
    wh_basics_raw = sorted(glob.glob(os.path.join(WH_RAW, "vfx/danh_thuong_*.png")))
    wh_ults_raw = sorted(glob.glob(os.path.join(WH_RAW, "vfx/tuyet_chieu_*.png")))
    wh_arenas_raw = sorted(glob.glob(os.path.join(WH_RAW, "arenas/*.png")))
    wh_avatars_raw = sorted(glob.glob(os.path.join(WH_RAW, "avatars/*.png")))
    assert len(wh_chars_raw) == 15 and len(wh_basics_raw) == 15 and len(wh_ults_raw) == 15 and len(wh_arenas_raw) == 15 and len(wh_avatars_raw) == 15

    wh_out_chars, wh_out_arenas = [], []
    for idx in range(1, 16):
        tag = f"{idx:02d}"
        resample = Image.NEAREST if idx in PIXEL_ART_STYLES else Image.LANCZOS

        # Fighter: remove slate backdrop -> tight crop -> height 840
        c_im = key_slate_studio_bg(Image.open(wh_chars_raw[idx - 1]), dist_thresh=29.0)
        c_im = tight_crop_rgba(c_im, pad=8)
        cw, ch = c_im.size
        nh = 840
        nw = max(1, round(cw * (nh / ch)))
        c_im = c_im.resize((nw, nh), resample)
        c_out = os.path.join(ROOT, f"client/public/assets/fields/history/chars/c{tag}.webp")
        c_im.save(c_out, "WEBP", quality=84, method=5)
        wh_out_chars.append(c_out)

        # Avatar: 256x256
        av_im = Image.open(wh_avatars_raw[idx - 1]).convert("RGB").resize((256, 256), Image.LANCZOS)
        av_im.save(os.path.join(ROOT, f"client/public/assets/fields/history/avatars/c{tag}.webp"), "WEBP", quality=88, method=5)

        # Basic VFX (1024x512 -> 640w RGBA)
        b_arr = np.array(Image.open(wh_basics_raw[idx - 1]).convert("RGB"), dtype=np.float32)
        b_clean = unblend_star_rgb(b_arr, wh_basic_star, 408, 452, 863, 907)
        b_rgba = key_black_solid_vfx(b_clean) if idx in SOLID_OUTLINE_STYLES else key_black_luminous_vfx(b_clean, 16)
        b_rgba = tight_crop_rgba(b_rgba, pad=10)
        bw, bh = b_rgba.size
        tbw = 640
        tbh = max(120, round(bh * (tbw / bw)))
        if tbh > 360:
            tbh = 360; tbw = round(bw * (tbh / bh))
        b_rgba.resize((tbw, tbh), resample).save(
            os.path.join(ROOT, f"client/public/assets/fields/history/vfx/basic_{tag}.webp"), "WEBP", quality=80, method=5
        )

        # Ult VFX (1920x1080 -> 960x540 RGBA)
        u_arr = np.array(Image.open(wh_ults_raw[idx - 1]).convert("RGB"), dtype=np.float32)
        u_clean = unblend_star_rgb(u_arr, wh_ult_star, 874, 948, 1708, 1788)
        if idx in SOLID_OUTLINE_STYLES:
            u_rgba = tight_crop_rgba(key_black_solid_vfx(u_clean), pad=16)
            uw, uh = u_rgba.size
            sc = min(960 / uw, 540 / uh)
            u_rgba = u_rgba.resize((round(uw * sc), round(uh * sc)), resample)
        else:
            u_rgba = key_black_luminous_vfx(u_clean, 28).resize((960, 540), resample)
        u_rgba.save(os.path.join(ROOT, f"client/public/assets/fields/history/vfx/ult_{tag}.webp"), "WEBP", quality=78, method=5)

        # Arena (2280x1080 -> unblend star -> 1920x909 sharp + 640x303 thumb)
        a_arr = np.array(Image.open(wh_arenas_raw[idx - 1]).convert("RGB"), dtype=np.float32)
        a_clean = unblend_star_rgb(a_arr, wh_arena_star, 830, 924, 2149, 2244)
        a_im = Image.fromarray(a_clean.astype(np.uint8), mode="RGB").resize((1920, 909), resample)
        if idx not in PIXEL_ART_STYLES:
            a_im = crisp_sharpen(a_im, percent=85)
        a_out = os.path.join(ROOT, f"client/public/assets/fields/history/arenas/a{tag}.webp")
        a_im.save(a_out, "WEBP", quality=82, method=5)
        a_im.resize((640, 303), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/history/arenas/a{tag}_thumb.webp"), "WEBP", quality=78, method=5
        )
        wh_out_arenas.append(a_out)

    # WH Branding: Icon, Cover, Loading Screen
    wh_icon = erase_corner_floating_star_rgba(Image.open(os.path.join(WH_RAW, "branding/icon_512.png")).convert("RGBA"), 110)
    wh_icon = tight_crop_rgba(wh_icon, pad=12).resize((512, 512), Image.LANCZOS)
    wh_icon.save(os.path.join(ROOT, "client/public/assets/neo_comic/icons/history.webp"), "WEBP", quality=92, method=5)

    wh_banner = Image.open(os.path.join(WH_RAW, "branding/banner_clean.png")).convert("RGB")
    # Crop vibrant right-hand astrolabe/gears art (x=460..1200) -> 1152x640
    wh_cover = cover_crop(wh_banner.crop((460, 0, wh_banner.width, wh_banner.height)), 1152, 640)
    crisp_sharpen(wh_cover, 75).save(os.path.join(ROOT, "client/public/assets/neo_comic/covers/history.webp"), "WEBP", quality=88, method=5)

    wh_load_raw = trim_black_letterbox(Image.open(os.path.join(WH_RAW, "branding/loading_19x9_clean.png")).convert("RGB"), thresh=22)
    wh_load = crisp_sharpen(cover_crop(wh_load_raw, 2280, 1080), 80)
    wh_load.save(os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_14_lich_su_the_gioi_19x9.webp"), "WEBP", quality=88, method=5)
    print("  Theme #14 (World History) processed cleanly ✓", flush=True)

    # ================================================================
    # 5. PROCESS THEME #15: GEOGRAPHY & WONDERS ('geo')
    # ================================================================
    print("=== [4/5] Processing Theme #15: Geography & Wonders (15 chars, 15 auto-avatars, 30 VFX, 15 arenas, branding) ===", flush=True)
    geo_chars_raw = sorted(glob.glob(os.path.join(GEO_RAW, "chars/GW*.png")))
    geo_basics_raw = sorted(glob.glob(os.path.join(GEO_RAW, "vfx_basic/GW*.png")))
    geo_ults_raw = sorted(glob.glob(os.path.join(GEO_RAW, "vfx_ult/GW*.png")))
    geo_arenas_raw = sorted(glob.glob(os.path.join(GEO_RAW, "arenas/GW*.png")))
    assert len(geo_chars_raw) == 15 and len(geo_basics_raw) == 15 and len(geo_ults_raw) == 15 and len(geo_arenas_raw) == 15

    # Exact 108x108 star mask from GEO_LOAD matches all 2048x2048 & 2688x1512 Geo assets!
    geo_out_chars, geo_out_avatars, geo_out_arenas = [], [], []
    for idx in range(1, 16):
        tag = f"{idx:02d}"
        resample = Image.NEAREST if idx in PIXEL_ART_STYLES else Image.LANCZOS

        # Fighter (2048x2048 RGBA -> remove exact star [1882:1990, 1882:1990] -> tight crop -> height 840)
        c_raw = remove_rgba_star(Image.open(geo_chars_raw[idx - 1]), geo_2986_star, 1882, 1990, 1882, 1990)
        c_raw = erase_corner_floating_star_rgba(c_raw, corner_size=220)

        # Auto-crop crisp 256x256 studio avatar from full-res cleaned sprite
        av_im = make_geo_avatar(c_raw, GEO_PALETTE[idx - 1])
        av_out = os.path.join(ROOT, f"client/public/assets/fields/geo/avatars/c{tag}.webp")
        av_im.save(av_out, "WEBP", quality=88, method=5)
        geo_out_avatars.append(av_out)

        c_crop = tight_crop_rgba(c_raw, pad=12)
        cw, ch = c_crop.size
        nh = 840
        nw = max(1, round(cw * (nh / ch)))
        c_out = os.path.join(ROOT, f"client/public/assets/fields/geo/chars/c{tag}.webp")
        c_crop.resize((nw, nh), resample).save(c_out, "WEBP", quality=84, method=5)
        geo_out_chars.append(c_out)

        # Basic VFX (2688x1512 RGBA -> remove exact star [1346:1454, 2522:2630] -> tight crop -> 640w)
        b_raw = remove_rgba_star(Image.open(geo_basics_raw[idx - 1]), geo_2986_star, 1346, 1454, 2522, 2630)
        b_raw = erase_corner_floating_star_rgba(b_raw, corner_size=220)
        b_crop = tight_crop_rgba(b_raw, pad=14)
        bw, bh = b_crop.size
        tbw = 640
        tbh = max(120, round(bh * (tbw / bw)))
        if tbh > 380:
            tbh = 380; tbw = round(bw * (tbh / bh))
        b_crop.resize((tbw, tbh), resample).save(
            os.path.join(ROOT, f"client/public/assets/fields/geo/vfx/basic_{tag}.webp"), "WEBP", quality=80, method=5
        )

        # Ult VFX (2688x1512 RGBA -> remove/unblend exact star [1346:1454, 2522:2630] -> tight crop -> 960x540)
        u_raw = remove_rgba_star(Image.open(geo_ults_raw[idx - 1]), geo_2986_star, 1346, 1454, 2522, 2630)
        u_crop = tight_crop_rgba(u_raw, pad=18)
        uw, uh = u_crop.size
        sc = min(960 / uw, 540 / uh)
        u_crop.resize((round(uw * sc), round(uh * sc)), resample).save(
            os.path.join(ROOT, f"client/public/assets/fields/geo/vfx/ult_{tag}.webp"), "WEBP", quality=78, method=5
        )

        # Arena (2986x1280 -> exact star unblend -> cover-crop 19:9 -> 1920x909 sharp + 640x303 thumb)
        a_arr = np.array(Image.open(geo_arenas_raw[idx - 1]).convert("RGB"), dtype=np.float32)
        a_clean = unblend_star_rgb(a_arr, geo_2986_star, 1114, 1222, 2820, 2928)
        a_im = cover_crop(Image.fromarray(a_clean.astype(np.uint8), mode="RGB"), 1920, 909, resample)
        if idx not in PIXEL_ART_STYLES:
            a_im = crisp_sharpen(a_im, percent=85)
        a_out = os.path.join(ROOT, f"client/public/assets/fields/geo/arenas/a{tag}.webp")
        a_im.save(a_out, "WEBP", quality=82, method=5)
        a_im.resize((640, 303), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/geo/arenas/a{tag}_thumb.webp"), "WEBP", quality=78, method=5
        )
        geo_out_arenas.append(a_out)

    # Geo Branding: Icon (remove slate background & star -> 512x512 RGBA), Cover (banner_clean), Loading Screen (unblend star + trim black bar -> 2280x1080)
    geo_icon_arr = np.array(Image.open(os.path.join(GEO_RAW, "branding/icon_chu_de_15_dia_ly_ky_quan.png")).convert("RGB"), dtype=np.float32)
    geo_icon_clean = unblend_star_rgb(geo_icon_arr, geo_2986_star, 1882, 1990, 1882, 1990)
    geo_icon_rgba = key_slate_studio_bg(Image.fromarray(geo_icon_clean.astype(np.uint8), mode="RGB"), dist_thresh=28.0)
    geo_icon_rgba = tight_crop_rgba(geo_icon_rgba, pad=24).resize((512, 512), Image.LANCZOS)
    geo_icon_rgba.save(os.path.join(ROOT, "client/public/assets/neo_comic/icons/geo.webp"), "WEBP", quality=92, method=5)

    geo_ban_arr = np.array(Image.open(os.path.join(GEO_RAW, "branding/banner_chu_de_15_dia_ly_ky_quan_clean.png")).convert("RGB"), dtype=np.float32)
    geo_ban_clean = unblend_star_rgb(geo_ban_arr, geo_2986_star, 1114, 1222, 2820, 2928)
    geo_ban_im = Image.fromarray(geo_ban_clean.astype(np.uint8), mode="RGB")
    geo_cover = crisp_sharpen(cover_crop(geo_ban_im, 1152, 640), 75)
    geo_cover.save(os.path.join(ROOT, "client/public/assets/neo_comic/covers/geo.webp"), "WEBP", quality=88, method=5)

    geo_load_arr = np.array(Image.open(os.path.join(GEO_RAW, "branding/loading_screen_15_dia_ly_ky_quan_persona_comic.png")).convert("RGB"), dtype=np.float32)
    geo_load_clean = unblend_star_rgb(geo_load_arr, geo_2986_star, 1114, 1222, 2820, 2928)
    geo_load_trim = trim_black_letterbox(Image.fromarray(geo_load_clean.astype(np.uint8), mode="RGB"), thresh=22)
    geo_load = crisp_sharpen(cover_crop(geo_load_trim, 2280, 1080), 80)
    geo_load.save(os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_15_dia_ly_ky_quan_19x9.webp"), "WEBP", quality=88, method=5)
    print("  Theme #15 (Geography & Wonders) processed cleanly ✓", flush=True)

    # ================================================================
    # 6. UPDATE client/public/data/assets_catalog.json
    # ================================================================
    print("=== [5/5] Updating assets_catalog.json (15 fields, 225 chars, 219 arenas) ===", flush=True)
    catalog = json.load(open(CATALOG_PATH, encoding="utf-8"))
    catalog["characters"] = [c for c in catalog["characters"] if c["field"] not in ("history", "geo")]
    catalog["arenas"] = [a for a in catalog["arenas"] if a["field"] not in ("history", "geo")]

    wh_f_man = json.load(open(os.path.join(MAN_DIR, "world_history_15_fighters_assets.json"), encoding="utf-8"))["fighters"]
    wh_a_man = json.load(open(os.path.join(MAN_DIR, "world_history_15_arenas_assets.json"), encoding="utf-8"))["arenas"]

    wh_passive_tactical = [
        ("Hào Quang Sông Nin", "Tăng 10% sát thương đòn đánh khi giữ chuỗi Combo ≥ 2.", "Thánh Ấn Mặt Trời", "Nạp thêm 6% thanh Nộ mỗi lượt trả lời đúng liên tiếp."),
        ("Phalanx Bất Khuất", "Giảm 12% sát thương nhận vào khi đối thủ phản đòn.", "Khiên Đồng Sparta", "Tăng mạnh khả năng phá giáp ở câu hỏi mức Vừa & Khó."),
        ("Bản Năng Báo Đốm", "Tăng 10% tỷ lệ chí mạng khi trả lời dưới 35% thời gian.", "Móng Vuốt Maya", "Cộng thêm sát thương liên kích sau đòn PERFECT."),
        ("Tốc Độ Thảo Nguyên", "Tăng tốc độ tích Nộ thêm 8% sau mỗi lượt trả lời nhanh.", "Cung Tên Bão Gió", "Gây thêm 10% sát thương khi chuỗi Combo đạt mốc x3."),
        ("Cuồng Nộ Bắc Hải", "Càng mất nhiều máu, đòn phản công càng tăng sát thương.", "Rìu Sét Viking", "Kích hoạt hiệu ứng phá phòng thủ ở các câu hỏi Khó."),
        ("Tâm Kiếm Anh Đào", "Giữ độ chính xác cao sẽ tăng 12% uy lực kiếm khí.", "Nhất Kích Bạt Đao", "Đòn đánh PERFECT gây thêm sát thương chí mạng."),
        ("Lời Thề Bàn Tròn", "Tăng 10% phòng thủ và chống đỡ khi máu dưới 50%.", "Thánh Quang Hiệp Sĩ", "Hồi phục một lượng nhỏ HP mỗi khi kích hoạt Tuyệt chiêu."),
        ("Trí Tuệ Phục Hưng", "Tăng 12% sát thương cho mọi câu hỏi mức Trung Bình & Khó.", "Bản Vẽ Cơ Khí", "Tích thêm Nộ khi giải đúng liên tiếp 2 câu hỏi."),
        ("La Bàn Viễn Dương", "Ổn định sát thương và tăng 8% khả năng né đòn phản công.", "Hải Trình Bão Tố", "Tăng lực đẩy và sát thương đòn tầm trung."),
        ("Áp Suất Hơi Nước", "Mỗi lượt đúng tích tụ áp suất tăng dần 4% sát thương.", "Van Xả Động Cơ", "Bùng nổ thêm sát thương ở lượt đánh thứ 3 liên tiếp."),
        ("Chiến Thuật Khải Hoàn", "Tăng 10% uy lực cho toàn bộ chiêu thức trong hiệp quyết định.", "Pháo Lệnh Tiến Công", "Đòn đánh mức Khó tăng mạnh sát thương phá giáp."),
        ("Bá Chủ Bầu Trời Đỏ", "Tăng tốc độ phản xạ và 12% sát thương đòn đánh tốc độ.", "Đường Bay Xoắn Ốc", "Trả lời siêu tốc < 30% thời gian nhận thêm điểm Nộ."),
        ("Giải Mã Enigma", "Phát hiện sơ hở đối thủ, tăng 12% sát thương chí mạng.", "Mật Mã Phản Công", "Tăng mạnh uy lực khi giải đúng câu hỏi độ khó Khó."),
        ("Bước Nhảy Không Gian", "Giảm 10% sát thương nhận vào nhờ lớp giáp chân không.", "Trọng Lực Mặt Trăng", "Đòn đánh PERFECT cộng thêm 15% điểm Nộ."),
        ("Nhịp Đập Thời Không", "Cân bằng công thủ và tích Nộ đều đặn qua mỗi lượt đấu.", "Đồng Hồ Cát Vô Tận", "Tăng 15% uy lực đòn Tuyệt chiêu khi Nộ đầy 100%."),
    ]

    for idx, (f, a) in enumerate(zip(wh_f_man, wh_a_man), start=1):
        tag = f"{idx:02d}"
        basic_name = f.get("basic_attack_vfx", {}).get("skill_name") or f"Chiêu Lịch Sử {idx}"
        ult_name = f.get("ultimate_vfx", {}).get("skill_name") or f"Tuyệt Chiêu Lịch Sử {idx}"
        era = f.get("era", "Lịch Sử Thế Giới")
        st = f.get("stats", {})
        atk = max(72, min(96, int(round(st.get("atk", 105) * 0.82))))
        dfn = max(70, min(94, int(round(st.get("def", 80)))))
        spd = max(70, min(95, int(round(st.get("spd", 82)))))
        iq = max(76, min(96, 80 + (idx % 15)))
        p_name, p_desc, t_name, t_desc = wh_passive_tactical[idx - 1]
        moves = [
            basic_name,
            f"Liên Kích {era}",
            f"Trọng Kích {f['name_vi'].split()[-1]}",
            ult_name,
        ]
        catalog["characters"].append({
            "id": f"history:c{tag}",
            "field": "history",
            "name": f["name_vi"],
            "title": f"{f.get('role_vi', 'Chiến Binh')} • {era}",
            "bio": f.get("bio", f"Danh tướng huyền thoại thời kỳ {era} mang phong cách {f.get('art_style_name', 'Nghệ thuật')}."),
            "image": f"assets/fields/history/chars/c{tag}.webp",
            "avatar": f"assets/fields/history/avatars/c{tag}.webp",
            "stats": {"atk": atk, "def": dfn, "spd": spd, "iq": iq},
            "free": idx <= 4,
            "price": 0 if idx <= 4 else 350,
            "skill": basic_name,
            "ultimate": ult_name,
            "moveset": moves,
            "skills": {
                "passive": {"name": p_name, "desc": p_desc},
                "tactical": {"name": t_name, "desc": t_desc},
            },
            "vfx": [
                f"/assets/fields/history/vfx/basic_{tag}.webp",
                f"/assets/fields/history/vfx/ult_{tag}.webp",
            ],
        })
        catalog["arenas"].append({
            "id": f"history:a{tag}",
            "field": "history",
            "name": a["name_vi"],
            "desc": f"Đấu trường {a['name_vi']} tái hiện thời kỳ {a.get('era', era)} theo phong cách {a.get('art_style_name', 'Nghệ thuật')}.",
            "image": f"assets/fields/history/arenas/a{tag}.webp",
            "thumb": f"assets/fields/history/arenas/a{tag}_thumb.webp",
            "free": idx <= 4,
            "price": 0 if idx <= 4 else 250,
        })

    catalog["vfx"]["history"] = []
    for idx in range(1, 16):
        tag = f"{idx:02d}"
        col = HISTORY_PALETTE[idx - 1]
        catalog["vfx"]["history"].append({"file": f"/assets/fields/history/vfx/basic_{tag}.webp", "shape": "slash", "color": col})
        catalog["vfx"]["history"].append({"file": f"/assets/fields/history/vfx/ult_{tag}.webp", "shape": "beam", "color": col})

    # Geography & Wonders (#15)
    geo_man = json.load(open(os.path.join(MAN_DIR, "manifest_theme_15_geo.json"), encoding="utf-8"))["fighters"]
    geo_passive_tactical = [
        ("Hồn Biển Đá Vôi", "Tăng 10% công thủ khi giữ vững chuỗi trả lời đúng.", "Long Mạch Vịnh Xanh", "Cộng thêm 8% Nộ mỗi khi kích hoạt đòn PERFECT."),
        ("Sức Bền Sa Mạc", "Giảm 10% sát thương nhận vào và ổn định nhịp đánh.", "Bão Cát Sahara", "Tăng mạnh sát thương ở câu hỏi mức Trung Bình & Khó."),
        ("Nhịp Điệu Đại Thác", "Tăng tốc độ tích Nộ thêm 10% khi trả lời nhanh.", "Vũ Điệu Bọt Sóng", "Chuỗi Combo x3 trở lên tăng thêm 12% sát thương."),
        ("Ánh Nắng Địa Trung Hải", "Hồi phục nhẹ tinh thần và tăng 10% độ chính xác đòn đánh.", "Sóng Lam Santorini", "Gây thêm sát thương phá giáp trên câu hỏi Khó."),
        ("Khí Phách Hẻm Núi Đỏ", "Tăng 12% sát thương đòn trọng kích khi máu đối thủ cao.", "Xung Kích Đại Địa", "Đòn chí mạng xuyên phá mạnh phòng thủ đối phương."),
        ("Tĩnh Tâm Đỉnh Phú Sĩ", "Giữ chuỗi Combo ≥ 2 tăng 12% uy lực chiêu thức.", "Tuyết Sơn Minh Nguyệt", "Trả lời siêu tốc < 30% thời gian tăng mạnh sát thương."),
        ("Băng Giáp An-pơ", "Tăng 12% khả năng chống chịu trước đòn phản công.", "Lở Tuyết Thiên Đỉnh", "Mỗi câu hỏi mức Khó cộng thêm 10% thanh Nộ."),
        ("Thành Cổ Sa Thạch", "Phòng thủ vững chắc, giảm 12% sát thương chí mạng nhận vào.", "Ấn Ký Petra", "Kích hoạt phá giáp mạnh mẽ khi tung đòn đánh liên hoàn."),
        ("Sinh Lực Rạn San Hô", "Tích tụ năng lượng đại dương tăng dần 5% uy lực mỗi lượt.", "Triều Cường San Hô", "Tăng 15% sát thương khi tung Tuyệt chiêu."),
        ("Hơi Nóng Địa Nhiệt", "Các đòn đánh thường có thêm hiệu ứng xuyên giáp.", "Mạch Phun Băng Đảo", "Trả lời đúng liên tiếp đẩy nhanh tốc độ đầy thanh Nộ."),
        ("Uy Nghiêm Đế Chế Đá", "Tăng 12% công kích tại những câu hỏi mức Khó.", "Thần Ưng Machu Picchu", "Cộng thêm 10% sát thương cho đòn đánh PERFECT."),
        ("Ý Chí Nóc Nhà Thế Giới", "Càng về cuối hiệp, uy lực chiến đấu càng tăng mạnh.", "Bão Tuyết Everest", "Giảm sát thương nhận vào và phản đòn mạnh mẽ."),
        ("Từ Trường Cực Quang", "Tăng 12% sát thương chí mạng khi chuỗi Combo ≥ 3.", "Màn Mưa Cực Quang", "Tích thêm 12% thanh Nộ sau mỗi đòn PERFECT."),
        ("Nhịp Đập Lá Phổi Xanh", "Tăng khả năng bền bỉ và duy trì chuỗi Combo ổn định.", "Cơn Mưa Nhiệt Đới", "Cộng thêm sát thương liên kích trên các câu hỏi Vừa."),
        ("Kinh Vĩ Tuyến Địa Cầu", "Cân bằng toàn diện công, thủ, tốc độ và trí tuệ.", "Vòng Xoay Năm Châu", "Tăng 15% sát thương Tuyệt chiêu khi Nộ đạt 100%."),
    ]

    for idx, f in enumerate(geo_man, start=1):
        tag = f"{idx:02d}"
        name_vi = f["name_vi"]
        region_vi = f["region_vi"]
        role_vi = f["role_vi"]
        style_name = f["art_style"]
        basic_name = f["vfx_basic_name_vi"]
        ult_name = f["vfx_ultimate_name_vi"]
        arena_name = f["arena_name_vi"]
        p_name, p_desc, t_name, t_desc = geo_passive_tactical[idx - 1]
        # Balanced fighting stats derived deterministically per fighter
        atk = 78 + ((idx * 7) % 17)
        dfn = 76 + ((idx * 5) % 17)
        spd = 75 + ((idx * 11) % 18)
        iq = 80 + ((idx * 3) % 16)
        moves = [
            basic_name,
            f"Xung Chấn {region_vi.split('(')[0].strip()}",
            f"Kỳ Quan Trảm",
            ult_name,
        ]
        catalog["characters"].append({
            "id": f"geo:c{tag}",
            "field": "geo",
            "name": name_vi,
            "title": f"{role_vi} • {region_vi}",
            "bio": f"Võ sĩ hộ vệ vùng đất {region_vi} mang phong cách {style_name}, làm chủ sức mạnh thiên nhiên và kỳ quan thế giới.",
            "image": f"assets/fields/geo/chars/c{tag}.webp",
            "avatar": f"assets/fields/geo/avatars/c{tag}.webp",
            "stats": {"atk": atk, "def": dfn, "spd": spd, "iq": iq},
            "free": idx <= 4,
            "price": 0 if idx <= 4 else 350,
            "skill": basic_name,
            "ultimate": ult_name,
            "moveset": moves,
            "skills": {
                "passive": {"name": p_name, "desc": p_desc},
                "tactical": {"name": t_name, "desc": t_desc},
            },
            "vfx": [
                f"/assets/fields/geo/vfx/basic_{tag}.webp",
                f"/assets/fields/geo/vfx/ult_{tag}.webp",
            ],
        })
        catalog["arenas"].append({
            "id": f"geo:a{tag}",
            "field": "geo",
            "name": arena_name,
            "desc": f"Đấu trường kỳ quan {arena_name} ({region_vi}) mang phong cách {style_name}.",
            "image": f"assets/fields/geo/arenas/a{tag}.webp",
            "thumb": f"assets/fields/geo/arenas/a{tag}_thumb.webp",
            "free": idx <= 4,
            "price": 0 if idx <= 4 else 250,
        })

    catalog["vfx"]["geo"] = []
    for idx in range(1, 16):
        tag = f"{idx:02d}"
        col = GEO_PALETTE[idx - 1]
        catalog["vfx"]["geo"].append({"file": f"/assets/fields/geo/vfx/basic_{tag}.webp", "shape": "slash", "color": col})
        catalog["vfx"]["geo"].append({"file": f"/assets/fields/geo/vfx/ult_{tag}.webp", "shape": "beam", "color": col})

    with open(CATALOG_PATH, "w", encoding="utf-8") as f:
        json.dump(catalog, f, ensure_ascii=False, indent=2)

    print(
        f"DONE in {time.time()-t0:.1f}s -> Catalog now has {len(catalog['characters'])} chars & {len(catalog['arenas'])} arenas!",
        flush=True,
    )

    # ================================================================
    # 7. GENERATE VISUAL QA CONTACT SHEETS
    # ================================================================
    def make_grid(files, out_path, cols=5, rows=3, cw=260, ch=220, bg_col=(42, 68, 105, 255)):
        grid = Image.new("RGBA", (cols * cw, rows * ch), bg_col)
        draw = ImageDraw.Draw(grid)
        for i, p in enumerate(files):
            im = Image.open(p).convert("RGBA")
            im.thumbnail((cw - 10, ch - 24), Image.LANCZOS)
            r, c = divmod(i, cols)
            x = c * cw + (cw - im.width) // 2
            y = r * ch + 20 + (ch - 24 - im.height) // 2
            grid.alpha_composite(im, (x, y))
            draw.text((c * cw + 6, r * ch + 3), os.path.basename(p), fill=(255, 230, 0, 255))
        grid.convert("RGB").save(out_path, quality=86)

    make_grid(wh_out_chars, os.path.join(QA_DIR, "qa_wh_chars.png"), 5, 3, 240, 260)
    make_grid(wh_out_arenas, os.path.join(QA_DIR, "qa_wh_arenas.png"), 5, 3, 300, 170)
    make_grid(geo_out_chars, os.path.join(QA_DIR, "qa_geo_chars.png"), 5, 3, 240, 260)
    make_grid(geo_out_avatars, os.path.join(QA_DIR, "qa_geo_avatars.png"), 5, 3, 200, 220)
    make_grid(geo_out_arenas, os.path.join(QA_DIR, "qa_geo_arenas.png"), 5, 3, 300, 170)

    brand_files = [
        os.path.join(ROOT, "client/public/assets/neo_comic/icons/history.webp"),
        os.path.join(ROOT, "client/public/assets/neo_comic/covers/history.webp"),
        os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_14_lich_su_the_gioi_19x9.webp"),
        os.path.join(ROOT, "client/public/assets/neo_comic/icons/geo.webp"),
        os.path.join(ROOT, "client/public/assets/neo_comic/covers/geo.webp"),
        os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_15_dia_ly_ky_quan_19x9.webp"),
    ]
    make_grid(brand_files, os.path.join(QA_DIR, "qa_branding_loading.png"), 3, 2, 420, 240)
    print("Saved all 6 visual QA contact sheets in /tmp/hg_audit/ ✓", flush=True)


if __name__ == "__main__":
    main()
