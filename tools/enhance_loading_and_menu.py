#!/usr/bin/env python3
"""
Targeted HD Restoration & Watermark Elimination ONLY for Loading Screen & Main Menu.
Does NOT modify any other game assets (fields, arenas, fighters, VFX, missions, audio).

Outputs (ONLY inside client/public/assets/update2/loading/ & menu/):
  - menu/main_menu_bg_19x9.webp:
      Mathematically erases the Golem-shoulder Gemini star at (2156, 836) via ringed
      reverse alpha-unblending + subtle 2px contour polish + red tip clip cleanup,
      then applies Comic-Art ink-crispening restoration (q=93).
  - loading/themes/loading_01..12_19x9.webp & loading/ui/loading_bg_generic_19x9_2280x1080.webp:
      Rebuilds from lossless master PNGs with exact reverse alpha-unblending (0% residual)
      + Comic-Art ink-crispening & anti-blockiness restoration (q=92).
  - menu/logo_dau_truong_tri_thuc.webp:
      Erases bottom-right clipped star, upscales 1.5x (2016x942) with crisp comic edge
      restoration (q=96, exact=True).
  - loading/ui/{bar_frame_empty, bar_fill_full, icon_milestone_*, icon_runner}.webp:
      Erases bar_frame star cleanly, upscales 256px icons to 384x384 with crisp comic
      edge restoration (q=96, exact=True).
"""
import json
import os
import time
import cv2
import numpy as np
from PIL import Image

REPO = "/home/antigravity/knowledge-fighter"
PUB = os.path.join(REPO, "client", "public")
GM = "/home/antigravity/GAME_MOI"
SCRATCH = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/c2cea2d7-dd21-4023-82e9-4fa16cbd0243/scratch"
U2_SRC = os.path.join(SCRATCH, "update_game_moi_2")
U2_DST = os.path.join(PUB, "assets", "update2")


def extract_alpha_maps():
    raw = json.load(open(os.path.join(REPO, "tools", "out", "raw_catalog.json"), encoding="utf-8"))
    # Ground-truth high-alpha star from movie/a10 pure black corner
    mov_a10 = [it for it in raw if it["field"] == "movie" and it["file"].endswith("a10.webp")][0]
    a10 = np.array(Image.open(os.path.join(GM, "GAME MOI", "Movie", mov_a10["src"])).convert("RGB"), dtype=np.float32)
    p10 = a10[1344:1456, 2520:2632]
    bg10 = np.median(np.concatenate([p10[:12, :12].reshape(-1, 3), p10[-12:, -12:].reshape(-1, 3)]), axis=0)
    a96 = np.clip(((p10 - bg10) / (255.0 - bg10)).mean(axis=2), 0.0, 0.90)
    a96[a96 < 0.015] = 0.0
    ys, xs = np.where(a96 > 0.015)
    a96_norm = np.clip(a96[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1] / a96.max(), 0.0, 1.0)

    # Exact 90x90 loading-screen alpha from loading_11 pure black bottom-right wedge
    ld11 = np.array(
        Image.open(os.path.join(U2_SRC, "loading screen", "19x9_clean", "loading_11_than_thoai_19x9.png")).convert("RGB"),
        dtype=np.float32,
    )
    p11 = ld11[832:922, 2152:2242]
    a82 = np.clip((p11 / 255.0).mean(axis=2), 0.0, 0.90)
    a82[a82 < 0.012] = 0.0
    return a96_norm, a82


