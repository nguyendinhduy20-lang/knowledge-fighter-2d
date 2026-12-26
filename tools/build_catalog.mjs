#!/usr/bin/env node
/**
 * Builds client/public/data/assets_catalog.json from tools/out/raw_catalog.json.
 * Every fighter uses ONLY their evocative Vietnamese nickname (biệt danh) with no proper personal names,
 * paired with balanced stats, combat archetype, colour-matched VFX textures, and Know Coin pricing
 * (first 4 characters + first 4 arenas FREE per field; others 350 KC / 250 KC).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIGHTERS_120 } from './fighters_120_data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/out/raw_catalog.json'), 'utf8'));

function hashKeyOf(src) {
  const m = /_([0-9a-f]{4})[0-9a-f]+(?: \((\d+)\))?\.png$/i.exec(src || '');
  return m ? `${m[1].toLowerCase()}(${m[2] ?? '0'})` : src;
}

const ARCHETYPE_BASE = {
  'Đấu Sĩ': { atk: 88, def: 78, spd: 80, iq: 80 },
  'Pháp Sư': { atk: 82, def: 73, spd: 77, iq: 92 },
  'Sát Thủ': { atk: 86, def: 70, spd: 92, iq: 80 },
  'Xạ Thủ': { atk: 87, def: 72, spd: 86, iq: 84 },
  'Đỡ Đòn': { atk: 78, def: 92, spd: 73, iq: 82 },
  'Hỗ Trợ': { atk: 76, def: 84, spd: 80, iq: 89 },
};

const ARENA_LORE = {
  school: [
    ['Sân Trường Phượng Vĩ', 'Sân trường ngập nắng với hàng phượng đỏ rực mùa thi.'],
    ['Thư Viện Học Thuật', 'Không gian tri thức cổ kính với hàng nghìn đầu sách.'],
    ['Phòng Thí Nghiệm Hóa Học', 'Dãy ống nghiệm và bảng tuần hoàn rực sáng ánh đèn.'],
    ['Giảng Đường Toán Lý', 'Bảng xanh đầy công thức và mô hình hình học không gian.'],
    ['Sân Thể Chất Đa Năng', 'Đường chạy xanh rì tràn đầy sức trẻ thanh xuân.'],
    ['Phòng Tin Học Hiện Đại', 'Hàng máy tính kết nối mạng sáng ánh xanh công nghệ.'],
    ['Hành Lang Lớp Học', 'Nơi lưu giữ tiếng trống trường và những giờ ra chơi sôi nổi.'],
    ['Hội Trường Đấu Trí', 'Sân khấu cuộc thi Đường Lên Đỉnh Tri Thức rực rỡ đèn chiếu.'],
    ['Vườn Sinh Học Trường', 'Khu vườn thực nghiệm xanh mát đầy sức sống.'],
    ['Đài Quan Sát Thiên Văn Trường', 'Mái vòm mở ra bầu trời đêm đầy sao trên tầng thượng.'],
  ],
  vietnam: [
    ['Chợ Bến Thành Sài Gòn', 'Biểu tượng kiến trúc lịch sử với tháp đồng hồ trứ danh giữa lòng TP.HCM.'],
    ['Nhà Hát Hoa Sen Đương Đại', 'Công trình kiến trúc xanh hiện đại lấy cảm hứng từ đóa sen Việt.'],
    ['Chợ Nổi Cái Răng', 'Sông nước miền Tây nhộn nhịp ghe thuyền đầy ắp trái cây tươi.'],
    ['Khuê Văn Các Văn Miếu', 'Biểu tượng văn hiến ngàn năm của đất học Thăng Long – Hà Nội.'],
    ['Ruộng Bậc Thang Tây Bắc', 'Những thửa ruộng vàng uốn lượn giữa mây trời đại ngàn.'],
    ['Bảo Tàng Gốm Bát Tràng', 'Bàn xoay gốm khổng lồ mang đậm dấu ấn làng nghề truyền thống.'],
    ['Vịnh Hạ Long Hoàng Hôn', 'Di sản thiên nhiên thế giới rực rỡ ánh chiều buông trên ngàn đảo đá.'],
    ['Cầu Vàng Bà Nà Hills', 'Đôi bàn tay đá khổng lồ nâng dải lụa vàng giữa biển mây.'],
    ['Cầu Rồng Đà Nẵng Về Đêm', 'Rồng vàng rực sáng ánh đèn neon bên dòng sông Hàn lộng gió.'],
    ['Hồ Gươm Tháp Rùa', 'Mặt hồ tĩnh lặng giữa lòng thủ đô với hàng liễu rủ cổ kính.'],
    ['Hoàng Thành Huế Ngọ Môn', 'Kinh thành cổ uy nghiêm rực rỡ dưới ánh bình minh cố đô.'],
    ['Phố Cổ Hội An Đèn Lồng', 'Những mái ngói vàng rực rỡ ánh đèn lồng lung linh bên sông Hoài.'],
    ['Chùa Một Cột Liên Hoa', 'Đóa sen kiến trúc độc đáo vươn lên giữa hồ nước thanh tịnh.'],
    ['Đỉnh Fansipan Nóc Nhà Đông Dương', 'Biển mây cuồn cuộn trên độ cao 3.143m đầy tự hào.'],
    ['Thánh Địa Mỹ Sơn', 'Quần thể đền tháp Chăm Pa cổ kính dưới ánh nắng xuyên rừng.'],
  ],
  movie: [
    ['Phim Trường Hollywood', 'Đại lộ ánh đèn và máy quay chuyên nghiệp sẵn sàng bấm máy.'],
    ['Thảm Đỏ Đêm Trao Giải', 'Rừng đèn flash chớp sáng chào đón những huyền thoại màn bạc.'],
    ['Nhà Hát Lớn Nhung Đỏ', 'Sân khấu kịch nghệ tráng lệ với dàn đèn chùm cổ điển.'],
    ['Hậu Trường Phông Xanh CGI', 'Không gian tạo nên những kỹ xảo điện ảnh kỳ vĩ.'],
    ['Rạp Chiếu Bóng Cổ Điển', 'Màn ảnh rộng phát sáng những thước phim bất hủ.'],
    ['Phố Điện Ảnh Neon Cyberpunk', 'Khung cảnh tương lai rực rỡ từ các siêu phẩm khoa học viễn tưởng.'],
    ['Phim Trường Cổ Trang', 'Cung điện mái ngói bay bổng từ những tác phẩm kiếm hiệp.'],
    ['Hầm Bí Mật Phim Noir', 'Ánh đèn đường mờ ảo trong đêm mưa đầy bí ẩn.'],
    ['Sân Khấu Nhạc Kịch Broadway', 'Đỉnh cao nghệ thuật biểu diễn với ánh sáng đa sắc.'],
    ['Xưởng Vẽ Hoạt Hình Anime', 'Thế giới sống động bước ra từ từng khung vẽ tay tinh xảo.'],
    ['Sân Khấu Cải Lương Truyền Thống', 'Rực rỡ sắc màu sân khấu dân tộc Việt Nam.'],
    ['Trạm Vũ Trụ Sci-Fi', 'Khoang chỉ huy hiện đại ngoài quỹ đạo trái đất.'],
    ['Quảng Trường Siêu Anh Hùng', 'Trung tâm thành phố sẵn sàng cho trận đại chiến nảy lửa.'],
    ['Kho Lưu Trữ Cuộn Phim', 'Nơi bảo tồn hàng thế kỷ lịch sử nghệ thuật thứ bảy.'],
    ['Đấu Trường Màn Ảnh Rộng', 'Sân khấu ánh sáng tối thượng dành cho trận chung kết điện ảnh.'],
  ],
  music: [
    ['Sân Khấu Rock Arena', 'Dàn loa khổng lồ và cột lửa bùng cháy theo từng nhịp guitar.'],
    ['Nhà Hát Giao Hưởng Hoàng Gia', 'Không gian âm học hoàn hảo ngập tràn ánh vàng cổ điển.'],
    ['Đêm Hội EDM Neon', 'Ánh laser quét ngang bầu trời đêm cuồng nhiệt.'],
    ['Phòng Thu Âm Đẳng Cấp', 'Bàn mixer sáng rực từng dải sóng âm chuẩn phòng thu.'],
    ['Sân Khấu Đường Phố Hip-Hop', 'Tường graffiti rực rỡ và nhịp bass vang dội góc phố.'],
    ['Câu Lạc Bộ Jazz Cổ Điển', 'Ánh đèn ấm áp bên tiếng saxophone trầm bổng sâu lắng.'],
    ['Đình Làng Dân Ca Quan Họ', 'Không gian mộc mạc vang vọng tiếng đàn bầu và sáo trúc.'],
    ['Đấu Trường Rap Cypher', 'Vòng tròn ánh sáng nơi những vần điệu sắc bén đối đầu.'],
    ['Sân Vận Động Đại Nhạc Hội', 'Biển lightstick rực sáng hàng chục nghìn khán giả cổ vũ.'],
    ['Quán Cà Phê Acoustic', 'Không gian ấm cúng với guitar gỗ và ánh đèn dây dịu nhẹ.'],
    ['Sân Khấu K-Pop Hologram', 'Màn hình LED khổng lồ đồng bộ theo từng bước nhảy.'],
    ['Vũ Trường Disco Thập Niên 80', 'Quả cầu gương lấp lánh trên sàn nhảy phát sáng.'],
    ['Đảo Nhạc Cụ Cổ Điển', 'Thế giới huyền ảo nơi những nốt nhạc bay lượn trên không.'],
    ['Thành Phố Sóng Âm Tương Lai', 'Đường chân trời biến hóa theo tần số âm thanh thời gian thực.'],
  ],
  food: [
    ['Quảng Trường Nghệ Thuật Ẩm Thực', 'Không gian pop-art rực rỡ tôn vinh tinh hoa sáng tạo món ngon.'],
    ['Xưởng Rang Xay Cà Phê', 'Hương cà phê nồng nàn giữa những cỗ máy rang đồng cổ điển.'],
    ['Nhà Kính Thảo Mộc Xanh', 'Ánh nắng chan hòa nuôi dưỡng những nguyên liệu tươi ngon nhất.'],
    ['Quảng Trường Pizza Ý', 'Lò gạch củi rực lửa giữa góc phố Địa Trung Hải đầy nắng.'],
    ['Phố Bảng Hiệu Pop-Art', 'Góc phố ẩm thực năng động đầy sắc màu hiện đại.'],
    ['Phố Nướng Đêm Khói Bếp', 'Hương thịt nướng thơm lừng dưới ánh đèn vàng ấm cúng.'],
    ['Tiệm Bánh Mì Lò Gạch', 'Mùi bánh nướng mới ra lò thơm ngát không gian cổ điển.'],
    ['Quán Ăn Diner Cổ Điển', 'Sàn caro đen trắng và máy hát đĩa thập niên 50 sôi động.'],
    ['Tiệm Bánh Ngọt Pastel', 'Thiên đường macaron và kem tươi ngọt ngào tinh tế.'],
    ['Nhà Hàng Đại Tiệc Hoàng Gia', 'Không gian sang trọng với ánh nến vàng lung linh.'],
    ['Phố Trà Sữa & Ăn Vặt', 'Góc phố trẻ trung ngập tràn màu sắc rực rỡ.'],
    ['Phòng Bếp Phân Tử Tương Lai', 'Công nghệ chế biến hiện đại giữa trạm không gian sáng bạc.'],
    ['Phố Ẩm Thực Đèn Lồng Đêm', 'Con phố đêm rực sáng đèn lồng ngập tràn món ngon châu Á.'],
    ['Sảnh Tiệc Michelin Tráng Lệ', 'Đỉnh cao ẩm thực thế giới với ánh đèn chùm pha lê.'],
    ['Quán Trà Đạo & Sushi Gỗ', 'Không gian tối giản thanh tịnh mang tinh thần Nhật Bản.'],
  ],
  sport: [
    ['Sân Vận Động Quốc Gia', 'Khán đài rực lửa sắc cờ cổ vũ dưới ánh đèn cao áp.'],
    ['Sân Quần Vợt Grand Slam', 'Mặt sân chuẩn quốc tế cho những pha đôi công nảy lửa.'],
    ['Nhà Thi Đấu Bơi Lội Olympic', 'Làn nước xanh trong lấp lánh chuẩn đường đua thế giới.'],
    ['Võ Đài Boxing Ánh Đèn', 'Sàn đấu trung tâm nơi mọi cú đấm đều được ghi dấu.'],
    ['Đường Chạy Điền Kinh Quốc Tế', 'Đường piste đỏ rực chứng kiến những kỷ lục tốc độ.'],
    ['Sân Bóng Rổ Đèn Đêm', 'Không khí bóng rổ đường phố bùng nổ năng lượng.'],
    ['Nhà Thi Đấu Bóng Chuyền', 'Sàn gỗ sáng bóng vang dội tiếng cổ vũ cuồng nhiệt.'],
    ['Đường Đua Tốc Độ F1', 'Khúc cua rực lửa với tiếng động cơ gầm vang.'],
    ['Hội Trường Đại Kiện Tướng', 'Không gian trang trọng cho những trận đấu trí đỉnh cao.'],
    ['Đấu Trường eSports Chung Kết', 'Màn hình khổng lồ và ánh sáng sân khấu rực rỡ.'],
    ['Sân Cầu Lông Vô Địch', 'Ánh sáng tập trung cho từng pha đập cầu tốc độ cao.'],
    ['Lồng Bát Giác MMA', 'Đấu trường võ tổng hợp đầy kịch tính và bản lĩnh.'],
    ['Trường Bắn Cung Quốc Tế', 'Gió lộng và những tấm bia vàng chờ mũi tên hoàn hảo.'],
    ['Sân Cỏ Hoàng Hôn', 'Ánh chiều rực rỡ trên mặt cỏ xanh mướt của trận chung kết.'],
    ['Trung Tâm Huấn Luyện Đỉnh Cao', 'Nơi rèn luyện ý chí và sức mạnh của các nhà vô địch.'],
  ],
  medical: [
    ['Trung Tâm Y Khoa Hiện Đại', 'Không gian sáng sạch tích hợp công nghệ chẩn đoán tiên tiến.'],
    ['Phòng Nghiên Cứu Sinh Học', 'Ánh sáng xanh ngọc hiện đại của khoa học sức khỏe.'],
    ['Vườn Thảo Dược Thiên Nhiên', 'Hương cây thuốc quý thanh mát giúp cân bằng thân tâm.'],
    ['Học Viện Y Dược Cổ Kính', 'Nơi đào tạo những thế hệ thầy thuốc giàu tri thức.'],
    ['Phòng Tập Phục Hồi Chức Năng', 'Tràn ngập ánh sáng tự nhiên và năng lượng sống khỏe.'],
    ['Trung Tâm Dinh Dưỡng Xanh', 'Sắc xanh tươi mát của thực phẩm sạch và lối sống lành mạnh.'],
    ['Hành Lang Sức Khỏe Cộng Đồng', 'Không gian rộng mở lan tỏa thông điệp phòng bệnh hơn chữa bệnh.'],
    ['Phòng Phẫu Thuật Công Nghệ Cao', 'Độ chính xác tuyệt đối với cánh tay robot hỗ trợ y khoa.'],
    ['Nhà Thuốc Đông Y Cổ Truyền', 'Tủ thuốc gỗ trầm ấm lưu giữ tinh hoa y học cổ truyền.'],
    ['Công Viên Thể Dục Bình Minh', 'Ánh nắng sớm trong lành cho nhịp tim khỏe mạnh.'],
    ['Trung Tâm Nghiên Cứu Vắc-Xin', 'Phòng thí nghiệm vô trùng bảo vệ sức khỏe nhân loại.'],
    ['Không Gian Thiền & Tâm Lý', 'Khu vườn yên bình giúp giải tỏa căng thẳng và phục hồi tinh thần.'],
    ['Trạm Cấp Cứu Phản Ứng Nhanh', 'Sẵn sàng mọi lúc bảo vệ nhịp sống an toàn.'],
    ['Đài Tưởng Niệm Ngành Y', 'Biểu tượng vinh danh những chiến sĩ áo trắng tận tụy.'],
    ['Thành Phố Y Tế Tương Lai', 'Tổ hợp chăm sóc sức khỏe thông minh xanh và bền vững.'],
  ],
  science: [
    ['Trạm Không Gian Quỹ Đạo', 'Nhìn xuống hành tinh xanh rực sáng giữa vũ trụ bao la.'],
    ['Trung Tâm Dữ Liệu Siêu Máy Tính', 'Hàng nghìn máy chủ ánh cyan xử lý triệu phép tính mỗi giây.'],
    ['Phòng Thí Nghiệm Lượng Tử', 'Lõi máy tính lượng tử vàng rực lơ lửng trong trường lạnh sâu.'],
    ['Đài Thiên Văn Đỉnh Núi', 'Kính viễn vọng khổng lồ hướng thẳng tới Dải Ngân Hà.'],
    ['Thành Phố Năng Lượng Mặt Trời', 'Tua-bin gió và tấm pin quang điện sáng rực tương lai xanh.'],
    ['Xưởng Chế Tạo Robot', 'Cánh tay cơ khí và bản vẽ hologram vận hành đồng bộ.'],
    ['Đường Hầm Gia Tốc Hạt', 'Vòng nam châm siêu dẫn nơi các hạt ánh sáng va chạm.'],
    ['Phòng Lab Công Nghệ Sinh Học', 'Mô hình chuỗi xoắn kép phát sáng lung linh trong phòng thí nghiệm.'],
    ['Mạng Lưới Không Gian Mạng', 'Đại lộ dữ liệu số nơi những dòng mã chạy tốc độ ánh sáng.'],
    ['Khu Vườn Sinh Thái Mái Vòm', 'Hệ sinh thái nhân tạo bền vững trên hành tinh mới.'],
    ['Thung Lũng Khởi Nghiệp Công Nghệ', 'Biểu tượng đổi mới sáng tạo rực sáng giữa màn đêm.'],
    ['Cầu Ánh Sáng Hologram', 'Cây cầu năng lượng nối liền hai đỉnh tháp khoa học.'],
    ['Bãi Phóng Tên Lửa Vũ Trụ', 'Bệ phóng bùng cháy sẵn sàng đưa nhân loại vươn tới các vì sao.'],
    ['Bảo Tàng Phát Minh Nhân Loại', 'Nơi hội tụ những cột mốc vĩ đại làm thay đổi lịch sử.'],
    ['Lõi Năng Lượng Hợp Hạch', 'Nguồn sáng vô tận thắp lên kỷ nguyên khoa học mới.'],
  ],
};

function statsForArchetype(archetype, idx, field) {
  const base = ARCHETYPE_BASE[archetype] || ARCHETYPE_BASE['Đấu Sĩ'];
  const s = (idx * 17 + field.charCodeAt(0) * 7) % 9; // deterministic subtle variation -4..+4
  const jitter = (offset) => ((s + offset) % 7) - 3;
  const clamp = (v) => Math.max(66, Math.min(97, v));
  return {
    atk: clamp(base.atk + jitter(0)),
    def: clamp(base.def + jitter(2)),
    spd: clamp(base.spd + jitter(4)),
    iq: clamp(base.iq + jitter(6)),
  };
}

const byField = {};
for (const r of raw) {
  byField[r.field] ??= { char: [], arena: [], vfx: [] };
  byField[r.field][r.kind].push(r);
}

const characters = [];
const arenas = [];
const vfxMap = {};

for (const field of Object.keys(FIGHTERS_120)) {
  const bucket = byField[field] || { char: [], arena: [], vfx: [] };
  bucket.char.sort((a, b) => a.idx - b.idx);
  bucket.arena.sort((a, b) => a.idx - b.idx);
  bucket.vfx.sort((a, b) => a.idx - b.idx);

  vfxMap[field] = bucket.vfx.map((v) => ({ file: v.file, shape: v.shape, color: v.color }));

  const vfxByKey = new Map();
  for (const v of bucket.vfx) {
    vfxByKey.set(hashKeyOf(v.src), v);
  }

  const fieldDefs = FIGHTERS_120[field];

  bucket.char.forEach((c, i) => {
    const key = hashKeyOf(c.src);
    const def = fieldDefs[key];
    if (!def) {
      throw new Error(`Missing audited fighter definition for ${field} char #${c.idx} (${key} / ${c.src})`);
    }
    const [slashKey, beamKey] = def.vfx;
    const slashRec = vfxByKey.get(slashKey);
    const beamRec = vfxByKey.get(beamKey);
    if (!slashRec || !beamRec) {
      throw new Error(
        `Missing VFX mapping for ${field}:${key} (${def.name}): slash=${slashKey} (${Boolean(slashRec)}), beam=${beamKey} (${Boolean(beamRec)})`,
      );
    }

    const stats = statsForArchetype(def.archetype, i, field);
    characters.push({
      id: `${field}:c${String(c.idx).padStart(2, '0')}`,
      field,
      // Strictly nickname only (tên hiệu / biệt danh) — matched to actual sprite
      name: def.name,
      title: def.archetype,
      bio: def.bio,
      skill: def.moveset[2],
      ultimate: def.moveset[3],
      moveset: def.moveset,
      skills: {
        passive: { name: def.passive[0], desc: def.passive[1] },
        tactical: { name: def.tactical[0], desc: def.tactical[1] },
      },
      stats,
      image: c.file,
      imageHalf: c.fileHalf,
      avatar: c.avatar,
      color: c.color,
      vfx: [slashRec.file, beamRec.file],
      free: i < 4,
      price: i < 4 ? 0 : 350,
    });
  });

  bucket.arena.forEach((a, i) => {
    const lore = ARENA_LORE[field][i] || [
      `Đấu Trường ${field.toUpperCase()} #${i + 1}`,
      'Sàn đấu kiến thức rực rỡ ánh sáng và hào khí.',
    ];
    arenas.push({
      id: `${field}:a${String(a.idx).padStart(2, '0')}`,
      field,
      name: lore[0],
      desc: lore[1],
      image: a.file,
      imageHalf: a.fileHalf,
      thumb: a.thumb,
      lum: a.lum,
      color: a.color,
      free: i < 4,
      price: i < 4 ? 0 : 250,
    });
  });
}

if (characters.length !== 120) {
  throw new Error(`Expected exactly 120 audited characters, got ${characters.length}`);
}

const outPath = path.join(ROOT, 'client/public/data/assets_catalog.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ version: 3, characters, arenas, vfx: vfxMap }, null, 2));

const freeChars = characters.filter((c) => c.free).length;
const freeArenas = arenas.filter((a) => a.free).length;
console.log(
  `Catalog v3 written (visually audited 120 fighters + exact 1-to-1 VFX): ${characters.length} chars (${freeChars} free), ${arenas.length} arenas (${freeArenas} free)`,
);
