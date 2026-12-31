#!/usr/bin/env python3
"""
Processes the official Google Drive "ranking system" assets into optimized, uniformly centered,
watermark-free WebP files for Đấu Trường Tri Thức / Knowledge Arena:
  - 25 evolving Rank Badges:  client/public/assets/ranking/badges/<tier>_stage<1..5>.webp (384x384 RGBA)
  - 25 Mastery Title Icons:   client/public/assets/ranking/titles/<tier>_<1..5>.webp       (192x192 RGBA)
  - 21:9 Ranked Hero Banner:  client/public/assets/ranking/banner/ranked_mode_banner_21x9.webp (1493x640 RGB)

Also removes isolated faint corner sparkle dots and normalizes transparent bounding boxes so
all 25 badges and 25 title icons render at consistent visual scale and alignment.
"""
import os
import re
from collections import deque
from PIL import Image, ImageDraw

SRC_ROOT = "/home/antigravity/GAME_MOI/RANKING_SYSTEM"
OUT_ROOT = "/home/antigravity/knowledge-fighter/client/public/assets/ranking"
AUDIT_DIR = "/tmp/ranking_audit"

BADGE_SIZE = 384
TITLE_SIZE = 192
WEBP_QUALITY = 86


def clean_and_center_rgba(im: Image.Image, target_size: int, margin_ratio: float) -> Image.Image:
    rgba = im.convert("RGBA")
    w, h = rgba.size
    alpha = rgba.getchannel("A")
    px = alpha.load()

    # Connected-component analysis on alpha >= 8 to strip tiny isolated stray corner sparkles
    visited = [[False] * w for _ in range(h)]
    components = []
    for y in range(h):
        for x in range(w):
            if not visited[y][x] and px[x, y] >= 8:
                q = deque([(x, y)])
                visited[y][x] = True
                pts = []
                minx = maxx = x
                miny = maxy = y
                while q:
                    cx, cy = q.popleft()
                    pts.append((cx, cy))
                    if cx < minx:
                        minx = cx
                    if cx > maxx:
                        maxx = cx
                    if cy < miny:
                        miny = cy
                    if cy > maxy:
                        maxy = cy
                    for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                        if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx] and px[nx, ny] >= 8:
                            visited[ny][nx] = True
                            q.append((nx, ny))
                components.append((len(pts), minx, miny, maxx, maxy, pts))

    if not components:
        return rgba.resize((target_size, target_size), Image.LANCZOS)

    components.sort(key=lambda c: c[0], reverse=True)
    main_area, m_minx, m_miny, m_maxx, m_maxy, _ = components[0]
    m_cx = (m_minx + m_maxx) * 0.5
    m_cy = (m_miny + m_maxy) * 0.5
    m_rad = max(m_maxx - m_minx, m_maxy - m_miny) * 0.5

    # Erase tiny far-away corner sparkles (e.g. Gemini 4-point star in bottom-right corner)
    rgba_px = rgba.load()
    keep_minx, keep_miny, keep_maxx, keep_maxy = m_minx, m_miny, m_maxx, m_maxy
    for area, x0, y0, x1, y1, pts in components[1:]:
        cx = (x0 + x1) * 0.5
        cy = (y0 + y1) * 0.5
        dist = ((cx - m_cx) ** 2 + (cy - m_cy) ** 2) ** 0.5
        in_bottom_right_corner = cx > w * 0.65 and cy > h * 0.65
        is_tiny_stray = (area < max(450, main_area * 0.015) and dist > m_rad * 0.80) or (
            in_bottom_right_corner and area < max(4000, main_area * 0.05)
        )
        if is_tiny_stray:
            for p_x, p_y in pts:
                rgba_px[p_x, p_y] = (0, 0, 0, 0)
        else:
            keep_minx = min(keep_minx, x0)
            keep_miny = min(keep_miny, y0)
            keep_maxx = max(keep_maxx, x1)
            keep_maxy = max(keep_maxy, y1)

    # Also zero out ultra-faint residual haze (< 8 alpha) outside the kept bounding box
    for y in range(h):
        for x in range(w):
            if px[x, y] < 8:
                rgba_px[x, y] = (0, 0, 0, 0)

    # Slight 2px safety pad inside source bounds so anti-aliased outer ink never clips
    pad = 2
    crop_box = (
        max(0, keep_minx - pad),
        max(0, keep_miny - pad),
        min(w, keep_maxx + 1 + pad),
        min(h, keep_maxy + 1 + pad),
    )
    cropped = rgba.crop(crop_box)
    cw, ch = cropped.size
    inner_max = int(round(target_size * (1.0 - 2.0 * margin_ratio)))
    scale = min(inner_max / max(1, cw), inner_max / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.LANCZOS)

    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    ox = (target_size - nw) // 2
    oy = (target_size - nh) // 2
    canvas.alpha_composite(resized, (ox, oy))
    return canvas


