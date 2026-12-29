#!/usr/bin/env python3
"""
Processes all master assets from Google Drive's `Math` folder (`/home/antigravity/GAME_MOI/Math/`)
into Đấu Trường Tri Thức's production asset layout and updates `client/public/data/assets_catalog.json`.

- Extracts ground-truth Gemini star alpha map directly from Arena #14 (pure solid black corner)
  and mathematically reverse-alpha-unblends all 15 Math arenas (ZERO blur, ZERO smudge!).
- Erases floating bottom-right Gemini stars from all 15 transparent fighters and the Math theme icon.
- Generates crisp 1920x909 full arenas, 640x303 thumbs, 840px tight-cropped fighters, 256x256 avatars,
  512x512 icon, 1152x640 vibrant Fibonacci cover, 2280x1080 13th loading screen, and `assets/music/math.mp3`.
- Does NOT touch any other field's assets.
"""
import json
import os
import subprocess
import time
import cv2
import numpy as np
from PIL import Image, ImageDraw

REPO = "/home/antigravity/knowledge-fighter"
PUB = os.path.join(REPO, "client", "public")
SRC = "/home/antigravity/GAME_MOI/Math"

ARENA_W, ARENA_H = 1920, 909
THUMB_W, THUMB_H = 640, 303
CHAR_H = 840

ROLE_TITLE_VI = {
    "bruiser": "Đấu Sĩ",
    "mage": "Pháp Sư",
    "trickster": "Nghịch Ngợm",
    "assassin": "Sát Thủ",
    "striker": "Xung Kích",
    "monk": "Võ Tăng",
    "tank": "Đỡ Đòn",
    "paladin": "Hiệp Sĩ",
}

ROLE_STATS = {
    "bruiser": {"atk": 87, "def": 83, "spd": 79, "iq": 84},
    "mage": {"atk": 89, "def": 74, "spd": 81, "iq": 94},
    "trickster": {"atk": 82, "def": 76, "spd": 91, "iq": 88},
    "assassin": {"atk": 91, "def": 72, "spd": 94, "iq": 86},
    "striker": {"atk": 88, "def": 78, "spd": 90, "iq": 85},
    "monk": {"atk": 84, "def": 86, "spd": 83, "iq": 92},
    "tank": {"atk": 80, "def": 95, "spd": 70, "iq": 84},
    "paladin": {"atk": 84, "def": 90, "spd": 78, "iq": 87},
}

