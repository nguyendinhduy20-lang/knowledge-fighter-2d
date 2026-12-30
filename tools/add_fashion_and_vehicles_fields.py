#!/usr/bin/env python3
"""
Process complete Theme #18 (Fine Arts & Classic Fashion -> 'fashion') and
Theme #19 (Vehicles, Aviation & Speed -> 'vehicles') from Google Drive masters
into production WebP, MP3, JSON questions, and assets_catalog.json.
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
FASH_RAW = "/home/antigravity/GAME_MOI/Fashion"
VEH_RAW = "/home/antigravity/GAME_MOI/Vehicles"
VANHOC_RAW = "/home/antigravity/GAME_MOI/Vanhoc"
CATALOG_PATH = os.path.join(ROOT, "client/public/data/assets_catalog.json")
QA_DIR = "/tmp/fv_audit"

FASHION_PALETTE = [
    "#B45309", "#EC4899", "#2563EB", "#D97706", "#EAB308",
    "#06B6D4", "#6366F1", "#EF4444", "#0284C7", "#DC2626",
    "#10B981", "#DB2777", "#F59E0B", "#8B5CF6", "#14B8A6",
]
VEHICLES_PALETTE = [
    "#0284C7", "#D97706", "#EA580C", "#E11D48", "#F59E0B",
    "#10B981", "#1D4ED8", "#EF4444", "#EC4899", "#38BDF8",
    "#F97316", "#FACC15", "#0EA5E9", "#22C55E", "#6366F1",
]

FASHION_PASSIVE_TACTICAL = [
    ("Tỷ Lệ Vàng Phục Hưng", "Tăng 10% uy lực chiêu thức khi duy trì chuỗi Combo ≥ 2.", "Ánh Sáng Chiaroscuro", "Nạp thêm 6% thanh Nộ mỗi lượt trả lời đúng liên tiếp."),
    ("Nắng Mai Sắc Cọ", "Tăng tốc độ tích Nộ thêm 8% khi trả lời nhanh dưới 35% thời gian.", "Mưa Cánh Hoa Súng", "Chuỗi Combo x3 cộng thêm 12% sát thương liên kích."),
    ("Vòng Xoáy Đêm Sao", "Tăng 12% sát thương chí mạng khi kích hoạt đòn PERFECT.", "Sóng Màu Cuồng Nhiệt", "Đòn trọng kích mức Khó cộng thêm 10% thanh Nộ."),
    ("Đường Cong Vàng Son", "Giảm 12% sát thương nhận vào từ các đòn phản công.", "Khung Tranh Kim Sắc", "Tăng khả năng phá phòng thủ ở câu hỏi mức Trung Bình."),
    ("Phong Thái Hoàng Kim", "Tăng 12% sát thương chí mạng khi đối thủ còn trên 50% HP.", "Cắt May Đế Chế", "Đòn PERFECT xuyên thủng hoàn toàn lớp phòng thủ."),
    ("Góc Cạnh Lập Thể", "Tăng 10% uy lực xuyên giáp trên mọi đòn đánh tầm trung.", "Phân Mảnh Không Gian", "Mỗi lượt đúng liên tiếp tích thêm 4% uy lực đòn kế tiếp."),
    ("Cơn Mơ Phi Thời Gian", "Hóa giải một phần sát thương chí mạng khi HP dưới 60%.", "Đồng Hồ Tan Chảy", "Đảo nhịp phản kích, tăng 12% sát thương đòn kế tiếp."),
    ("Chấm Tram Bùng Nổ", "Tăng 12% sát thương đòn đánh nhanh và tốc độ nạp Nộ.", "Khung Truyện Sắc Màu", "Đòn PERFECT cộng thêm 12% điểm thanh Nộ."),
    ("Bản Khắc Sóng Thần", "Tăng 12% uy lực chiêu thức khi giải đúng câu hỏi mức Khó.", "Mực Chàm Đại Dương", "Đòn trọng kích gây thêm chấn động phá giáp mạnh."),
    ("Sơn Mài Dát Vàng", "Phòng thủ kiên cố, giảm 12% sát thương nhận vào suốt trận.", "Lớp Son Đỏ Cổ Truyền", "Hồi phục tinh thần và tăng lực phản đòn sắc bén."),
    ("Thủy Mặc Tĩnh Tâm", "Giữ độ chính xác cao sẽ tăng 12% sát thương kiếm mực.", "Điệu Múa Bút Lông", "Chuỗi Combo x3 gây thêm sát thương xuyên giáp."),
    ("Đường Kim Kinh Đô", "Tăng 10% tốc độ ra đòn và ổn định sát thương mọi lượt.", "Ánh Đèn Sàn Diễn", "Trả lời nhanh dưới 30% thời gian tăng mạnh sát thương."),
    ("Tối Giản Chuẩn Xác", "Tăng 12% sát thương khi trả lời đúng câu hỏi mức Vừa & Khó.", "Lưới Hình Học Bauhaus", "Nạp thêm 8% Nộ mỗi khi phá chuỗi Combo đối thủ."),
    ("Phản Chiếu Kính Màu", "Phản xạ ánh sáng, giảm 12% sát thương nhận vào khi HP thấp.", "Lăng Kính Thánh Đường", "Đòn PERFECT cộng thêm sát thương chí mạng rực rỡ."),
    ("Khối Đá Cẩm Thạch", "Sức chống chịu bền bỉ, tăng 15% uy lực đòn Tuyệt chiêu.", "Nhát Đục Bất Hủ", "Đòn trọng kích gây thêm lực đẩy và phá vỡ thế thủ."),
]

VEHICLES_PASSIVE_TACTICAL = [
    ("Áp Suất Bản Vẽ Xanh", "Tăng 10% uy lực chiêu thức khi duy trì chuỗi Combo ≥ 2.", "Van Xả Hơi Chính Xác", "Nạp thêm 6% thanh Nộ mỗi lượt trả lời đúng liên tiếp."),
    ("Bánh Răng Đồng Thau", "Giảm 12% sát thương nhận vào từ các đòn phản công.", "Đầu Máy Tăng Áp", "Đòn trọng kích mức Khó gây thêm lực phá giáp mạnh."),
    ("Đôi Cánh Kinh Điển", "Tăng 10% tốc độ ra đòn và tích Nộ nhanh hơn 8%.", "Nhào Lộn Không Trung", "Trả lời dưới 35% thời gian cộng thêm sát thương xuyên giáp."),
    ("Vào Cua Đường Đèo", "Tăng 12% sát thương chí mạng khi kích hoạt đòn PERFECT.", "Drift Ánh Đèn Pha", "Chuỗi Combo x3 cộng thêm 12% sát thương liên kích."),
    ("Khí Động Học Ánh Bạc", "Tăng 12% uy lực trên các câu hỏi mức Trung Bình & Khó.", "Đường Ray Siêu Tốc", "Đòn PERFECT cộng thêm 12% điểm thanh Nộ."),
    ("Ra-đa Dẫn Đường", "Đọc trước thế trận, giảm 12% sát thương chí mạng nhận vào.", "Tín Hiệu Cất Cánh", "Nạp thêm 8% Nộ mỗi khi giải đúng câu hỏi mức Khó."),
    ("Thân Tàu Phá Sóng", "Phòng thủ kiên cố, giảm 12% sát thương nhận vào suốt trận.", "Hải Trình Vượt Bão", "Càng về cuối hiệp, uy lực đòn đánh càng bùng nổ."),
    ("Tốc Độ Hộp Đỏ F1", "Tăng 14% sát thương chí mạng khi trả lời siêu tốc PERFECT.", "Vòng Pit Tia Chớp", "Mỗi lượt đúng liên tiếp tăng 4% uy lực đòn kế tiếp."),
    ("Động Cơ Quang Học", "Tăng 12% tốc độ tích Nộ khi giữ vững chuỗi Combo.", "Vệt Sáng Xa Lộ Neon", "Đòn PERFECT xuyên thủng hoàn toàn lớp phòng thủ."),
    ("Thuận Chiều Gió Sớm", "Cân bằng công thủ và tăng độ ổn định sát thương mọi lượt.", "Lửa Ấm Khinh Khí Cầu", "Hồi phục nhẹ tinh thần và gia tăng khả năng chống chịu."),
    ("Bánh Gai Vượt Cát", "Tăng 12% sát thương phá phòng thủ ở câu hỏi mức Vừa.", "Bứt Phá Cồn Cát", "Đòn trọng kích gây thêm chấn động phá vỡ thế thủ."),
    ("Hầm Gió Siêu Xe", "Tăng 12% uy lực chiêu thức khi đối thủ còn nhiều máu.", "Tăng Áp Turbo Đôi", "Đòn đánh đạt Combo x3 tăng mạnh sát thương dồn."),
    ("Cất Cánh Mặt Biển", "Tăng 10% tốc độ ra đòn và phản công sắc bén khi HP thấp.", "Lướt Sóng Thủy Phi Cơ", "Tăng thêm điểm Nộ khi trả lời chính xác câu hỏi Khó."),
    ("Mô-men Xoắn Tức Thì", "Bứt tốc ngay lập tức, tăng 12% sát thương đòn đánh đầu tiên.", "Xung Điện Siêu Tốc", "Trả lời nhanh liên tiếp nạp đầy thanh Nộ nhanh hơn."),
    ("Vượt Bức Tường Âm", "Tăng 15% uy lực đòn Tuyệt chiêu khi thanh Nộ đầy 100%.", "Đốt Đuôi Siêu Thanh", "Đòn PERFECT gây thêm sóng xung kích xuyên giáp mạnh."),
]


def load_exact_star_64() -> np.ndarray:
    """Extracts the exact 64x64 Gemini star alpha (max=0.3081) from the flat dark-purple corner of theme_17_icon_emblem_1x1.png."""
    ic = np.array(
        Image.open(os.path.join(VANHOC_RAW, "branding/theme_17_icon_emblem_1x1.png")).convert("RGB"),
        dtype=np.float32,
    )
    patch = ic[872:936, 872:936]
    border = np.concatenate([patch[0, :], patch[-1, :], patch[:, 0], patch[:, -1]], axis=0)
    bg = np.median(border, axis=0)
    star_64 = ((patch - bg) / np.maximum(255.0 - bg, 1.0)).mean(axis=2)
    star_64[star_64 < 0.015] = 0.0
    return np.clip(star_64, 0.0, 0.92)


def unblend_star_rgb(arr_f: np.ndarray, star_alpha: np.ndarray, y0: int, x0: int, scale: float = 0.98) -> np.ndarray:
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


def tight_crop_rgba(im: Image.Image, pad: int = 8) -> Image.Image:
    a = np.array(im.getchannel("A"))
    ys, xs = np.where(a > 14)
    if len(xs) == 0:
        return im
    w, h = im.size
    return im.crop((
        max(0, int(xs.min()) - pad),
        max(0, int(ys.min()) - pad),
        min(w, int(xs.max()) + pad + 1),
        min(h, int(ys.max()) + pad + 1),
    ))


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


def crisp_sharpen(im: Image.Image, percent: int = 78) -> Image.Image:
    return im.filter(ImageFilter.UnsharpMask(radius=1.0, percent=percent, threshold=3))


def make_rounded_comic_icon(rgb_im: Image.Image, rim_hex: str, size: int = 512) -> Image.Image:
    """Frames a clean 1:1 artwork inside a rounded Neo-Comic badge with bold ink outline."""
    im = rgb_im.convert("RGBA").resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    mdraw = ImageDraw.Draw(mask)
    pad = 10
    radius = 92
    mdraw.rounded_rectangle([pad, pad, size - pad - 1, size - pad - 1], radius=radius, fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    draw = ImageDraw.Draw(out)
    r_c = int(rim_hex[1:3], 16)
    g_c = int(rim_hex[3:5], 16)
    b_c = int(rim_hex[5:7], 16)
    draw.rounded_rectangle([pad, pad, size - pad - 1, size - pad - 1], radius=radius, outline=(11, 14, 24, 255), width=16)
    draw.rounded_rectangle([pad + 12, pad + 12, size - pad - 13, size - pad - 13], radius=radius - 10, outline=(r_c, g_c, b_c, 235), width=6)
    return out


def composite_hud_rgba(hud_rgba: Image.Image, accent_hex: str) -> Image.Image:
    """Composites a pre-framed 256x256 transparent HUD bust onto a crisp dark radial-accent backdrop."""
    im = hud_rgba.convert("RGBA").resize((256, 256), Image.LANCZOS)
    r_c = int(accent_hex[1:3], 16)
    g_c = int(accent_hex[3:5], 16)
    b_c = int(accent_hex[5:7], 16)
    yy, xx = np.mgrid[0:256, 0:256]
    dist = np.sqrt(((xx - 128) / 140.0) ** 2 + ((yy - 115) / 140.0) ** 2)
    t = np.clip(1.0 - dist, 0.0, 1.0) ** 1.3
    bg_arr = np.zeros((256, 256, 4), dtype=np.uint8)
    bg_arr[:, :, 0] = np.clip(14 + t * r_c * 0.72, 0, 255).astype(np.uint8)
    bg_arr[:, :, 1] = np.clip(20 + t * g_c * 0.72, 0, 255).astype(np.uint8)
    bg_arr[:, :, 2] = np.clip(36 + t * b_c * 0.72, 0, 255).astype(np.uint8)
    bg_arr[:, :, 3] = 255
    bg = Image.fromarray(bg_arr, mode="RGBA")
    bg = Image.alpha_composite(bg, im)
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
    letter_map = {"A": 0, "B": 1, "C": 2, "D": 3}
    out = []
    seen = set()
    for i, q in enumerate(qs):
        qid = str(q.get("id") or f"{field_id}_{i+1:04d}").strip()
        if qid in seen:
            qid = f"{qid}_{i+1}"
        seen.add(qid)
        raw_opts = q.get("options")
        if isinstance(raw_opts, dict):
            opts = [str(raw_opts[k]).strip() for k in ("A", "B", "C", "D")]
        else:
            opts = [str(o).strip() for o in (raw_opts or [])]
        assert len(opts) == 4 and len({o.lower() for o in opts}) == 4, f"Invalid options in {qid}: {opts}"

        if "correct_index" in q and q["correct_index"] is not None:
            ci = int(q["correct_index"])
        else:
            ans_str = str(q.get("correct_answer", "")).strip().upper()
            assert ans_str in letter_map, f"Invalid correct_answer in {qid}: {ans_str}"
            ci = letter_map[ans_str]
        assert 0 <= ci <= 3, f"Invalid correct_index in {qid}: {ci}"

        diff = str(q.get("difficulty", "medium")).strip().lower()
        if diff not in ("easy", "medium", "hard"):
            diff = "medium"
        expl = str(q.get("explanation") or "").strip()
        if not expl:
            expl = f"Đáp án chính xác: {opts[ci]}."
        out.append({
            "id": qid,
            "theme": str(q.get("theme_name") or q.get("theme") or field_id),
            "subject_id": str(q.get("subtopic_id") or q.get("subject_id") or field_id),
            "subject_name": str(q.get("subtopic_name") or q.get("subject_name") or field_id),
            "region": str(q.get("region") or "world"),
            "difficulty": diff,
            "question": str(q["question"]).strip(),
            "options": opts,
            "correct_index": ci,
            "explanation": expl,
        })
    assert len(out) == 5000, f"Expected 5000 questions for {field_id}, got {len(out)}"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    return len(out)


def find_single(pattern: str) -> str:
    hits = sorted(glob.glob(pattern))
    assert len(hits) == 1, f"Expected 1 file for {pattern}, got {hits}"
    return hits[0]


def main() -> None:
    t0 = time.time()
    os.makedirs(QA_DIR, exist_ok=True)
    for fld in ("fashion", "vehicles"):
        for sub in ("chars", "avatars", "arenas", "vfx"):
            os.makedirs(os.path.join(ROOT, f"client/public/assets/fields/{fld}/{sub}"), exist_ok=True)

    # ================================================================
    # 1. AUDIO: Encode new BGM (fashion + vehicles) & Tier 3 Ult SFX 18 & 19
    # ================================================================
    print("=== [1/5] Encoding BGM & Tier 3 Ult SFX for Fashion (#18) & Vehicles (#19) ===", flush=True)
    music_dir = os.path.join(ROOT, "client/public/assets/music")
    transcode_audio(os.path.join(FASH_RAW, "Grand Duel.mp3"), os.path.join(music_dir, "fashion.mp3"), "56k")
    transcode_audio(os.path.join(VEH_RAW, "Supersonic Drive.mp3"), os.path.join(music_dir, "vehicles.mp3"), "56k")
    transcode_audio(
        os.path.join(FASH_RAW, "art.wav"),
        os.path.join(ROOT, "client/public/assets/sfx/tier3/sfx_ult_18_my_thuat_thoi_trang.mp3"),
        "160k",
    )
    transcode_audio(
        os.path.join(VEH_RAW, "trafic.wav"),
        os.path.join(ROOT, "client/public/assets/sfx/tier3/sfx_ult_19_phuong_tien_toc_do.mp3"),
        "160k",
    )
    print("  BGM (fashion.mp3, vehicles.mp3) & Tier 3 Ult SFX 18/19 encoded ✓", flush=True)

    # ================================================================
    # 2. QUESTIONS: Normalize 5,000 Fashion + 5,000 Vehicles questions
    # ================================================================
    print("=== [2/5] Normalizing 10,000 curated questions (5,000 Fashion + 5,000 Vehicles) ===", flush=True)
    n_fash = normalize_questions(
        os.path.join(FASH_RAW, "01_cau_hoi_5000/hoi_hoa_my_thuat_thoi_trang_tron_bo_5000_cau.json"),
        os.path.join(ROOT, "client/public/data/questions/fashion.json"),
        "fashion",
    )
    n_veh = normalize_questions(
        os.path.join(VEH_RAW, "01_kho_cau_hoi_5000/phuong_tien_hang_khong_toc_do_tron_bo_5000_cau.json"),
        os.path.join(ROOT, "client/public/data/questions/vehicles.json"),
        "vehicles",
    )
    print(f"  Validated {n_fash} Fashion + {n_veh} Vehicles questions ✓", flush=True)

    # ================================================================
    # 3. LOAD EXACT 64x64 GEMINI STAR ALPHA TEMPLATE
    # ================================================================
    star_64 = load_exact_star_64()
    print(f"  Exact star_64 ready: max={star_64.max():.4f}", flush=True)

    # ================================================================
    # 4. PROCESS THEME #18: FINE ARTS & CLASSIC FASHION ('fashion')
    # ================================================================
    print("=== [3/5] Processing Theme #18: Fine Arts & Classic Fashion ===", flush=True)
    fash_roster = json.load(open(os.path.join(FASH_RAW, "theme_18_fine_arts_fashion_roster.json"), encoding="utf-8"))
    fash_fighters = fash_roster["fighters"]
    assert len(fash_fighters) == 15

    fash_out_chars, fash_out_avatars, fash_out_arenas = [], [], []
    for idx, f in enumerate(fash_fighters, start=1):
        tag = f"{idx:02d}"
        folder = f["folder"]
        code = f["code"]

        # Fighter sprite (1024x1024 RGBA -> clean star -> tight crop -> h=840, q=80, aq=80)
        c_path = find_single(os.path.join(FASH_RAW, f"02_tuong_sprites_rgba/{folder}/{code}*.png"))
        c_raw = clean_rgba_star_64(Image.open(c_path).convert("RGBA"), star_64)
        c_crop = tight_crop_rgba(c_raw, pad=10)
        cw, ch = c_crop.size
        nh = 840
        nw = max(1, round(cw * (nh / ch)))
        c_out = os.path.join(ROOT, f"client/public/assets/fields/fashion/chars/c{tag}.webp")
        c_crop.resize((nw, nh), Image.LANCZOS).save(c_out, "WEBP", quality=80, alpha_quality=80, method=4)
        fash_out_chars.append(c_out)

        # Bespoke Studio 256x256 HUD Avatar (already framed with painted DoF background!)
        av_path = find_single(os.path.join(FASH_RAW, f"05_anh_dai_dien_tuong/{folder}/{code}_hud*.png"))
        av_im = Image.open(av_path).convert("RGB").resize((256, 256), Image.LANCZOS)
        av_out = os.path.join(ROOT, f"client/public/assets/fields/fashion/avatars/c{tag}.webp")
        av_im.save(av_out, "WEBP", quality=84, method=4)
        fash_out_avatars.append(av_out)

        # Basic VFX (1344x756 RGBA -> clean star -> tight crop -> max 640x360, q=74, aq=72)
        b_path = find_single(os.path.join(FASH_RAW, f"03_hieu_ung_vfx_rgba/{folder}/{code}_vfx_basic*.png"))
        b_raw = clean_rgba_star_64(Image.open(b_path).convert("RGBA"), star_64)
        b_crop = tight_crop_rgba(b_raw, pad=12)
        bw, bh = b_crop.size
        tbw = 640
        tbh = max(120, round(bh * (tbw / bw)))
        if tbh > 360:
            tbh = 360; tbw = max(1, round(bw * (tbh / bh)))
        b_crop.resize((tbw, tbh), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/fashion/vfx/basic_{tag}.webp"),
            "WEBP", quality=74, alpha_quality=72, method=4,
        )

        # Ultimate VFX (1344x756 RGBA -> clean star -> tight crop -> max 960x540, q=74, aq=72)
        u_path = find_single(os.path.join(FASH_RAW, f"03_hieu_ung_vfx_rgba/{folder}/{code}_vfx_ultimate*.png"))
        u_raw = clean_rgba_star_64(Image.open(u_path).convert("RGBA"), star_64)
        u_crop = tight_crop_rgba(u_raw, pad=14)
        uw, uh = u_crop.size
        sc = min(960 / max(1, uw), 540 / max(1, uh))
        u_crop.resize((max(1, round(uw * sc)), max(1, round(uh * sc))), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/fashion/vfx/ult_{tag}.webp"),
            "WEBP", quality=74, alpha_quality=72, method=4,
        )

        # Arena (1344x756 -> unblend exact star_64 at (604, 1192) -> 1920x909 crisp q=75 + 640x303 thumb)
        a_path = find_single(os.path.join(FASH_RAW, f"04_dau_truong_16x9/{folder}/{code}*.png"))
        a_arr = np.array(Image.open(a_path).convert("RGB"), dtype=np.float32)
        a_clean = unblend_star_rgb(a_arr, star_64, 604, 1192, scale=0.98)
        a_im = crisp_sharpen(cover_crop(Image.fromarray(a_clean.astype(np.uint8), mode="RGB"), 1920, 909), percent=78)
        a_out = os.path.join(ROOT, f"client/public/assets/fields/fashion/arenas/a{tag}.webp")
        a_im.save(a_out, "WEBP", quality=75, method=4)
        a_im.resize((640, 303), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/fashion/arenas/a{tag}_thumb.webp"), "WEBP", quality=74, method=4
        )
        fash_out_arenas.append(a_out)

    # Fashion Branding: Icon (rounded Neo-Comic badge), Cover Banner, Loading Screen (trim dark bottom bar!)
    f_icon_arr = np.array(Image.open(os.path.join(FASH_RAW, "06_banner_va_icon/theme_18_icon_1x1.png")).convert("RGB"), dtype=np.float32)
    f_icon_clean = unblend_star_rgb(f_icon_arr, star_64, 872, 872, scale=0.98)
    f_icon_badge = make_rounded_comic_icon(Image.fromarray(f_icon_clean.astype(np.uint8), mode="RGB"), "#FDE68A", 512)
    f_icon_badge.save(os.path.join(ROOT, "client/public/assets/neo_comic/icons/fashion.webp"), "WEBP", quality=88, alpha_quality=88, method=4)

    f_ban_arr = np.array(Image.open(os.path.join(FASH_RAW, "06_banner_va_icon/theme_18_banner_16x9.png")).convert("RGB"), dtype=np.float32)
    f_ban_clean = unblend_star_rgb(f_ban_arr, star_64, 604, 1192, scale=0.98)
    crisp_sharpen(cover_crop(Image.fromarray(f_ban_clean.astype(np.uint8), mode="RGB"), 1152, 640), 75).save(
        os.path.join(ROOT, "client/public/assets/neo_comic/covers/fashion.webp"), "WEBP", quality=84, method=4
    )

    f_load_arr = np.array(Image.open(os.path.join(FASH_RAW, "06_banner_va_icon/theme_18_loading_screen_16x9.png")).convert("RGB"), dtype=np.float32)
    f_load_clean = unblend_star_rgb(f_load_arr, star_64, 604, 1192, scale=0.98)
    # Trim narrow dark bottom letterbox strip (y=680..756) & top white margin (0..18)
    f_load_cropped = Image.fromarray(f_load_clean[18:678, :].astype(np.uint8), mode="RGB")
    crisp_sharpen(cover_crop(f_load_cropped, 2280, 1080), 75).save(
        os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_18_my_thuat_thoi_trang_19x9.webp"), "WEBP", quality=84, method=4
    )
    print("  Theme #18 (Fine Arts & Classic Fashion) processed cleanly ✓", flush=True)

    # ================================================================
    # 5. PROCESS THEME #19: VEHICLES, AVIATION & SPEED ('vehicles')
    # ================================================================
    print("=== [4/5] Processing Theme #19: Vehicles, Aviation & Speed ===", flush=True)
    veh_roster = json.load(open(os.path.join(VEH_RAW, "00_roster/vehicles_aviation_speed_15_fighters_assets.json"), encoding="utf-8"))
    veh_fighters = veh_roster["fighters"]
    assert len(veh_fighters) == 15

    veh_out_chars, veh_out_avatars, veh_out_arenas = [], [], []
    for idx, f in enumerate(veh_fighters, start=1):
        tag = f"{idx:02d}"
        folder = f["folder"]
        code = f["code"]

        # Fighter sprite (1024x1024 RGBA -> clean star -> tight crop -> h=840, q=80, aq=80)
        c_path = find_single(os.path.join(VEH_RAW, f"02_tuong_sprites_15/{folder}/{code}*.png"))
        c_raw = clean_rgba_star_64(Image.open(c_path).convert("RGBA"), star_64)
        c_crop = tight_crop_rgba(c_raw, pad=10)
        cw, ch = c_crop.size
        nh = 840
        nw = max(1, round(cw * (nh / ch)))
        c_out = os.path.join(ROOT, f"client/public/assets/fields/vehicles/chars/c{tag}.webp")
        c_crop.resize((nw, nh), Image.LANCZOS).save(c_out, "WEBP", quality=80, alpha_quality=80, method=4)
        veh_out_chars.append(c_out)

        # Bespoke Studio 256x256 transparent HUD bust -> composite onto dark radial accent backdrop
        av_path = find_single(os.path.join(VEH_RAW, f"05_anh_dai_dien_30/{folder}/{code}_hud*.png"))
        av_im = composite_hud_rgba(Image.open(av_path).convert("RGBA"), VEHICLES_PALETTE[idx - 1])
        av_out = os.path.join(ROOT, f"client/public/assets/fields/vehicles/avatars/c{tag}.webp")
        av_im.save(av_out, "WEBP", quality=84, method=4)
        veh_out_avatars.append(av_out)

        # Basic VFX (1344x756 RGBA -> clean star -> tight crop -> max 640x360)
        b_path = find_single(os.path.join(VEH_RAW, f"03_vfx_30/{folder}/{code}_vfx_basic*.png"))
        b_raw = clean_rgba_star_64(Image.open(b_path).convert("RGBA"), star_64)
        b_crop = tight_crop_rgba(b_raw, pad=12)
        bw, bh = b_crop.size
        tbw = 640
        tbh = max(120, round(bh * (tbw / bw)))
        if tbh > 360:
            tbh = 360; tbw = max(1, round(bw * (tbh / bh)))
        b_crop.resize((tbw, tbh), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/vehicles/vfx/basic_{tag}.webp"),
            "WEBP", quality=74, alpha_quality=72, method=4,
        )

        # Ultimate VFX (1344x756 RGBA -> clean star -> tight crop -> max 960x540)
        u_path = find_single(os.path.join(VEH_RAW, f"03_vfx_30/{folder}/{code}_vfx_ultimate*.png"))
        u_raw = clean_rgba_star_64(Image.open(u_path).convert("RGBA"), star_64)
        u_crop = tight_crop_rgba(u_raw, pad=14)
        uw, uh = u_crop.size
        sc = min(960 / max(1, uw), 540 / max(1, uh))
        u_crop.resize((max(1, round(uw * sc)), max(1, round(uh * sc))), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/vehicles/vfx/ult_{tag}.webp"),
            "WEBP", quality=74, alpha_quality=72, method=4,
        )

        # Arena (1344x756 -> unblend exact star_64 at (604, 1192) -> 1920x909 crisp q=75 + 640x303 thumb)
        a_path = find_single(os.path.join(VEH_RAW, f"04_dau_truong_15/{folder}/{code}*.png"))
        a_arr = np.array(Image.open(a_path).convert("RGB"), dtype=np.float32)
        a_clean = unblend_star_rgb(a_arr, star_64, 604, 1192, scale=0.98)
        a_im = crisp_sharpen(cover_crop(Image.fromarray(a_clean.astype(np.uint8), mode="RGB"), 1920, 909), percent=78)
        a_out = os.path.join(ROOT, f"client/public/assets/fields/vehicles/arenas/a{tag}.webp")
        a_im.save(a_out, "WEBP", quality=75, method=4)
        a_im.resize((640, 303), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/vehicles/arenas/a{tag}_thumb.webp"), "WEBP", quality=74, method=4
        )
        veh_out_arenas.append(a_out)

    # Vehicles Branding: Icon (rounded Neo-Comic badge), Cover Banner, Pop Comic P5 Loading Screen
    v_icon_arr = np.array(Image.open(os.path.join(VEH_RAW, "06_nhan_dien_ui/app_icon_1x1.png")).convert("RGB"), dtype=np.float32)
    v_icon_clean = unblend_star_rgb(v_icon_arr, star_64, 872, 872, scale=0.98)
    v_icon_badge = make_rounded_comic_icon(Image.fromarray(v_icon_clean.astype(np.uint8), mode="RGB"), "#38BDF8", 512)
    v_icon_badge.save(os.path.join(ROOT, "client/public/assets/neo_comic/icons/vehicles.webp"), "WEBP", quality=88, alpha_quality=88, method=4)

    v_ban_arr = np.array(Image.open(os.path.join(VEH_RAW, "06_nhan_dien_ui/banner_16x9.png")).convert("RGB"), dtype=np.float32)
    v_ban_clean = unblend_star_rgb(v_ban_arr, star_64, 604, 1192, scale=0.98)
    crisp_sharpen(cover_crop(Image.fromarray(v_ban_clean.astype(np.uint8), mode="RGB"), 1152, 640), 75).save(
        os.path.join(ROOT, "client/public/assets/neo_comic/covers/vehicles.webp"), "WEBP", quality=84, method=4
    )

    v_load_arr = np.array(Image.open(os.path.join(VEH_RAW, "06_nhan_dien_ui/loading_screen_pop_comic_p5_16x9.png")).convert("RGB"), dtype=np.float32)
    v_load_clean = unblend_star_rgb(v_load_arr, star_64, 604, 1192, scale=0.98)
    crisp_sharpen(cover_crop(Image.fromarray(v_load_clean.astype(np.uint8), mode="RGB"), 2280, 1080), 75).save(
        os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_19_phuong_tien_toc_do_19x9.webp"), "WEBP", quality=84, method=4
    )
    print("  Theme #19 (Vehicles, Aviation & Speed) processed cleanly ✓", flush=True)

    # ================================================================
    # 6. UPDATE client/public/data/assets_catalog.json (19 fields, 285 chars, 279 arenas)
    # ================================================================
    print("=== [5/5] Updating assets_catalog.json (19 fields, 285 chars, 279 arenas) ===", flush=True)
    catalog = json.load(open(CATALOG_PATH, encoding="utf-8"))
    catalog["characters"] = [c for c in catalog["characters"] if c["field"] not in ("fashion", "vehicles")]
    catalog["arenas"] = [a for a in catalog["arenas"] if a["field"] not in ("fashion", "vehicles")]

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
            spd = 77 + ((idx * 11) % 17)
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

    append_field_entries("fashion", fash_fighters, FASHION_PASSIVE_TACTICAL, FASHION_PALETTE, "Nét Cọ", "Kiệt Tác")
    append_field_entries("vehicles", veh_fighters, VEHICLES_PASSIVE_TACTICAL, VEHICLES_PALETTE, "Bứt Tốc", "Siêu Thanh")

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

    make_grid(fash_out_chars, os.path.join(QA_DIR, "qa_fashion_chars.png"), 5, 3, 240, 260)
    make_grid(fash_out_avatars, os.path.join(QA_DIR, "qa_fashion_avatars.png"), 5, 3, 200, 220)
    make_grid(fash_out_arenas, os.path.join(QA_DIR, "qa_fashion_arenas.png"), 5, 3, 300, 170)
    make_grid(veh_out_chars, os.path.join(QA_DIR, "qa_vehicles_chars.png"), 5, 3, 240, 260)
    make_grid(veh_out_avatars, os.path.join(QA_DIR, "qa_vehicles_avatars.png"), 5, 3, 200, 220)
    make_grid(veh_out_arenas, os.path.join(QA_DIR, "qa_vehicles_arenas.png"), 5, 3, 300, 170)

    brand_files = [
        os.path.join(ROOT, "client/public/assets/neo_comic/icons/fashion.webp"),
        os.path.join(ROOT, "client/public/assets/neo_comic/covers/fashion.webp"),
        os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_18_my_thuat_thoi_trang_19x9.webp"),
        os.path.join(ROOT, "client/public/assets/neo_comic/icons/vehicles.webp"),
        os.path.join(ROOT, "client/public/assets/neo_comic/covers/vehicles.webp"),
        os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_19_phuong_tien_toc_do_19x9.webp"),
    ]
    make_grid(brand_files, os.path.join(QA_DIR, "qa_branding_loading.png"), 3, 2, 420, 240)
    print("Saved all 7 visual QA contact sheets in /tmp/fv_audit/ ✓", flush=True)


if __name__ == "__main__":
    main()
