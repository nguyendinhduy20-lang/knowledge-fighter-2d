#!/usr/bin/env python3
"""
Process complete Theme #20 (Khủng Long & Thế Giới Tiền Sử -> 'prehistoric') from
Google Drive master pack (`theme_20_khung_long_tien_su_master_tron_bo`) into
production WebP, MP3, JSON questions, and assets_catalog.json, plus visual QA sheets.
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
RAW = "/home/antigravity/GAME_MOI/Prehistoric"
CATALOG_PATH = os.path.join(ROOT, "client/public/data/assets_catalog.json")
QA_DIR = "/tmp/pre_audit"

PREHISTORIC_META = [
    # (role_vi, era_vi, accent_hex, passive_name, passive_desc, tactical_name, tactical_desc, mid_move, heavy_move)
    (
        "Cổ Sinh Phòng Thủ", "Kỷ Cambri", "#06B6D4",
        "Vỏ Giáp Hóa Thạch", "Giảm 12% sát thương nhận vào từ các đòn phản công và duy trì thế thủ vững chắc.",
        "Xung Nhịp Đáy Biển", "Nạp thêm 8% thanh Nộ mỗi lượt trả lời đúng liên tiếp.",
        "Giáp Ba Thùy Quét Ngang", "Chấn Động Đáy Cambri",
    ),
    (
        "Sát Thủ Tốc Độ", "Kỷ Phấn Trắng", "#F97316",
        "Đôi Móng Liềm Tốc Biến", "Tăng 14% sát thương chí mạng khi trả lời siêu tốc PERFECT dưới 30% thời gian.",
        "Săn Mồi Theo Bầy", "Chuỗi Combo x3 cộng thêm 12% sát thương liên kích.",
        "Phi Thân Rạch Gió", "Liên Trảm Lông Vũ",
    ),
    (
        "Thiết Giáp Chấn Động", "Kỷ Phấn Trắng", "#EA580C",
        "Mai Gai Bất Khả Xâm Phạm", "Phòng thủ kiên cố, giảm 14% sát thương nhận vào suốt trận đấu.",
        "Quả Chùy Nghiền Đá", "Đòn trọng kích mức Khó gây thêm lực phá giáp cực mạnh.",
        "Xoay Mình Quật Chùy", "Búa Đá Bazan Nghiền Nát",
    ),
    (
        "Không Kích Tốc Biến", "Kỷ Phấn Trắng", "#38BDF8",
        "Sải Cánh Lướt Gió", "Tăng 10% tốc độ ra đòn và tích thanh Nộ nhanh hơn 8% mỗi lượt đúng.",
        "Bổ Nhào Vách Đá", "Trả lời nhanh dưới 35% thời gian cộng thêm sát thương xuyên giáp.",
        "Cánh Lượn Xé Mây", "Lao Mỏ Không Kích",
    ),
    (
        "Âm Ba Chiến Thuật", "Kỷ Phấn Trắng", "#10B981",
        "Mào Rỗng Cộng Hưởng", "Tăng 12% uy lực chiêu thức khi duy trì chuỗi Combo ≥ 2.",
        "Hồi Âm Đầm Lầy", "Mỗi lượt đúng liên tiếp tăng thêm 5% uy lực cho đòn kế tiếp.",
        "Khúc Gầm Vang Vọng", "Sóng Âm Phá Thạch",
    ),
    (
        "Đấu Sĩ Húc Phá", "Kỷ Phấn Trắng", "#D97706",
        "Khiên Xương Cổ Đại", "Giảm 12% sát thương chí mạng nhận vào và phản công sắc bén khi HP dưới 60%.",
        "Ba Sừng Xung Phong", "Đòn PERFECT xuyên thủng hoàn toàn lớp phòng thủ đối thủ.",
        "Lao Sừng Húc Ngang", "Xung Kích Thảo Nguyên",
    ),
    (
        "Hỏa Nhiệt Tiền Sử", "Kỷ Permi", "#EF4444",
        "Cánh Buồm Hấp Nhiệt", "Tăng 12% sát thương đòn đánh khi giải đúng câu hỏi mức Trung Bình & Khó.",
        "Cú Cắn Răng Cưa", "Đòn đánh đạt Combo x3 cộng thêm sát thương thiêu đốt dồn.",
        "Vồ Mồi Đầm Đỏ", "Nanh Hỏa Kỷ Permi",
    ),
    (
        "Kiếm Giáp Cân Bằng", "Kỷ Jura", "#22C55E",
        "Hàng Gai Kiếm Lưng", "Phản xạ một phần áp lực tấn công và tăng độ ổn định sát thương mọi lượt.",
        "Tứ Gai Quật Ngược", "Nạp thêm 8% thanh Nộ mỗi khi phá vỡ chuỗi Combo của đối thủ.",
        "Đuôi Gai Quét Thấp", "Loạn Kiếm Kỷ Jura",
    ),
    (
        "Chúa Tể Đại Dương", "Kỷ Phấn Trắng", "#0284C7",
        "Áp Suất Biển Sâu", "Tăng 12% uy lực chiêu thức khi đối thủ còn trên 50% HP.",
        "Xoáy Nước Cắn Nuốt", "Đòn trọng kích mức Khó cộng thêm 10% thanh Nộ.",
        "Lướt Sóng Ngoạm Mồi", "Hàm Rồng Biển Sâu",
    ),
    (
        "Khổng Lồ Địa Chấn", "Kỷ Jura", "#84CC16",
        "Trụ Cột Tiền Sử", "Sức chống chịu bền bỉ, tăng 15% uy lực đòn Tuyệt chiêu khi thanh Nộ đầy 100%.",
        "Bước Chân Sấm Rền", "Đòn trọng kích gây thêm chấn động phá vỡ thế thủ.",
        "Quất Đuôi Rừng Cổ", "Địa Chấn Tán Mây",
    ),
    (
        "Thợ Săn Băng Giá", "Kỷ Băng Hà", "#60A5FA",
        "Song Nanh Lạnh Lẽo", "Tăng 14% sát thương chí mạng khi kích hoạt đòn PERFECT.",
        "Vồ Ảnh Bão Tuyết", "Trả lời siêu tốc dưới 30% thời gian cộng thêm 12% thanh Nộ.",
        "Vồ Băng Xé Gió", "Song Nanh Hàn Băng",
    ),
    (
        "Cự Thú Băng Hà", "Kỷ Băng Hà", "#93C5FD",
        "Lớp Lông Trường Băng", "Giảm 12% sát thương nhận vào suốt trận và tăng sức bền về cuối hiệp.",
        "Cặp Ngà Phá Tuyết", "Đòn trọng kích mức Vừa & Khó tăng khả năng phá phòng thủ.",
        "Húc Ngà Xuyên Tuyết", "Cơn Lốc Băng Hà",
    ),
    (
        "Bá Chủ Sông Cổ", "Kỷ Phấn Trắng", "#A855F7",
        "Vây Lưng Lôi Vũ", "Tăng 12% sát thương khi duy trì chuỗi trả lời đúng liên tiếp.",
        "Vuốt Sắc Xé Dòng", "Mỗi lượt đúng mức Khó nạp nhanh thêm 10% thanh Nộ.",
        "Vồ Sóng Châu Thổ", "Hắc Long Phá Thủy",
    ),
    (
        "Bạo Chúa Đỉnh Cao", "Kỷ Phấn Trắng", "#DC2626",
        "Uy Quyền Bạo Chúa", "Tăng 15% sát thương đòn trọng kích và đòn Tuyệt chiêu hủy diệt.",
        "Hàm Thép Nghiền Xương", "Đòn PERFECT gây sát thương chí mạng bùng nổ và xuyên giáp hoàn toàn.",
        "Gầm Rung Miệng Lửa", "Cú Đớp Diệt Chủng",
    ),
    (
        "Quái Thú Vực Thẳm", "Kỷ Tân Cận", "#2563EB",
        "Cảm Biến Đại Dương", "Càng về cuối hiệp, sức tấn công và tốc độ nạp Nộ càng bùng nổ mạnh mẽ.",
        "Hàm Cá Mập Siêu Đại", "Đòn PERFECT cộng thêm 12% điểm thanh Nộ và phá vỡ phòng thủ.",
        "Xé Sóng Vực Thẳm", "Cự Hàm Đại Dương",
    ),
]


def load_exact_star_64() -> np.ndarray:
    """Extracts the exact 64x64 Gemini 4-point star alpha directly from sprite01's pure transparent corner."""
    sp = np.array(
        Image.open(os.path.join(RAW, "sprites/01_sprite_prehistoric_01_Bo_Ba_Thuy_Khong_Lo.png")).convert("RGBA"),
        dtype=np.float32,
    )
    star_64 = sp[872:936, 872:936, 3] / 255.0
    star_64[star_64 < 0.012] = 0.0
    return np.clip(star_64, 0.0, 0.92)


