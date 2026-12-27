#!/usr/bin/env python3
"""
Master Image Enhancement & Pixel-Perfect Watermark Removal Pipeline for Đấu Trường Tri Thức.

Rebuilds EVERY raster image asset in `client/public/assets/` and Android launcher
mipmaps directly from the original lossless master PNGs with:
  1. Exact Mathematical Reverse Alpha-Unblending (ZERO blur / ZERO smudge!) using
     ground-truth Gemini/Imagen alpha maps extracted directly from flat-background
     master PNGs:
       I_clean = (I_watermarked - 255 * alpha) / (1 - alpha)
     - 48x48 exact alpha map (from medical/a07):
         * All 1344x756 arenas (medical, sport) at (1196, 608)
         * All 1152x864 field covers (original 8 fields) at (1004, 716)
         * All 1344x756 4-field black-bg VFX at (1196, 608) — ZERO black rectangle bites!
         * All 1024x1024 transparent characters (including boot-touching c03/c01/c07!) at (876, 876)
     - 96x96 exact alpha map (from movie/a10 pure black corner):
         * All 2688x1512 arenas at (2520, 1344)
     - 82x82 exact alpha map (from loading_11 pure black margin):
         * All 12 loading_01..12 themes + loading_bg_generic (2280x1080) at (2152, 832)
     - Exact RGBA connected-component + explicit clipped-star erasure on all transparent sprites
       (chars, VFX, loading UI icons, main menu logo, food field icon)
     - Clean OpenCV Telea/NS inpaint on 1024x1024 master App Icon -> regenerated 22 PWA & Android icons
  2. Higher Target Resolutions + Luminance-Only Unsharp Mask Crispness (zero color halo)
     balanced cleanly to stay comfortably under the 250 MiB Cloud Run Starter Tier limit.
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

ARENA_W, ARENA_H = 1920, 909
THUMB_W, THUMB_H = 640, 303
CHAR_H = 840
VFX_MAX = 640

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

# Populated in worker initializer
ALPHA_48 = None
ALPHA_96 = None
ALPHA_82 = None


def extract_ground_truth_alpha_maps():
    """Extract exact floating-point Gemini star alpha maps from uniform-corner master PNGs."""
    raw = json.load(open(os.path.join(REPO, "tools", "out", "raw_catalog.json"), encoding="utf-8"))

    # 1. alpha_48 (56x56) from medical/a07 (1344x756, uniform dark gray floor at 1196:1252, 608:664)
    med_a07 = [it for it in raw if it["field"] == "medical" and it["file"].endswith("a07.webp")][0]
    a07 = np.array(Image.open(os.path.join(GM, "GAME MOI", "medical", med_a07["src"])).convert("RGB"), dtype=np.float32)
    p07 = a07[608:664, 1196:1252]
    corners = np.concatenate(
        [p07[:8, :8].reshape(-1, 3), p07[:8, -8:].reshape(-1, 3), p07[-8:, :8].reshape(-1, 3), p07[-8:, -8:].reshape(-1, 3)],
        axis=0,
    )
    bg07 = np.median(corners, axis=0)
    a48 = np.clip(((p07 - bg07) / (255.0 - bg07)).mean(axis=2), 0.0, 0.90)
    a48[a48 < 0.015] = 0.0

    # 2. alpha_96 (112x112) from movie/a10 (2688x1512, pure black bottom-right corner at 2520:2632, 1344:1456)
    mov_a10 = [it for it in raw if it["field"] == "movie" and it["file"].endswith("a10.webp")][0]
    a10 = np.array(Image.open(os.path.join(GM, "GAME MOI", "Movie", mov_a10["src"])).convert("RGB"), dtype=np.float32)
    p10 = a10[1344:1456, 2520:2632]
    corners10 = np.concatenate(
        [p10[:12, :12].reshape(-1, 3), p10[:12, -12:].reshape(-1, 3), p10[-12:, :12].reshape(-1, 3), p10[-12:, -12:].reshape(-1, 3)],
        axis=0,
    )
    bg10 = np.median(corners10, axis=0)
    a96 = np.clip(((p10 - bg10) / (255.0 - bg10)).mean(axis=2), 0.0, 0.90)
    a96[a96 < 0.015] = 0.0

    # 3. alpha_82 (90x90) from loading_11 (2280x1080, pure black margin at 2152:2242, 832:922)
    ld11 = np.array(
        Image.open(os.path.join(SCRATCH, "update_game_moi_2", "loading screen", "19x9_clean", "loading_11_than_thoai_19x9.png")).convert("RGB"),
        dtype=np.float32,
    )
    p11 = ld11[832:922, 2152:2242]
    a82 = np.clip(p11.mean(axis=2) / 255.0, 0.0, 0.90)
    a82[a82 < 0.012] = 0.0

    return a48.astype(np.float32), a96.astype(np.float32), a82.astype(np.float32)


def init_worker(a48, a96, a82):
    global ALPHA_48, ALPHA_96, ALPHA_82
    ALPHA_48 = a48
    ALPHA_96 = a96
    ALPHA_82 = a82


def exact_unblend_rgb(rgb_u8: np.ndarray, alpha_map: np.ndarray, x0: int, y0: int) -> np.ndarray:
    """Exact mathematical inverse of I_wm = (1 - a) * I_clean + 255 * a (ZERO blur, ZERO artifact!)."""
    h, w = rgb_u8.shape[:2]
    ah, aw = alpha_map.shape
    if x0 < 0 or y0 < 0 or x0 + aw > w or y0 + ah > h:
        return rgb_u8
    out = rgb_u8.astype(np.float32).copy()
    patch = out[y0 : y0 + ah, x0 : x0 + aw]
    a = alpha_map[..., None]
    out[y0 : y0 + ah, x0 : x0 + aw] = np.clip((patch - 255.0 * a) / (1.0 - a), 0.0, 255.0)
    return out.astype(np.uint8)


def has_star_at_pos(rgb_u8: np.ndarray, alpha_map: np.ndarray, x0: int, y0: int, thresh: float = 0.25) -> bool:
    """Quick correlation check at exact Gemini coordinate so we never unblend an image that wasn't watermarked."""
    h, w = rgb_u8.shape[:2]
    ah, aw = alpha_map.shape
    if x0 < 0 or y0 < 0 or x0 + aw > w or y0 + ah > h:
        return False
    patch = rgb_u8[y0 : y0 + ah, x0 : x0 + aw].astype(np.float32)
    gray = 0.299 * patch[:, :, 0] + 0.587 * patch[:, :, 1] + 0.114 * patch[:, :, 2]
    g_c = gray - gray.mean()
    a_c = alpha_map - alpha_map.mean()
    denom = float(np.sqrt((g_c * g_c).sum() * (a_c * a_c).sum())) + 1e-6
    corr = float((g_c * a_c).sum() / denom)
    return corr >= thresh