# Hand-crafted rich Vietnamese lore, 4-move sets, passive/tactical skills, and exact visually-matched studio VFX pairs
MATH_FIGHTER_META = {
    1: {
        "bio": "Hiệp sĩ giáp xanh phong cách Pixel Art cổ điển, thao tác bàn tính tốc độ ánh sáng tạo xung điện số học.",
        "moves": ["Gạt Hạt Tốc Độ", "Chuỗi Cộng Liên Hoàn", "Xung Điện Bàn Tính", "Bão Bàn Tính Vô Cực"],
        "passive": ("Nhịp Gạt Chuẩn Xác", "Tăng nhẹ tốc độ nạp Nộ sau mỗi đáp án tính nhẩm đúng."),
        "tactical": ("Khóa Số Liên Chiêu", "Phá giáp đối thủ khi trả lời nhanh trong 30% thời gian."),
        "vfx": ["assets/fields/ocean/vfx/v11.webp", "assets/fields/mythology/vfx/v08.webp"],
    },
    2: {
        "bio": "Pháp sư ẩn mặt phong cách Hand-Drawn 2D, triệu hồi tinh thể số nguyên tố bất khả phân chia.",
        "moves": ["Tia Nguyên Tố", "Phân Tách Ước Số", "Tinh Thể Sàng Eratosthenes", "Mưa Tinh Thể Bất Khả Chia"],
        "passive": ("Giáp Số Nguyên Tố", "Giảm sát thương phản đòn nhờ lớp tinh thể số nguyên bao bọc."),
        "tactical": ("Lưới Ước Số", "Cộng thêm điểm Nộ khi giải đúng câu hỏi cấp độ Khó."),
        "vfx": ["assets/fields/mythology/vfx/v13.webp", "assets/fields/mythology/vfx/v14.webp"],
    },
    3: {
        "bio": "Chú hề hoạt hình thập niên 1930 Rubber Hose đầy tinh quái, nhân đôi cú đấm bằng chuỗi phép cộng bất ngờ.",
        "moves": ["Cú Đấm Cộng Dồn", "Tung Hứng Dấu Cộng", "Xoay Vòng Số Chẵn", "Vũ Điệu Nhân Đôi Hỗn Loạn"],
        "passive": ("Cộng Dồn Hưng Phấn", "Giữ chuỗi Combo càng dài, sát thương đòn đánh càng bùng nổ."),
        "tactical": ("Đánh Lạc Hướng", "Khiến đối thủ mất nhịp phản công khi trả lời đúng liên tiếp."),
        "vfx": ["assets/fields/school/vfx/v09.webp", "assets/fields/finance/vfx/v05.webp"],
    },
    4: {
        "bio": "Đặc vụ diện giáp hình học Vector phẳng sắc nét, tấn công chuẩn từng độ góc không một kẽ hở.",
        "moves": ["Cắt Góc Sắc Lẹm", "Đường Chéo Xuyên Giáp", "Phản Chiếu Lăng Kính", "Lưới Đa Giác Hoàn Hảo"],
        "passive": ("Góc Độ Tuyệt Đối", "Tăng tỷ lệ chí mạng nhờ tính toán quỹ đạo chính xác."),
        "tactical": ("Cắt Đứt Phòng Thủ", "Xuyên thẳng thế thủ đối thủ với đòn đánh tốc độ cao."),
        "vfx": ["assets/fields/science/vfx/v03.webp", "assets/fields/science/vfx/v20.webp"],
    },
    5: {
        "bio": "Chiến binh phong cách Comic / Persona 5 khoác áo đấu đỏ-đen, bùng nổ tia chớp sau mỗi phép nhẩm siêu tốc.",
        "moves": ["Đấm Tia Chớp Nhẩm", "Bứt Tốc Phép Nhân", "Sấm Sét Xung Kích", "Liên Hoàn Đột Phá Tốc Độ"],
        "passive": ("Phản Xạ Siêu Tốc", "Phát huy tối đa uy lực đòn PERFECT khi trả lời cực nhanh."),
        "tactical": ("Nhồi Nộ Bùng Nổ", "Tích lũy năng lượng cực nhanh trong những pha giao tranh liên hoàn."),
        "vfx": ["assets/fields/school/vfx/v06.webp", "assets/fields/mythology/vfx/v07.webp"],
    },
    6: {
        "bio": "Hiền giả thủy mặc thư thái giữa sóng mực, vận dụng sự cân bằng tuyệt đối của hai vế phương trình.",
        "moves": ["Chưởng Mực Cân Bằng", "Bút Pháp Chuyển Vế", "Sóng Mực Hài Hòa", "Trường Hà Vô Cực Thủy Mặc"],
        "passive": ("Tâm Tĩnh Cân Bằng", "Ổn định phòng thủ và giảm sát thương khi gặp câu hỏi khó."),
        "tactical": ("Mượn Lực Đáp Trả", "Chuyển hóa nhịp phòng thủ thành pha phản kích sắc bén."),
        "vfx": ["assets/fields/ocean/vfx/v05.webp", "assets/fields/ocean/vfx/v28.webp"],
    },
    7: {
        "bio": "Nữ chiến binh phong cách Anime Cel-Shading mang năng lượng ngọc lục bảo, khai căn giải phá mọi rào cản.",
        "moves": ["Xung Kích Khai Căn", "Liên Hoàn Bình Phương", "Vòng Khí Ngọc Lục", "Bùng Nổ Căn Bậc Vô Song"],
        "passive": ("Linh Giác Khai Căn", "Tăng sát thương chuẩn xác với các đòn đánh tầm trung và nặng."),
        "tactical": ("Xoay Chuyển Nhịp Đấu", "Bùng phát năng lượng khi rút ngắn khoảng cách máu."),
        "vfx": ["assets/fields/finance/vfx/v01.webp", "assets/fields/finance/vfx/v02.webp"],
    },
    8: {
        "bio": "Đấu sĩ giáp thép cam Stylized PBR 3D sở hữu sức nặng bội số, mỗi cú húc rung chuyển cả sàn đấu.",
        "moves": ["Cú Húc Lũy Thừa", "Bội Số Nghiền Ép", "Lò Phản Ứng Xung Chấn", "Địa Chấn Nhân Bội"],
        "passive": ("Giáp Bội Số Thép", "Chống chịu cực tốt trước các đòn phản công liên tiếp."),
        "tactical": ("Sóng Nghiền Phá Giáp", "Trọng kích gây sát thương nặng kèm chấn động mạnh."),
        "vfx": ["assets/fields/mythology/vfx/v01.webp", "assets/fields/mythology/vfx/v04.webp"],
    },
    9: {
        "bio": "Kỵ sĩ giáp xanh-vàng đa diện Low Poly 3D, bảo vệ sàn đấu bằng những bức tường mặt phẳng kiên cố.",
        "moves": ["Sóng Mặt Phẳng", "Khiên Tam Giác Cân", "Xung Phong Đa Diện", "Bão Khối Đa Diện"],
        "passive": ("Kết Cấu Đa Giác", "Cân bằng toàn diện giữa tấn công và phòng ngự."),
        "tactical": ("Hộ Thuẫn Hình Học", "Hạn chế tổn thất khi đối thủ tung chiêu mạnh."),
        "vfx": ["assets/fields/mythology/vfx/v09.webp", "assets/fields/finance/vfx/v08.webp"],
    },
    10: {
        "bio": "Khổng lồ khối đá ngọc lục phong cách Voxel 3D, tích tụ thể tích lập phương để giáng đòn thiên thạch.",
        "moves": ["Nắm Đấm Lập Phương", "Dậm Đất Thể Tích", "Khối Ngọc Nghiền Nát", "Thiên Thạch Thể Tích"],
        "passive": ("Thể Tích Bất Hoại", "Chỉ số phòng thủ đỉnh cao giúp trụ vững suốt 3 hiệp đấu."),
        "tactical": ("Áp Đảo Sức Nặng", "Đòn đánh hạng nặng đẩy lùi hoàn toàn thế công đối phương."),
        "vfx": ["assets/fields/ocean/vfx/v21.webp", "assets/fields/mythology/vfx/v03.webp"],
    },
    11: {
        "bio": "Sát thủ mang vòng la bàn tọa độ vàng Isometric 2.5D, dịch chuyển tức thời tới giao điểm chí tử.",
        "moves": ["Bước Nhảy Tung Độ", "Hoành Độ Truy Kích", "Vòng La Bàn Khóa Mục Tiêu", "Tuyệt Kích Giao Điểm"],
        "passive": ("Định Vị Điểm Yếu", "Tốc độ ra đòn vượt trội, cực kỳ lợi hại trong những pha PERFECT."),
        "tactical": ("Bẫy Giao Điểm", "Nhân mạnh sát thương chí mạng ở chuỗi Combo cao."),
        "vfx": ["assets/fields/ocean/vfx/v29.webp", "assets/fields/ocean/vfx/v30.webp"],
    },
    12: {
        "bio": "Giáo sư phong cách Photorealism UE5 điều khiển vòng phương trình vàng kim, bẻ cong xác suất lượng tử.",
        "moves": ["Sóng Xác Suất", "Biến Thiên Hàm Số", "Lực Hút Phương Trình", "Hố Đen Phương Trình"],
        "passive": ("Trí Tuệ Lượng Tử", "Tối ưu sát thương phép khi chinh phục các câu biểu thức hỗn hợp."),
        "tactical": ("Xoáy Hút Năng Lượng", "Gia tăng lượng Nộ thu được từ mỗi lượt trả lời chuẩn xác."),
        "vfx": ["assets/fields/science/vfx/v02.webp", "assets/fields/science/vfx/v18.webp"],
    },
    13: {
        "bio": "Thiên tài mang hào quang xoắn ốc Fibonacci 3D bán tả thực, hòa quyện mỹ học và sức mạnh tỷ lệ vàng.",
        "moves": ["Vòng Xoắn Tỷ Lệ", "Dãy Số Liên Hoàn", "Ánh Sáng Phi 1.618", "Thánh Quang Fibonacci"],
        "passive": ("Hào Quang Tỷ Lệ Vàng", "Cân bằng công thủ hoàn mỹ, bền bỉ trong những trận đấu dài."),
        "tactical": ("Nhịp Điệu Chuỗi Số", "Khuếch đại sức mạnh mỗi khi nối dài chuỗi trả lời đúng."),
        "vfx": ["assets/fields/mythology/vfx/v27.webp", "assets/fields/mythology/vfx/v28.webp"],
    },
    14: {
        "bio": "Bóng ma tối giản mang dấu X phát sáng xanh lam, ẩn mình trong bóng tối chờ tung đòn vô nghiệm.",
        "moves": ["Ảnh Kích Ẩn Số", "Chém Xuyên Ẩn X", "Hư Ảnh Biến Số", "Vực Thẳm Vô Nghiệm"],
        "passive": ("Ẩn Thân Bí Ẩn", "Tốc độ áp sát và né đòn nhanh bậc nhất đấu trường Toán Học."),
        "tactical": ("Khóa Nghiệm Chí Mạng", "Tối đa hóa sát thương khi giải chuẩn các phương trình Tìm X."),
        "vfx": ["assets/fields/finance/vfx/v29.webp", "assets/fields/science/vfx/v01.webp"],
    },
    15: {
        "bio": "Người máy thủ công đất sét Claymation đáng yêu với bàn phím số trước ngực, tung cú đập sáng tạo.",
        "moves": ["Cú Đập Đất Nặn", "Bấm Phím Tính Nhanh", "Lăn Khối Số Học", "Đại Tiệc Thủ Công Số Học"],
        "passive": ("Thân Đất Sét Đàn Hồi", "Hấp thụ lực va đập tốt và phục hồi nhịp giao tranh nhanh chóng."),
        "tactical": ("Sáng Tạo Bất Ngờ", "Tăng hiệu quả chuỗi đánh kết hợp khi duy trì nhịp trả lời đều."),
        "vfx": ["assets/fields/school/vfx/v10.webp", "assets/fields/school/vfx/v07.webp"],
    },
}

