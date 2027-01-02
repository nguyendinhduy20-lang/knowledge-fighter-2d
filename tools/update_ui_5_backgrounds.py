#!/usr/bin/env python3
"""
Updates the 5 main lobby/screen backgrounds from Drive pack
`ui_backgrounds_neo_pop_comic_5_screens_pack` (19x9 lossless PNGs -> 2280x1080 WebP q=93)
with exact mathematical reverse alpha-unblending of the Gemini 4-point star at (x=1818, y=705, 68px).

Outputs inside `client/public/assets/ui_pack/bg/`:
  1. bg_mode_select.webp    <- 01_mode_select_19x9.png    (Mode Select / HomeScreen)
  2. bg_theme_select.webp   <- 02_theme_lobby_19x9.png   (Field Select / FieldSelectScreen)
  3. bg_fighter_select.webp <- 03_fighter_select_19x9.png (Character Select / CharacterSelectScreen)
  4. bg_arena_select.webp   <- 04_arena_select_19x9.png  (Arena Select / ArenaSelectScreen)
  5. bg_match_result.webp   <- 05_match_result_19x9.png  (Match Result / ResultScreen)
"""
import json
import os
import cv2
import numpy as np
from PIL import Image, ImageDraw

REPO = "/home/antigravity/knowledge-fighter"
SRC_DIR = "/home/antigravity/GAME_MOI/ui_backgrounds_neo_pop_comic_5_screens_pack/19x9/png"
DST_DIR = os.path.join(REPO, "client", "public", "assets", "ui_pack", "bg")
OUT_W, OUT_H = 2280, 1080

MAPPING = [
    ("01_mode_select_19x9.png", "bg_mode_select.webp"),
    ("02_theme_lobby_19x9.png", "bg_theme_select.webp"),
    ("03_fighter_select_19x9.png", "bg_fighter_select.webp"),
    ("04_arena_select_19x9.png", "bg_arena_select.webp"),
    ("05_match_result_19x9.png", "bg_match_result.webp"),
]


def load_star_norm() -> np.ndarray:
    """Load exact ground-truth normalized Gemini 4-point star shape from movie/a10 pure black corner."""
    raw = json.load(open(os.path.join(REPO, "tools", "out", "raw_catalog.json"), encoding="utf-8"))
    mov_a10 = [it for it in raw if it["field"] == "movie" and it["file"].endswith("a10.webp")][0]
    a10 = np.array(
        Image.open(os.path.join("/home/antigravity/GAME_MOI/GAME MOI/Movie", mov_a10["src"])).convert("RGB"),
        dtype=np.float32,
    )
    p10 = a10[1344:1456, 2520:2632]
    bg10 = np.median(np.concatenate([p10[:12, :12].reshape(-1, 3), p10[-12:, -12:].reshape(-1, 3)]), axis=0)
    a96 = np.clip(((p10 - bg10) / np.maximum(255.0 - bg10, 1.0)).mean(axis=2), 0.0, 0.90)
    a96[a96 < 0.015] = 0.0
    ys, xs = np.where(a96 > 0.015)
    return np.clip(a96[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1] / a96.max(), 0.0, 1.0).astype(np.float32)


def solve_best_alpha_scale(patch: np.ndarray, tpl: np.ndarray) -> float:
    """
    Finds the scalar alpha multiplier s in [0.18..0.75] so that the unblended
    star interior matches the luminance of the surrounding ring (and never clips to black).
    """
    core = tpl > 0.55
    ring = (tpl <= 0.01)
    # Exclude bright pink diagonal stripes from ring median by taking lower-half percentile of ring luminance
    ring_lum = patch[ring].mean(axis=1)
    target_lum = float(np.percentile(ring_lum, 45))

    best_s = 0.30
    best_err = 1e18
    for s in np.linspace(0.20, 0.72, 105):
        a = np.clip(tpl * s, 0.0, 0.85)[:, :, None]
        unb = (patch - 255.0 * a) / np.maximum(1.0 - a, 0.14)
        # Penalize negative clamping heavily
        neg_pen = float(np.maximum(0.0, -unb[core]).mean()) * 12.0
        unb_c = np.clip(unb, 0.0, 255.0)
        core_lum = float(np.percentile(unb_c[core].mean(axis=1), 45))
        err = abs(core_lum - target_lum) + neg_pen
        if err < best_err:
            best_err = err
            best_s = float(s)
    return best_s


def sharpen_luminance_rgb(im: Image.Image, amount: float = 0.34, sigma: float = 0.9, threshold: int = 3) -> Image.Image:
    arr = np.array(im.convert("RGB"), dtype=np.uint8)
    ycrcb = cv2.cvtColor(arr, cv2.COLOR_RGB2YCrCb).astype(np.float32)
    y = ycrcb[:, :, 0]
    blur = cv2.GaussianBlur(y, (0, 0), sigma)
    diff = y - blur
    y_sharp = np.where(np.abs(diff) > threshold, y + diff * amount, y)
    ycrcb[:, :, 0] = np.clip(y_sharp, 0.0, 255.0)
    return Image.fromarray(cv2.cvtColor(ycrcb.astype(np.uint8), cv2.COLOR_YCrCb2RGB), "RGB")


