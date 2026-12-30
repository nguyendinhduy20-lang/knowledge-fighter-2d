#!/usr/bin/env python3
"""
Process complete Theme #16 (Game, Anime & Comics -> 'anime') and Theme #17 (World Literature & Classics -> 'literature')
from Google Drive masters into production WebP, MP3, JSON questions, and assets_catalog.json.
"""
import collections
import glob
import json
import os
import subprocess
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = "/home/antigravity/knowledge-fighter"
ANIME_RAW = "/home/antigravity/GAME_MOI/Anime"
VANHOC_RAW = "/home/antigravity/GAME_MOI/Vanhoc"
GEO_STAR_REF = "/home/antigravity/GAME_MOI/Geo/branding/loading_screen_15_dia_ly_ky_quan_persona_comic.png"
CATALOG_PATH = os.path.join(ROOT, "client/public/data/assets_catalog.json")
QA_DIR = "/tmp/av_audit"

PIXEL_ART_STYLES = {1}  # Pixel Art (#01)

ANIME_PALETTE = [
    "#EC4899", "#F59E0B", "#EF4444", "#06B6D4", "#E11D48",
    "#10B981", "#F97316", "#3B82F6", "#38BDF8", "#22C55E",
    "#8B5CF6", "#DC2626", "#0EA5E9", "#A855F7", "#FACC15",
]
LIT_PALETTE = [
    "#D97706", "#DC2626", "#F59E0B", "#3B82F6", "#E11D48",
    "#10B981", "#8B5CF6", "#EA580C", "#F43F5E", "#14B8A6",
    "#0EA5E9", "#6366F1", "#0284C7", "#7C3AED", "#EC4899",
]