ARENA_DESCS = {
    1: "Pháo đài bàn tính cổ điển mang phong cách Pixel Art rực rỡ ánh đèn số học.",
    2: "Hang động tinh thể phát sáng lung linh lưu giữ những dãy số nguyên tố bí ẩn.",
    3: "Sân khấu rạp xiếc cổ điển thập niên 1930 ngập tràn sắc vàng và dấu cộng vui nhộn.",
    4: "Đấu trường lăng kính phẳng hình học Vector sắc nét với gam màu xanh ngọc - đỏ thẫm.",
    5: "Ga tàu điện đêm phong cách Persona 5 rực cháy tốc độ tính nhẩm siêu thanh.",
    6: "Thủy đình thủy mặc sơn thủy hữu tình, nơi hai vế phương trình đạt thế cân bằng.",
    7: "Học viện khai căn lơ lửng giữa tầng mây xanh rực rỡ theo phong cách Anime 3D.",
    8: "Xưởng lò phản ứng bội số rực lửa cam nóng bỏng với kết cấu thép đồ sộ.",
    9: "Thung lũng đa giác vàng xanh ngập nắng theo phong cách Low Poly 3D sắc khối.",
    10: "Thành trì khối đá ngọc lục bảo kiên cố dựng nên từ hàng vạn khối Voxel 3D.",
    11: "Điện thờ la bàn tọa độ cổ kính ánh vàng rực rỡ theo góc nhìn Isometric 2.5D.",
    12: "Phòng thí nghiệm lượng tử tối tân với vòng xoáy hố đen phương trình phát sáng.",
    13: "Đài thiên văn cổ đại hội tụ các vòng xoay tỷ lệ vàng dưới bầu trời ngân hà.",
    14: "Vực thẳm bóng tối tối giản dưới ánh nhật thực xanh lam huyền bí của ẩn số X.",
    15: "Bàn học thủ công đất sét đầy màu sắc ấm áp theo phong cách Claymation.",
}