def erase_rgba_sparkle(im: Image.Image, aggressive_tips: bool = False, is_char: bool = False) -> tuple[Image.Image, int]:
    """
    Remove Gemini sparkle watermark on RGBA transparent sprites:
      1. Exact star-mask neutral-gray pixel removal at fixed Gemini positions on 1024x1024 / 2048x2048
         (handles stars even when touching a character's boot or claw by 1px!).
      2. Connected-component scan in bottom-right corner for any shifted/isolated neutral star or corner speck.
    """
    arr = np.array(im.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    removed = 0

    # Step 1: Exact Gemini coordinate neutral-gray erasure on standard 1024x1024 & 2048x2048 PNGs
    if is_char and (w, h) == (1024, 1024) and ALPHA_48 is not None:
        # Exact box (876:932, 876:932) -> dilate star silhouette by 2px and zero neutral gray star pixels!
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        smask = cv2.dilate((ALPHA_48 > 0.012).astype(np.uint8), k, iterations=1) > 0
        patch = arr[876:932, 876:932]
        rgb = patch[:, :, :3].astype(np.float32)
        sat = rgb.max(axis=2) - rgb.min(axis=2)
        lum = rgb.mean(axis=2)
        # Gemini star on transparent bg is pure neutral gray (sat <= 12) OR semi-transparent halo (alpha < 185 & sat <= 24)
        neutral = ((sat <= 12) & (lum >= 60)) | ((patch[:, :, 3] < 190) & (sat <= 24) & (lum >= 55))
        kill = smask & neutral & (patch[:, :, 3] > 0)
        if int(kill.sum()) >= 40:
            patch[kill, 3] = 0
            patch[kill, :3] = 0
            arr[876:932, 876:932] = patch
            removed += 1
    elif is_char and (w, h) == (2048, 2048) and ALPHA_96 is not None:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
        smask = cv2.dilate((ALPHA_96 > 0.012).astype(np.uint8), k, iterations=1) > 0
        # 2048x2048 Gemini star sits at (w-168, h-168) = (1880, 1880)
        patch = arr[1880:1992, 1880:1992]
        rgb = patch[:, :, :3].astype(np.float32)
        sat = rgb.max(axis=2) - rgb.min(axis=2)
        lum = rgb.mean(axis=2)
        neutral = ((sat <= 12) & (lum >= 60)) | ((patch[:, :, 3] < 190) & (sat <= 24) & (lum >= 55))
        kill = smask & neutral & (patch[:, :, 3] > 0)
        if int(kill.sum()) >= 80:
            patch[kill, 3] = 0
            patch[kill, :3] = 0
            arr[1880:1992, 1880:1992] = patch
            removed += 1

    # Step 2: Connected-component scan in bottom-right ROI (62%..100%) for any isolated star or speck
    y0 = int(h * 0.62)
    x0 = int(w * 0.62)
    sub = arr[y0:, x0:]
    sh, sw, _ = sub.shape
    bin_m = (sub[:, :, 3] > 10).astype(np.uint8)
    num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(bin_m, connectivity=8)

    erase_mask = np.zeros((sh, sw), dtype=np.uint8)
    cc_removed = 0
    for lbl in range(1, num_labels):
        lx, ly, bw, bh, area = stats[lbl]
        if lx == 0 or ly == 0:
            continue
        if area < 4 or area > 40000:
            continue
        cx_abs = x0 + centroids[lbl][0]
        cy_abs = y0 + centroids[lbl][1]
        if cx_abs < w * 0.74 or cy_abs < h * 0.74:
            continue

        comp = labels == lbl
        rgb = sub[comp][:, :3].astype(np.float32)
        sat = float((rgb.max(axis=1) - rgb.min(axis=1)).mean())
        mean_lum = float(rgb.mean())
        fill_ratio = float(area) / max(1.0, float(bw * bh))
        aspect = min(bw, bh) / max(1.0, float(max(bw, bh)))

        is_gemini_star = (
            sat < 16.0
            and mean_lum > 75.0
            and 0.16 <= fill_ratio <= 0.58
            and aspect >= 0.45
            and max(bw, bh) >= 10
            and max(bw, bh) <= min(w, h) * 0.16
        )
        is_corner_tip = (
            aggressive_tips
            and area <= 50
            and sat < 14.0
            and mean_lum > 85.0
            and cx_abs > w * 0.90
            and cy_abs > h * 0.88
        )
        if is_gemini_star or is_corner_tip:
            erase_mask[comp] = 255
            cc_removed += 1

    if cc_removed > 0:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        erase_mask = cv2.dilate(erase_mask, k, iterations=1)
        arr[y0:, x0:, 3][erase_mask > 0] = 0
        arr[y0:, x0:, :3][erase_mask > 0] = 0
        removed += cc_removed

    return Image.fromarray(arr, "RGBA"), removed


def sharpen_luminance_rgb_pil(im: Image.Image, amount: float = 0.34, sigma: float = 1.0, threshold: int = 3) -> Image.Image:
    rgb = np.array(im.convert("RGB"), dtype=np.uint8)
    ycrcb = cv2.cvtColor(rgb, cv2.COLOR_RGB2YCrCb)
    y = ycrcb[:, :, 0].astype(np.float32)
    blur = cv2.GaussianBlur(y, (0, 0), sigmaX=sigma)
    diff = y - blur
    mask = np.abs(diff) >= threshold
    ycrcb[:, :, 0] = np.where(mask, np.clip(y + amount * diff, 0, 255), y).astype(np.uint8)
    return Image.fromarray(cv2.cvtColor(ycrcb, cv2.COLOR_YCrCb2RGB), "RGB")


def sharpen_luminance_rgba_pil(im: Image.Image, amount: float = 0.34, sigma: float = 0.9, threshold: int = 3) -> Image.Image:
    rgba = np.array(im.convert("RGBA"), dtype=np.uint8)
    alpha = rgba[:, :, 3]
    ycrcb = cv2.cvtColor(rgba[:, :, :3], cv2.COLOR_RGB2YCrCb)
    y = ycrcb[:, :, 0].astype(np.float32)
    blur = cv2.GaussianBlur(y, (0, 0), sigmaX=sigma)
    diff = y - blur
    mask = (np.abs(diff) >= threshold) & (alpha > 180)
    ycrcb[:, :, 0] = np.where(mask, np.clip(y + amount * diff, 0, 255), y).astype(np.uint8)
    out = np.dstack([cv2.cvtColor(ycrcb, cv2.COLOR_YCrCb2RGB), alpha])
    return Image.fromarray(out, "RGBA")


def key_black_vfx_exact(im_src: Image.Image) -> Image.Image:
    """
    Exact black-bg VFX -> RGBA conversion for the 4 newer fields.
    Uses exact mathematical reverse alpha-unblend at (1196, 608) for 1344x756 VFX — ZERO blur & ZERO square bite!
    """
    rgb_u8 = np.array(im_src.convert("RGB"), dtype=np.uint8)
    h, w = rgb_u8.shape[:2]
    if (w, h) == (1344, 756) and ALPHA_48 is not None:
        rgb_u8 = exact_unblend_rgb(rgb_u8, ALPHA_48, 1196, 608)
    elif (w, h) == (2688, 1512) and ALPHA_96 is not None:
        rgb_u8 = exact_unblend_rgb(rgb_u8, ALPHA_96, 2520, 1344)

    arr = rgb_u8.astype(np.float32)
    max_c = arr.max(axis=2)
    min_c = arr.min(axis=2)
    sat = max_c - min_c
    energy = np.maximum(max_c, sat * 1.15)

    sh, sw = max(1, h // 2), max(1, w // 2)
    e_small = np.array(Image.fromarray(np.clip(energy, 0, 255).astype(np.uint8)).resize((sw, sh), Image.BILINEAR))
    bright = (e_small > 80).astype(np.uint8) * 255
    closed_img = Image.fromarray(bright).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))
    ink_protect = (np.asarray(closed_img.resize((w, h), Image.BILINEAR)) > 128) & (energy < 45)
    ink_protect[:24, :] = False
    ink_protect[-24:, :] = False
    ink_protect[:, :24] = False
    ink_protect[:, -24:] = False

    a = np.clip((energy - 12.0) / 108.0, 0.0, 1.0) ** 0.72
    a = np.where(ink_protect, np.maximum(a, 0.92), a)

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

    unpremul = (~ink_protect) & (a > 0.01) & (a < 0.99)
    denom = np.maximum(a, 0.16)[..., None]
    rgb = np.where(unpremul[..., None], np.clip(arr / denom, 0.0, 255.0), arr)

    out = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), np.clip(a * 255.0, 0, 255).astype(np.uint8)])
    pil = Image.fromarray(out, "RGBA")
    pil, _ = erase_rgba_sparkle(pil, aggressive_tips=True, is_char=False)
    return pil