def main():
    badges_out = os.path.join(OUT_ROOT, "badges")
    titles_out = os.path.join(OUT_ROOT, "titles")
    banner_out = os.path.join(OUT_ROOT, "banner")
    for d in (badges_out, titles_out, banner_out, AUDIT_DIR):
        os.makedirs(d, exist_ok=True)

    total_bytes = 0

    # 1. Process 25 evolving rank badges
    badge_dir = os.path.join(SRC_ROOT, "01_rank_badges_evolution_25")
    badge_files = sorted(f for f in os.listdir(badge_dir) if f.endswith(".png"))
    assert len(badge_files) == 25, f"Expected 25 badges, got {len(badge_files)}"

    badge_sheet = Image.new("RGBA", (5 * 200, 5 * 220), (15, 22, 42, 255))
    bdraw = ImageDraw.Draw(badge_sheet)

    for idx, fn in enumerate(badge_files):
        m = re.match(r"^\d+_([a-z]+)_stage([1-5])\.png$", fn)
        assert m, f"Unexpected badge filename: {fn}"
        tier_id, stage = m.group(1), m.group(2)
        out_name = f"{tier_id}_stage{stage}.webp"
        out_path = os.path.join(badges_out, out_name)
        cleaned = clean_and_center_rgba(Image.open(os.path.join(badge_dir, fn)), BADGE_SIZE, margin_ratio=0.04)
        cleaned.save(out_path, "WEBP", quality=WEBP_QUALITY, method=6)
        total_bytes += os.path.getsize(out_path)

        r, c = divmod(idx, 5)
        thumb = cleaned.copy()
        thumb.thumbnail((176, 176), Image.LANCZOS)
        badge_sheet.alpha_composite(thumb, (c * 200 + (200 - thumb.width) // 2, r * 220 + 28 + (176 - thumb.height) // 2))
        bdraw.text((c * 200 + 8, r * 220 + 6), f"{tier_id}_stage{stage}", fill=(255, 230, 0, 255))

    badge_sheet.convert("RGB").save(os.path.join(AUDIT_DIR, "badges_clean_25.jpg"), quality=90)

    # 2. Process 25 mastery title icons
    title_dir = os.path.join(SRC_ROOT, "03_title_icons_256x256")
    title_files = sorted(f for f in os.listdir(title_dir) if f.endswith(".png"))
    assert len(title_files) == 25, f"Expected 25 title icons, got {len(title_files)}"

    title_sheet = Image.new("RGBA", (5 * 180, 5 * 200), (15, 22, 42, 255))
    tdraw = ImageDraw.Draw(title_sheet)

    for idx, fn in enumerate(title_files):
        m = re.match(r"^\d+_([a-z]+)_0([1-5])_([a-z]+)\.png$", fn)
        assert m, f"Unexpected title icon filename: {fn}"
        tier_id, sub_num, slug = m.group(1), m.group(2), m.group(3)
        out_name = f"{tier_id}_{sub_num}.webp"
        out_path = os.path.join(titles_out, out_name)
        cleaned = clean_and_center_rgba(Image.open(os.path.join(title_dir, fn)), TITLE_SIZE, margin_ratio=0.05)
        cleaned.save(out_path, "WEBP", quality=WEBP_QUALITY, method=6)
        total_bytes += os.path.getsize(out_path)

        r, c = divmod(idx, 5)
        thumb = cleaned.copy()
        thumb.thumbnail((150, 150), Image.LANCZOS)
        title_sheet.alpha_composite(thumb, (c * 180 + (180 - thumb.width) // 2, r * 200 + 28 + (150 - thumb.height) // 2))
        tdraw.text((c * 180 + 6, r * 200 + 6), f"{tier_id}_{sub_num} ({slug})", fill=(0, 229, 255, 255))

    title_sheet.convert("RGB").save(os.path.join(AUDIT_DIR, "titles_clean_25.jpg"), quality=90)

    # 3. Process 21:9 Neo Pop Comic Ranked Banner
    banner_src = os.path.join(SRC_ROOT, "05_ranked_banner", "ranked_mode_banner_neo_pop_comic_21x9.png")
    banner_dst = os.path.join(banner_out, "ranked_mode_banner_21x9.webp")
    banner_im = Image.open(banner_src).convert("RGB")
    banner_im.save(banner_dst, "WEBP", quality=86, method=6)
    banner_sz = os.path.getsize(banner_dst)
    total_bytes += banner_sz

    print(
        f"Processed 25 badges + 25 title icons + 1 banner ({banner_im.size}, {banner_sz/1024:.1f} KB) "
        f"-> {total_bytes/1048576:.2f} MiB total ✓"
    )


if __name__ == "__main__":
    main()