def sharpen_rgb(rgb_u8: np.ndarray, amount=0.68, smooth=0.22) -> np.ndarray:
    bgr = cv2.cvtColor(rgb_u8, cv2.COLOR_RGB2BGR)
    if smooth > 0:
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
        mag = np.hypot(cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3))
        edge_m = np.clip(mag / 38.0, 0.0, 1.0)[:, :, None]
        bilat = cv2.bilateralFilter(bgr, d=5, sigmaColor=18, sigmaSpace=18).astype(np.float32)
        bgr = np.clip(bgr.astype(np.float32) * (1.0 - smooth * (1.0 - edge_m)) + bilat * (smooth * (1.0 - edge_m)), 0, 255).astype(np.uint8)
    ycrcb = cv2.cvtColor(bgr, cv2.COLOR_BGR2YCrCb).astype(np.float32)
    y = ycrcb[:, :, 0]
    blur = cv2.GaussianBlur(y, (0, 0), 1.0)
    detail = np.clip(y - blur, -30.0, 30.0)
    ycrcb[:, :, 0] = np.clip(y + detail * amount, 0.0, 255.0)
    return cv2.cvtColor(cv2.cvtColor(ycrcb.astype(np.uint8), cv2.COLOR_YCrCb2BGR), cv2.COLOR_BGR2RGB)


