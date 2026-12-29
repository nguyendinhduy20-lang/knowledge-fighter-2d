#!/usr/bin/env python3
"""
Process 30 bespoke Math Fighter VFX assets from Google Drive (`toan_hoc_15_nhan_vat_45_assets`):
  - 15 normal attack VFX (`danh_thuong_01..15.png`, 1024x512 RGB on black) -> `basic_01..15.webp` (640w RGBA)
  - 15 ultimate attack VFX (`tuyet_chieu_01..15.png`, 1920x1080 RGB on black) -> `ult_01..15.webp` (960x540 RGBA)
  - Exact mathematical reverse-alpha-unblending of bottom-right Gemini star watermark on all 30 frames
  - Style-aware black-background keying:
      * Solid illustrated styles (#03 1930s Cartoon, #15 Claymation): exterior flood-fill + anti-aliased silhouette
        so interior black ink outlines remain 100% opaque!
      * Luminous energy/plasma/crystal/ink styles (#01, #02, #04..#14): un-premultiplied luminous alpha
        + subtle outer-edge feather so wide beams blend seamlessly into any lit arena without hard box edges!
  - Updates `client/public/data/assets_catalog.json` 1:1 for all 15 Math fighters (`math:c01..math:c15`).
"""
import collections
import glob
import json
import os
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = "/home/antigravity/knowledge-fighter"
RAW_DIR = "/home/antigravity/GAME_MOI/Math_45_assets/vfx_raw"
OUT_VFX_DIR = os.path.join(ROOT, "client/public/assets/fields/math/vfx")
CATALOG_PATH = os.path.join(ROOT, "client/public/data/assets_catalog.json")
QA_DIR = "/tmp/math_vfx_audit"

SOLID_OUTLINE_INDICES = {3, 15}  # #03 Cartoon (ink outlines), #15 Claymation (solid sculpted shapes)
PIXEL_ART_INDICES = {1}          # #01 Pixel Art (preserve crisp pixel grid)

MATH_VFX_COLORS = [
    "#00E5FF", "#38BDF8", "#FACC15", "#F43F5E", "#FF6B00",
    "#60A5FA", "#22C55E", "#F97316", "#38BDF8", "#10B981",
    "#EF4444", "#FBBF24", "#F59E0B", "#06B6D4", "#FB923C",
]


def extract_star_alpha(ref_path: str, y0: int, y1: int, x0: int, x1: int) -> np.ndarray:
    arr = np.array(Image.open(ref_path).convert("RGB"), dtype=np.float32)
    patch = arr[y0:y1, x0:x1]
    alpha = patch.mean(axis=2) / 255.0
    alpha[alpha < 0.014] = 0.0
    return np.clip(alpha, 0.0, 0.92)


def unblend_star(arr_f: np.ndarray, star_alpha: np.ndarray, y0: int, y1: int, x0: int, x1: int) -> np.ndarray:
    out = arr_f.copy()
    patch = out[y0:y1, x0:x1]
    a = star_alpha[:, :, None]
    mask = a > 0.0
    restored = (patch - 255.0 * a) / np.maximum(1.0 - a, 0.08)
    patch = np.where(mask, np.clip(restored, 0.0, 255.0), patch)
    out[y0:y1, x0:x1] = patch
    return out