def restore_comic_art(rgb_u8: np.ndarray, sharp_s1=0.88, sharp_s2=0.22, smooth_blend=0.38) -> np.ndarray:
    """Edge-preserving comic-art cleanup: removes upscaling grain/ringing while snapping black comic ink lines."""
    bgr = cv2.cvtColor(rgb_u8, cv2.COLOR_RGB2BGR)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    edge_mask = np.clip(np.hypot(gx, gy) / 38.0, 0.0, 1.0)[:, :, None]

    bilat = cv2.bilateralFilter(bgr, d=5, sigmaColor=22, sigmaSpace=22).astype(np.float32)
    base = bgr.astype(np.float32) * (1.0 - smooth_blend * (1.0 - edge_mask)) + bilat * (smooth_blend * (1.0 - edge_mask))
    base_u8 = np.clip(base, 0, 255).astype(np.uint8)

    ycrcb = cv2.cvtColor(base_u8, cv2.COLOR_BGR2YCrCb).astype(np.float32)
    y = ycrcb[:, :, 0]
    blur1 = cv2.GaussianBlur(y, (0, 0), 1.0)
    blur2 = cv2.GaussianBlur(y, (0, 0), 2.3)
    detail1 = np.clip(y - blur1, -34.0, 34.0)
    detail2 = np.clip(y - blur2, -22.0, 22.0)
    # Dark ink lines tighten crisply without introducing white halos
    dark_boost = np.where(detail1 < 0, detail1 * (sharp_s1 * 1.16), detail1 * (sharp_s1 * 0.86))
    ycrcb[:, :, 0] = np.clip(y + dark_boost + detail2 * sharp_s2, 0.0, 255.0)
    out_bgr = cv2.cvtColor(ycrcb.astype(np.uint8), cv2.COLOR_YCrCb2BGR)
    return cv2.cvtColor(out_bgr, cv2.COLOR_BGR2RGB)


def restore_comic_rgba(rgba_u8: np.ndarray, sharp_s1=0.72, sharp_s2=0.16) -> np.ndarray:
    """Apply comic luminance sharpening to RGB of an RGBA sprite while keeping alpha pristine."""
    rgb = rgba_u8[:, :, :3]
    alpha = rgba_u8[:, :, 3]
    # Composite temporarily on black to avoid sharpening transparent fringe halos
    a_f = (alpha.astype(np.float32) / 255.0)[:, :, None]
    premult = np.clip(rgb.astype(np.float32) * a_f, 0, 255).astype(np.uint8)
    sharp_rgb = restore_comic_art(premult, sharp_s1=sharp_s1, sharp_s2=sharp_s2, smooth_blend=0.25)
    # Keep original RGB where semi-transparent fringe exists to avoid dark rim
    solid_mask = (alpha >= 235)[:, :, None]
    out_rgb = np.where(solid_mask, sharp_rgb, rgb)
    return np.dstack([out_rgb, alpha])