def find_best_star_pos(arr_rgb: np.ndarray, star_alpha: np.ndarray, approx_y: int, approx_x: int, search: int = 24) -> tuple[int, int]:
    """Finds the exact (y0, x0) pixel alignment of a Gemini star near (approx_y, approx_x) via correlation."""
    h, w, _ = arr_rgb.shape
    sh, sw = star_alpha.shape
    gray = arr_rgb.mean(axis=2)
    mask = star_alpha > 0.05
    ring = (star_alpha <= 0.01)
    best_score = -1e18
    best_pos = (approx_y, approx_x)
    y_min = max(0, approx_y - search)
    y_max = min(h - sh, approx_y + search)
    x_min = max(0, approx_x - search)
    x_max = min(w - sw, approx_x + search)
    for y in range(y_min, y_max + 1, 2):
        for x in range(x_min, x_max + 1, 2):
            p = gray[y:y + sh, x:x + sw]
            score = float(p[mask].mean() - p[ring].mean())
            if score > best_score:
                best_score = score
                best_pos = (y, x)
    # Fine 1px refinement around best_pos
    by, bx = best_pos
    for y in range(max(0, by - 2), min(h - sh, by + 2) + 1):
        for x in range(max(0, bx - 2), min(w - sw, bx + 2) + 1):
            p = gray[y:y + sh, x:x + sw]
            score = float(p[mask].mean() - p[ring].mean())
            if score > best_score:
                best_score = score
                best_pos = (y, x)
    return best_pos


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
    """Surgically removes the Gemini 4-point star at [h-152:h-88, w-152:w-88] on RGBA fighters & VFX."""
    arr = np.array(im.convert("RGBA"), dtype=np.float32)
    h, w, _ = arr.shape
    y0, x0 = h - 152, w - 152
    if y0 < 0 or x0 < 0 or y0 + 64 > h or x0 + 64 > w:
        return im

    # Remove any isolated floating star component near bottom-right corner
    by0, bx0 = max(0, y0 - 12), max(0, x0 - 12)
    by1, bx1 = min(h, y0 + 76), min(w, x0 + 76)
    roi = arr[by0:by1, bx0:bx1, 3] > 6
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

    # Unblend any star pixels overlapping semi/opaque art
    patch = arr[y0:y0 + 64, x0:x0 + 64]
    a_obs = patch[:, :, 3] / 255.0
    is_star = star_64 > 0.012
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
    ys, xs = np.where(a > 12)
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


