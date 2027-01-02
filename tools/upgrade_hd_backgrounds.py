#!/usr/bin/env python3
"""
Master HD Background Resolution & Low-Compression WebP Upgrade Pipeline
for Đấu Trường Tri Thức / Knowledge Arena.

Rebuilds EVERY background raster image directly from original lossless master PNGs
(zero re-compression from lossy WebPs!) with exact mathematical reverse alpha-unblending
for Gemini star watermarks, edge-preserving comic ink restoration on upscaled sources,
and crisp low-compression WebP (method=6):

  - 294 Arena Full images (20 themes):      2280 x 1080 (19:9), WebP quality=90
  - 294 Arena Thumbnails (20 themes):        760 x 360  (19:9), WebP quality=86
  -  20 Loading Screen Theme backgrounds:   2280 x 1080 (19:9), WebP quality=92
  -   1 Generic Loading Screen background:  2280 x 1080 (19:9), WebP quality=93
  -   1 Main Menu background:               2280 x 1080 (19:9), WebP quality=94
  -   2 Mode Select backgrounds:            2280 x 1080 (19:9), WebP quality=93
  -   9 UI Pack backgrounds:                2280 x 1080 (19:9), WebP quality=92
  -   1 Active Missions background:         2280 x 1080 (19:9), WebP quality=93
  -   1 Ranked Hero Banner (21:9):          2240 x 960  (21:9), WebP quality=92

Does NOT touch gameplay logic, characters, avatars, splash art, VFX, or audio.
"""
import glob
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor

import cv2
import numpy as np
from PIL import Image, ImageFilter

REPO = "/home/antigravity/knowledge-fighter"
PUB = os.path.join(REPO, "client", "public")
GM = "/home/antigravity/GAME_MOI"
SCRATCH = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c2cea2d7-dd21-4023-82e9-4fa16cbd0243/scratch"
U2_SRC = os.path.join(SCRATCH, "update_game_moi_2")

ARENA_W, ARENA_H = 2280, 1080
THUMB_W, THUMB_H = 760, 360

FIELD_DIR_MAP = {
    "school": "school",
    "vietnam": "Vietnam",
    "movie": "Movie",
    "music": "music",
    "food": "food",
    "sport": "sport",
    "medical": "medical",
    "science": "Sciene",
}

UPDATE4_SPECS = {
    "finance": ("Finance/Finance", "Finance__Finance__manifest_finance.json"),
    "mythology": ("Mythology/Mythology", "Mythology__Mythology__manifest_mythology.json"),
    "ocean": ("Ocean/Ocean", "Ocean__Ocean__manifest_ocean.json"),
    "wildlife": ("Wildlife/Wildlife", "Wildlife__Wildlife__manifest_wildlife.json"),
}

# Worker-global star alpha templates
STAR_MAPS: dict[str, np.ndarray] = {}


def find_single(pattern: str) -> str:
    matches = sorted(glob.glob(pattern))
    if len(matches) != 1:
        raise FileNotFoundError(f"Expected 1 match for {pattern}, found {len(matches)}: {matches}")
    return matches[0]