def clean_main_menu_bg(a96_norm: np.ndarray):
    src_path = os.path.join(U2_SRC, "main menu", "backgrounds", "main_menu_bg_19x9_2280x1080.png")
    dst_path = os.path.join(U2_DST, "menu", "main_menu_bg_19x9.webp")
    mm = np.array(Image.open(src_path).convert("RGB"), dtype=np.float32)

    # Exact star box on Stone Golem shoulder: (2156, 836), 82x83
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

    # Razor-thin 3px contour hairline cleanup (leaves 100% of restored stone armor interior crisp!)
    hair = ((a_sm > 0.025) & (a_sm < 0.58)).astype(np.uint8) * 255
    hair = cv2.dilate(hair, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (4, 4)))
    for tx, ty in [(pad + 41, pad), (pad + 41, pad + 82), (pad, pad + 41), (pad + 81, pad + 41)]:
        cv2.circle(hair, (tx, ty), 4, 255, -1)
    # Also softly cover the tiny 8-bit clipped red right-tip triangle (x >= pad+62 inside star) so zero neon-red spike remains
    ys_i, xs_i = np.indices(a_sm.shape)
    red_tip_mask = ((xs_i >= pad + 61) & (a_sm > 0.02)).astype(np.uint8) * 255
    red_tip_mask = cv2.dilate(red_tip_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    hair = cv2.bitwise_or(hair, red_tip_mask)

    fixed_bgr = cv2.inpaint(cv2.cvtColor(clean, cv2.COLOR_RGB2BGR), hair, 3, cv2.INPAINT_TELEA)
    fixed_rgb = cv2.cvtColor(fixed_bgr, cv2.COLOR_BGR2RGB)

    out = mm.astype(np.uint8)
    out[ay0 - pad : ay0 + h + pad, ax0 - pad : ax0 + w + pad] = fixed_rgb
    out = restore_comic_art(out, sharp_s1=0.88, sharp_s2=0.22, smooth_blend=0.38)
    Image.fromarray(out).save(dst_path, "WEBP", quality=93, method=6)
    print(f"  ✓ main_menu_bg_19x9.webp -> 2280x1080 ({os.path.getsize(dst_path)/1024:.1f} KB)")


def clean_loading_screens(a82: np.ndarray):
    src_dir = os.path.join(U2_SRC, "loading screen", "19x9_clean")
    dst_dir = os.path.join(U2_DST, "loading", "themes")
    os.makedirs(dst_dir, exist_ok=True)

    for fn in sorted(os.listdir(src_dir)):
        if not fn.endswith(".png") or not fn.startswith("loading_"):
            continue
        arr = np.array(Image.open(os.path.join(src_dir, fn)).convert("RGB"), dtype=np.float32)

        # Exact mathematical reverse alpha-unblend at (2152:2242, 832:922)
        roi = arr[832:922, 2152:2242]
        # Check if background under star is pure black comic margin (11 of 12 slides!) or painted stripes (loading_06)
        corners = np.concatenate(
            [roi[:8, :8].reshape(-1, 3), roi[-8:, -8:].reshape(-1, 3), roi[-8:, :8].reshape(-1, 3)],
            axis=0,
        )
        if np.median(corners) < 12.0:
            # Pure black wedge below right comic panel: clean star completely to exact black margin!
            unblended = np.clip((roi - 255.0 * a82[:, :, None]) / np.maximum(1.0 - a82[:, :, None], 0.20), 0, 255)
            # Zero out any subtle 1-4 gray quantization residue right inside the black margin star mask
            mask_black = (a82 > 0.01) & (unblended.max(axis=2) < 28.0)
            unblended[mask_black] = 0.0
            arr[832:922, 2152:2242] = unblended
        else:
            # Painted stripes (loading_06_the_thao): exact reverse alpha-unblend preserves every green speed stripe & halftone dot!
            unblended = np.clip((roi - 255.0 * a82[:, :, None]) / np.maximum(1.0 - a82[:, :, None], 0.20), 0, 255)
            arr[832:922, 2152:2242] = unblended

        out = restore_comic_art(arr.astype(np.uint8), sharp_s1=0.88, sharp_s2=0.22, smooth_blend=0.38)
        dst_path = os.path.join(dst_dir, fn.replace(".png", ".webp"))
        Image.fromarray(out).save(dst_path, "WEBP", quality=92, method=6)
        print(f"  ✓ {os.path.basename(dst_path):42s} 2280x1080 ({os.path.getsize(dst_path)/1024:.1f} KB)")

    # Loading generic background
    gen_src = os.path.join(U2_SRC, "loading screen", "ui_loading_bar", "loading_bg_generic_19x9_2280x1080.png")
    gen_dst = os.path.join(U2_DST, "loading", "ui", "loading_bg_generic_19x9_2280x1080.webp")
    gen = np.array(Image.open(gen_src).convert("RGB"), dtype=np.float32)
    roi_g = gen[832:922, 2152:2242]
    # Check if star exists on generic bg (compare luminance inside star vs rim)
    if float(roi_g[a82 > 0.25].mean() - roi_g[a82 == 0].mean()) > 18.0:
        gen[832:922, 2152:2242] = np.clip(
            (roi_g - 255.0 * a82[:, :, None]) / np.maximum(1.0 - a82[:, :, None], 0.20), 0, 255
        )
    gen_out = restore_comic_art(gen.astype(np.uint8), sharp_s1=0.85, sharp_s2=0.20, smooth_blend=0.38)
    Image.fromarray(gen_out).save(gen_dst, "WEBP", quality=92, method=6)
    print(f"  ✓ loading_bg_generic_19x9_2280x1080.webp   2280x1080 ({os.path.getsize(gen_dst)/1024:.1f} KB)")


def clean_logo_and_loading_ui():
    # 1. Main Menu Logo (1344x628 -> 2016x942 1.5x super-sharp!)
    logo_src = os.path.join(U2_SRC, "main menu", "logo", "logo_dau_truong_tri_thuc_transparent.png")
    logo_dst = os.path.join(U2_DST, "menu", "logo_dau_truong_tri_thuc.webp")
    logo = np.array(Image.open(logo_src).convert("RGBA"))
    # Erase clipped bottom-right half-star explicitly (x >= 1190, y >= 525 where white/low-sat stray component sits)
    h, w = logo.shape[:2]
    br = logo[h - 110 :, w - 160 :].copy()
    alpha_br = br[:, :, 3]
    num, labels, stats, _ = cv2.connectedComponentsWithStats((alpha_br > 8).astype(np.uint8), connectivity=8)
    for cid in range(1, num):
        area = stats[cid, cv2.CC_STAT_AREA]
        if area < 4500:
            br[labels == cid] = 0
    logo[h - 110 :, w - 160 :] = br

    # Upscale 1.5x cleanly via Lanczos + comic ink restoration!
    new_w, new_h = int(round(w * 1.5)), int(round(h * 1.5))
    logo_up = np.array(Image.fromarray(logo).resize((new_w, new_h), Image.LANCZOS))
    logo_up = restore_comic_rgba(logo_up, sharp_s1=0.78, sharp_s2=0.18)
    Image.fromarray(logo_up).save(logo_dst, "WEBP", quality=96, method=6, exact=True)
    print(f"  ✓ logo_dau_truong_tri_thuc.webp            {new_w}x{new_h} ({os.path.getsize(logo_dst)/1024:.1f} KB)")

    # 2. Loading UI Sprites
    ui_src = os.path.join(U2_SRC, "loading screen", "ui_loading_bar")
    ui_dst = os.path.join(U2_DST, "loading", "ui")
    for fn, scale in [
        ("bar_frame_empty_1600x400.png", 1.0),
        ("bar_fill_full_1600x400.png", 1.0),
        ("icon_milestone_active_256.png", 1.5),
        ("icon_milestone_inactive_256.png", 1.5),
        ("icon_runner_256.png", 1.5),
    ]:
        arr = np.array(Image.open(os.path.join(ui_src, fn)).convert("RGBA"))
        if fn == "bar_frame_empty_1600x400.png":
            # Remove bottom-right star outside the steel bar frame (at x=1470..1560, y=260..360)
            roi = arr[255:365, 1465:1565].copy()
            num, labels, stats, _ = cv2.connectedComponentsWithStats((roi[:, :, 3] > 8).astype(np.uint8), connectivity=8)
            for cid in range(1, num):
                if stats[cid, cv2.CC_STAT_AREA] < 3500:
                    roi[labels == cid] = 0
            arr[255:365, 1465:1565] = roi
        if scale != 1.0:
            nw, nh = int(round(arr.shape[1] * scale)), int(round(arr.shape[0] * scale))
            arr = np.array(Image.fromarray(arr).resize((nw, nh), Image.LANCZOS))
        arr = restore_comic_rgba(arr, sharp_s1=0.72, sharp_s2=0.16)
        dst_p = os.path.join(ui_dst, fn.replace(".png", ".webp"))
        Image.fromarray(arr).save(dst_p, "WEBP", quality=96, method=6, exact=True)
        print(f"  ✓ {os.path.basename(dst_p):42s} {arr.shape[1]}x{arr.shape[0]} ({os.path.getsize(dst_p)/1024:.1f} KB)")


def main():
    t0 = time.time()
    print("=== Restoring Loading Screen & Main Menu Assets (Watermark-Free + HD Crisp) ===")
    a96_norm, a82 = extract_alpha_maps()
    clean_main_menu_bg(a96_norm)
    clean_loading_screens(a82)
    clean_logo_and_loading_ui()
    print(f"=== Done in {time.time() - t0:.1f}s ===")


if __name__ == "__main__":
    main()