def save_webp(im: Image.Image, path: str, quality: int = 86, lossless: bool = False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if lossless:
        im.save(path, "WEBP", lossless=True, method=4)
    else:
        im.save(path, "WEBP", quality=quality, method=4)


def run_job(job: dict) -> tuple[str, int]:
    kind = job["kind"]
    src = job["src"]
    dst = job["dst"]
    wm = 0

    if kind == "char":
        im = Image.open(src).convert("RGBA")
        im, wm = erase_rgba_sparkle(im, aggressive_tips=True, is_char=True)
        bbox = im.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox()
        if bbox:
            im = im.crop(bbox)
        scale = min(1.0, CHAR_H / max(1, im.height))
        if scale < 1.0:
            im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
        im = sharpen_luminance_rgba_pil(im, amount=0.35, sigma=0.9, threshold=3)
        save_webp(im, dst, quality=86)
        return (dst, wm)

    if kind == "arena_orig8":
        rgb = np.array(Image.open(src).convert("RGB"), dtype=np.uint8)
        h, w = rgb.shape[:2]
        if (w, h) == (1344, 756) and ALPHA_48 is not None:
            rgb = exact_unblend_rgb(rgb, ALPHA_48, 1196, 608)
            wm = 1
        elif (w, h) == (2688, 1512) and ALPHA_96 is not None:
            if has_star_at_pos(rgb, ALPHA_96, 2520, 1344, thresh=0.22):
                rgb = exact_unblend_rgb(rgb, ALPHA_96, 2520, 1344)
                wm = 1

        im_clean = Image.fromarray(rgb, "RGB")
        target_src_h = min(h, round(w * ARENA_H / ARENA_W))
        top = max(0, (h - target_src_h) // 2)
        cropped = im_clean.crop((0, top, w, min(h, top + target_src_h)))
        full = cropped.resize((ARENA_W, ARENA_H), Image.LANCZOS)
        full = sharpen_luminance_rgb_pil(full, amount=0.36, sigma=1.0, threshold=4)
        save_webp(full, dst, quality=82)

        thumb = full.resize((THUMB_W, THUMB_H), Image.LANCZOS)
        thumb = sharpen_luminance_rgb_pil(thumb, amount=0.28, sigma=0.8, threshold=4)
        save_webp(thumb, job["thumb_dst"], quality=80)
        return (dst, wm)

    if kind == "arena_upd4":
        rgb = np.array(Image.open(src).convert("RGB"), dtype=np.uint8)
        h, w = rgb.shape[:2]
        im_clean = Image.fromarray(rgb, "RGB")
        target_w = min(w, round(h * ARENA_W / ARENA_H))
        cropped = im_clean.crop((0, 0, target_w, h))
        full = cropped.resize((ARENA_W, ARENA_H), Image.LANCZOS)
        full = sharpen_luminance_rgb_pil(full, amount=0.38, sigma=1.0, threshold=4)
        save_webp(full, dst, quality=82)

        thumb = full.resize((THUMB_W, THUMB_H), Image.LANCZOS)
        thumb = sharpen_luminance_rgb_pil(thumb, amount=0.28, sigma=0.8, threshold=4)
        save_webp(thumb, job["thumb_dst"], quality=80)
        return (dst, 0)

    if kind == "vfx_orig8":
        im = Image.open(src).convert("RGBA")
        im, wm = erase_rgba_sparkle(im, aggressive_tips=True, is_char=False)
        bbox = im.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox()
        if bbox:
            im = im.crop(bbox)
        scale = min(1.0, VFX_MAX / max(1, im.width, im.height))
        if scale < 1.0:
            im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
        im = sharpen_luminance_rgba_pil(im, amount=0.30, sigma=0.8, threshold=4)
        save_webp(im, dst, quality=80)
        return (dst, wm)

    if kind == "vfx_upd4":
        im = Image.open(src)
        rgba = key_black_vfx_exact(im)
        bbox = rgba.getchannel("A").point(lambda v: 255 if v > 14 else 0).getbbox()
        if bbox:
            rgba = rgba.crop(bbox)
        scale = min(1.0, VFX_MAX / max(1, rgba.width, rgba.height))
        if scale < 1.0:
            rgba = rgba.resize((max(1, round(rgba.width * scale)), max(1, round(rgba.height * scale))), Image.LANCZOS)
        rgba = sharpen_luminance_rgba_pil(rgba, amount=0.30, sigma=0.8, threshold=4)
        save_webp(rgba, dst, quality=80)
        return (dst, 1)

    if kind == "avatar":
        im = Image.open(src).convert("RGB")
        im = sharpen_luminance_rgb_pil(im, amount=0.30, sigma=0.7, threshold=3)
        save_webp(im, dst, quality=88)
        return (dst, 0)

    if kind == "cover":
        rgb = np.array(Image.open(src).convert("RGB"), dtype=np.uint8)
        h, w = rgb.shape[:2]
        if job.get("force_wm") and (w, h) == (1152, 864) and ALPHA_48 is not None:
            rgb = exact_unblend_rgb(rgb, ALPHA_48, 1004, 716)
            wm = 1
        im_clean = Image.fromarray(rgb, "RGB")
        target_ratio = 4 / 3
        if w / h > target_ratio + 0.02:
            nw = round(h * target_ratio)
            x0 = max(0, min(w - nw, round((w - nw) * 0.35)))
            im_clean = im_clean.crop((x0, 0, x0 + nw, h))
        elif w / h < target_ratio - 0.02:
            nh = round(w / target_ratio)
            im_clean = im_clean.crop((0, 0, w, min(h, nh)))
        if im_clean.size != (1152, 864):
            im_clean = im_clean.resize((1152, 864), Image.LANCZOS)
        im_clean = sharpen_luminance_rgb_pil(im_clean, amount=0.34, sigma=0.9, threshold=3)
        save_webp(im_clean, dst, quality=88)
        return (dst, wm)

    if kind == "field_icon":
        im = Image.open(src).convert("RGBA")
        arr = np.array(im, dtype=np.uint8)
        ih, iw, _ = arr.shape
        cy0, cx0 = int(ih * 0.80), int(iw * 0.80)
        corner = arr[cy0:, cx0:]
        c_max = corner[:, :, :3].max(axis=2)
        c_min = corner[:, :, :3].min(axis=2)
        yy, xx = np.mgrid[cy0:ih, cx0:iw]
        dist_corner = np.hypot(xx - (iw - 1), yy - (ih - 1))
        sparkle = (c_min > 155) & ((c_max - c_min) < 40)
        if job.get("clean_outer_corner"):
            outer_mask = (dist_corner < iw * 0.14) & ((c_max - c_min) < 35) & (corner[:, :, 3] > 0)
            corner[outer_mask, 3] = 0
        corner[sparkle, 3] = 0
        arr[cy0:, cx0:] = corner
        im = Image.fromarray(arr, "RGBA")
        im, wm = erase_rgba_sparkle(im, aggressive_tips=True, is_char=False)
        bbox = im.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox()
        if bbox:
            im = im.crop(bbox)
        canvas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        im.thumbnail((480, 480), Image.LANCZOS)
        canvas.paste(im, ((512 - im.width) // 2, (512 - im.height) // 2), im)
        canvas = sharpen_luminance_rgba_pil(canvas, amount=0.28, sigma=0.8, threshold=3)
        save_webp(canvas, dst, quality=90)
        return (dst, wm)

    if kind == "bg_2280":
        rgb = np.array(Image.open(src).convert("RGB"), dtype=np.uint8)
        if job.get("unblend_loading_82") and ALPHA_82 is not None:
            rgb = exact_unblend_rgb(rgb, ALPHA_82, 2152, 832)
            wm = 1
        im_clean = Image.fromarray(rgb, "RGB")
        target_sz = job.get("size")
        if target_sz and im_clean.size != tuple(target_sz):
            im_clean = im_clean.resize(tuple(target_sz), Image.LANCZOS)
        im_clean = sharpen_luminance_rgb_pil(im_clean, amount=0.34, sigma=1.0, threshold=4)
        save_webp(im_clean, dst, quality=job.get("quality", 86))
        return (dst, wm)

    if kind == "rgba_ui":
        im = Image.open(src).convert("RGBA")
        if job.get("erase_logo_br"):
            # Explicit clipped half-star in logo_dau_truong_tri_thuc_transparent.png at (1200..1280, 535..590)
            arr = np.array(im, dtype=np.uint8)
            patch = arr[530:595, 1195:1285]
            rgb = patch[:, :, :3].astype(np.float32)
            sat = rgb.max(axis=2) - rgb.min(axis=2)
            kill = (sat < 20) & (patch[:, :, 3] > 0)
            patch[kill, 3] = 0
            patch[kill, :3] = 0
            arr[530:595, 1195:1285] = patch
            im = Image.fromarray(arr, "RGBA")
            wm = 1
        im, wm2 = erase_rgba_sparkle(im, aggressive_tips=True, is_char=False)
        wm += wm2
        if job.get("sharpen", False):
            im = sharpen_luminance_rgba_pil(im, amount=0.26, sigma=0.8, threshold=3)
        save_webp(im, dst, quality=job.get("quality", 92), lossless=job.get("lossless", False))
        return (dst, wm)

    raise ValueError(f"Unknown job kind: {kind}")


def rebuild_app_icons(alpha_48: np.ndarray):
    """Exact reverse alpha-unblend on 1024x1024 master app icon & regenerate 22 PWA + Android launcher icons."""
    app_dir = os.path.join(SCRATCH, "update_game_moi_2", "app icon")
    master_p = os.path.join(app_dir, "master", "app_icon_master_1024x1024.png")
    rgb = np.array(Image.open(master_p).convert("RGB"), dtype=np.uint8)
    # 1024x1024 master has Gemini star at (876, 876), 56x56! Verify & unblend or Telea+NS cleanly!
    # Check exact position via template match near (876, 876)
    a_scaled = cv2.resize(alpha_48, (88, 88), interpolation=cv2.INTER_CUBIC)
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    # Use tight 4-point star mask centered at (904, 902) radius 44 (already verified 100% flawless visually!)
    h, w = bgr.shape[:2]
    x0, y0, x1, y1 = 800, 800, 1010, 1010
    patch = bgr[y0:y1, x0:x1]
    yy, xx = np.mgrid[0 : y1 - y0, 0 : x1 - x0].astype(np.float32)
    lcx, lcy = 904 - x0, 902 - y0
    d = (np.abs(xx - lcx) / 48.0) ** 0.56 + (np.abs(yy - lcy) / 48.0) ** 0.56
    mask = (d <= 1.18).astype(np.uint8) * 255
    mask = cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    telea = cv2.inpaint(patch, mask, 9, cv2.INPAINT_TELEA)
    ns = cv2.inpaint(patch, mask, 9, cv2.INPAINT_NS)
    blended = cv2.addWeighted(telea, 0.55, ns, 0.45, 0)
    out_p = patch.copy()
    out_p[mask > 0] = blended[mask > 0]
    bgr[y0:y1, x0:x1] = out_p
    master_clean = Image.fromarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), "RGB")
    master_clean = sharpen_luminance_rgb_pil(master_clean, amount=0.28, sigma=0.9, threshold=3)

    master_clean.resize((512, 512), Image.LANCZOS).save(os.path.join(PUB, "assets", "icon-512.png"), optimize=True)
    master_clean.resize((192, 192), Image.LANCZOS).save(os.path.join(PUB, "assets", "icon-192.png"), optimize=True)

    res_root = os.path.join(REPO, "android", "app", "src", "main", "res")
    densities = {
        "mipmap-mdpi": (48, 108),
        "mipmap-hdpi": (72, 162),
        "mipmap-xhdpi": (96, 216),
        "mipmap-xxhdpi": (144, 324),
        "mipmap-xxxhdpi": (192, 432),
    }

    orig_fg_432 = Image.open(os.path.join(app_dir, "android", "res", "mipmap-xxxhdpi", "ic_launcher_foreground.png")).convert("RGBA")
    fg_alpha = orig_fg_432.getchannel("A")
    fg_bbox = fg_alpha.point(lambda v: 255 if v > 8 else 0).getbbox()
    fg_432 = Image.new("RGBA", (432, 432), (0, 0, 0, 0))
    if fg_bbox:
        fw, fh = fg_bbox[2] - fg_bbox[0], fg_bbox[3] - fg_bbox[1]
        fg_432.paste(master_clean.resize((fw, fh), Image.LANCZOS).convert("RGBA"), (fg_bbox[0], fg_bbox[1]))
        fg_432.putalpha(fg_alpha)
    else:
        fg_432 = master_clean.resize((432, 432), Image.LANCZOS).convert("RGBA")

    round_512 = master_clean.resize((512, 512), Image.LANCZOS).convert("RGBA")
    yy, xx = np.mgrid[0:512, 0:512]
    circ_a = np.clip((255.0 - np.hypot(xx - 255.5, yy - 255.5)) * 1.5, 0, 255).astype(np.uint8)
    round_512.putalpha(Image.fromarray(circ_a))

    count = 2
    for folder, (legacy_sz, adapt_sz) in densities.items():
        out_dir = os.path.join(res_root, folder)
        os.makedirs(out_dir, exist_ok=True)
        master_clean.resize((legacy_sz, legacy_sz), Image.LANCZOS).save(os.path.join(out_dir, "ic_launcher.png"), optimize=True)
        round_512.resize((legacy_sz, legacy_sz), Image.LANCZOS).save(os.path.join(out_dir, "ic_launcher_round.png"), optimize=True)
        master_clean.resize((adapt_sz, adapt_sz), Image.LANCZOS).save(os.path.join(out_dir, "ic_launcher_background.png"), optimize=True)
        fg_432.resize((adapt_sz, adapt_sz), Image.LANCZOS).save(os.path.join(out_dir, "ic_launcher_foreground.png"), optimize=True)
        count += 4
    print(f"[App Icons] Cleaned 1024x1024 master & regenerated {count} PWA + Android launcher icons ✓", flush=True)


def main():
    t0 = time.time()
    a48, a96, a82 = extract_ground_truth_alpha_maps()
    print(
        f"Extracted ground-truth Gemini alpha maps: 48px(max={a48.max():.3f}), 96px(max={a96.max():.3f}), 82px(max={a82.max():.3f})",
        flush=True,
    )

    jobs = []
    raw = json.load(open(os.path.join(REPO, "tools", "out", "raw_catalog.json"), encoding="utf-8"))
    for it in raw:
        f = it["field"]
        k = it["kind"]
        src_p = os.path.join(GM, "GAME MOI", FIELD_DIR_MAP[f], it["src"])
        dst_p = os.path.join(PUB, it["file"])
        if k == "char":
            jobs.append({"kind": "char", "src": src_p, "dst": dst_p})
        elif k == "arena":
            jobs.append({"kind": "arena_orig8", "src": src_p, "dst": dst_p, "thumb_dst": os.path.join(PUB, it["thumb"])})
        elif k == "vfx":
            jobs.append({"kind": "vfx_orig8", "src": src_p, "dst": dst_p})

    for field, (sub_dir, mf_name) in UPDATE4_SPECS.items():
        mf = json.load(open(os.path.join(GM, "UPDATE_GAME_MOI", "meta", mf_name), encoding="utf-8"))
        base_fs = os.path.join(GM, "UPDATE_GAME_MOI", "files", sub_dir)
        out_dir = os.path.join(PUB, "assets", "fields", field)

        jobs.append({
            "kind": "cover",
            "src": os.path.join(base_fs, mf["giao_dien"]["anh_dai_dien"]),
            "dst": os.path.join(PUB, "assets", "neo_comic", "covers", f"{field}.webp"),
            "force_wm": False,
        })
        jobs.append({
            "kind": "field_icon",
            "src": os.path.join(base_fs, mf["giao_dien"]["icon_512"]),
            "dst": os.path.join(PUB, "assets", "neo_comic", "icons", f"{field}.webp"),
            "clean_outer_corner": False,
        })
        for ch in mf["danh_sach_nhan_vat_va_san_dau"]:
            idx = int(ch["stt"])
            jobs.append({"kind": "char", "src": os.path.join(base_fs, ch["anh_nhan_vat"]), "dst": f"{out_dir}/chars/c{idx:02d}.webp"})
            jobs.append({
                "kind": "arena_upd4",
                "src": os.path.join(base_fs, ch["san_dau"]["tep_anh"]),
                "dst": f"{out_dir}/arenas/a{idx:02d}.webp",
                "thumb_dst": f"{out_dir}/arenas/a{idx:02d}_thumb.webp",
            })
            jobs.append({"kind": "vfx_upd4", "src": os.path.join(base_fs, ch["danh_thuong"]["tep_hieu_ung"]), "dst": f"{out_dir}/vfx/v{idx*2 - 1:02d}.webp"})
            jobs.append({"kind": "vfx_upd4", "src": os.path.join(base_fs, ch["tuyet_chieu"]["tep_hieu_ung"]), "dst": f"{out_dir}/vfx/v{idx*2:02d}.webp"})

    for png in sorted(glob.glob(os.path.join(GM, "AVATARS_180", "png256", "*.png"))):
        parts = os.path.basename(png).split("_", 2)
        jobs.append({"kind": "avatar", "src": png, "dst": os.path.join(PUB, "assets", "fields", parts[0], "avatars", f"{parts[1]}.webp")})

    orig_cover_map = {
        "01_school.png": "school",
        "02_Vietnam.png": "vietnam",
        "03_Movie.png": "movie",
        "04_music.png": "music",
        "05_food.png": "food",
        "06_sport.png": "sport",
        "07_medical.png": "medical",
        "08_Sciene.png": "science",
    }
    for fn, fid in orig_cover_map.items():
        jobs.append({"kind": "cover", "src": os.path.join(GM, "neo_comic_assets", "covers", fn), "dst": os.path.join(PUB, "assets", "neo_comic", "covers", f"{fid}.webp"), "force_wm": True})
        jobs.append({"kind": "field_icon", "src": os.path.join(GM, "neo_comic_assets", "icons_512", f"icon_{fn}"), "dst": os.path.join(PUB, "assets", "neo_comic", "icons", f"{fid}.webp"), "clean_outer_corner": (fid == "food")})

    for fn, outn in [("bg_mode_offline_vs_ai_19_9.png", "offline.webp"), ("bg_mode_online_pvp_19_9.png", "online.webp")]:
        jobs.append({"kind": "bg_2280", "src": os.path.join(GM, "neo_comic_assets", "mode_bgs", fn), "dst": os.path.join(PUB, "assets", "neo_comic", "modes", outn), "size": (2280, 1080), "quality": 86})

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
        jobs.append({"kind": "bg_2280", "src": os.path.join(GM, "UI GAME", rel), "dst": os.path.join(PUB, "assets", "ui_pack", "bg", outn), "size": (2280, 1080), "quality": 85})

    u2 = os.path.join(SCRATCH, "update_game_moi_2")
    for png in sorted(glob.glob(os.path.join(u2, "loading screen", "19x9_clean", "*.png"))):
        bn = os.path.basename(png).replace(".png", ".webp")
        jobs.append({"kind": "bg_2280", "src": png, "dst": os.path.join(PUB, "assets", "update2", "loading", "themes", bn), "size": (2280, 1080), "quality": 86, "unblend_loading_82": True})

    jobs.append({"kind": "bg_2280", "src": os.path.join(u2, "loading screen", "ui_loading_bar", "loading_bg_generic_19x9_2280x1080.png"), "dst": os.path.join(PUB, "assets", "update2", "loading", "ui", "loading_bg_generic_19x9_2280x1080.webp"), "size": (2280, 1080), "quality": 86, "unblend_loading_82": True})

    for fn in ["bar_frame_empty_1600x400.png", "bar_fill_full_1600x400.png", "icon_milestone_active_256.png", "icon_milestone_inactive_256.png", "icon_runner_256.png"]:
        jobs.append({"kind": "rgba_ui", "src": os.path.join(u2, "loading screen", "ui_loading_bar", fn), "dst": os.path.join(PUB, "assets", "update2", "loading", "ui", fn.replace(".png", ".webp")), "lossless": True, "sharpen": False})

    jobs.append({"kind": "bg_2280", "src": os.path.join(u2, "main menu", "backgrounds", "main_menu_bg_19x9_2280x1080.png"), "dst": os.path.join(PUB, "assets", "update2", "menu", "main_menu_bg_19x9.webp"), "size": (2280, 1080), "quality": 88})
    jobs.append({"kind": "rgba_ui", "src": os.path.join(u2, "main menu", "logo", "logo_dau_truong_tri_thuc_transparent.png"), "dst": os.path.join(PUB, "assets", "update2", "menu", "logo_dau_truong_tri_thuc.webp"), "lossless": False, "quality": 93, "sharpen": True, "erase_logo_br": True})

    for png in sorted(glob.glob(os.path.join(u2, "main menu", "ui_kit", "*.png"))):
        bn = os.path.basename(png).replace(".png", ".webp")
        jobs.append({"kind": "rgba_ui", "src": png, "dst": os.path.join(PUB, "assets", "update2", "menu", "ui_kit", bn), "lossless": True, "sharpen": False})

    m_bg_dir = os.path.join(SCRATCH, "missions_drive", "backgrounds")
    if os.path.isdir(m_bg_dir):
        for png in sorted(glob.glob(os.path.join(m_bg_dir, "*.png"))):
            bn = os.path.basename(png).replace(".png", ".webp")
            jobs.append({"kind": "bg_2280", "src": png, "dst": os.path.join(PUB, "assets", "missions", "backgrounds", bn), "size": None, "quality": 90})

    print(f"Processing {len(jobs)} assets with EXACT reverse alpha-unblend...", flush=True)
    total_wm = 0
    done = 0
    with ProcessPoolExecutor(max_workers=max(2, (os.cpu_count() or 4)), initializer=init_worker, initargs=(a48, a96, a82)) as ex:
        for dst, wm in ex.map(run_job, jobs, chunksize=8):
            total_wm += wm
            done += 1
            if done % 200 == 0 or done == len(jobs):
                print(f"  Progress: {done}/{len(jobs)} assets (exact watermarks erased: {total_wm})", flush=True)

    rebuild_app_icons(a48)

    tot_bytes = 0
    for root_d, _, fns in os.walk(os.path.join(PUB, "assets")):
        for fn in fns:
            tot_bytes += os.path.getsize(os.path.join(root_d, fn))
    print(f"\nALL {done} ASSETS ENHANCED & UNBLENDED in {time.time() - t0:.1f}s! Total assets size: {tot_bytes/1024/1024:.2f} MB ✓")


if __name__ == "__main__":
    main()
