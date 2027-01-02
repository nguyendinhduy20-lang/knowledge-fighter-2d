#!/usr/bin/env python3
"""
Processes all UI assets from Google Drive folder `UPDATE 04` into
`client/public/assets/ui_pack/update04/` with:
  - Mathematical reverse alpha-unblending of any Gemini 4-point star watermark
    in the bottom-right corner (verified via /tmp/update04_wm_qa.png).
  - Crisp HD WebP export (q=92-93, method=6) preserving RGBA transparency where needed.
  - Exact safe-zone measurement for mini_title_frames, mini_rank_frames, and existing full title cards.
"""
import json
import os
import cv2
import numpy as np
from PIL import Image, ImageDraw

REPO = "/home/antigravity/knowledge-fighter"
SRC_ROOT = "/home/antigravity/GAME_MOI/UPDATE_04"
DST_DIR = os.path.join(REPO, "client", "public", "assets", "ui_pack", "update04")


def load_star_norm() -> np.ndarray:
    """Load ground-truth normalized Gemini 4-point star template."""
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
    core = tpl > 0.55
    ring = tpl <= 0.01
    ring_lum = patch[ring].mean(axis=1)
    target_lum = float(np.percentile(ring_lum, 50))

    best_s = 0.30
    best_err = 1e18
    for s in np.linspace(0.26, 0.36, 41):
        a = np.clip(tpl * s, 0.0, 0.85)[:, :, None]
        unb = (patch - 255.0 * a) / np.maximum(1.0 - a, 0.14)
        neg_pen = float(np.maximum(0.0, -unb[core]).mean()) * 14.0
        unb_c = np.clip(unb, 0.0, 255.0)
        core_lum = float(np.percentile(unb_c[core].mean(axis=1), 50))
        err = abs(core_lum - target_lum) + neg_pen
        if err < best_err:
            best_err = err
            best_s = float(s)
    return best_s


def remove_gemini_star_br(im: Image.Image, star_norm: np.ndarray, label: str, sz_candidates=None):
    """Multi-scale detection & exact reverse-alpha-unblend of Gemini 4-point star in bottom-right region."""
    arr = np.array(im.convert("RGB"), dtype=np.float32)
    h, w = arr.shape[:2]
    rx0 = max(0, w - 340)
    ry0 = max(0, h - min(h, 300))
    gray = arr[ry0:h, rx0:w].mean(axis=2).astype(np.float32)

    if sz_candidates is None:
        sz_candidates = list(range(40, min(88, gray.shape[0] - 4, gray.shape[1] - 4), 1))

    best = (-1.0, 0, 0, 0)
    for sz in sz_candidates:
        if sz >= gray.shape[0] or sz >= gray.shape[1]:
            continue
        tpl = cv2.resize(star_norm, (sz, sz), interpolation=cv2.INTER_AREA).astype(np.float32)
        res = cv2.matchTemplate(gray, tpl, cv2.TM_CCOEFF_NORMED)
        _, corr, _, loc = cv2.minMaxLoc(res)
        if corr > best[0]:
            best = (float(corr), sz, rx0 + loc[0], ry0 + loc[1])

    corr, sz, x0, y0 = best
    if corr < 0.72:
        print(f"  [WM] {label}: no star detected (max corr={corr:.3f})")
        return im.convert("RGB"), None, None

    tpl = cv2.resize(star_norm, (sz, sz), interpolation=cv2.INTER_AREA).astype(np.float32)
    pad = 16
    y_a, y_b = max(0, y0 - pad), min(h, y0 + sz + pad)
    x_a, x_b = max(0, x0 - pad), min(w, x0 + sz + pad)
    before = arr[y_a:y_b, x_a:x_b].astype(np.uint8).copy()

    patch = arr[y0 : y0 + sz, x0 : x0 + sz]
    s_opt = solve_best_alpha_scale(patch, tpl)
    a = np.clip(tpl * s_opt, 0.0, 0.85)[:, :, None]
    unb = np.clip((patch - 255.0 * a) / np.maximum(1.0 - a, 0.14), 0.0, 255.0)
    arr[y0 : y0 + sz, x0 : x0 + sz] = unb

    # Clean 3px contour polish strictly along the faint star rim so zero dark/bright hairline remains
    rim = ((tpl > 0.02) & (tpl < 0.42)).astype(np.uint8) * 255
    roi = arr[y_a:y_b, x_a:x_b].astype(np.uint8)
    mask = np.zeros(roi.shape[:2], dtype=np.uint8)
    mask[y0 - y_a : y0 - y_a + sz, x0 - x_a : x0 - x_a + sz] = rim
    mask = cv2.dilate(mask, np.ones((3, 3), np.uint8), iterations=1)
    polished = cv2.inpaint(roi, mask, 3, cv2.INPAINT_TELEA)
    arr[y_a:y_b, x_a:x_b] = polished.astype(np.float32)

    after = arr[y_a:y_b, x_a:x_b].astype(np.uint8).copy()
    print(f"  [WM] {label}: REMOVED star at ({x0},{y0}) sz={sz} corr={corr:.3f} s={s_opt:.3f}")
    return Image.fromarray(arr.astype(np.uint8), "RGB"), before, after


