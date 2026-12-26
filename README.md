# Đấu Trường Tri Thức (Knowledge Fighter 2D)

Game đối kháng kiến thức 2D góc nhìn ngang 1vs1 phong cách **Neo-Comic Pop**, hỗ trợ cả **Offline (Đấu với Máy)** và **Online PvP 1vs1 thời gian thực**, có phiên bản **Web** và **Android APK** mặc định xoay ngang (`sensorLandscape`).

## Điểm nổi bật
- **12 lĩnh vực kiến thức · 60.000 câu hỏi** (5.000 câu/chủ đề), nén lossless `.json.gz` chạy mượt 100% Offline trên Android APK.
- **180 võ sĩ Neo-Comic** (48 tướng mở sẵn miễn phí) với bộ chiêu thức, nội tại, kỹ năng chiến thuật & hiệu ứng VFX riêng biệt.
- **174 sàn đấu 19:9** (48 sàn mở sẵn miễn phí) cùng **13 bản nhạc nền** (sảnh chờ + 12 chủ đề chiến đấu).
- **Chế độ Online PvP 1vs1**: Tìm trận nhanh, tạo phòng mã 6 ký tự, chat bong bóng thoại, gộp chung kho sàn đấu (Union Arenas) của 2 người chơi, mở khóa tướng & sàn đấu ngay trong phòng.
- **Tối ưu điện thoại Android**: Khóa xoay ngang mặc định (`sensorLandscape`), toàn màn hình tràn viền notch, giữ màn hình luôn sáng, hỗ trợ nút Back vật lý, tự lưu tiến trình Offline & kết nối Online PvP tới `https://knowfightonline.cloud.run`.

## Tải file APK cho điện thoại Android
1. Vào mục **Releases** của kho lưu trữ này (hoặc tab **Actions → Build Android APK → Artifacts**).
2. Tải file **`DauTruongTriThuc.apk`**.
3. Mở file trên điện thoại Android, cho phép cài đặt từ nguồn không xác định (nếu được hỏi) và nhấn **Cài đặt**.

## Chạy cục bộ & Build Android
```bash
npm install
npm run typecheck
npm run build
npm start
```

Đồng bộ & build dự án Android Capacitor:
```bash
VITE_ONLINE_SERVER_URL=https://knowfightonline.cloud.run npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

## Chơi trực tuyến trên trình duyệt
- **KnowFightOnline**: https://knowfightonline.cloud.run