def sharpen_rgba(rgba_u8: np.ndarray, amount=0.58) -> np.ndarray:
    rgb = rgba_u8[:, :, :3]
    alpha = rgba_u8[:, :, 3]
    a_f = (alpha.astype(np.float32) / 255.0)[:, :, None]
    premult = np.clip(rgb.astype(np.float32) * a_f, 0, 255).astype(np.uint8)
    sharp = sharpen_rgb(premult, amount=amount, smooth=0.0)
    out_rgb = np.where((alpha >= 235)[:, :, None], sharp, rgb)
    return np.dstack([out_rgb, alpha])


def erase_corner_star_rgba(rgba_u8: np.ndarray, corner_box=170) -> np.ndarray:
    """Erase floating disconnected Gemini star in bottom-right corner of transparent RGBA sprite."""
    out = rgba_u8.copy()
    h, w = out.shape[:2]
    y0, x0 = max(0, h - corner_box), max(0, w - corner_box)
    # Run connected components on FULL image so we NEVER accidentally delete a fighter foot!
    alpha_bin = (out[:, :, 3] > 10).astype(np.uint8)
    num, labels, stats, centroids = cv2.connectedComponentsWithStats(alpha_bin, connectivity=8)
    for cid in range(1, num):
        area = stats[cid, cv2.CC_STAT_AREA]
        cx, cy = centroids[cid]
        # Disconnected small star floating in bottom-right quadrant
        if cx > w * 0.78 and cy > h * 0.78 and area < 6000:
            out[labels == cid] = 0
    return out


def extract_arena14_alpha():
    """Extract exact ground-truth Gemini star alpha map from Arena #14 pure black bottom-right."""
    a14_path = os.path.join(SRC, "toan_hoc_15_san_dau_assets", "san_dau", "14_Vuc_Tham_Bong_Den_An_So.png")
    arr = np.array(Image.open(a14_path).convert("RGB"), dtype=np.float32)
    # Star sits in [820:935, 2140:2255] inside 2280x1080
    roi = arr[820:935, 2140:2255]
    # Pure black background underneath: median corner is ~(0,0,0)
    corners = np.concatenate([roi[:8, :8].reshape(-1, 3), roi[-8:, -8:].reshape(-1, 3), roi[-8:, :8].reshape(-1, 3)], axis=0)
    bg = np.median(corners, axis=0)
    alpha = np.clip(((roi - bg) / np.maximum(255.0 - bg, 1.0)).mean(axis=2), 0.0, 0.90)
    alpha[alpha < 0.015] = 0.0
    print(f"  Extracted Arena #14 ground-truth star alpha: max={alpha.max():.3f}, nonzero={(alpha > 0.015).sum()} px")
    return alpha


def dominant_hex(rgb_u8: np.ndarray) -> str:
    small = cv2.resize(rgb_u8, (48, 48), interpolation=cv2.INTER_AREA).reshape(-1, 3)
    # Prefer saturated vibrant pixels for accent color
    hsv = cv2.cvtColor(small.reshape(48, 48, 3), cv2.COLOR_RGB2HSV).reshape(-1, 3)
    sat_mask = (hsv[:, 1] > 45) & (hsv[:, 2] > 45)
    pick_px = small[sat_mask] if sat_mask.sum() > 20 else small
    med = np.median(pick_px, axis=0).astype(int)
    return f"#{med[0]:02x}{med[1]:02x}{med[2]:02x}"