def extract_all_star_maps() -> dict[str, np.ndarray]:
    maps: dict[str, np.ndarray] = {}
    raw = json.load(open(os.path.join(REPO, "tools", "out", "raw_catalog.json"), encoding="utf-8"))

    # 1. alpha_48 (56x56) from medical/a07 (1344x756)
    med_a07 = [it for it in raw if it["field"] == "medical" and it["file"].endswith("a07.webp")][0]
    a07 = np.array(Image.open(os.path.join(GM, "GAME MOI", "medical", med_a07["src"])).convert("RGB"), dtype=np.float32)
    p07 = a07[608:664, 1196:1252]
    bg07 = np.median(
        np.concatenate([p07[:8, :8].reshape(-1, 3), p07[:8, -8:].reshape(-1, 3), p07[-8:, :8].reshape(-1, 3), p07[-8:, -8:].reshape(-1, 3)]),
        axis=0,
    )
    a48 = np.clip(((p07 - bg07) / np.maximum(255.0 - bg07, 1.0)).mean(axis=2), 0.0, 0.90)
    a48[a48 < 0.015] = 0.0
    maps["a48"] = a48.astype(np.float32)

    # 2. alpha_96 (112x112) from movie/a10 (2688x1512) + tight normalized crop for Main Menu
    mov_a10 = [it for it in raw if it["field"] == "movie" and it["file"].endswith("a10.webp")][0]
    a10 = np.array(Image.open(os.path.join(GM, "GAME MOI", "Movie", mov_a10["src"])).convert("RGB"), dtype=np.float32)
    p10 = a10[1344:1456, 2520:2632]
    bg10 = np.median(
        np.concatenate([p10[:12, :12].reshape(-1, 3), p10[:12, -12:].reshape(-1, 3), p10[-12:, :12].reshape(-1, 3), p10[-12:, -12:].reshape(-1, 3)]),
        axis=0,
    )
    a96 = np.clip(((p10 - bg10) / np.maximum(255.0 - bg10, 1.0)).mean(axis=2), 0.0, 0.90)
    a96[a96 < 0.015] = 0.0
    maps["a96"] = a96.astype(np.float32)
    ys, xs = np.where(a96 > 0.015)
    maps["a96_norm"] = np.clip(a96[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1] / a96.max(), 0.0, 1.0).astype(np.float32)

    # 3. alpha_82 (90x90) from loading_11 pure black bottom-right wedge
    ld11 = np.array(
        Image.open(os.path.join(U2_SRC, "loading screen", "19x9_clean", "loading_11_than_thoai_19x9.png")).convert("RGB"),
        dtype=np.float32,
    )
    p11 = ld11[832:922, 2152:2242]
    a82 = np.clip(p11.mean(axis=2) / 255.0, 0.0, 0.90)
    a82[a82 < 0.012] = 0.0
    maps["a82"] = a82.astype(np.float32)

    # 4. Math Arena #14 star alpha (115x115 at y=820:935, x=2140:2255)
    math_a14 = np.array(
        Image.open(os.path.join(GM, "Math", "toan_hoc_15_san_dau_assets", "san_dau", "14_Vuc_Tham_Bong_Den_An_So.png")).convert("RGB"),
        dtype=np.float32,
    )
    pm14 = math_a14[820:935, 2140:2255]
    bgm14 = np.median(np.concatenate([pm14[:12, :12].reshape(-1, 3), pm14[-12:, -12:].reshape(-1, 3)]), axis=0)
    amath = np.clip(((pm14 - bgm14) / np.maximum(255.0 - bgm14, 1.0)).mean(axis=2), 0.0, 0.90)
    amath[amath < 0.015] = 0.0
    maps["math"] = amath.astype(np.float32)

    # 5. World History Arena #14 star alpha (94x95 at y=830:924, x=2149:2244)
    wh_a14 = np.array(
        Image.open(os.path.join(GM, "WorldHistory", "arenas", "14_Bien_Tinh_Lang_Mat_Trang.png")).convert("RGB"),
        dtype=np.float32,
    )
    pwh = wh_a14[830:924, 2149:2244]
    awh = np.clip(pwh.mean(axis=2) / 255.0, 0.0, 0.92)
    awh[awh < 0.015] = 0.0
    maps["wh"] = awh.astype(np.float32)

    # 6. Geo 2986x1280 star alpha (108x108 at y=1114:1222, x=2820:2928)
    geo_ld = np.array(
        Image.open(os.path.join(GM, "Geo", "branding", "loading_screen_15_dia_ly_ky_quan_persona_comic.png")).convert("RGB"),
        dtype=np.float32,
    )
    pgeo = geo_ld[1114:1222, 2820:2928]
    ageo = np.clip(pgeo.mean(axis=2) / 255.0, 0.0, 0.92)
    ageo[ageo < 0.015] = 0.0
    maps["geo"] = ageo.astype(np.float32)

    # 7. Exact 64x64 star from Vanhoc icon emblem (for Anime, Literature, Fashion, Vehicles)
    vh_ic = np.array(
        Image.open(os.path.join(GM, "Vanhoc", "branding", "theme_17_icon_emblem_1x1.png")).convert("RGB"),
        dtype=np.float32,
    )
    pvh = vh_ic[872:936, 872:936]
    bgvh = np.median(np.concatenate([pvh[:6, :6].reshape(-1, 3), pvh[-6:, -6:].reshape(-1, 3), pvh[:6, -6:].reshape(-1, 3)]), axis=0)
    avh = np.clip(((pvh - bgvh) / np.maximum(255.0 - bgvh, 1.0)).mean(axis=2), 0.0, 0.92)
    avh[avh < 0.015] = 0.0
    maps["star64_vh"] = avh.astype(np.float32)

    # 8. Exact 64x64 star from Prehistoric sprite01 transparent corner
    sp_arr = np.array(
        Image.open(os.path.join(GM, "Prehistoric", "sprites", "01_sprite_prehistoric_01_Bo_Ba_Thuy_Khong_Lo.png")).convert("RGBA"),
        dtype=np.float32,
    )
    apre = np.clip(sp_arr[872:936, 872:936, 3] / 255.0, 0.0, 0.92)
    apre[apre < 0.012] = 0.0
    maps["star64_pre"] = apre.astype(np.float32)

    return maps


def init_worker(maps: dict[str, np.ndarray]):
    global STAR_MAPS
    STAR_MAPS = maps


def has_star_at_pos(rgb_u8: np.ndarray, alpha_map: np.ndarray, x0: int, y0: int, thresh: float = 0.22) -> bool:
    h, w = rgb_u8.shape[:2]
    ah, aw = alpha_map.shape
    if y0 < 0 or x0 < 0 or y0 + ah > h or x0 + aw > w:
        return False
    patch = rgb_u8[y0 : y0 + ah, x0 : x0 + aw].astype(np.float32).mean(axis=2)
    mask_hi = alpha_map > 0.25
    mask_lo = alpha_map < 0.02
    if mask_hi.sum() < 10 or mask_lo.sum() < 10:
        return False
    diff = float(patch[mask_hi].mean() - patch[mask_lo].mean())
    if diff < 12.0:
        return False
    a_flat = alpha_map.ravel()
    p_flat = patch.ravel()
    a_c = a_flat - a_flat.mean()
    p_c = p_flat - p_flat.mean()
    denom = float(np.sqrt((a_c * a_c).sum() * (p_c * p_c).sum()))
    corr = float((a_c * p_c).sum() / denom) if denom > 1e-6 else 0.0
    return corr > thresh


def unblend_rgb(rgb_f: np.ndarray, alpha_map: np.ndarray, x0: int, y0: int, scale: float = 1.0, min_denom: float = 0.18) -> np.ndarray:
    h, w = rgb_f.shape[:2]
    ah, aw = alpha_map.shape
    if y0 < 0 or x0 < 0 or y0 + ah > h or x0 + aw > w:
        return rgb_f
    out = rgb_f.copy()
    a = np.clip(alpha_map * scale, 0.0, 0.92)[:, :, None]
    roi = out[y0 : y0 + ah, x0 : x0 + aw]
    out[y0 : y0 + ah, x0 : x0 + aw] = np.clip((roi - 255.0 * a) / np.maximum(1.0 - a, min_denom), 0.0, 255.0)
    return out