def crisp_sharpen(im: Image.Image, percent: int = 75) -> Image.Image:
    return im.filter(ImageFilter.UnsharpMask(radius=1.0, percent=percent, threshold=3))


def make_rounded_comic_icon(rgb_im: Image.Image, rim_hex: str, size: int = 512) -> Image.Image:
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
        expl = str(q.get("explanation") or "").strip() or f"Đáp án chính xác: {opts[ci]}."
        out.append({
            "id": qid,
            "theme": "Khủng Long & Thế Giới Tiền Sử",
            "subject_id": str(q.get("subject_id") or q.get("subtopic_id") or field_id),
            "subject_name": str(q.get("subject_name") or q.get("subtopic_name") or "Khủng Long & Tiền Sử"),
            "region": str(q.get("region") or "global"),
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


def main() -> None:
    t0 = time.time()
    os.makedirs(QA_DIR, exist_ok=True)
    for sub in ("chars", "splash", "avatars", "arenas", "vfx"):
        os.makedirs(os.path.join(ROOT, f"client/public/assets/fields/prehistoric/{sub}"), exist_ok=True)

    # 1. AUDIO: BGM (56k stereo MP3) + Tier-3 Ultimate SFX (160k stereo MP3)
    print("=== [1/5] Encoding Prehistoric BGM & Tier-3 Ultimate SFX ===", flush=True)
    bgm_dst = os.path.join(ROOT, "client/public/assets/music/prehistoric.mp3")
    sfx_dst = os.path.join(ROOT, "client/public/assets/sfx/tier3/sfx_ult_20_khung_long_tien_su.mp3")
    transcode_audio(os.path.join(RAW, "audio/Primal Clash.mp3"), bgm_dst, "56k")
    transcode_audio(os.path.join(RAW, "audio/khunglong.wav"), sfx_dst, "160k")
    print(f"  prehistoric.mp3 ({os.path.getsize(bgm_dst)/1024:.1f} KB) + sfx_ult_20 ({os.path.getsize(sfx_dst)/1024:.1f} KB) ✓", flush=True)

    # 2. QUESTIONS: Normalize 5,000 Prehistoric VI questions
    print("=== [2/5] Normalizing 5,000 Prehistoric questions ===", flush=True)
    n_q = normalize_questions(
        os.path.join(RAW, "questions/khung_long_tien_su_tong_hop_5000_cau.json"),
        os.path.join(ROOT, "client/public/data/questions/prehistoric.json"),
        "prehistoric",
    )
    print(f"  Validated {n_q} Prehistoric questions ✓", flush=True)

    # 3. EXACT GEMINI STAR TEMPLATES (64x64 + 128x128 for 2x splash art)
    star_64 = load_exact_star_64()
    star_128 = np.array(
        Image.fromarray((star_64 * 255.0).astype(np.uint8), mode="L").resize((128, 128), Image.LANCZOS),
        dtype=np.float32,
    ) / 255.0
    print(f"  Exact star_64 ready: max={star_64.max():.4f}", flush=True)

    # Load Drive manifests
    m_dir = os.path.join(RAW, "manifests")
    m_sprites = json.load(open(os.path.join(m_dir, "manifest_sprites_prehistoric.json"), encoding="utf-8"))
    m_splash = json.load(open(os.path.join(m_dir, "manifest_splash_prehistoric.json"), encoding="utf-8"))
    m_avatars = json.load(open(os.path.join(m_dir, "manifest_avatars_prehistoric.json"), encoding="utf-8"))
    m_vfx = json.load(open(os.path.join(m_dir, "manifest_vfx_prehistoric.json"), encoding="utf-8"))
    m_arenas = json.load(open(os.path.join(m_dir, "manifest_arenas_prehistoric.json"), encoding="utf-8"))

    sp_list = m_sprites.get("sprites") or m_sprites.get("characters") or []
    sl_list = m_splash.get("splash_art") or m_splash.get("splashes") or m_splash.get("characters") or []
    av_list = m_avatars.get("characters") or m_avatars.get("avatars") or []
    vfx_list = m_vfx["characters"]
    ar_list = m_arenas["arenas"]
    assert len(sp_list) == len(sl_list) == len(av_list) == len(vfx_list) == len(ar_list) == 15

    # 4. PROCESS ALL 15 FIGHTERS, SPLASH ART, AVATARS, 30 VFX, 15 ARENAS & BRANDING
    print("=== [3/5] Processing 15 Prehistoric fighters, splash arts, avatars, 30 VFX & 15 arenas ===", flush=True)
    out_chars, out_splash, out_avatars, out_vfx_n, out_vfx_u, out_arenas = [], [], [], [], [], []
    corner_checks = []

    for idx in range(1, 16):
        tag = f"{idx:02d}"
        sp_entry = sp_list[idx - 1]
        sl_entry = sl_list[idx - 1]
        av_entry = av_list[idx - 1]
        vf_entry = vfx_list[idx - 1]
        ar_entry = ar_list[idx - 1]

        # A) Fighter Sprite (1024x1024 RGBA -> clean star -> tight crop -> h=840, WebP q=80)
        sp_file = os.path.basename(sp_entry.get("file") or sp_entry.get("filename"))
        c_raw = clean_rgba_star_64(Image.open(os.path.join(RAW, "sprites", sp_file)).convert("RGBA"), star_64)
        c_crop = tight_crop_rgba(c_raw, pad=10)
        cw, ch = c_crop.size
        nh = 840
        nw = max(1, round(cw * (nh / ch)))
        c_out = os.path.join(ROOT, f"client/public/assets/fields/prehistoric/chars/c{tag}.webp")
        c_crop.resize((nw, nh), Image.LANCZOS).save(c_out, "WEBP", quality=80, alpha_quality=80, method=5)
        out_chars.append(c_out)

        # B) Splash Art 3:4 (864x1152 or 1728x2304 -> unblend exact Gemini star -> 480x640 WebP q=82)
        sl_file = os.path.basename(sl_entry.get("file") or sl_entry.get("filename"))
        sl_im = Image.open(os.path.join(RAW, "splash", sl_file)).convert("RGB")
        sl_arr = np.array(sl_im, dtype=np.float32)
        sh, sw, _ = sl_arr.shape
        if sw >= 1500:
            # 1728x2304 (2x Gemini): exact 96px star inside 128x128 template at (h-176, w-176)
            sl_clean = unblend_star_rgb(sl_arr, star_128, sh - 176, sw - 176, scale=1.75)
        else:
            # 864x1152 (1x Gemini): exact 48px star inside 64x64 template at (h-152, w-152)
            sl_clean = unblend_star_rgb(sl_arr, star_64, sh - 152, sw - 152, scale=1.0)
        sl_out_im = Image.fromarray(sl_clean.astype(np.uint8), mode="RGB").resize((480, 640), Image.LANCZOS)
        sl_out = os.path.join(ROOT, f"client/public/assets/fields/prehistoric/splash/c{tag}.webp")
        sl_out_im.save(sl_out, "WEBP", quality=82, method=6)
        out_splash.append(sl_out)
        if idx in (1, 11, 14):
            corner_checks.append((f"splash_{tag}", sl_out_im.crop((330, 490, 480, 640))))

        # C) Avatar/HUD 256x256 (already watermark-free Neo-Comic portrait -> 256x256 RGB WebP q=88)
        av_file = os.path.basename(av_entry["hud_256"])
        av_im = Image.open(os.path.join(RAW, "avatars", av_file)).convert("RGB")
        if av_im.size != (256, 256):
            av_im = av_im.resize((256, 256), Image.LANCZOS)
        av_out = os.path.join(ROOT, f"client/public/assets/fields/prehistoric/avatars/c{tag}.webp")
        av_im.save(av_out, "WEBP", quality=88, method=5)
        out_avatars.append(av_out)

        # D) Basic VFX (1024x1024 RGBA -> clean star -> tight crop -> fit 512x512 WebP q=74)
        bn_file = os.path.basename(vf_entry["normal_attack"]["file"])
        bn_raw = clean_rgba_star_64(Image.open(os.path.join(RAW, "vfx", bn_file)).convert("RGBA"), star_64)
        bn_crop = tight_crop_rgba(bn_raw, pad=12)
        bw, bh = bn_crop.size
        sc_b = min(520 / max(1, bw), 520 / max(1, bh))
        bn_out = os.path.join(ROOT, f"client/public/assets/fields/prehistoric/vfx/basic_{tag}.webp")
        bn_crop.resize((max(1, round(bw * sc_b)), max(1, round(bh * sc_b))), Image.LANCZOS).save(
            bn_out, "WEBP", quality=74, alpha_quality=72, method=5
        )
        out_vfx_n.append(bn_out)

        # E) Ultimate VFX (1344x756 RGBA -> clean star -> tight crop -> fit 960x540 WebP q=74)
        un_file = os.path.basename(vf_entry["ultimate"]["file"])
        un_raw = clean_rgba_star_64(Image.open(os.path.join(RAW, "vfx", un_file)).convert("RGBA"), star_64)
        un_crop = tight_crop_rgba(un_raw, pad=14)
        uw, uh = un_crop.size
        sc_u = min(960 / max(1, uw), 540 / max(1, uh))
        un_out = os.path.join(ROOT, f"client/public/assets/fields/prehistoric/vfx/ult_{tag}.webp")
        un_crop.resize((max(1, round(uw * sc_u)), max(1, round(uh * sc_u))), Image.LANCZOS).save(
            un_out, "WEBP", quality=74, alpha_quality=72, method=5
        )
        out_vfx_u.append(un_out)

        # F) Arena 16:9 (1344x756 -> unblend exact star at (604, 1192) -> 1920x909 q=75 + 640x303 thumb)
        ar_file = os.path.basename(ar_entry["file"])
        a_arr = np.array(Image.open(os.path.join(RAW, "arenas", ar_file)).convert("RGB"), dtype=np.float32)
        a_clean = unblend_star_rgb(a_arr, star_64, 604, 1192, scale=1.0)
        a_im = crisp_sharpen(cover_crop(Image.fromarray(a_clean.astype(np.uint8), mode="RGB"), 1920, 909), percent=75)
        a_out = os.path.join(ROOT, f"client/public/assets/fields/prehistoric/arenas/a{tag}.webp")
        a_im.save(a_out, "WEBP", quality=75, method=5)
        a_im.resize((640, 303), Image.LANCZOS).save(
            os.path.join(ROOT, f"client/public/assets/fields/prehistoric/arenas/a{tag}_thumb.webp"),
            "WEBP", quality=74, method=5,
        )
        out_arenas.append(a_out)
        if idx in (1, 14):
            corner_checks.append((f"arena_{tag}", a_im.crop((1700, 689, 1920, 909)).resize((150, 150), Image.LANCZOS)))

    # G) Branding: Icon (rounded Neo-Comic badge), Banner Cover, Loading Screen (19:9)
    ic_arr = np.array(Image.open(os.path.join(RAW, "branding/theme_20_icon_1x1.png")).convert("RGB"), dtype=np.float32)
    ic_clean = unblend_star_rgb(ic_arr, star_64, 872, 872, scale=1.0)
    ic_badge = make_rounded_comic_icon(Image.fromarray(ic_clean.astype(np.uint8), mode="RGB"), "#F59E0B", 512)
    ic_out = os.path.join(ROOT, "client/public/assets/neo_comic/icons/prehistoric.webp")
    ic_badge.save(ic_out, "WEBP", quality=86, alpha_quality=86, method=5)

    ban_arr = np.array(Image.open(os.path.join(RAW, "branding/theme_20_banner_16x9.png")).convert("RGB"), dtype=np.float32)
    ban_clean = unblend_star_rgb(ban_arr, star_64, 604, 1192, scale=1.0)
    ban_im = crisp_sharpen(cover_crop(Image.fromarray(ban_clean.astype(np.uint8), mode="RGB"), 1152, 640), 75)
    ban_out = os.path.join(ROOT, "client/public/assets/neo_comic/covers/prehistoric.webp")
    ban_im.save(ban_out, "WEBP", quality=82, method=5)

    ld_arr = np.array(Image.open(os.path.join(RAW, "branding/theme_20_loading_screen_16x9.png")).convert("RGB"), dtype=np.float32)
    ld_clean = unblend_star_rgb(ld_arr, star_64, 604, 1192, scale=1.0)
    ld_im = crisp_sharpen(cover_crop(Image.fromarray(ld_clean.astype(np.uint8), mode="RGB"), 2280, 1080), 75)
    ld_out = os.path.join(ROOT, "client/public/assets/update2/loading/themes/loading_20_khung_long_tien_su_19x9.webp")
    ld_im.save(ld_out, "WEBP", quality=80, method=5)

    corner_checks.append(("icon", ic_badge.convert("RGB").crop((362, 362, 512, 512))))
    corner_checks.append(("banner", ban_im.crop((1002, 490, 1152, 640))))
    corner_checks.append(("loading", ld_im.crop((2080, 880, 2280, 1080)).resize((150, 150), Image.LANCZOS)))

    # Print total output size of new Theme 20 visual assets
    fld_dir = os.path.join(ROOT, "client/public/assets/fields/prehistoric")
    fld_bytes = sum(os.path.getsize(os.path.join(r, fn)) for r, _, fns in os.walk(fld_dir) for fn in fns)
    brand_bytes = sum(os.path.getsize(p) for p in (ic_out, ban_out, ld_out))
    print(f"  Prehistoric fields/ = {fld_bytes/1048576:.2f} MiB | branding/loading = {brand_bytes/1048576:.2f} MiB ✓", flush=True)

    # 5. UPDATE client/public/data/assets_catalog.json (20 fields, 300 chars, 294 arenas)
    print("=== [4/5] Updating assets_catalog.json (20 fields, 300 chars, 294 arenas) ===", flush=True)
    catalog = json.load(open(CATALOG_PATH, encoding="utf-8"))
    catalog["characters"] = [c for c in catalog["characters"] if c["field"] != "prehistoric"]
    catalog["arenas"] = [a for a in catalog["arenas"] if a["field"] != "prehistoric"]
    catalog["vfx"]["prehistoric"] = []

    for idx in range(1, 16):
        tag = f"{idx:02d}"
        vf_entry = vfx_list[idx - 1]
        ar_entry = ar_list[idx - 1]
        name_vi = vf_entry["name_vi"]
        name_en = vf_entry["name_en"]
        basic_name = vf_entry["normal_attack"]["name_vi"]
        ult_name = vf_entry["ultimate"]["name_vi"]
        arena_name = ar_entry["arena_name"]
        role_vi, era_vi, col, p_name, p_desc, t_name, t_desc, mid_mv, heavy_mv = PREHISTORIC_META[idx - 1]

        atk = 80 + ((idx * 7) % 16)
        dfn = 78 + ((idx * 5) % 17)
        spd = 76 + ((idx * 11) % 18)
        iq = 79 + ((idx * 3) % 15)

        catalog["characters"].append({
            "id": f"prehistoric:c{tag}",
            "field": "prehistoric",
            "name": name_vi,
            "title": f"{role_vi} • {era_vi}",
            "bio": f"Mãnh thú cổ đại {name_vi} ({name_en}) từ {era_vi}, làm chủ chiêu thức {basic_name} và tuyệt kỹ {ult_name}.",
            "image": f"assets/fields/prehistoric/chars/c{tag}.webp",
            "avatar": f"assets/fields/prehistoric/avatars/c{tag}.webp",
            "splash": f"assets/fields/prehistoric/splash/c{tag}.webp",
            "stats": {"atk": atk, "def": dfn, "spd": spd, "iq": iq},
            "free": idx <= 4,
            "price": 0 if idx <= 4 else 350,
            "skill": basic_name,
            "ultimate": ult_name,
            "moveset": [basic_name, mid_mv, heavy_mv, ult_name],
            "skills": {
                "passive": {"name": p_name, "desc": p_desc},
                "tactical": {"name": t_name, "desc": t_desc},
            },
            "vfx": [
                f"/assets/fields/prehistoric/vfx/basic_{tag}.webp",
                f"/assets/fields/prehistoric/vfx/ult_{tag}.webp",
            ],
        })
        catalog["arenas"].append({
            "id": f"prehistoric:a{tag}",
            "field": "prehistoric",
            "name": arena_name,
            "desc": f"Đấu trường {arena_name} tái hiện thế giới tiền sử {era_vi} gắn liền với {name_vi}.",
            "image": f"assets/fields/prehistoric/arenas/a{tag}.webp",
            "thumb": f"assets/fields/prehistoric/arenas/a{tag}_thumb.webp",
            "free": idx <= 4,
            "price": 0 if idx <= 4 else 250,
        })
        catalog["vfx"]["prehistoric"].append({"file": f"/assets/fields/prehistoric/vfx/basic_{tag}.webp", "shape": "slash", "color": col})
        catalog["vfx"]["prehistoric"].append({"file": f"/assets/fields/prehistoric/vfx/ult_{tag}.webp", "shape": "beam", "color": col})

    with open(CATALOG_PATH, "w", encoding="utf-8") as f:
        json.dump(catalog, f, ensure_ascii=False, indent=2)
    print(f"  Catalog updated -> {len(catalog['characters'])} chars & {len(catalog['arenas'])} arenas ✓", flush=True)

    # 6. BUILD VISUAL QA CONTACT SHEETS
    print("=== [5/5] Saving visual QA contact sheets to /tmp/pre_audit/ ===", flush=True)
    def make_grid(files, out_path, cols=5, rows=3, cw=260, ch=220, bg_col=(20, 28, 48, 255)):
        grid = Image.new("RGBA", (cols * cw, rows * ch), bg_col)
        draw = ImageDraw.Draw(grid)
        for i, p in enumerate(files):
            im = Image.open(p).convert("RGBA")
            im.thumbnail((cw - 10, ch - 22), Image.LANCZOS)
            r, c = divmod(i, cols)
            x = c * cw + (cw - im.width) // 2
            y = r * ch + 18 + (ch - 22 - im.height) // 2
            grid.alpha_composite(im, (x, y))
            draw.text((c * cw + 6, r * ch + 3), os.path.basename(p), fill=(255, 214, 0, 255))
        grid.convert("RGB").save(out_path, "JPEG", quality=88)

    make_grid(out_chars, os.path.join(QA_DIR, "qa_pre_chars.jpg"), 5, 3, 240, 260)
    make_grid(out_splash, os.path.join(QA_DIR, "qa_pre_splash.jpg"), 5, 3, 210, 280)
    make_grid(out_avatars, os.path.join(QA_DIR, "qa_pre_avatars.jpg"), 5, 3, 200, 215)
    make_grid(out_arenas, os.path.join(QA_DIR, "qa_pre_arenas.jpg"), 5, 3, 300, 175)
    make_grid(out_vfx_n + out_vfx_u, os.path.join(QA_DIR, "qa_pre_vfx_30.jpg"), 6, 5, 220, 170)
    make_grid([ic_out, ban_out, ld_out], os.path.join(QA_DIR, "qa_pre_branding.jpg"), 3, 1, 420, 260)

    # Corner-clean verification strip
    cstrip = Image.new("RGB", (len(corner_checks) * 156, 178), (15, 20, 35))
    cdraw = ImageDraw.Draw(cstrip)
    for i, (lbl, crop) in enumerate(corner_checks):
        cstrip.paste(crop, (i * 156 + 3, 24))
        cdraw.text((i * 156 + 8, 5), lbl, fill=(255, 214, 0))
    cstrip.save(os.path.join(QA_DIR, "qa_pre_corners_cleaned.jpg"), "JPEG", quality=92)
    print(f"ALL THEME 20 ASSETS PROCESSED IN {time.time()-t0:.1f}s ✓", flush=True)


if __name__ == "__main__":
    main()