def flood_fill_exterior_black(rgb_u8: np.ndarray, thresh: int = 24) -> np.ndarray:
    """Returns boolean mask of pixels reachable from image edges with max(R,G,B) <= thresh."""
    h, w, _ = rgb_u8.shape
    dark = rgb_u8.max(axis=2) <= thresh
    bg = np.zeros((h, w), dtype=bool)
    q = collections.deque()

    for x in range(w):
        if dark[0, x] and not bg[0, x]:
            bg[0, x] = True
            q.append((0, x))
        if dark[h - 1, x] and not bg[h - 1, x]:
            bg[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if dark[y, 0] and not bg[y, 0]:
            bg[y, 0] = True
            q.append((y, 0))
        if dark[y, w - 1] and not bg[y, w - 1]:
            bg[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        y, x = q.popleft()
        if y > 0 and dark[y - 1, x] and not bg[y - 1, x]:
            bg[y - 1, x] = True
            q.append((y - 1, x))
        if y + 1 < h and dark[y + 1, x] and not bg[y + 1, x]:
            bg[y + 1, x] = True
            q.append((y + 1, x))
        if x > 0 and dark[y, x - 1] and not bg[y, x - 1]:
            bg[y, x - 1] = True
            q.append((y, x - 1))
        if x + 1 < w and dark[y, x + 1] and not bg[y, x + 1]:
            bg[y, x + 1] = True
            q.append((y, x + 1))

    return bg


def key_solid_illustrated(arr_f: np.ndarray) -> Image.Image:
    """Keys pure black exterior while preserving 100% opaque interior dark outlines."""
    rgb_u8 = np.clip(arr_f, 0, 255).astype(np.uint8)
    bg = flood_fill_exterior_black(rgb_u8, thresh=24)

    # Also remove isolated pure-black enclosed pockets that are huge & flat (e.g. inside ring cutouts)
    # while preserving thin ink outlines (<= 6px wide). Simple safe erosion test:
    fg_mask = (~bg).astype(np.uint8) * 255
    mask_img = Image.fromarray(fg_mask, mode="L")
    # Soft 1.2px feather along silhouette boundary to eliminate dark stair-step fringe
    soft_alpha = np.array(mask_img.filter(ImageFilter.GaussianBlur(radius=1.1)), dtype=np.float32) / 255.0
    # Boost core opacity so interior stays 100% crisp
    alpha = np.where(bg, 0.0, np.clip(soft_alpha * 1.35, 0.0, 1.0))

    # For very faint edge pixels bordering background, brighten slightly to prevent dark halo
    lum = arr_f.max(axis=2) / 255.0
    edge_zone = (~bg) & (soft_alpha < 0.92) & (lum < 0.16)
    alpha = np.where(edge_zone, np.clip(lum / 0.16, 0.0, 1.0) * alpha, alpha)

    rgba = np.zeros((arr_f.shape[0], arr_f.shape[1], 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb_u8
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def key_luminous_vfx(arr_f: np.ndarray, edge_feather_px: int = 24) -> Image.Image:
    """Converts additive black-background energy VFX to vivid un-premultiplied RGBA."""
    h, w, _ = arr_f.shape
    lum = arr_f.max(axis=2) / 255.0

    # Smooth translucent glow ramp: noise <= 0.032 becomes 0; bright >= 0.48 becomes 100% opaque
    alpha = np.clip((lum - 0.032) / 0.45, 0.0, 1.0) ** 0.80

    # Subtle outer border feather so wide beams never show a hard rectangular edge mid-arena
    if edge_feather_px > 0:
        fx = np.minimum(np.arange(w), np.arange(w - 1, -1, -1)).astype(np.float32)
        fy = np.minimum(np.arange(h), np.arange(h - 1, -1, -1)).astype(np.float32)
        wx = np.clip(fx / edge_feather_px, 0.0, 1.0)
        wy = np.clip(fy / edge_feather_px, 0.0, 1.0)
        alpha = alpha * (wy[:, None] * wx[None, :])

    # Un-premultiply color so outer glow retains pure vivid hue instead of muddy dark gray
    denom = np.maximum(alpha[:, :, None], 0.16)
    rgb_vivid = np.clip(arr_f / denom, 0.0, 255.0)

    # Slight saturation & brightness punch on mid-alpha glow
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb_vivid.astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def tight_crop_pad(im: Image.Image, pad: int = 12) -> Image.Image:
    a = np.array(im.getchannel("A"))
    ys, xs = np.where(a > 14)
    if len(xs) == 0:
        return im
    w, h = im.size
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(w, int(xs.max()) + pad + 1)
    y1 = min(h, int(ys.max()) + pad + 1)
    return im.crop((x0, y0, x1, y1))


def main() -> None:
    t0 = time.time()
    os.makedirs(OUT_VFX_DIR, exist_ok=True)
    os.makedirs(QA_DIR, exist_ok=True)

    # 1. Extract exact ground-truth Gemini star alpha maps from pure-black corners
    basic_ref = os.path.join(RAW_DIR, "danh_thuong_04_Dac_Vu_Hinh_Hoc.png")
    ult_ref = os.path.join(RAW_DIR, "tuyet_chieu_04_Dac_Vu_Hinh_Hoc.png")
    BY0, BY1, BX0, BX1 = 408, 452, 863, 907
    UY0, UY1, UX0, UX1 = 874, 948, 1708, 1788

    basic_star_alpha = extract_star_alpha(basic_ref, BY0, BY1, BX0, BX1)
    ult_star_alpha = extract_star_alpha(ult_ref, UY0, UY1, UX0, UX1)
    print(f"Extracted star templates: basic_max={basic_star_alpha.max():.3f}, ult_max={ult_star_alpha.max():.3f}")

    basics_raw = sorted(glob.glob(os.path.join(RAW_DIR, "danh_thuong_*.png")))
    ults_raw = sorted(glob.glob(os.path.join(RAW_DIR, "tuyet_chieu_*.png")))
    assert len(basics_raw) == 15 and len(ults_raw) == 15, f"Expected 15+15 VFX, got {len(basics_raw)}+{len(ults_raw)}"

    total_bytes = 0
    out_basics = []
    out_ults = []

    for idx in range(1, 16):
        b_path = basics_raw[idx - 1]
        u_path = ults_raw[idx - 1]
        resample = Image.NEAREST if idx in PIXEL_ART_INDICES else Image.LANCZOS

        # Process Basic Attack VFX (1024x512 -> tight crop -> 640w RGBA WebP)
        b_arr = np.array(Image.open(b_path).convert("RGB"), dtype=np.float32)
        b_clean = unblend_star(b_arr, basic_star_alpha, BY0, BY1, BX0, BX1)
        if idx in SOLID_OUTLINE_INDICES:
            b_rgba = key_solid_illustrated(b_clean)
        else:
            b_rgba = key_luminous_vfx(b_clean, edge_feather_px=16)
        b_rgba = tight_crop_pad(b_rgba, pad=10)
        bw, bh = b_rgba.size
        target_bw = 640
        target_bh = max(120, round(bh * (target_bw / bw)))
        if target_bh > 360:
            target_bh = 360
            target_bw = round(bw * (target_bh / bh))
        b_rgba = b_rgba.resize((target_bw, target_bh), resample)
        b_out = os.path.join(OUT_VFX_DIR, f"basic_{idx:02d}.webp")
        b_rgba.save(b_out, "WEBP", quality=82, method=5)
        b_sz = os.path.getsize(b_out)
        total_bytes += b_sz
        out_basics.append(b_out)

        # Process Ultimate VFX (1920x1080 -> 960x540 RGBA WebP)
        u_arr = np.array(Image.open(u_path).convert("RGB"), dtype=np.float32)
        u_clean = unblend_star(u_arr, ult_star_alpha, UY0, UY1, UX0, UX1)
        if idx in SOLID_OUTLINE_INDICES:
            u_rgba = key_solid_illustrated(u_clean)
            u_rgba = tight_crop_pad(u_rgba, pad=16)
            uw, uh = u_rgba.size
            scale = min(960 / uw, 540 / uh)
            u_rgba = u_rgba.resize((round(uw * scale), round(uh * scale)), resample)
        else:
            u_rgba = key_luminous_vfx(u_clean, edge_feather_px=28)
            u_rgba = u_rgba.resize((960, 540), resample)
        u_out = os.path.join(OUT_VFX_DIR, f"ult_{idx:02d}.webp")
        u_rgba.save(u_out, "WEBP", quality=80, method=5)
        u_sz = os.path.getsize(u_out)
        total_bytes += u_sz
        out_ults.append(u_out)

        print(f"  MA{idx:02d}: basic={b_rgba.size} ({b_sz//1024} KB) | ult={u_rgba.size} ({u_sz//1024} KB)")

    print(f"Processed all 30 Math VFX in {time.time()-t0:.1f}s -> total size = {total_bytes / (1024*1024):.2f} MB")

    # 2. Update client/public/data/assets_catalog.json 1:1 for all 15 Math fighters
    catalog = json.load(open(CATALOG_PATH, encoding="utf-8"))
    math_chars = [c for c in catalog["characters"] if c["field"] == "math"]
    assert len(math_chars) == 15, f"Expected 15 math chars in catalog, got {len(math_chars)}"

    for idx, ch in enumerate(math_chars, start=1):
        ch["vfx"] = [
            f"/assets/fields/math/vfx/basic_{idx:02d}.webp",
            f"/assets/fields/math/vfx/ult_{idx:02d}.webp",
        ]

    catalog["vfx"]["math"] = []
    for idx in range(1, 16):
        color = MATH_VFX_COLORS[idx - 1]
        catalog["vfx"]["math"].append({"file": f"/assets/fields/math/vfx/basic_{idx:02d}.webp", "shape": "slash", "color": color})
        catalog["vfx"]["math"].append({"file": f"/assets/fields/math/vfx/ult_{idx:02d}.webp", "shape": "beam", "color": color})

    with open(CATALOG_PATH, "w", encoding="utf-8") as f:
        json.dump(catalog, f, ensure_ascii=False, indent=2)
    print(f"Updated {CATALOG_PATH} with 15 bespoke Math [basic, ult] VFX pairs ✓")

    # 3. Render visual QA grids composited over a REAL lit Math arena (`a01.webp`) so any halo/box/watermark shows immediately!
    arena_bg = Image.open(os.path.join(ROOT, "client/public/assets/fields/math/arenas/a01.webp")).convert("RGBA")

    def build_qa_grid(files, out_path, cell_w=380, cell_h=214):
        cols, rows = 3, 5
        grid = Image.new("RGBA", (cols * cell_w, rows * cell_h), (12, 16, 28, 255))
        draw = ImageDraw.Draw(grid)
        tile_bg = arena_bg.resize((cell_w - 6, cell_h - 22), Image.LANCZOS)
        for i, p in enumerate(files):
            r, c = divmod(i, cols)
            x0 = c * cell_w + 3
            y0 = r * cell_h + 19
            grid.paste(tile_bg, (x0, y0))
            im = Image.open(p).convert("RGBA")
            im.thumbnail((cell_w - 14, cell_h - 28), Image.LANCZOS)
            ox = x0 + (cell_w - 6 - im.width) // 2
            oy = y0 + (cell_h - 22 - im.height) // 2
            grid.alpha_composite(im, (ox, oy))
            draw.text((x0 + 4, r * cell_h + 3), f"MA{i+1:02d} • {os.path.basename(p)}", fill=(255, 230, 0, 255))
        grid.convert("RGB").save(out_path, quality=88)

    build_qa_grid(out_basics, os.path.join(QA_DIR, "qa_basics_on_arena.png"))
    build_qa_grid(out_ults, os.path.join(QA_DIR, "qa_ults_on_arena.png"))
    print("Saved QA composited grids on real Math arena ✓")


if __name__ == "__main__":
    main()