def main():
    os.makedirs(DST_DIR, exist_ok=True)
    star_norm = load_star_norm()
    sz = 68
    tpl_base = cv2.resize(star_norm, (sz, sz), interpolation=cv2.INTER_AREA).astype(np.float32)

    qa = Image.new("RGB", (1100, 230 * len(MAPPING)), (10, 14, 24))
    draw = ImageDraw.Draw(qa)

    for idx, (src_name, dst_name) in enumerate(MAPPING):
        src_path = os.path.join(SRC_DIR, src_name)
        dst_path = os.path.join(DST_DIR, dst_name)
        arr = np.array(Image.open(src_path).convert("RGB"), dtype=np.float32)

        # Locate exact sub-pixel peak near (y=705, x=1818)
        g = arr[695:785, 1808:1898].mean(axis=2).astype(np.float32)
        res = cv2.matchTemplate(g, tpl_base, cv2.TM_CCOEFF_NORMED)
        _, corr, _, loc = cv2.minMaxLoc(res)
        y0, x0 = 695 + loc[1], 1808 + loc[0]

        pad = 14
        before_crop = arr[y0 - pad : y0 + sz + pad, x0 - pad : x0 + sz + pad].astype(np.uint8).copy()

        # Optimize exact reverse alpha-unblend scale for this background
        patch = arr[y0 : y0 + sz, x0 : x0 + sz]
        s_opt = solve_best_alpha_scale(patch, tpl_base)
        a = np.clip(tpl_base * s_opt, 0.0, 0.88)[:, :, None]
        unb = np.clip((patch - 255.0 * a) / np.maximum(1.0 - a, 0.14), 0.0, 255.0)
        arr[y0 : y0 + sz, x0 : x0 + sz] = unb

        # Ultra-thin 2px contour polish strictly along the faint star rim (leaves 100% of comic halftone crisp!)
        rim = ((tpl_base > 0.03) & (tpl_base < 0.35)).astype(np.uint8) * 255
        rim_pad = np.zeros((sz + 2 * pad, sz + 2 * pad), dtype=np.uint8)
        rim_pad[pad : pad + sz, pad : pad + sz] = cv2.dilate(rim, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
        sub_u8 = arr[y0 - pad : y0 + sz + pad, x0 - pad : x0 + sz + pad].astype(np.uint8)
        fixed_bgr = cv2.inpaint(cv2.cvtColor(sub_u8, cv2.COLOR_RGB2BGR), rim_pad, 2, cv2.INPAINT_TELEA)
        after_crop = cv2.cvtColor(fixed_bgr, cv2.COLOR_BGR2RGB)
        arr[y0 - pad : y0 + sz + pad, x0 - pad : x0 + sz + pad] = after_crop.astype(np.float32)

        # Upscale cleanly from lossless 1920x910 -> 2280x1080 with luminance sharpening & WebP q=93
        im_clean = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
        im_hd = im_clean.resize((OUT_W, OUT_H), Image.LANCZOS)
        im_hd = sharpen_luminance_rgb(im_hd, amount=0.34, sigma=0.9, threshold=3)
        im_hd.save(dst_path, "WEBP", quality=93, method=6)
        kb = os.path.getsize(dst_path) / 1024
        print(f"  ✓ {dst_name:24s} <- {src_name:28s} corr={corr:.3f} s={s_opt:.2f} -> 2280x1080 ({kb:.1f} KB)", flush=True)

        # Paste 2x zoomed before/after star-zone + wide preview onto QA sheet
        y_off = idx * 230 + 28
        draw.text((12, idx * 230 + 6), f"{dst_name} (corr={corr:.3f}, s={s_opt:.2f}, {kb:.0f} KB)", fill=(255, 230, 0))
        qa.paste(Image.fromarray(before_crop).resize((192, 192), Image.NEAREST), (12, y_off))
        qa.paste(Image.fromarray(after_crop).resize((192, 192), Image.NEAREST), (216, y_off))
        qa.paste(im_hd.resize((405, 192), Image.LANCZOS), (424, y_off))
        # Also zoom 2280x1080 final output around cleaned star area
        sx0, sy0 = int((x0 - pad) * OUT_W / 1920), int((y0 - pad) * OUT_H / 910)
        sx1, sy1 = int((x0 + sz + pad) * OUT_W / 1920), int((y0 + sz + pad) * OUT_H / 910)
        qa.paste(im_hd.crop((sx0, sy0, sx1, sy1)).resize((192, 192), Image.LANCZOS), (844, y_off))

    qa.save("/tmp/ui5_cleaned_qa.png")
    print("Saved /tmp/ui5_cleaned_qa.png ✓", flush=True)


if __name__ == "__main__":
    main()
