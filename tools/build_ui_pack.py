#!/usr/bin/env python3
"""Ingest the `UI GAME` folder from GAME MOI into client/public/assets/ui_pack/.

Converts the 9 bespoke 19:9 screen backgrounds to crisp 1920x909 WebP and copies
all clean vector SVGs (excluding HTML viewers and composite mockups).
"""
import glob
import os
import shutil
import sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DST = os.path.join(ROOT, "client", "public", "assets", "ui_pack")

BACKGROUNDS = [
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

MODULE_DIRS = {
    "mode": "01_mode_select/ui_assets_mode_select_19_9",
    "online": "02_online_room/ui_assets_online_room_19_9",
    "theme": "03_theme_select",
    "select": "04_fighter_and_arena_select",
    "result": "06_match_result",
    "profile": "07_profile_and_missions",
}


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "..", "GAME_MOI", "UI GAME")
    shutil.rmtree(DST, ignore_errors=True)
    os.makedirs(os.path.join(DST, "bg"), exist_ok=True)

    for rel, outname in BACKGROUNDS:
        im = Image.open(os.path.join(src, rel)).convert("RGB").resize((1920, 909), Image.LANCZOS)
        im.save(os.path.join(DST, "bg", outname), "WEBP", quality=84, method=5)

    svg_count = 0
    for key, sub in MODULE_DIRS.items():
        out_dir = os.path.join(DST, key)
        os.makedirs(out_dir, exist_ok=True)
        for svg in glob.glob(os.path.join(src, sub, "**", "*.svg"), recursive=True):
            bn = os.path.basename(svg)
            if bn.startswith("mockup_"):
                continue
            shutil.copy2(svg, os.path.join(out_dir, bn))
            svg_count += 1

    print(f"UI pack built: {len(BACKGROUNDS)} WebP backgrounds, {svg_count} SVGs -> {DST}")


if __name__ == "__main__":
    main()