def load_canonical_star_alpha() -> np.ndarray:
    """Extracts the 96x96 Gemini 4-point star alpha template from the black-bar Geo master (for 2688x1512 images)."""
    ref = np.array(Image.open(GEO_STAR_REF).convert("RGB"), dtype=np.float32)
    patch = ref[1114:1222, 2820:2928].mean(axis=2) / 255.0
    patch[patch < 0.015] = 0.0
    ys, xs = np.where(patch > 0.05)
    tight = patch[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    return np.clip(tight, 0.0, 0.92)


def load_exact_star_64() -> np.ndarray:
    """Extracts the exact 64x64 Gemini star alpha (max=0.3081) from the flat dark-purple corner of theme_17_icon_emblem_1x1.png."""
    ic = np.array(Image.open(os.path.join(VANHOC_RAW, "branding/theme_17_icon_emblem_1x1.png")).convert("RGB"), dtype=np.float32)
    patch = ic[872:936, 872:936]
    border = np.concatenate([patch[0, :], patch[-1, :], patch[:, 0], patch[:, -1]], axis=0)
    bg = np.median(border, axis=0)
    star_64 = ((patch - bg) / np.maximum(255.0 - bg, 1.0)).mean(axis=2)
    star_64[star_64 < 0.015] = 0.0
    return np.clip(star_64, 0.0, 0.92)


def unblend_star_rgb(arr_f: np.ndarray, star_alpha: np.ndarray, y0: int, x0: int, scale: float = 1.0) -> np.ndarray:
    sh, sw = star_alpha.shape
    y1, x1 = y0 + sh, x0 + sw
    out = arr_f.copy()
    patch = out[y0:y1, x0:x1]
    a = np.clip(star_alpha * scale, 0.0, 0.92)[:, :, None]
    mask = a > 0.012
    restored = (patch - 255.0 * a) / np.maximum(1.0 - a, 0.08)
    out[y0:y1, x0:x1] = np.where(mask, np.clip(restored, 0.0, 255.0), patch)
    return out


def clean_rgba_star_64(im: Image.Image, star_64: np.ndarray) -> Image.Image:
    """Surgically removes the Gemini 4-point star at [h-152:h-88, w-152:w-88] on RGBA fighters, VFX, and emblems."""
    arr = np.array(im.convert("RGBA"), dtype=np.float32)
    h, w, _ = arr.shape
    y0, x0 = h - 152, w - 152
    if y0 < 0 or x0 < 0 or y0 + 64 > h or x0 + 64 > w:
        return im

    # 1. Remove any isolated floating component inside a padded 88x88 box around the star
    by0, bx0 = max(0, y0 - 12), max(0, x0 - 12)
    by1, bx1 = min(h, y0 + 76), min(w, x0 + 76)
    roi = arr[by0:by1, bx0:bx1, 3] > 10
    rh, rw = roi.shape
    keep = np.zeros_like(roi)
    q = collections.deque()
    for x in range(rw):
        if roi[0, x] and not keep[0, x]: keep[0, x] = True; q.append((0, x))
        if roi[rh - 1, x] and not keep[rh - 1, x]: keep[rh - 1, x] = True; q.append((rh - 1, x))
    for y in range(rh):
        if roi[y, 0] and not keep[y, 0]: keep[y, 0] = True; q.append((y, 0))
        if roi[y, rw - 1] and not keep[y, rw - 1]: keep[y, rw - 1] = True; q.append((y, rw - 1))
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < rh and 0 <= nx < rw and roi[ny, nx] and not keep[ny, nx]:
                keep[ny, nx] = True
                q.append((ny, nx))
    floating = roi & (~keep)
    arr[by0:by1, bx0:bx1, 3] = np.where(floating, 0.0, arr[by0:by1, bx0:bx1, 3])

    # 2. For any remaining star pixels overlapping solid or semi-transparent artwork at [y0:y0+64, x0:x0+64]:
    #    wipe low-alpha star residue (<0.42) and unblend star_64 over solid art (>=0.42)
    patch = arr[y0:y0 + 64, x0:x0 + 64]
    a_obs = patch[:, :, 3] / 255.0
    is_star = star_64 > 0.015
    over_empty = is_star & (a_obs < 0.42)
    over_art = is_star & (~over_empty)
    patch[:, :, 3] = np.where(over_empty, 0.0, patch[:, :, 3])
    a3 = star_64[:, :, None]
    restored = (patch[:, :, :3] - 255.0 * a3) / np.maximum(1.0 - a3, 0.08)
    patch[:, :, :3] = np.where(over_art[:, :, None], np.clip(restored, 0.0, 255.0), patch[:, :, :3])
    arr[y0:y0 + 64, x0:x0 + 64] = patch
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")


def flood_fill_bg_color(rgb_u8: np.ndarray, dist_thresh: float = 28.0) -> np.ndarray:
    h, w, _ = rgb_u8.shape
    border = np.concatenate([rgb_u8[0, :], rgb_u8[-1, :], rgb_u8[:, 0], rgb_u8[:, -1]], axis=0).astype(np.float32)
    ref = np.median(border, axis=0)
    diff = np.sqrt(np.sum((rgb_u8.astype(np.float32) - ref[None, None, :]) ** 2, axis=2))
    is_bg_cand = diff <= dist_thresh

    bg = np.zeros((h, w), dtype=bool)
    q = collections.deque()
    for x in range(w):
        if is_bg_cand[0, x] and not bg[0, x]:
            bg[0, x] = True; q.append((0, x))
        if is_bg_cand[h - 1, x] and not bg[h - 1, x]:
            bg[h - 1, x] = True; q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not bg[y, 0]:
            bg[y, 0] = True; q.append((y, 0))
        if is_bg_cand[y, w - 1] and not bg[y, w - 1]:
            bg[y, w - 1] = True; q.append((y, w - 1))
    while q:
        y, x = q.popleft()
        if y > 0 and is_bg_cand[y - 1, x] and not bg[y - 1, x]: bg[y - 1, x] = True; q.append((y - 1, x))
        if y + 1 < h and is_bg_cand[y + 1, x] and not bg[y + 1, x]: bg[y + 1, x] = True; q.append((y + 1, x))
        if x > 0 and is_bg_cand[y, x - 1] and not bg[y, x - 1]: bg[y, x - 1] = True; q.append((y, x - 1))
        if x + 1 < w and is_bg_cand[y, x + 1] and not bg[y, x + 1]: bg[y, x + 1] = True; q.append((y, x + 1))
    return bg


def key_dark_emblem_bg(im: Image.Image, dist_thresh: float = 28.0) -> Image.Image:
    rgb_u8 = np.array(im.convert("RGB"))
    bg = flood_fill_bg_color(rgb_u8, dist_thresh=dist_thresh)
    fg = (~bg).astype(np.uint8) * 255
    soft = np.array(Image.fromarray(fg, mode="L").filter(ImageFilter.GaussianBlur(radius=1.0)), dtype=np.float32) / 255.0
    alpha = np.where(bg, 0.0, np.clip(soft * 1.35, 0.0, 1.0))
    rgba = np.zeros((rgb_u8.shape[0], rgb_u8.shape[1], 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb_u8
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


def crisp_sharpen(im: Image.Image, percent: int = 82) -> Image.Image:
    return im.filter(ImageFilter.UnsharpMask(radius=1.0, percent=percent, threshold=3))


def make_combat_avatar(char_rgba: Image.Image, accent_hex: str) -> Image.Image:
    """Builds a crisp 256x256 upper-body combat portrait centered horizontally on the fighter's head band."""
    cropped = tight_crop_rgba(char_rgba, pad=4)
    cw, ch = cropped.size
    crop_h = max(1, int(ch * 0.52))
    upper = cropped.crop((0, 0, cw, crop_h))

    # Locate the horizontal center of the head/face inside the top [6%..28%] band
    # so wide flowing capes or trailing cloaks never push the face off-center
    ua = np.array(upper.getchannel("A"))
    hy0, hy1 = int(ch * 0.05), max(int(ch * 0.05) + 1, int(ch * 0.28))
    head_band = ua[hy0:min(hy1, crop_h), :]
    hys, hxs = np.where(head_band > 40)
    if len(hxs):
        head_cx = float(np.median(hxs))
    else:
        _, xs_all = np.where(ua > 20)
        head_cx = float(np.median(xs_all)) if len(xs_all) else cw / 2.0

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

    # Scale uniformly by upper-body height so every portrait has consistent hero framing
    scale = 252.0 / max(1, crop_h)
    nw, nh = max(1, round(cw * scale)), max(1, round(crop_h * scale))
    upper_r = upper.resize((nw, nh), Image.LANCZOS)
    px = round(128 - head_cx * scale)
    py = 8
    # Alpha-composite safely even when px is negative or > 0 (wide capes extend off canvas cleanly)
    layer = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    layer.paste(upper_r, (px, py))
    bg = Image.alpha_composite(bg, layer)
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


ANIME_PASSIVE_TACTICAL = [
    ("Xu Thùng Bất Bại", "Tăng 10% sát thương đòn đánh khi giữ chuỗi Combo ≥ 2.", "Nút Bấm Tốc Độ", "Nạp thêm 6% thanh Nộ mỗi lượt trả lời đúng liên tiếp."),
    ("Ý Chí Phiêu Lưu", "Tăng 10% tốc độ phản xạ và độ ổn định sát thương.", "Trang Truyện Mở Lối", "Trả lời nhanh dưới 35% thời gian tăng thêm sát thương."),
    ("Nhịp Điệu Cao Su", "Giảm 12% sát thương nhận vào từ đòn phản công.", "Bật Nảy Loài Cổ", "Tăng lực phá giáp khi giải đúng câu hỏi mức Trung Bình."),
    ("Phản Xạ Esports", "Tăng 12% sát thương chí mạng khi trả lời siêu tốc PERFECT.", "Kêu Gọi Giao Tranh", "Tích thêm 8% Nộ sau mỗi câu hỏi mức Khó."),
    ("Mực Đậm Phá Khung", "Mỗi lượt đúng tích thêm 4% uy lực cho đòn kế tiếp.", "Chuyển Cảnh Bất Ngờ", "Đòn đánh đạt Combo x3 gây thêm sát thương xuyên giáp."),
    ("Thủy Mặc Tĩnh Tâm", "Phản đòn sắc bén, tăng 12% sát thương khi máu dưới 60%.", "Vẽ Nét Kiếm Khí", "Hóa giải một phần phòng thủ đối thủ ở câu hỏi Khó."),
    ("Nhiệt Huyết Shonen", "Càng giữ chuỗi Combo dài, tốc độ tích Nộ càng tăng mạnh.", "Bộc Phát Giới Hạn", "Tăng 15% sát thương đòn Tuyệt chiêu khi Nộ đầy 100%."),
    ("Giáp Thánh Nhiệm Vụ", "Giảm 12% sát thương nhận vào trong suốt trận đấu.", "Hào Quang Hộ Mệnh", "Hồi phục nhẹ tinh thần và gia tăng sức chống chịu."),
    ("Cấu Trúc Đa Giác", "Tăng 10% khả năng xuyên giáp trên mọi đòn tầm trung.", "Xoay Góc Máy 3D", "Đòn PERFECT cộng thêm 12% điểm thanh Nộ."),
    ("Khối Vuông Vững Chắc", "Phòng thủ kiên cố, giảm mạnh sát thương chí mạng nhận vào.", "Đặt Khối Chiến Thuật", "Đòn trọng kích mức Khó gây thêm chấn động phá giáp."),
    ("Tính Toán Lượt Đi", "Tăng 12% uy lực khi giải đúng câu hỏi mức Trung Bình & Khó.", "Bẫy Thẻ Bài", "Tích thêm Nộ mỗi khi phá vỡ chuỗi Combo của đối thủ."),
    ("Áo Choàng Đêm Đen", "Tăng 12% sát thương chí mạng khi đối thủ còn nhiều máu.", "Nhảy Tầng Công Lý", "Đòn PERFECT xuyên thủng hoàn toàn lớp phòng thủ."),
    ("Lò Phản Ứng Mecha", "Tích tụ năng lượng plasma tăng dần 5% công kích mỗi lượt.", "Khóa Mục Tiêu Quỹ Đạo", "Tăng mạnh uy lực đòn tầm xa và Tuyệt chiêu."),
    ("Bước Chân Bóng Đổ", "Tăng 10% tốc độ ra đòn và sát thương liên hoàn.", "Lồng Đèn Dẫn Lối", "Trả lời nhanh liên tiếp nạp đầy thanh Nộ nhanh hơn."),
    ("Bàn Tay Sáng Tạo", "Cân bằng toàn diện công, thủ, tốc độ và trí tuệ.", "Hợp Lưu Đa Vũ Trụ", "Tăng 15% sát thương đòn Tuyệt chiêu cuối cùng."),
]

LIT_PASSIVE_TACTICAL = [
    ("Ký Ức Thư Viện", "Tăng 10% uy lực chiêu thức khi duy trì chuỗi Combo ≥ 2.", "Mục Lục Điểm Ảnh", "Nạp thêm 6% thanh Nộ mỗi lượt trả lời đúng liên tiếp."),
    ("Vần Thơ Lãng Du", "Tăng tốc độ tích Nộ thêm 8% sau mỗi lượt trả lời nhanh.", "Khúc Ca Mùa Gió", "Chuỗi Combo x3 cộng thêm 12% sát thương liên kích."),
    ("Mặt Nạ Hai Sắc", "Giảm 12% sát thương nhận vào và ổn định thế thủ.", "Đảo Chiều Kịch Bản", "Tăng khả năng phá giáp ở các câu hỏi mức Trung Bình."),
    ("Ngòi Bút Hiện Thực", "Tăng 12% sát thương khi giải đúng câu hỏi độ khó Khó.", "Bản In Độc Quyền", "Đòn đánh PERFECT cộng thêm sát thương chí mạng."),
    ("Áo Choàng Bóng Đêm", "Tăng 12% tỷ lệ chí mạng khi trả lời dưới 30% thời gian.", "Thẻ Bài Đánh Cắp", "Xuyên thủng phòng thủ đối thủ sau đòn PERFECT."),
    ("Thi Họa Giao Hòa", "Giữ độ chính xác cao sẽ tăng 12% uy lực kiếm mực.", "Đường Thi Phản Kích", "Tăng sức sát thương phản công khi bị ép góc."),
    ("Ấn Ký Trang Sách", "Tăng 12% công kích phép thuật trên câu hỏi Vừa & Khó.", "Triệu Hồi Cổ Ngữ", "Mỗi lượt đúng liên tiếp cộng thêm 8% điểm Nộ."),
    ("Lời Thề Hiệp Sĩ", "Giảm 12% sát thương nhận vào khi HP xuống dưới 50%.", "Xung Phong Cối Xay", "Đòn trọng kích gây thêm hiệu ứng phá giáp mạnh."),
    ("Hoa Hồng Tinh Tú", "Cân bằng công thủ và giữ vững chuỗi Combo ổn định.", "Ánh Sao Dẫn Đường", "Tăng thêm điểm Nộ khi trả lời chính xác câu hỏi Khó."),
    ("Kho Tàng Xếp Lớp", "Phòng thủ kiên cố, chống đỡ hiệu quả đòn phản công.", "Bức Tường Sách Cổ", "Tăng 10% sát thương phá phòng thủ ở đòn tầm trung."),
    ("Khinh Khí Phiêu Lưu", "Tăng 10% tốc độ ra đòn và ổn định sát thương mọi lượt.", "Hơi Nước Viễn Chinh", "Trả lời siêu tốc < 30% thời gian tăng mạnh sát thương."),
    ("Óc Suy Luận Sắc Bén", "Phát hiện điểm yếu đối thủ, tăng 14% sát thương chí mạng.", "Kính Lúp Phá Án", "Câu hỏi mức Khó gây thêm sát thương xuyên giáp."),
    ("Bản Lĩnh Đại Dương", "Càng về cuối hiệp, sức mạnh đòn đánh càng bùng nổ.", "Sóng Thần Hải Trình", "Tăng mạnh uy lực trọng kích và khả năng đẩy lùi."),
    ("Màn Đêm Gothic", "Tăng 12% sát thương dồn khi chuỗi Combo đạt mốc x3.", "Khúc Dạ Hành", "Nạp thêm 10% Nộ mỗi khi kích hoạt đòn PERFECT."),
    ("Sợi Chỉ Cổ Tích", "Cân bằng toàn diện giữa tấn công, phòng thủ và trí tuệ.", "Hộp Nhạc Khải Hoàn", "Tăng 15% uy lực đòn Tuyệt chiêu khi Nộ đầy 100%."),
]


def main() -> None:
    t0 = time.time()
    os.makedirs(QA_DIR, exist_ok=True)
    for fld in ("anime", "literature"):
        for sub in ("chars", "avatars", "arenas", "vfx"):
            os.makedirs(os.path.join(ROOT, f"client/public/assets/fields/{fld}/{sub}"), exist_ok=True)

    # ================================================================
    # 1. AUDIO: Encode new BGM + Ult SFX & optimize ALL 18 BGM tracks to 64k stereo
    #    (keeps Cloud Run Starter Tier source tarball comfortably under 250 MiB!)
    # ================================================================
    print("=== [1/5] Checking BGM (64k stereo across all 18 tracks) & Tier 3 Ult SFX ===", flush=True)
    music_dir = os.path.join(ROOT, "client/public/assets/music")
    if not os.path.exists(os.path.join(music_dir, "anime.mp3")):
        transcode_audio(os.path.join(ANIME_RAW, "Multiverse Arena.mp3"), os.path.join(music_dir, "anime.mp3"), "64k")
    if not os.path.exists(os.path.join(music_dir, "literature.mp3")):
        transcode_audio(os.path.join(VANHOC_RAW, "Pages Of Valor.mp3"), os.path.join(music_dir, "literature.mp3"), "64k")
    for mp3 in sorted(glob.glob(os.path.join(music_dir, "*.mp3"))):
        if os.path.getsize(mp3) > 1_650_000:
            transcode_audio(mp3, mp3, "64k")
    total_music_mb = sum(os.path.getsize(p) for p in glob.glob(os.path.join(music_dir, "*.mp3"))) / (1024 * 1024)
    print(f"  All 18 BGM tracks ready -> {total_music_mb:.2f} MB total ✓", flush=True)

    ult16 = os.path.join(ROOT, "client/public/assets/sfx/tier3/sfx_ult_16_game_anime.mp3")
    ult17 = os.path.join(ROOT, "client/public/assets/sfx/tier3/sfx_ult_17_van_hoc_kinh_dien.mp3")
    if not os.path.exists(ult16):
        transcode_audio(os.path.join(ANIME_RAW, "Anime.wav"), ult16, "160k")
    if not os.path.exists(ult17):
        transcode_audio(os.path.join(VANHOC_RAW, "litte.wav"), ult17, "160k")
    print("  Tier 3 Ult SFX 16 (anime) & 17 (literature) ready ✓", flush=True)

    # ================================================================
    # 2. QUESTIONS: Normalize 5,000 Anime + 5,000 Literature questions
    # ================================================================
    print("=== [2/5] Verifying 10,000 curated questions (5,000 Anime + 5,000 Literature) ===", flush=True)
    n_anime = normalize_questions(
        os.path.join(ANIME_RAW, "kho_cau_hoi_game_anime_truyen_tranh_tron_bo_5000_cau/game_anime_truyen_tranh_tong_hop_5000_cau.json"),
        os.path.join(ROOT, "client/public/data/questions/anime.json"),
        "anime",
    )
    n_lit = normalize_questions(
        os.path.join(VANHOC_RAW, "kho_cau_hoi_van_hoc_kinh_dien_tron_bo_5000_cau/van_hoc_kinh_dien_tron_bo_5000_cau.json"),
        os.path.join(ROOT, "client/public/data/questions/literature.json"),
        "literature",
    )
    print(f"  Validated {n_anime} Anime + {n_lit} Literature questions ✓", flush=True)

    # ================================================================
    # 3. LOAD EXACT GEMINI STAR ALPHA TEMPLATES (exact 64x64 + 96x96)
    # ================================================================
    star_96 = load_canonical_star_alpha()
    star_64 = load_exact_star_64()
    print(f"  Exact star templates ready: 96x96 max={star_96.max():.3f}, exact 64x64 max={star_64.max():.4f}", flush=True)

    # ================================================================
    # 4. PROCESS THEME #16: GAME, ANIME & COMICS ('anime')
    # ================================================================
    print("=== [3/5] Processing Theme #16: Game, Anime & Comics (15 chars, 15 avatars, 30 VFX, 15 arenas, branding) ===", flush=True)
    anime_man = json.load(open(os.path.join(ANIME_RAW, "theme_16_assets_manifest.json"), encoding="utf-8"))
    anime_fighters = anime_man["fighters"]
    assert len(anime_fighters) == 15

    anime_out_chars, anime_out_avatars, anime_out_arenas = [], [], []
    for idx, f in enumerate(anime_fighters, start=1):
        tag = f"{idx:02d}"
        resample = Image.NEAREST if idx in PIXEL_ART_STYLES else Image.LANCZOS

        # Fighter sprite (1024x1024 RGBA -> surgically remove star at [872:936, 872:936] BEFORE crop/avatar)
        c_raw = Image.open(os.path.join(ANIME_RAW, f["assets"]["fighter_sprite"]["path"])).convert("RGBA")
        c_raw = clean_rgba_star_64(c_raw, star_64)
        av_im = make_combat_avatar(c_raw, ANIME_PALETTE[idx - 1])
        av_out = os.path.join(ROOT, f"client/public/assets/fields/anime/avatars/c{tag}.webp")
        av_im.save(av_out, "WEBP", quality=86, method=4)
        anime_out_avatars.append(av_out)

        c_crop = tight_crop_rgba(c_raw, pad=10)
        cw, ch = c_crop.size
        nh = 840
        nw = max(1, round(cw * (nh / ch)))
        c_out = os.path.join(ROOT, f"client/public/assets/fields/anime/chars/c{tag}.webp")
        c_crop.resize((nw, nh), resample).save(c_out, "WEBP", quality=82, method=4)
        anime_out_chars.append(c_out)

        # Basic VFX (1344x756 RGBA -> clean star -> tight crop -> max 640x360)
        b_raw = Image.open(os.path.join(ANIME_RAW, f["assets"]["vfx_basic"]["path"])).convert("RGBA")
        b_raw = clean_rgba_star_64(b_raw, star_64)
        b_crop = tight_crop_rgba(b_raw, pad=12)
        bw, bh = b_crop.size
        tbw = 640
        tbh = max(120, round(bh * (tbw / bw)))
        if tbh > 360:
            tbh = 360; tbw = max(1, round(bw * (tbh / bh)))
        b_crop.resize((tbw, tbh), resample).save(
            os.path.join(ROOT, f"client/public/assets/fields/anime/vfx/basic_{tag}.webp"), "WEBP", quality=78, method=4
        )

        # Ultimate VFX (1344x756 RGBA -> clean star -> tight crop -> max 960x540)
        u_raw = Image.open(os.path.join(ANIME_RAW, f["assets"]["vfx_ultimate"]["path"])).convert("RGBA")
        u_raw = clean_rgba_star_64(u_raw, star_64)
        u_crop = tight_crop_rgba(u_raw, pad=14)
        uw, uh = u_crop.size
        sc = min(960 / max(1, uw), 540 / max(1, uh))
        u_crop.resize((max(1, round(uw * sc)), max(1, round(uh * sc))), resample).save(
            os.path.join(ROOT, f"client/public/assets/fields/anime/vfx/ult_{tag}.webp"), "WEBP", quality=76, method=4
        )

        # Arena (1344x756 -> unblend exact 64x64 star at [604:668, 1192:1256] -> 1920x909 sharp + 640x303 thumb)
        a_arr = np.array(Image.open(os.path.join(ANIME_RAW, f["assets"]["arena_bg"]["path"])).convert("RGB"), dtype=np.float32)
        a_clean = unblend_star_rgb(a_arr, star_64, 604, 1192, scale=0.98)
        a_im = cover_crop(Image.fromarray(a_clean.astype(np.uint8), mode="RGB"), 1920, 909, resample)
        if idx not in PIXEL_ART_STYLES:
            a_im = crisp_sharpen(a_im, percent=80)
        a_out = os.path.join(ROOT, f"client/public/assets/fields/anime/arenas/a{tag}.webp")
        a_im.save(a_out, "WEBP", quality=78, method=4)
        a_im.resize((640, 303), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/anime/arenas/a{tag}_thumb.webp"), "WEBP", quality=76, method=4
        )
        anime_out_arenas.append(a_out)

    # Anime Branding: Icon, Cover Banner, Loading Screen
    a_icon_raw = clean_rgba_star_64(
        Image.open(os.path.join(ANIME_RAW, "branding/theme_16_logo_emblem_1x1.png")).convert("RGBA"), star_64
    )
    a_icon = tight_crop_rgba(a_icon_raw, pad=16)
    a_icon.resize((512, 512), Image.LANCZOS).save(
        os.path.join(ROOT, "client/public/assets/neo_comic/icons/anime.webp"), "WEBP", quality=90, method=4
    )

    a_ban_arr = np.array(Image.open(os.path.join(ANIME_RAW, "branding/theme_16_banner_keyart_16x9.png")).convert("RGB"), dtype=np.float32)
    a_ban_clean = unblend_star_rgb(a_ban_arr, star_64, 604, 1192, scale=0.98)
    # Trim dark top/bottom letterbox bars (bright art spans y=[92..663])
    a_ban_im = Image.fromarray(a_ban_clean[92:663, :].astype(np.uint8), mode="RGB")
    crisp_sharpen(cover_crop(a_ban_im, 1152, 640), 75).save(
        os.path.join(ROOT, "client/public/assets/neo_comic/covers/anime.webp"), "WEBP", quality=86, method=4
    )

    a_load_arr = np.array(Image.open(os.path.join(ANIME_RAW, "branding/theme_16_loading_screen_16x9.png")).convert("RGB"), dtype=np.float32)
    a_load_clean = unblend_star_rgb(a_load_arr, star_64, 604, 1192, scale=0.98)
    a_load = crisp_sharpen(cover_crop(Image.fromarray(a_load_clean.astype(np.uint8), mode="RGB"), 2280, 1080), 75)
    a_load.save(
        os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_16_game_anime_19x9.webp"), "WEBP", quality=84, method=4
    )
    print("  Theme #16 (Game, Anime & Comics) processed cleanly ✓", flush=True)

    # ================================================================
    # 5. PROCESS THEME #17: WORLD LITERATURE & CLASSICS ('literature')
    # ================================================================
    print("=== [4/5] Processing Theme #17: World Literature & Classics (15 chars, 15 avatars, 30 VFX, 15 arenas, branding) ===", flush=True)
    lit_man = json.load(open(os.path.join(VANHOC_RAW, "theme_17_assets_manifest.json"), encoding="utf-8"))
    lit_fighters = lit_man["fighters"]
    assert len(lit_fighters) == 15

    lit_out_chars, lit_out_avatars, lit_out_arenas = [], [], []
    for idx, f in enumerate(lit_fighters, start=1):
        tag = f"{idx:02d}"
        resample = Image.NEAREST if idx in PIXEL_ART_STYLES else Image.LANCZOS

        # Fighter sprite (1024x1024 RGBA -> surgically remove star BEFORE crop/avatar)
        c_raw = Image.open(os.path.join(VANHOC_RAW, f["assets"]["fighter"]["path"])).convert("RGBA")
        c_raw = clean_rgba_star_64(c_raw, star_64)
        av_im = make_combat_avatar(c_raw, LIT_PALETTE[idx - 1])
        av_out = os.path.join(ROOT, f"client/public/assets/fields/literature/avatars/c{tag}.webp")
        av_im.save(av_out, "WEBP", quality=86, method=4)
        lit_out_avatars.append(av_out)

        c_crop = tight_crop_rgba(c_raw, pad=10)
        cw, ch = c_crop.size
        nh = 840
        nw = max(1, round(cw * (nh / ch)))
        c_out = os.path.join(ROOT, f"client/public/assets/fields/literature/chars/c{tag}.webp")
        c_crop.resize((nw, nh), resample).save(c_out, "WEBP", quality=82, method=4)
        lit_out_chars.append(c_out)

        # Basic VFX (1024x1024 RGBA -> clean star -> tight crop -> max 640x360)
        b_raw = Image.open(os.path.join(VANHOC_RAW, f["assets"]["vfx_basic"]["path"])).convert("RGBA")
        b_raw = clean_rgba_star_64(b_raw, star_64)
        b_crop = tight_crop_rgba(b_raw, pad=12)
        bw, bh = b_crop.size
        tbw = 640
        tbh = max(120, round(bh * (tbw / bw)))
        if tbh > 360:
            tbh = 360; tbw = max(1, round(bw * (tbh / bh)))
        b_crop.resize((tbw, tbh), resample).save(
            os.path.join(ROOT, f"client/public/assets/fields/literature/vfx/basic_{tag}.webp"), "WEBP", quality=78, method=4
        )

        # Ultimate VFX (1024x1024 RGBA -> clean star -> tight crop -> max 960x540)
        u_raw = Image.open(os.path.join(VANHOC_RAW, f["assets"]["vfx_ultimate"]["path"])).convert("RGBA")
        u_raw = clean_rgba_star_64(u_raw, star_64)
        u_crop = tight_crop_rgba(u_raw, pad=14)
        uw, uh = u_crop.size
        sc = min(960 / max(1, uw), 540 / max(1, uh))
        u_crop.resize((max(1, round(uw * sc)), max(1, round(uh * sc))), resample).save(
            os.path.join(ROOT, f"client/public/assets/fields/literature/vfx/ult_{tag}.webp"), "WEBP", quality=76, method=4
        )

        # Arena (1344x756 -> unblend exact 64x64 star at [604:668, 1192:1256] -> 1920x909 sharp + 640x303 thumb)
        a_arr = np.array(Image.open(os.path.join(VANHOC_RAW, f["assets"]["arena"]["path"])).convert("RGB"), dtype=np.float32)
        a_clean = unblend_star_rgb(a_arr, star_64, 604, 1192, scale=0.98)
        a_im = cover_crop(Image.fromarray(a_clean.astype(np.uint8), mode="RGB"), 1920, 909, resample)
        if idx not in PIXEL_ART_STYLES:
            a_im = crisp_sharpen(a_im, percent=80)
        a_out = os.path.join(ROOT, f"client/public/assets/fields/literature/arenas/a{tag}.webp")
        a_im.save(a_out, "WEBP", quality=78, method=4)
        a_im.resize((640, 303), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/literature/arenas/a{tag}_thumb.webp"), "WEBP", quality=76, method=4
        )
        lit_out_arenas.append(a_out)

    # Literature Branding: Icon (unblend exact star_64 + key uniform dark purple bg), Cover Banner (2688x1512), Loading Screen (1493x640 unblend exact star_64)
    l_icon_arr = np.array(Image.open(os.path.join(VANHOC_RAW, "branding/theme_17_icon_emblem_1x1.png")).convert("RGB"), dtype=np.float32)
    l_icon_clean = unblend_star_rgb(l_icon_arr, star_64, 872, 872, scale=1.0)
    l_icon_rgba = key_dark_emblem_bg(Image.fromarray(l_icon_clean.astype(np.uint8), mode="RGB"), dist_thresh=30.0)
    l_icon_rgba = clean_rgba_star_64(l_icon_rgba, star_64)
    l_icon_rgba = tight_crop_rgba(l_icon_rgba, pad=20).resize((512, 512), Image.LANCZOS)
    l_icon_rgba.save(os.path.join(ROOT, "client/public/assets/neo_comic/icons/literature.webp"), "WEBP", quality=90, method=4)

    l_ban_arr = np.array(Image.open(os.path.join(VANHOC_RAW, "branding/theme_17_banner_keyart_16x9.png")).convert("RGB"), dtype=np.float32)
    l_ban_clean = unblend_star_rgb(l_ban_arr, star_96, 1352, 2528, scale=1.0)
    crisp_sharpen(cover_crop(Image.fromarray(l_ban_clean.astype(np.uint8), mode="RGB"), 1152, 640), 75).save(
        os.path.join(ROOT, "client/public/assets/neo_comic/covers/literature.webp"), "WEBP", quality=86, method=4
    )

    l_load_arr = np.array(Image.open(os.path.join(VANHOC_RAW, "branding/theme_17_loading_screen_19x9.png")).convert("RGB"), dtype=np.float32)
    l_load_clean = unblend_star_rgb(l_load_arr, star_64, 488, 1341, scale=1.0)
    crisp_sharpen(cover_crop(Image.fromarray(l_load_clean.astype(np.uint8), mode="RGB"), 2280, 1080), 75).save(
        os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_17_van_hoc_kinh_dien_19x9.webp"), "WEBP", quality=84, method=4
    )
    print("  Theme #17 (World Literature & Classics) processed cleanly ✓", flush=True)

    # ================================================================
    # 6. UPDATE client/public/data/assets_catalog.json (17 fields, 255 chars, 249 arenas)
    # ================================================================
    print("=== [5/5] Updating assets_catalog.json (17 fields, 255 chars, 249 arenas) ===", flush=True)
    catalog = json.load(open(CATALOG_PATH, encoding="utf-8"))
    catalog["characters"] = [c for c in catalog["characters"] if c["field"] not in ("anime", "literature")]
    catalog["arenas"] = [a for a in catalog["arenas"] if a["field"] not in ("anime", "literature")]

    def append_field_entries(field_id: str, fighters_list: list, passive_list: list, palette: list, mid_prefix: str, heavy_suffix: str):
        catalog["vfx"][field_id] = []
        for idx, f in enumerate(fighters_list, start=1):
            tag = f"{idx:02d}"
            name_vi = f["name_vi"]
            world_vi = f["world_vi"]
            role_vi = f["role_vi"]
            style_name = f["art_style_name"]
            basic_name = f["basic_vfx_name_vi"]
            ult_name = f["ultimate_vfx_name_vi"]
            arena_name = f["arena_name_vi"]
            p_name, p_desc, t_name, t_desc = passive_list[idx - 1]
            atk = 78 + ((idx * 7) % 17)
            dfn = 76 + ((idx * 5) % 17)
            spd = 76 + ((idx * 11) % 17)
            iq = 80 + ((idx * 3) % 16)
            short_world = world_vi.split("(")[0].split("&")[0].strip()
            moves = [
                basic_name,
                f"{mid_prefix} {short_world}",
                f"{name_vi.split()[0]} {heavy_suffix}",
                ult_name,
            ]
            catalog["characters"].append({
                "id": f"{field_id}:c{tag}",
                "field": field_id,
                "name": name_vi,
                "title": f"{role_vi} • {world_vi}",
                "bio": f"Chiến binh đại diện cho {world_vi} theo phong cách mỹ thuật {style_name}, làm chủ chiêu thức {basic_name} và tuyệt kỹ {ult_name}.",
                "image": f"assets/fields/{field_id}/chars/c{tag}.webp",
                "avatar": f"assets/fields/{field_id}/avatars/c{tag}.webp",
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
                    f"/assets/fields/{field_id}/vfx/basic_{tag}.webp",
                    f"/assets/fields/{field_id}/vfx/ult_{tag}.webp",
                ],
            })
            catalog["arenas"].append({
                "id": f"{field_id}:a{tag}",
                "field": field_id,
                "name": arena_name,
                "desc": f"Đấu trường {arena_name} tái hiện thế giới {world_vi} theo phong cách {style_name}.",
                "image": f"assets/fields/{field_id}/arenas/a{tag}.webp",
                "thumb": f"assets/fields/{field_id}/arenas/a{tag}_thumb.webp",
                "free": idx <= 4,
                "price": 0 if idx <= 4 else 250,
            })
            col = palette[idx - 1]
            catalog["vfx"][field_id].append({"file": f"/assets/fields/{field_id}/vfx/basic_{tag}.webp", "shape": "slash", "color": col})
            catalog["vfx"][field_id].append({"file": f"/assets/fields/{field_id}/vfx/ult_{tag}.webp", "shape": "beam", "color": col})

    append_field_entries("anime", anime_fighters, ANIME_PASSIVE_TACTICAL, ANIME_PALETTE, "Liên Kích", "Bùng Nổ")
    append_field_entries("literature", lit_fighters, LIT_PASSIVE_TACTICAL, LIT_PALETTE, "Chương Hồi", "Kinh Điển")

    with open(CATALOG_PATH, "w", encoding="utf-8") as f:
        json.dump(catalog, f, ensure_ascii=False, indent=2)

    print(
        f"DONE in {time.time()-t0:.1f}s -> Catalog now has {len(catalog['characters'])} chars & {len(catalog['arenas'])} arenas!",
        flush=True,
    )

    # Visual QA Contact Sheets
    def make_grid(files, out_path, cols=5, rows=3, cw=260, ch=220, bg_col=(36, 52, 84, 255)):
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

    make_grid(anime_out_chars, os.path.join(QA_DIR, "qa_anime_chars.png"), 5, 3, 240, 260)
    make_grid(anime_out_avatars, os.path.join(QA_DIR, "qa_anime_avatars.png"), 5, 3, 200, 220)
    make_grid(anime_out_arenas, os.path.join(QA_DIR, "qa_anime_arenas.png"), 5, 3, 300, 170)
    make_grid(lit_out_chars, os.path.join(QA_DIR, "qa_lit_chars.png"), 5, 3, 240, 260)
    make_grid(lit_out_avatars, os.path.join(QA_DIR, "qa_lit_avatars.png"), 5, 3, 200, 220)
    make_grid(lit_out_arenas, os.path.join(QA_DIR, "qa_lit_arenas.png"), 5, 3, 300, 170)

    brand_files = [
        os.path.join(ROOT, "client/public/assets/neo_comic/icons/anime.webp"),
        os.path.join(ROOT, "client/public/assets/neo_comic/covers/anime.webp"),
        os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_16_game_anime_19x9.webp"),
        os.path.join(ROOT, "client/public/assets/neo_comic/icons/literature.webp"),
        os.path.join(ROOT, "client/public/assets/neo_comic/covers/literature.webp"),
        os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_17_van_hoc_kinh_dien_19x9.webp"),
    ]
    make_grid(brand_files, os.path.join(QA_DIR, "qa_branding_loading.png"), 3, 2, 420, 240)
    print("Saved all 7 visual QA contact sheets in /tmp/av_audit/ ✓", flush=True)


if __name__ == "__main__":
    main()