def trim_black_letterbox(im: Image.Image, thresh: int = 22) -> Image.Image:
    arr = np.array(im.convert("RGB"))
    row_mean = arr.mean(axis=(1, 2))
    col_mean = arr.mean(axis=(0, 2))
    ys = np.where(row_mean > thresh)[0]
    xs = np.where(col_mean > thresh)[0]
    if len(ys) < 100 or len(xs) < 100:
        return im
    return im.crop((int(xs[0]), int(ys[0]), int(xs[-1]) + 1, int(ys[-1]) + 1))


def cover_crop(im: Image.Image, tw: int, th: int, resample=Image.LANCZOS) -> Image.Image:
    w, h = im.size
    if (w, h) == (tw, th):
        return im
    scale = max(tw / w, th / h)
    nw, nh = int(round(w * scale)), int(round(h * scale))
    r = im.resize((nw, nh), resample)
    x0 = (nw - tw) // 2
    y0 = (nh - th) // 2
    return r.crop((x0, y0, x0 + tw, y0 + th))


def sharpen_luminance_rgb(im: Image.Image, amount: float = 0.36, sigma: float = 0.95, threshold: int = 3) -> Image.Image:
    """Luminance-only unsharp mask (zero color fringing/halo) for native >=2280px sources."""
    arr = np.array(im.convert("RGB"), dtype=np.uint8)
    ycrcb = cv2.cvtColor(arr, cv2.COLOR_RGB2YCrCb).astype(np.float32)
    y = ycrcb[:, :, 0]
    blur = cv2.GaussianBlur(y, (0, 0), sigma)
    diff = y - blur
    mask = np.abs(diff) > threshold
    y_sharp = np.where(mask, y + diff * amount, y)
    ycrcb[:, :, 0] = np.clip(y_sharp, 0.0, 255.0)
    out = cv2.cvtColor(ycrcb.astype(np.uint8), cv2.COLOR_YCrCb2RGB)
    return Image.fromarray(out, "RGB")


def restore_comic_art_rgb(rgb_u8: np.ndarray, sharp_s1: float = 0.72, sharp_s2: float = 0.18, smooth_blend: float = 0.32) -> np.ndarray:
    """Edge-preserving comic-art restoration: suppresses upscale grain while tightening dark comic ink lines."""
    bgr = cv2.cvtColor(rgb_u8, cv2.COLOR_RGB2BGR)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    edge_mask = np.clip(np.hypot(gx, gy) / 38.0, 0.0, 1.0)[:, :, None]

    if smooth_blend > 0.0:
        bilat = cv2.bilateralFilter(bgr, d=5, sigmaColor=20, sigmaSpace=20).astype(np.float32)
        base = bgr.astype(np.float32) * (1.0 - smooth_blend * (1.0 - edge_mask)) + bilat * (smooth_blend * (1.0 - edge_mask))
        base_u8 = np.clip(base, 0, 255).astype(np.uint8)
    else:
        base_u8 = bgr

    ycrcb = cv2.cvtColor(base_u8, cv2.COLOR_BGR2YCrCb).astype(np.float32)
    y = ycrcb[:, :, 0]
    blur1 = cv2.GaussianBlur(y, (0, 0), 1.0)
    blur2 = cv2.GaussianBlur(y, (0, 0), 2.2)
    detail1 = np.clip(y - blur1, -32.0, 32.0)
    detail2 = np.clip(y - blur2, -20.0, 20.0)
    dark_boost = np.where(detail1 < 0, detail1 * (sharp_s1 * 1.14), detail1 * (sharp_s1 * 0.86))
    ycrcb[:, :, 0] = np.clip(y + dark_boost + detail2 * sharp_s2, 0.0, 255.0)
    out_bgr = cv2.cvtColor(ycrcb.astype(np.uint8), cv2.COLOR_YCrCb2BGR)
    return cv2.cvtColor(out_bgr, cv2.COLOR_BGR2RGB)


def save_webp(im: Image.Image, dst: str, quality: int):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im.save(dst, "WEBP", quality=quality, method=6)