def main():
    t0 = time.time()
    print("=== Processing Math Field (#13) Master Assets ===")

    fighters_manifest = json.load(
        open(os.path.join(SRC, "toan_hoc_15_nhan_vat_15_phong_cach", "math_15_fighters_assets.json"), encoding="utf-8")
    )
    arenas_manifest = json.load(
        open(os.path.join(SRC, "toan_hoc_15_san_dau_assets", "math_15_arenas_assets.json"), encoding="utf-8")
    )
    avatars_manifest = json.load(
        open(os.path.join(SRC, "toan_hoc_15_avatar_assets", "math_15_avatars_assets.json"), encoding="utf-8")
    )

    # Create target directories
    for sub in ["chars", "arenas", "avatars"]:
        os.makedirs(os.path.join(PUB, "assets", "fields", "math", sub), exist_ok=True)
    os.makedirs(os.path.join(PUB, "assets", "neo_comic", "icons"), exist_ok=True)
    os.makedirs(os.path.join(PUB, "assets", "neo_comic", "covers"), exist_ok=True)
    os.makedirs(os.path.join(PUB, "assets", "update2", "loading", "themes"), exist_ok=True)
    os.makedirs(os.path.join(PUB, "assets", "music"), exist_ok=True)

    # 1. Process 15 Math Arenas (exact reverse alpha-unblend from Arena #14 -> 1920x909 + 640x303 thumb)
    a_star = extract_arena14_alpha()
    new_arenas = []
    qa_arena_crops = []

    for idx, ar in enumerate(arenas_manifest["arenas"], start=1):
        code = f"a{idx:02d}"
        src_fn = os.path.basename(ar["file_name"])
        src_p = os.path.join(SRC, "toan_hoc_15_san_dau_assets", "san_dau", src_fn)
        arr = np.array(Image.open(src_p).convert("RGB"), dtype=np.float32)

        # Exact mathematical reverse alpha-unblend at [820:935, 2140:2255]
        roi = arr[820:935, 2140:2255]
        unblended = np.clip((roi - 255.0 * a_star[:, :, None]) / np.maximum(1.0 - a_star[:, :, None], 0.18), 0, 255)
        arr[820:935, 2140:2255] = unblended
        clean_u8 = arr.astype(np.uint8)
        qa_arena_crops.append((code, clean_u8[800:960, 2110:2280].copy()))

        # Resize to 1920x909 + subtle luminance sharpening (Pixel Art arena #1 uses gentler smooth=0!)
        is_pixel = ar.get("art_style_name") == "Pixel Art"
        full_img = np.array(Image.fromarray(clean_u8).resize((ARENA_W, ARENA_H), Image.LANCZOS))
        full_img = sharpen_rgb(full_img, amount=0.55 if is_pixel else 0.68, smooth=0.0 if is_pixel else 0.20)
        full_dst = os.path.join(PUB, "assets", "fields", "math", "arenas", f"{code}.webp")
        Image.fromarray(full_img).save(full_dst, "WEBP", quality=80, method=6)

        thumb_img = np.array(Image.fromarray(full_img).resize((THUMB_W, THUMB_H), Image.LANCZOS))
        thumb_dst = os.path.join(PUB, "assets", "fields", "math", "arenas", f"{code}_thumb.webp")
        Image.fromarray(thumb_img).save(thumb_dst, "WEBP", quality=78, method=6)

        lum = round(float(cv2.cvtColor(thumb_img, cv2.COLOR_RGB2GRAY).mean()) / 255.0, 2)
        new_arenas.append({
            "id": f"math:{code}",
            "field": "math",
            "name": ar["name_vi"],
            "desc": ARENA_DESCS[idx],
            "image": f"assets/fields/math/arenas/{code}.webp",
            "imageHalf": f"assets/fields/math/arenas/{code}_thumb.webp",
            "thumb": f"assets/fields/math/arenas/{code}_thumb.webp",
            "lum": lum,
            "color": ar.get("ambient_lighting", {}).get("tint_hex", dominant_hex(thumb_img)),
            "free": idx <= 4,
            "price": 0 if idx <= 4 else 250,
        })
    print(f"  ✓ Processed 15 Math arenas (1920x909 + 640x303 thumbs, 100% unblended)")

    # 2. Process 15 Math Fighters & 15 Avatars
    new_chars = []
    qa_char_crops = []

    for idx, ft in enumerate(fighters_manifest["fighters"], start=1):
        code = f"c{idx:02d}"
        folder = ft["folder"]
        fn = os.path.basename(ft["character_asset"]["file_name"])
        src_p = os.path.join(SRC, "toan_hoc_15_nhan_vat_15_phong_cach", "nhan_vat", folder, fn)

        rgba = np.array(Image.open(src_p).convert("RGBA"))
        rgba = erase_corner_star_rgba(rgba)

        # Tight crop around opaque fighter silhouette (with 8px padding so feet & glow never clip)
        ys, xs = np.where(rgba[:, :, 3] > 12)
        y0, y1 = max(0, int(ys.min()) - 8), min(rgba.shape[0], int(ys.max()) + 9)
        x0, x1 = max(0, int(xs.min()) - 8), min(rgba.shape[1], int(xs.max()) + 9)
        cropped = rgba[y0:y1, x0:x1]

        # Scale cleanly to CHAR_H=840 preserving aspect ratio
        ch, cw = cropped.shape[:2]
        new_h = CHAR_H
        new_w = max(1, int(round(cw * (new_h / ch))))
        is_pixel = ft.get("art_style_name") == "Pixel Art"
        resample = Image.NEAREST if is_pixel else Image.LANCZOS
        resized = np.array(Image.fromarray(cropped).resize((new_w, new_h), resample))
        if not is_pixel:
            resized = sharpen_rgba(resized, amount=0.55)

        char_dst = os.path.join(PUB, "assets", "fields", "math", "chars", f"{code}.webp")
        Image.fromarray(resized).save(char_dst, "WEBP", quality=84, method=6)
        qa_char_crops.append((code, resized))

        # Styled Avatar (512x512 -> crisp 256x256 q=88)
        av_entry = avatars_manifest["avatars"][idx - 1]
        av_fn = os.path.basename(av_entry["file_name"])
        av_src = os.path.join(SRC, "toan_hoc_15_avatar_assets", "Math", "avatar", av_fn)
        av_im = np.array(Image.open(av_src).convert("RGB").resize((256, 256), Image.LANCZOS))
        if not is_pixel:
            av_im = sharpen_rgb(av_im, amount=0.45, smooth=0.0)
        av_dst = os.path.join(PUB, "assets", "fields", "math", "avatars", f"{code}.webp")
        Image.fromarray(av_im).save(av_dst, "WEBP", quality=88, method=6)

        role = ft.get("role", "striker")
        meta = MATH_FIGHTER_META[idx]
        base_st = dict(ROLE_STATS.get(role, {"atk": 84, "def": 82, "spd": 84, "iq": 88}))
        # Slight per-fighter individuality (±3) so every fighter feels distinct
        base_st["atk"] = min(98, base_st["atk"] + (idx % 4) - 1)
        base_st["iq"] = min(98, base_st["iq"] + ((idx * 3) % 5) - 1)

        new_chars.append({
            "id": f"math:{code}",
            "field": "math",
            "name": ft["name_vi"],
            "title": ROLE_TITLE_VI.get(role, "Đấu Sĩ"),
            "bio": meta["bio"],
            "skill": ft["skills"]["basic_attack_name"],
            "ultimate": ft["skills"]["ultimate_name"],
            "moveset": meta["moves"],
            "skills": {
                "passive": {"name": meta["passive"][0], "desc": meta["passive"][1]},
                "tactical": {"name": meta["tactical"][0], "desc": meta["tactical"][1]},
            },
            "stats": base_st,
            "image": f"assets/fields/math/chars/{code}.webp",
            "imageHalf": f"assets/fields/math/chars/{code}.webp",
            "avatar": f"assets/fields/math/avatars/{code}.webp",
            "color": dominant_hex(av_im),
            "vfx": meta["vfx"],
            "free": idx <= 4,
            "price": 0 if idx <= 4 else 350,
        })
    print(f"  ✓ Processed 15 Math fighters (h={CHAR_H}) + 15 avatars (256x256)")

    # 3. Branding: Icon (clean floating star!), Cover (vibrant Fibonacci crop!), Loading Screen #13
    bdir = os.path.join(SRC, "toan_hoc_bo_tai_nguyen_chu_de", "Math", "branding")

    icon_rgba = np.array(Image.open(os.path.join(bdir, "icon_chu_de_toan_hoc_512.png")).convert("RGBA"))
    icon_rgba = erase_corner_star_rgba(icon_rgba, corner_box=120)
    icon_rgba = sharpen_rgba(icon_rgba, amount=0.55)
    icon_dst = os.path.join(PUB, "assets", "neo_comic", "icons", "math.webp")
    Image.fromarray(icon_rgba).save(icon_dst, "WEBP", quality=92, method=6, exact=True)

    # Smart-crop right focal Fibonacci + polyhedra artwork from 1200x400 clean banner -> crisp 1152x640 (16:9-ish fits 4:3/16:9 cards cleanly)
    banner = Image.open(os.path.join(bdir, "banner_chu_de_toan_hoc_clean.png")).convert("RGB")
    # x=480..1200 (720x400, 1.8:1) keeps the full golden Fibonacci spiral & polyhedra centered!
    cover_crop = banner.crop((480, 0, 1200, 400)).resize((1152, 640), Image.LANCZOS)
    cover_arr = sharpen_rgb(np.array(cover_crop), amount=0.72, smooth=0.20)
    cover_dst = os.path.join(PUB, "assets", "neo_comic", "covers", "math.webp")
    Image.fromarray(cover_arr).save(cover_dst, "WEBP", quality=88, method=6)

    # Loading screen #13 (2280x1080)
    ld_arr = np.array(Image.open(os.path.join(bdir, "loading_screen_toan_hoc_19x9_clean.png")).convert("RGB"))
    ld_arr = sharpen_rgb(ld_arr, amount=0.72, smooth=0.25)
    ld_dst = os.path.join(PUB, "assets", "update2", "loading", "themes", "loading_13_toan_hoc_19x9.webp")
    Image.fromarray(ld_arr).save(ld_dst, "WEBP", quality=88, method=6)
    print(f"  ✓ Processed Math icon ({os.path.getsize(icon_dst)/1024:.0f} KB), cover ({os.path.getsize(cover_dst)/1024:.0f} KB), loading #13 ({os.path.getsize(ld_dst)/1024:.0f} KB)")

    # 4. Battle Music: Fast Calculation.mp3 -> assets/music/math.mp3 (clean 112k stereo via ffmpeg for crisp audio & compact Cloud Run footprint)
    bgm_src = os.path.join(SRC, "Fast Calculation.mp3")
    bgm_dst = os.path.join(PUB, "assets", "music", "math.mp3")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", bgm_src, "-c:a", "libmp3lame", "-b:a", "112k", "-ac", "2", bgm_dst],
        check=True,
    )
    print(f"  ✓ Encoded Math battle BGM: assets/music/math.mp3 ({os.path.getsize(bgm_dst)/1024:.0f} KB)")

    # 5. Update client/public/data/assets_catalog.json idempotently
    cat_path = os.path.join(PUB, "data", "assets_catalog.json")
    cat = json.load(open(cat_path, encoding="utf-8"))
    cat["characters"] = [c for c in cat["characters"] if c["field"] != "math"] + new_chars
    cat["arenas"] = [a for a in cat["arenas"] if a["field"] != "math"] + new_arenas
    with open(cat_path, "w", encoding="utf-8") as f:
        json.dump(cat, f, ensure_ascii=False, indent=2)
    print(f"  ✓ Updated assets_catalog.json -> {len(cat['characters'])} chars, {len(cat['arenas'])} arenas")

    # 6. Build visual QA sheet (all 15 cleaned arena starzones + cleaned icon + cover + sample fighters!)
    os.makedirs("/tmp/math_audit", exist_ok=True)
    qa_a = Image.new("RGB", (170 * 5, 160 * 3))
    dr = ImageDraw.Draw(qa_a)
    for i, (code, cr) in enumerate(qa_arena_crops):
        r, c = divmod(i, 5)
        qa_a.paste(Image.fromarray(cr), (c * 170, r * 160))
        dr.rectangle([c * 170, r * 160, c * 170 + 46, r * 160 + 16], fill=(0, 0, 0))
        dr.text((c * 170 + 4, r * 160 + 2), code, fill=(255, 255, 0))
    qa_a.save("/tmp/math_audit/qa_arenas_cleaned.png")

    qa_b = Image.new("RGB", (1500, 620), (18, 24, 42))
    dr2 = ImageDraw.Draw(qa_b)
    ic_p = Image.fromarray(icon_rgba).resize((260, 260), Image.LANCZOS)
    qa_b.paste(ic_p, (20, 30), ic_p)
    dr2.text((20, 8), "Math Icon (cleaned)", fill=(255, 230, 0))
    cv_p = Image.fromarray(cover_arr).resize((460, 256), Image.LANCZOS)
    qa_b.paste(cv_p, (310, 30))
    dr2.text((310, 8), "Math Cover (Fibonacci crop)", fill=(255, 230, 0))
    ld_p = Image.fromarray(ld_arr).resize((640, 303), Image.LANCZOS)
    qa_b.paste(ld_p, (810, 30))
    dr2.text((810, 8), "Math Loading #13", fill=(255, 230, 0))
    # Paste 6 cleaned fighters along bottom row
    for i, idx_f in enumerate([0, 2, 4, 7, 11, 14]):
        code, farr = qa_char_crops[idx_f]
        fim = Image.fromarray(farr)
        fim.thumbnail((220, 240), Image.LANCZOS)
        qa_b.paste(fim, (25 + i * 245, 355), fim)
        dr2.text((25 + i * 245, 336), code, fill=(0, 229, 255))
    qa_b.save("/tmp/math_audit/qa_branding_and_chars.png")

    # Compute total Math asset disk footprint
    math_bytes = os.path.getsize(icon_dst) + os.path.getsize(cover_dst) + os.path.getsize(ld_dst) + os.path.getsize(bgm_dst)
    for r, _, fs in os.walk(os.path.join(PUB, "assets", "fields", "math")):
        for f in fs:
            math_bytes += os.path.getsize(os.path.join(r, f))
    print(f"=== Math Field Assets Complete in {time.time() - t0:.1f}s (Total new assets: {math_bytes / (1024*1024):.2f} MB) ===")


if __name__ == "__main__":
    main()