def sharpen_luminance_rgb(im: Image.Image, amount: float = 0.28, sigma: float = 0.85, threshold: int = 3) -> Image.Image:
    arr = np.array(im.convert("RGB"), dtype=np.uint8)
    ycrcb = cv2.cvtColor(arr, cv2.COLOR_RGB2YCrCb).astype(np.float32)
    y = ycrcb[:, :, 0]
    blur = cv2.GaussianBlur(y, (0, 0), sigma)
    diff = y - blur
    y_sharp = np.where(np.abs(diff) > threshold, y + diff * amount, y)
    ycrcb[:, :, 0] = np.clip(y_sharp, 0.0, 255.0)
    return Image.fromarray(cv2.cvtColor(ycrcb.astype(np.uint8), cv2.COLOR_YCrCb2RGB), "RGB")


def save_webp(im: Image.Image, name: str, quality: int = 92):
    dst = os.path.join(DST_DIR, name)
    im.save(dst, "WEBP", quality=quality, method=6)
    kb = os.path.getsize(dst) / 1024
    print(f"  -> {name:34s} {im.size[0]}x{im.size[1]} ({im.mode}) = {kb:.1f} KB")


def measure_frame_safe_zones():
    print("\n=== MEASURING EXACT DARK INNER ZONES (mini_title & mini_rank) ===")
    for tid in ["01_common", "02_rare", "03_epic", "04_legendary"]:
        p = os.path.join(SRC_ROOT, f"profile_and_ready_room_ui_master_pack/01_profile_mini_title_frames/1024x256/png/{tid}_1024x256.png")
        arr = np.array(Image.open(p).convert("RGBA"))
        h, w = arr.shape[:2]
        # Dark interior pixels: opaque (a>200) and dark luminance (<52)
        lum = arr[..., :3].mean(axis=2)
        dark = (arr[..., 3] > 200) & (lum < 52)
        mid_row = dark[h // 2 - 15 : h // 2 + 15, :].mean(axis=0) > 0.85
        xs = np.where(mid_row)[0]
        mid_col = dark[:, w // 2 - 80 : w // 2 + 80].mean(axis=1) > 0.85
        ys = np.where(mid_col)[0]
        print(f"  mini_title {tid:12s}: x=[{xs.min()/w*100:.1f}%..{xs.max()/w*100:.1f}%] (padL={xs.min()/w*100:.1f}%, padR={(1-xs.max()/w)*100:.1f}%), y=[{ys.min()/h*100:.1f}%..{ys.max()/h*100:.1f}%]")

    for rid in ["01_novice", "02_scholar", "03_expert", "04_master", "05_sage"]:
        p = os.path.join(SRC_ROOT, f"profile_and_ready_room_ui_master_pack/02_profile_mini_rank_frames/1024x256/png/{rid}_1024x256.png")
        arr = np.array(Image.open(p).convert("RGBA"))
        h, w = arr.shape[:2]
        lum = arr[..., :3].mean(axis=2)
        # Socket is dark circle on left half (x < 0.36*w); banner is dark region on right half (x > 0.32*w)
        # Note sage banner has purple galaxy (lum < 95)
        dark = (arr[..., 3] > 200) & (lum < 68)
        row_mask = dark[h // 2 - 12 : h // 2 + 12, :].mean(axis=0) > 0.75
        # Find contiguous runs on center band
        runs = []
        in_run = False
        s = 0
        for x in range(w):
            if row_mask[x] and not in_run:
                s = x; in_run = True
            elif not row_mask[x] and in_run:
                if x - s > 20:
                    runs.append((s, x - 1))
                in_run = False
        if in_run and w - s > 20:
            runs.append((s, w - 1))
        fmt_runs = [f"[{a/w*100:.1f}%..{b/w*100:.1f}%] (cx={(a+b)/2/w*100:.1f}%, w={(b-a)/w*100:.1f}%)" for a, b in runs]
        print(f"  mini_rank  {rid:12s}: runs = {', '.join(fmt_runs)}")


def main():
    os.makedirs(DST_DIR, exist_ok=True)
    star_norm = load_star_norm()

    qa_pairs = []

    # 1. Top Navbar BG (master 2816x352 -> clean WM -> 2280x144 crisp WebP)
    nav_src = Image.open(os.path.join(SRC_ROOT, "top_navbar_bg_neo_pop_comic_pack/png/top_navbar_bg_2816x352.png"))
    nav_clean, b, a = remove_gemini_star_br(nav_src, star_norm, "top_navbar_bg_2816x352")
    if b is not None:
        qa_pairs.append(("top_navbar_bg", b, a))
    nav_out = sharpen_luminance_rgb(nav_clean.resize((2280, 144), Image.LANCZOS), amount=0.22)
    save_webp(nav_out, "top_navbar_bg.webp", quality=93)

    # 2. Online Lobby Outer BG (1920x910 -> clean WM -> 2280x1080 crisp WebP)
    outer_src = Image.open(os.path.join(SRC_ROOT, "online_lobby_backgrounds_pack/outer_lobby/19x9/png/online_lobby_outer_19x9.png"))
    outer_clean, b, a = remove_gemini_star_br(outer_src, star_norm, "online_lobby_outer_19x9")
    if b is not None:
        qa_pairs.append(("online_lobby_outer", b, a))
    outer_out = sharpen_luminance_rgb(outer_clean.resize((2280, 1080), Image.LANCZOS), amount=0.26)
    save_webp(outer_out, "online_lobby_outer.webp", quality=93)

    # 3. Friendly Room Card BG (800x1200, already clean, double-check WM)
    fr_src = Image.open(os.path.join(SRC_ROOT, "online_lobby_backgrounds_pack/friendly_room_card_2x3/png/friendly_room_card_800x1200.png"))
    fr_clean, b, a = remove_gemini_star_br(fr_src, star_norm, "friendly_room_card_800x1200")
    if b is not None:
        qa_pairs.append(("friendly_room_card", b, a))
    save_webp(fr_clean, "friendly_room_card.webp", quality=92)

    # 4. Ready Room Backgrounds (p1_cyan, p2_magenta, chat_dark)
    for src_name, dst_name in [
        ("p1_card_bg_cyan.png", "ready_p1_cyan.webp"),
        ("p2_card_bg_magenta.png", "ready_p2_magenta.webp"),
        ("chat_panel_bg_dark.png", "ready_chat_dark.webp"),
    ]:
        im = Image.open(os.path.join(SRC_ROOT, "profile_and_ready_room_ui_master_pack/03_ready_room_backgrounds/png", src_name))
        clean, b, a = remove_gemini_star_br(im, star_norm, src_name)
        if b is not None:
            qa_pairs.append((src_name, b, a))
        save_webp(clean, dst_name, quality=92)

    # 5. Ranked Win Pips (256px RGBA PNG -> 128px crisp RGBA WebP)
    for src_name, dst_name in [
        ("ranked_win_gem_active_256px.png", "win_gem_active.webp"),
        ("ranked_win_socket_empty_256px.png", "win_socket_empty.webp"),
    ]:
        im = Image.open(os.path.join(SRC_ROOT, "ranked_win_pips_icons_pack/png", src_name)).convert("RGBA")
        save_webp(im.resize((128, 128), Image.LANCZOS), dst_name, quality=93)

    # 6. Profile Mini Title Frames (1024x256 RGBA -> 640x160 crisp RGBA WebP)
    for src_id, dst_key in [
        ("01_common", "common"),
        ("02_rare", "rare"),
        ("03_epic", "epic"),
        ("04_legendary", "legendary"),
    ]:
        im = Image.open(os.path.join(SRC_ROOT, f"profile_and_ready_room_ui_master_pack/01_profile_mini_title_frames/1024x256/png/{src_id}_1024x256.png")).convert("RGBA")
        save_webp(im.resize((640, 160), Image.LANCZOS), f"mini_title_{dst_key}.webp", quality=92)

    # 7. Profile Mini Rank Frames (1024x256 RGBA -> 640x160 crisp RGBA WebP)
    for src_id, dst_key in [
        ("01_novice", "novice"),
        ("02_scholar", "scholar"),
        ("03_expert", "expert"),
        ("04_master", "master"),
        ("05_sage", "sage"),
    ]:
        im = Image.open(os.path.join(SRC_ROOT, f"profile_and_ready_room_ui_master_pack/02_profile_mini_rank_frames/1024x256/png/{src_id}_1024x256.png")).convert("RGBA")
        save_webp(im.resize((640, 160), Image.LANCZOS), f"mini_rank_{dst_key}.webp", quality=92)

    # 8. Ready Room Rank Card Borders (864x1152 RGBA -> 600x800 crisp RGBA WebP)
    for src_id, dst_key in [
        ("01_novice", "novice"),
        ("02_scholar", "scholar"),
        ("03_expert", "expert"),
        ("04_master", "master"),
        ("05_sage", "sage"),
    ]:
        im = Image.open(os.path.join(SRC_ROOT, f"profile_and_ready_room_ui_master_pack/04_ready_room_rank_card_borders/864x1152/png/{src_id}_864x1152.png")).convert("RGBA")
        save_webp(im.resize((600, 800), Image.LANCZOS), f"ready_border_{dst_key}.webp", quality=92)

    # Save before/after WM removal QA strip
    if qa_pairs:
        qa = Image.new("RGB", (600, 210 * len(qa_pairs)), (12, 16, 28))
        draw = ImageDraw.Draw(qa)
        for i, (lbl, b, a) in enumerate(qa_pairs):
            y = i * 210 + 10
            qa.paste(Image.fromarray(b).resize((180, 180), Image.NEAREST), (15, y))
            qa.paste(Image.fromarray(a).resize((180, 180), Image.NEAREST), (215, y))
            draw.text((415, y + 60), f"{lbl}\nLEFT: BEFORE\nRIGHT: AFTER", fill=(255, 230, 0))
        qa.save("/tmp/update04_wm_qa.png")
        print("\nSaved watermark QA -> /tmp/update04_wm_qa.png")

    measure_frame_safe_zones()

    total_kb = sum(
        os.path.getsize(os.path.join(DST_DIR, f)) for f in os.listdir(DST_DIR) if f.endswith(".webp")
    ) / 1024
    print(f"\nTOTAL update04 WebP pack size: {total_kb:.1f} KB ({total_kb/1024:.2f} MB)")


if __name__ == "__main__":
    main()