def process_job(job: dict) -> tuple[str, int, int, tuple[int, int]]:
    kind = job["kind"]
    src = job["src"]
    dst = job["dst"]
    quality = job["quality"]

    # Special case: Main Menu BG with Golem shoulder star mathematical + micro-contour cleanup
    if kind == "main_menu_bg":
        mm = np.array(Image.open(src).convert("RGB"), dtype=np.float32)
        a96_norm = STAR_MAPS["a96_norm"]
        pad = 12
        w, h = 82, 83
        ax0, ay0 = 2156, 836
        base = np.zeros((h + 2 * pad, w + 2 * pad), dtype=np.float32)
        base[pad : pad + h, pad : pad + w] = cv2.resize(a96_norm, (w, h), interpolation=cv2.INTER_AREA)
        a_sm = cv2.GaussianBlur(base * 0.68, (0, 0), 0.7)
        a_blur = cv2.GaussianBlur(a_sm, (0, 0), 2.2)
        a_ringed = np.clip(a_sm + 0.35 * (a_sm - a_blur), -0.06, 0.84)

        sub = mm[ay0 - pad : ay0 + h + pad, ax0 - pad : ax0 + w + pad]
        clean = np.clip((sub - 255.0 * a_ringed[:, :, None]) / np.maximum(1.0 - a_ringed[:, :, None], 0.16), 0, 255).astype(np.uint8)

        hair = ((a_sm > 0.025) & (a_sm < 0.58)).astype(np.uint8) * 255
        hair = cv2.dilate(hair, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (4, 4)))
        for tx, ty in [(pad + 41, pad), (pad + 41, pad + 82), (pad, pad + 41), (pad + 81, pad + 41)]:
            cv2.circle(hair, (tx, ty), 4, 255, -1)
        _, xs_i = np.indices(a_sm.shape)
        red_tip_mask = ((xs_i >= pad + 61) & (a_sm > 0.02)).astype(np.uint8) * 255
        red_tip_mask = cv2.dilate(red_tip_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
        hair = cv2.bitwise_or(hair, red_tip_mask)

        fixed_bgr = cv2.inpaint(cv2.cvtColor(clean, cv2.COLOR_RGB2BGR), hair, 3, cv2.INPAINT_TELEA)
        fixed_rgb = cv2.cvtColor(fixed_bgr, cv2.COLOR_BGR2RGB)

        out = mm.astype(np.uint8)
        out[ay0 - pad : ay0 + h + pad, ax0 - pad : ax0 + w + pad] = fixed_rgb
        out = restore_comic_art_rgb(out, sharp_s1=0.84, sharp_s2=0.20, smooth_blend=0.34)
        im_out = Image.fromarray(out, "RGB")
        save_webp(im_out, dst, quality=quality)
        return (dst, os.path.getsize(dst), 0, im_out.size)

    # Special case: Loading 01..12 & Generic Loading BG from UPDATE GAME MOI 2 (2280x1080 native)
    if kind == "loading_u2":
        arr = np.array(Image.open(src).convert("RGB"), dtype=np.float32)
        a82 = STAR_MAPS["a82"]
        roi = arr[832:922, 2152:2242]
        if job.get("check_star"):
            if float(roi[a82 > 0.25].mean() - roi[a82 == 0].mean()) > 18.0:
                arr[832:922, 2152:2242] = np.clip((roi - 255.0 * a82[:, :, None]) / np.maximum(1.0 - a82[:, :, None], 0.20), 0, 255)
        else:
            corners = np.concatenate([roi[:8, :8].reshape(-1, 3), roi[-8:, -8:].reshape(-1, 3), roi[-8:, :8].reshape(-1, 3)], axis=0)
            unblended = np.clip((roi - 255.0 * a82[:, :, None]) / np.maximum(1.0 - a82[:, :, None], 0.20), 0, 255)
            if np.median(corners) < 12.0:
                mask_black = (a82 > 0.01) & (unblended.max(axis=2) < 28.0)
                unblended[mask_black] = 0.0
            arr[832:922, 2152:2242] = unblended
        out = restore_comic_art_rgb(arr.astype(np.uint8), sharp_s1=0.84, sharp_s2=0.20, smooth_blend=0.34)
        im_out = Image.fromarray(out, "RGB")
        save_webp(im_out, dst, quality=quality)
        return (dst, os.path.getsize(dst), 0, im_out.size)

    # Generic RGB load + optional exact star unblending
    raw_im = Image.open(src).convert("RGB")
    arr_f = np.array(raw_im, dtype=np.float32)
    h, w = arr_f.shape[:2]

    wm_spec = job.get("wm")
    if wm_spec == "orig8":
        if (w, h) == (1344, 756):
            arr_f = unblend_rgb(arr_f, STAR_MAPS["a48"], 1196, 608, 1.0, 0.18)
        elif (w, h) == (2688, 1512):
            if has_star_at_pos(arr_f.astype(np.uint8), STAR_MAPS["a96"], 2520, 1344, thresh=0.22):
                arr_f = unblend_rgb(arr_f, STAR_MAPS["a96"], 2520, 1344, 1.0, 0.18)
    elif isinstance(wm_spec, dict):
        amap = STAR_MAPS[wm_spec["map"]]
        arr_f = unblend_rgb(arr_f, amap, wm_spec["x0"], wm_spec["y0"], wm_spec.get("scale", 1.0), wm_spec.get("min_denom", 0.18))

    im_clean = Image.fromarray(np.clip(arr_f, 0, 255).astype(np.uint8), "RGB")

    if job.get("trim_letterbox"):
        im_clean = trim_black_letterbox(im_clean, thresh=22)

    tw, th = job["target_size"]
    is_pixel = bool(job.get("is_pixel", False))
    resample = Image.NEAREST if is_pixel else Image.LANCZOS
    src_w, src_h = im_clean.size

    crop_mode = job.get("crop_mode", "cover")
    if crop_mode == "upd4_left":
        target_w = min(src_w, round(src_h * tw / th))
        im_cropped = im_clean.crop((0, 0, target_w, src_h))
        full = im_cropped.resize((tw, th), resample)
    elif crop_mode == "orig8_vcenter":
        target_src_h = min(src_h, round(src_w * th / tw))
        top = max(0, (src_h - target_src_h) // 2)
        im_cropped = im_clean.crop((0, top, src_w, min(src_h, top + target_src_h)))
        full = im_cropped.resize((tw, th), resample)
    else:
        full = cover_crop(im_clean, tw, th, resample)

    # Smart sharpening:
    # - Pixel art: NO bilateral smoothing, zero halo
    # - Upscaled sources (src_w < tw * 0.85, e.g. 1344x756 -> 2280x1080): edge-preserving comic ink crispening
    # - Native HD/2K+ sources (src_w >= tw * 0.85, e.g. 2280/2688/2986): gentle luminance-only unsharp mask
    if is_pixel:
        if src_w == tw and src_h == th:
            full = sharpen_luminance_rgb(full, amount=0.22, sigma=0.7, threshold=4)
    elif src_w < tw * 0.85:
        out_arr = restore_comic_art_rgb(np.array(full, dtype=np.uint8), sharp_s1=0.68, sharp_s2=0.16, smooth_blend=0.28)
        full = Image.fromarray(out_arr, "RGB")
    else:
        full = sharpen_luminance_rgb(full, amount=0.38, sigma=0.95, threshold=3)

    save_webp(full, dst, quality=quality)
    full_bytes = os.path.getsize(dst)

    thumb_bytes = 0
    thumb_dst = job.get("thumb_dst")
    if thumb_dst:
        thumb = full.resize((THUMB_W, THUMB_H), Image.NEAREST if is_pixel else Image.LANCZOS)
        if not is_pixel:
            thumb = sharpen_luminance_rgb(thumb, amount=0.28, sigma=0.8, threshold=3)
        save_webp(thumb, thumb_dst, quality=86)
        thumb_bytes = os.path.getsize(thumb_dst)

    return (dst, full_bytes, thumb_bytes, full.size)


def build_jobs() -> list[dict]:
    jobs: list[dict] = []

    # ------------------------------------------------------------------
    # A) Original 8 fields (114 arenas) from tools/out/raw_catalog.json
    # ------------------------------------------------------------------
    raw = json.load(open(os.path.join(REPO, "tools", "out", "raw_catalog.json"), encoding="utf-8"))
    for it in raw:
        if it["kind"] != "arena":
            continue
        f = it["field"]
        jobs.append({
            "group": "arena",
            "kind": "arena",
            "src": os.path.join(GM, "GAME MOI", FIELD_DIR_MAP[f], it["src"]),
            "dst": os.path.join(PUB, it["file"]),
            "thumb_dst": os.path.join(PUB, it["thumb"]),
            "target_size": (ARENA_W, ARENA_H),
            "crop_mode": "orig8_vcenter",
            "wm": "orig8",
            "quality": 90,
        })

    # ------------------------------------------------------------------
    # B) Update 4 fields (60 arenas: finance, mythology, ocean, wildlife)
    # ------------------------------------------------------------------
    for field, (sub_dir, mf_name) in UPDATE4_SPECS.items():
        mf = json.load(open(os.path.join(GM, "UPDATE_GAME_MOI", "meta", mf_name), encoding="utf-8"))
        base_fs = os.path.join(GM, "UPDATE_GAME_MOI", "files", sub_dir)
        out_dir = os.path.join(PUB, "assets", "fields", field, "arenas")
        for ch in mf["danh_sach_nhan_vat_va_san_dau"]:
            idx = int(ch["stt"])
            jobs.append({
                "group": "arena",
                "kind": "arena",
                "src": os.path.join(base_fs, ch["san_dau"]["tep_anh"]),
                "dst": f"{out_dir}/a{idx:02d}.webp",
                "thumb_dst": f"{out_dir}/a{idx:02d}_thumb.webp",
                "target_size": (ARENA_W, ARENA_H),
                "crop_mode": "upd4_left",
                "wm": None,
                "quality": 90,
            })

    # ------------------------------------------------------------------
    # C) Theme 13: Math (15 arenas + loading_13)
    # ------------------------------------------------------------------
    math_man = json.load(open(os.path.join(GM, "Math", "toan_hoc_15_san_dau_assets", "math_15_arenas_assets.json"), encoding="utf-8"))
    for idx, ar in enumerate(math_man["arenas"], start=1):
        code = f"a{idx:02d}"
        jobs.append({
            "group": "arena",
            "kind": "arena",
            "src": os.path.join(GM, "Math", "toan_hoc_15_san_dau_assets", "san_dau", os.path.basename(ar["file_name"])),
            "dst": os.path.join(PUB, "assets/fields/math/arenas", f"{code}.webp"),
            "thumb_dst": os.path.join(PUB, "assets/fields/math/arenas", f"{code}_thumb.webp"),
            "target_size": (ARENA_W, ARENA_H),
            "wm": {"map": "math", "x0": 2140, "y0": 820, "scale": 1.0},
            "is_pixel": ar.get("art_style_name") == "Pixel Art",
            "quality": 90,
        })
    jobs.append({
        "group": "loading",
        "kind": "loading",
        "src": os.path.join(GM, "Math", "toan_hoc_bo_tai_nguyen_chu_de", "Math", "branding", "loading_screen_toan_hoc_19x9_clean.png"),
        "dst": os.path.join(PUB, "assets/update2/loading/themes/loading_13_toan_hoc_19x9.webp"),
        "target_size": (ARENA_W, ARENA_H),
        "wm": None,
        "quality": 92,
    })

    # ------------------------------------------------------------------
    # D) Theme 14: World History (15 arenas + loading_14)
    # ------------------------------------------------------------------
    wh_arenas = sorted(glob.glob(os.path.join(GM, "WorldHistory", "arenas", "*.png")))
    assert len(wh_arenas) == 15
    for idx, fp in enumerate(wh_arenas, start=1):
        tag = f"{idx:02d}"
        jobs.append({
            "group": "arena",
            "kind": "arena",
            "src": fp,
            "dst": os.path.join(PUB, f"assets/fields/history/arenas/a{tag}.webp"),
            "thumb_dst": os.path.join(PUB, f"assets/fields/history/arenas/a{tag}_thumb.webp"),
            "target_size": (ARENA_W, ARENA_H),
            "wm": {"map": "wh", "x0": 2149, "y0": 830, "scale": 1.0},
            "is_pixel": (idx == 1),
            "quality": 90,
        })
    jobs.append({
        "group": "loading",
        "kind": "loading",
        "src": os.path.join(GM, "WorldHistory", "branding", "loading_19x9_clean.png"),
        "dst": os.path.join(PUB, "assets/update2/loading/themes/loading_14_lich_su_the_gioi_19x9.webp"),
        "target_size": (ARENA_W, ARENA_H),
        "trim_letterbox": True,
        "wm": None,
        "quality": 92,
    })

    # ------------------------------------------------------------------
    # E) Theme 15: Geography & Wonders (15 arenas + loading_15)
    # ------------------------------------------------------------------
    geo_arenas = sorted(glob.glob(os.path.join(GM, "Geo", "arenas", "GW*.png")))
    assert len(geo_arenas) == 15
    for idx, fp in enumerate(geo_arenas, start=1):
        tag = f"{idx:02d}"
        jobs.append({
            "group": "arena",
            "kind": "arena",
            "src": fp,
            "dst": os.path.join(PUB, f"assets/fields/geo/arenas/a{tag}.webp"),
            "thumb_dst": os.path.join(PUB, f"assets/fields/geo/arenas/a{tag}_thumb.webp"),
            "target_size": (ARENA_W, ARENA_H),
            "wm": {"map": "geo", "x0": 2820, "y0": 1114, "scale": 1.0},
            "is_pixel": (idx == 1),
            "quality": 90,
        })
    jobs.append({
        "group": "loading",
        "kind": "loading",
        "src": os.path.join(GM, "Geo", "branding", "loading_screen_15_dia_ly_ky_quan_persona_comic.png"),
        "dst": os.path.join(PUB, "assets/update2/loading/themes/loading_15_dia_ly_ky_quan_19x9.webp"),
        "target_size": (ARENA_W, ARENA_H),
        "trim_letterbox": True,
        "wm": {"map": "geo", "x0": 2820, "y0": 1114, "scale": 1.0},
        "quality": 92,
    })

    # ------------------------------------------------------------------
    # F) Theme 16: Game, Anime & Comics (15 arenas + loading_16)
    # ------------------------------------------------------------------
    anime_man = json.load(open(os.path.join(GM, "Anime", "theme_16_assets_manifest.json"), encoding="utf-8"))
    for idx, f in enumerate(anime_man["fighters"], start=1):
        tag = f"{idx:02d}"
        jobs.append({
            "group": "arena",
            "kind": "arena",
            "src": os.path.join(GM, "Anime", f["assets"]["arena_bg"]["path"]),
            "dst": os.path.join(PUB, f"assets/fields/anime/arenas/a{tag}.webp"),
            "thumb_dst": os.path.join(PUB, f"assets/fields/anime/arenas/a{tag}_thumb.webp"),
            "target_size": (ARENA_W, ARENA_H),
            "wm": {"map": "star64_vh", "x0": 1192, "y0": 604, "scale": 0.98},
            "is_pixel": (idx == 1),
            "quality": 90,
        })
    jobs.append({
        "group": "loading",
        "kind": "loading",
        "src": os.path.join(GM, "Anime", "branding", "theme_16_loading_screen_16x9.png"),
        "dst": os.path.join(PUB, "assets/update2/loading/themes/loading_16_game_anime_19x9.webp"),
        "target_size": (ARENA_W, ARENA_H),
        "wm": {"map": "star64_vh", "x0": 1192, "y0": 604, "scale": 0.98},
        "quality": 92,
    })

    # ------------------------------------------------------------------
    # G) Theme 17: World Literature & Classics (15 arenas + loading_17)
    # ------------------------------------------------------------------
    lit_man = json.load(open(os.path.join(GM, "Vanhoc", "theme_17_assets_manifest.json"), encoding="utf-8"))
    for idx, f in enumerate(lit_man["fighters"], start=1):
        tag = f"{idx:02d}"
        jobs.append({
            "group": "arena",
            "kind": "arena",
            "src": os.path.join(GM, "Vanhoc", f["assets"]["arena"]["path"]),
            "dst": os.path.join(PUB, f"assets/fields/literature/arenas/a{tag}.webp"),
            "thumb_dst": os.path.join(PUB, f"assets/fields/literature/arenas/a{tag}_thumb.webp"),
            "target_size": (ARENA_W, ARENA_H),
            "wm": {"map": "star64_vh", "x0": 1192, "y0": 604, "scale": 0.98},
            "is_pixel": (idx == 1),
            "quality": 90,
        })
    jobs.append({
        "group": "loading",
        "kind": "loading",
        "src": os.path.join(GM, "Vanhoc", "branding", "theme_17_loading_screen_19x9.png"),
        "dst": os.path.join(PUB, "assets/update2/loading/themes/loading_17_van_hoc_kinh_dien_19x9.webp"),
        "target_size": (ARENA_W, ARENA_H),
        "wm": {"map": "star64_vh", "x0": 1341, "y0": 488, "scale": 1.0},
        "quality": 92,
    })

    # ------------------------------------------------------------------
    # H) Theme 18: Fine Arts & Classic Fashion (15 arenas + loading_18)
    # ------------------------------------------------------------------
    fash_man = json.load(open(os.path.join(GM, "Fashion", "theme_18_fine_arts_fashion_roster.json"), encoding="utf-8"))
    for idx, item in enumerate(fash_man["fighters"], start=1):
        tag = f"{idx:02d}"
        folder = item["folder"]
        code = item["code"]
        a_path = find_single(os.path.join(GM, "Fashion", f"04_dau_truong_16x9/{folder}/{code}*.png"))
        jobs.append({
            "group": "arena",
            "kind": "arena",
            "src": a_path,
            "dst": os.path.join(PUB, f"assets/fields/fashion/arenas/a{tag}.webp"),
            "thumb_dst": os.path.join(PUB, f"assets/fields/fashion/arenas/a{tag}_thumb.webp"),
            "target_size": (ARENA_W, ARENA_H),
            "wm": {"map": "star64_vh", "x0": 1192, "y0": 604, "scale": 0.98},
            "quality": 90,
        })
    jobs.append({
        "group": "loading",
        "kind": "loading",
        "src": os.path.join(GM, "Fashion", "06_banner_va_icon", "theme_18_loading_screen_16x9.png"),
        "dst": os.path.join(PUB, "assets/update2/loading/themes/loading_18_my_thuat_thoi_trang_19x9.webp"),
        "target_size": (ARENA_W, ARENA_H),
        "wm": {"map": "star64_vh", "x0": 1192, "y0": 604, "scale": 0.98},
        "quality": 92,
    })

    # ------------------------------------------------------------------
    # I) Theme 19: Vehicles, Aviation & Speed (15 arenas + loading_19)
    # ------------------------------------------------------------------
    veh_man = json.load(open(os.path.join(GM, "Vehicles", "00_roster", "vehicles_aviation_speed_15_fighters_assets.json"), encoding="utf-8"))
    for idx, item in enumerate(veh_man["fighters"], start=1):
        tag = f"{idx:02d}"
        folder = item["folder"]
        code = item["code"]
        a_path = find_single(os.path.join(GM, "Vehicles", f"04_dau_truong_15/{folder}/{code}*.png"))
        jobs.append({
            "group": "arena",
            "kind": "arena",
            "src": a_path,
            "dst": os.path.join(PUB, f"assets/fields/vehicles/arenas/a{tag}.webp"),
            "thumb_dst": os.path.join(PUB, f"assets/fields/vehicles/arenas/a{tag}_thumb.webp"),
            "target_size": (ARENA_W, ARENA_H),
            "wm": {"map": "star64_vh", "x0": 1192, "y0": 604, "scale": 0.98},
            "quality": 90,
        })
    jobs.append({
        "group": "loading",
        "kind": "loading",
        "src": os.path.join(GM, "Vehicles", "06_nhan_dien_ui", "loading_screen_pop_comic_p5_16x9.png"),
        "dst": os.path.join(PUB, "assets/update2/loading/themes/loading_19_phuong_tien_toc_do_19x9.webp"),
        "target_size": (ARENA_W, ARENA_H),
        "wm": {"map": "star64_vh", "x0": 1192, "y0": 604, "scale": 0.98},
        "quality": 92,
    })

    # ------------------------------------------------------------------
    # J) Theme 20: Dinosaurs & Prehistoric World (15 arenas + loading_20)
    # ------------------------------------------------------------------
    pre_man = json.load(open(os.path.join(GM, "Prehistoric", "manifests", "manifest_arenas_prehistoric.json"), encoding="utf-8"))
    for idx, ar in enumerate(pre_man["arenas"], start=1):
        tag = f"{idx:02d}"
        jobs.append({
            "group": "arena",
            "kind": "arena",
            "src": os.path.join(GM, "Prehistoric", "arenas", os.path.basename(ar["file"])),
            "dst": os.path.join(PUB, f"assets/fields/prehistoric/arenas/a{tag}.webp"),
            "thumb_dst": os.path.join(PUB, f"assets/fields/prehistoric/arenas/a{tag}_thumb.webp"),
            "target_size": (ARENA_W, ARENA_H),
            "wm": {"map": "star64_pre", "x0": 1192, "y0": 604, "scale": 1.0},
            "quality": 90,
        })
    jobs.append({
        "group": "loading",
        "kind": "loading",
        "src": os.path.join(GM, "Prehistoric", "branding", "theme_20_loading_screen_16x9.png"),
        "dst": os.path.join(PUB, "assets/update2/loading/themes/loading_20_khung_long_tien_su_19x9.webp"),
        "target_size": (ARENA_W, ARENA_H),
        "wm": {"map": "star64_pre", "x0": 1192, "y0": 604, "scale": 1.0},
        "quality": 92,
    })

    # ------------------------------------------------------------------
    # K) Loading 01..12 + Generic Loading BG + Main Menu BG (UPDATE GAME MOI 2)
    # ------------------------------------------------------------------
    for png in sorted(glob.glob(os.path.join(U2_SRC, "loading screen", "19x9_clean", "loading_*.png"))):
        bn = os.path.basename(png).replace(".png", ".webp")
        jobs.append({
            "group": "loading",
            "kind": "loading_u2",
            "src": png,
            "dst": os.path.join(PUB, "assets/update2/loading/themes", bn),
            "quality": 92,
        })
    jobs.append({
        "group": "ui_bg",
        "kind": "loading_u2",
        "check_star": True,
        "src": os.path.join(U2_SRC, "loading screen", "ui_loading_bar", "loading_bg_generic_19x9_2280x1080.png"),
        "dst": os.path.join(PUB, "assets/update2/loading/ui/loading_bg_generic_19x9_2280x1080.webp"),
        "quality": 93,
    })
    jobs.append({
        "group": "ui_bg",
        "kind": "main_menu_bg",
        "src": os.path.join(U2_SRC, "main menu", "backgrounds", "main_menu_bg_19x9_2280x1080.png"),
        "dst": os.path.join(PUB, "assets/update2/menu/main_menu_bg_19x9.webp"),
        "quality": 94,
    })

    # ------------------------------------------------------------------
    # L) Mode Select BGs (2) + UI Pack BGs (9) + Active Missions BG (1) + Ranked Hero Banner (1)
    # ------------------------------------------------------------------
    for fn, outn in [("bg_mode_offline_vs_ai_19_9.png", "offline.webp"), ("bg_mode_online_pvp_19_9.png", "online.webp")]:
        jobs.append({
            "group": "ui_bg",
            "kind": "bg",
            "src": os.path.join(GM, "neo_comic_assets", "mode_bgs", fn),
            "dst": os.path.join(PUB, "assets/neo_comic/modes", outn),
            "target_size": (ARENA_W, ARENA_H),
            "wm": None,
            "quality": 93,
        })

    ui_bgs = [
        ("01_mode_select/ui_assets_mode_select_19_9/00_background/bg_mode_select_19_9.png", "bg_mode_select.webp"),
        ("02_online_room/ui_assets_online_room_19_9/00_background/bg_online_room_19_9.png", "bg_online_room.webp"),
        ("03_theme_select/00_backgrounds/bg_theme_select_19_9_2280x1080.png", "bg_theme_select.webp"),
        ("04_fighter_and_arena_select/00_backgrounds/bg_fighter_select_19_9_2280x1080.png", "bg_fighter_select.webp"),
        ("04_fighter_and_arena_select/00_backgrounds/bg_arena_select_19_9_2280x1080.png", "bg_arena_select.webp"),
        ("06_match_result/00_backgrounds/bg_victory_19_9_2280x1080.png", "bg_victory.webp"),
        ("06_match_result/00_backgrounds/bg_defeat_19_9_2280x1080.png", "bg_defeat.webp"),
        ("07_profile_and_missions/00_backgrounds/bg_player_profile_19_9_2280x1080.png", "bg_player_profile.webp"),
        ("07_profile_and_missions/00_backgrounds/bg_missions_board_19_9_2280x1080.png", "bg_missions_board.webp"),
    ]
    for rel, outn in ui_bgs:
        jobs.append({
            "group": "ui_bg",
            "kind": "bg",
            "src": os.path.join(GM, "UI GAME", rel),
            "dst": os.path.join(PUB, "assets/ui_pack/bg", outn),
            "target_size": (ARENA_W, ARENA_H),
            "wm": None,
            "quality": 92,
        })

    m_bg = os.path.join(SCRATCH, "missions_drive", "backgrounds", "missions_bg_19x9_2280x1080.png")
    if os.path.exists(m_bg):
        jobs.append({
            "group": "ui_bg",
            "kind": "bg",
            "src": m_bg,
            "dst": os.path.join(PUB, "assets/missions/backgrounds/missions_bg_19x9_2280x1080.webp"),
            "target_size": (ARENA_W, ARENA_H),
            "wm": None,
            "quality": 93,
        })

    ranked_banner = os.path.join(GM, "RANKING_SYSTEM", "05_ranked_banner", "ranked_mode_banner_neo_pop_comic_21x9.png")
    if os.path.exists(ranked_banner):
        jobs.append({
            "group": "ui_bg",
            "kind": "bg",
            "src": ranked_banner,
            "dst": os.path.join(PUB, "assets/ranking/banner/ranked_mode_banner_21x9.webp"),
            "target_size": (2240, 960),
            "wm": None,
            "quality": 92,
        })

    return jobs


def main():
    t0 = time.time()
    print("=== Extracting ground-truth star alpha maps ===", flush=True)
    maps = extract_all_star_maps()
    for k, v in maps.items():
        print(f"  map[{k:10s}]: shape={v.shape}, max={v.max():.3f}", flush=True)

    jobs = build_jobs()
    # Pre-verify every single source exists BEFORE overwriting anything!
    missing = [j["src"] for j in jobs if not os.path.exists(j["src"])]
    if missing:
        raise FileNotFoundError(f"Missing {len(missing)} source PNGs:\n" + "\n".join(missing[:10]))

    arena_cnt = sum(1 for j in jobs if j["group"] == "arena")
    load_cnt = sum(1 for j in jobs if j["group"] == "loading")
    ui_cnt = sum(1 for j in jobs if j["group"] == "ui_bg")
    print(f"=== Verified all {len(jobs)} jobs: {arena_cnt} arenas (+thumbs), {load_cnt} loading themes, {ui_cnt} menu/UI BGs ===", flush=True)
    assert arena_cnt == 294, f"Expected 294 arenas, got {arena_cnt}"
    assert load_cnt == 20, f"Expected 20 loading themes, got {load_cnt}"

    arena_bytes = 0
    thumb_bytes = 0
    load_bytes = 0
    ui_bytes = 0
    done = 0

    with ProcessPoolExecutor(max_workers=max(2, os.cpu_count() or 4), initializer=init_worker, initargs=(maps,)) as ex:
        for job, (dst, fb, tb, sz) in zip(jobs, ex.map(process_job, jobs, chunksize=4)):
            done += 1
            if job["group"] == "arena":
                arena_bytes += fb
                thumb_bytes += tb
            elif job["group"] == "loading":
                load_bytes += fb
            else:
                ui_bytes += fb
            if done % 40 == 0 or done == len(jobs):
                print(f"  Progress: {done}/{len(jobs)} ({time.time() - t0:.1f}s) | latest={os.path.basename(dst)} {sz[0]}x{sz[1]}", flush=True)

    print("\n=== HD BACKGROUND UPGRADE COMPLETE ===", flush=True)
    print(f"  294 Arena Full (2280x1080 q=90) : {arena_bytes / 1048576:6.2f} MiB (avg {arena_bytes / 294 / 1024:.1f} KB)", flush=True)
    print(f"  294 Arena Thumbs (760x360 q=86) : {thumb_bytes / 1048576:6.2f} MiB (avg {thumb_bytes / 294 / 1024:.1f} KB)", flush=True)
    print(f"   20 Loading Themes (2280x1080 q=92): {load_bytes / 1048576:6.2f} MiB (avg {load_bytes / 20 / 1024:.1f} KB)", flush=True)
    print(f"   {ui_cnt:2d} Menu / UI / Ranked BGs (q=92-94): {ui_bytes / 1048576:6.2f} MiB", flush=True)
    print(f"  CDN Offload total (Arenas + Thumbs + Loading Themes): {(arena_bytes + thumb_bytes + load_bytes) / 1048576:6.2f} MiB", flush=True)
    print(f"  Elapsed: {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
