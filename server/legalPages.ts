import type { Express, Request, Response } from 'express';

const APP_NAME_VI = 'Đấu Trường Tri Thức';
const APP_NAME_EN = 'Knowledge Arena';
const PACKAGE_ID = 'com.knowfight.arena2d';
const DEVELOPER_NAME = 'KnowFight Studio';
const SUPPORT_EMAIL = 'knowfightonline@gmail.com';
const EFFECTIVE_DATE = '2026-12-30';
const DEFAULT_UPLOAD_SHA256 =
  '43:63:F1:EC:43:B9:1B:0B:98:C8:C5:8D:F0:D5:F7:C9:86:43:D2:C5:CA:8E:78:1E:1E:55:95:B4:36:32:64:AB';

function renderLegalShell(opts: {
  titleVi: string;
  titleEn: string;
  badgeVi: string;
  badgeEn: string;
  activeNav: 'privacy' | 'terms' | 'delete';
  bodyVi: string;
  bodyEn: string;
  defaultLang: 'vi' | 'en';
}): string {
  const { titleVi, titleEn, badgeVi, badgeEn, activeNav, bodyVi, bodyEn, defaultLang } = opts;
  return `<!DOCTYPE html>
<html lang="${defaultLang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${defaultLang === 'en' ? `${titleEn} — ${APP_NAME_EN}` : `${titleVi} — ${APP_NAME_VI}`}</title>
  <style>
    :root {
      --bg: #0b0e18;
      --panel: #151b2e;
      --panel-2: #1e2742;
      --ink: #0b0e18;
      --gold: #ffe600;
      --cyan: #00e5ff;
      --pink: #ff2a85;
      --red: #ff3b30;
      --green: #22c55e;
      --text: #f8fafc;
      --muted: #cbd5e1;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      background: radial-gradient(circle at top, #1b2442 0%, var(--bg) 62%);
      color: var(--text);
      line-height: 1.65;
      min-height: 100vh;
    }
    .wrap {
      max-width: 880px;
      margin: 0 auto;
      padding: 24px 16px 56px;
    }
    .topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 20px;
      padding: 12px 16px;
      background: var(--panel);
      border: 3px solid var(--ink);
      border-radius: 14px;
      box-shadow: 5px 5px 0 var(--ink);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 900;
      font-size: 16px;
      letter-spacing: 0.03em;
      color: var(--gold);
      text-transform: uppercase;
      text-decoration: none;
    }
    .nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .nav a {
      padding: 6px 12px;
      border-radius: 8px;
      border: 2px solid var(--ink);
      background: var(--panel-2);
      color: #e2e8f0;
      font-weight: 800;
      font-size: 12px;
      text-transform: uppercase;
      text-decoration: none;
    }
    .nav a.active {
      background: var(--gold);
      color: var(--ink);
      box-shadow: 2px 2px 0 var(--ink);
    }
    .lang-switch {
      display: inline-flex;
      background: var(--ink);
      border-radius: 9px;
      padding: 3px;
      gap: 3px;
    }
    .lang-switch button {
      border: 0;
      border-radius: 6px;
      padding: 5px 10px;
      font-weight: 900;
      font-size: 12px;
      cursor: pointer;
      background: transparent;
      color: #94a3b8;
    }
    .lang-switch button.active {
      background: var(--cyan);
      color: var(--ink);
    }
    .card {
      background: var(--panel);
      border: 3.5px solid var(--ink);
      border-radius: 18px;
      box-shadow: 7px 7px 0 var(--ink);
      overflow: hidden;
    }
    .accent-bar {
      height: 10px;
      background: linear-gradient(90deg, var(--cyan), var(--gold), var(--pink));
      border-bottom: 3px solid var(--ink);
    }
    .card-body {
      padding: 26px 24px 32px;
    }
    .badge {
      display: inline-block;
      padding: 4px 12px;
      background: var(--gold);
      color: var(--ink);
      border: 2.5px solid var(--ink);
      box-shadow: 3px 3px 0 var(--ink);
      font-weight: 900;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      margin-bottom: 10px;
    }
    h1 {
      margin: 4px 0 8px;
      font-size: clamp(22px, 3.8vw, 34px);
      line-height: 1.2;
      color: #fffdf5;
    }
    .meta {
      color: var(--muted);
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 22px;
      padding-bottom: 14px;
      border-bottom: 2px solid rgba(255,255,255,0.12);
    }
    h2 {
      margin: 24px 0 10px;
      font-size: 18px;
      color: var(--gold);
      border-left: 4px solid var(--cyan);
      padding-left: 10px;
    }
    p, li {
      color: #e2e8f0;
      font-size: 14.5px;
    }
    ul, ol {
      padding-left: 22px;
    }
    li { margin-bottom: 6px; }
    .callout {
      background: var(--panel-2);
      border: 2.5px solid var(--cyan);
      border-radius: 12px;
      padding: 14px 16px;
      margin: 16px 0;
    }
    .callout-danger {
      background: rgba(255, 59, 48, 0.14);
      border: 2.5px solid var(--red);
      border-radius: 12px;
      padding: 16px;
      margin: 18px 0;
    }
    .btn {
      display: inline-block;
      padding: 11px 20px;
      border-radius: 10px;
      border: 3px solid var(--ink);
      box-shadow: 4px 4px 0 var(--ink);
      font-weight: 900;
      font-size: 14px;
      text-transform: uppercase;
      text-decoration: none;
      cursor: pointer;
    }
    .btn-danger {
      background: var(--red);
      color: #ffffff;
    }
    .btn-primary {
      background: var(--gold);
      color: var(--ink);
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
      font-size: 13.5px;
    }
    th, td {
      border: 1.5px solid rgba(255,255,255,0.16);
      padding: 9px 10px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: var(--panel-2);
      color: var(--gold);
      font-weight: 800;
    }
    a { color: var(--cyan); }
    .hidden { display: none !important; }
    footer {
      text-align: center;
      color: #94a3b8;
      font-size: 12.5px;
      margin-top: 22px;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="topbar">
      <a href="/" class="brand">⚡ ${APP_NAME_VI} / ${APP_NAME_EN}</a>
      <div class="nav">
        <a href="/privacy" class="${activeNav === 'privacy' ? 'active' : ''}">Privacy</a>
        <a href="/terms" class="${activeNav === 'terms' ? 'active' : ''}">Terms</a>
        <a href="/delete-account" class="${activeNav === 'delete' ? 'active' : ''}">Delete Account</a>
        <div class="lang-switch" role="group" aria-label="Language">
          <button type="button" id="btn-vi" class="${defaultLang === 'vi' ? 'active' : ''}" onclick="setLang('vi')">🇻🇳 VI</button>
          <button type="button" id="btn-en" class="${defaultLang === 'en' ? 'active' : ''}" onclick="setLang('en')">🇬🇧 EN</button>
        </div>
      </div>
    </div>

    <main class="card">
      <div class="accent-bar"></div>
      <div class="card-body">
        <section id="content-vi" class="${defaultLang === 'vi' ? '' : 'hidden'}">
          <span class="badge">${badgeVi}</span>
          <h1>${titleVi}</h1>
          <div class="meta">
            Ứng dụng: <strong>${APP_NAME_VI} (${APP_NAME_EN})</strong> • Mã gói Android: <code>${PACKAGE_ID}</code> • Nhà phát triển: <strong>${DEVELOPER_NAME}</strong> • Hiệu lực từ: ${EFFECTIVE_DATE}
          </div>
          ${bodyVi}
        </section>

        <section id="content-en" class="${defaultLang === 'en' ? '' : 'hidden'}">
          <span class="badge">${badgeEn}</span>
          <h1>${titleEn}</h1>
          <div class="meta">
            Application: <strong>${APP_NAME_EN} (${APP_NAME_VI})</strong> • Android Package: <code>${PACKAGE_ID}</code> • Developer: <strong>${DEVELOPER_NAME}</strong> • Effective Date: ${EFFECTIVE_DATE}
          </div>
          ${bodyEn}
        </section>
      </div>
    </main>

    <footer>
      © 2026 ${DEVELOPER_NAME} • ${APP_NAME_VI} (${APP_NAME_EN}) • Support: <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>
    </footer>
  </div>

  <script>
    function setLang(l) {
      document.documentElement.lang = l;
      document.getElementById('content-vi').classList.toggle('hidden', l !== 'vi');
      document.getElementById('content-en').classList.toggle('hidden', l !== 'en');
      document.getElementById('btn-vi').classList.toggle('active', l === 'vi');
      document.getElementById('btn-en').classList.toggle('active', l === 'en');
      try { localStorage.setItem('kf_lang_v1', l); } catch (e) {}
    }
    (function () {
      var q = new URLSearchParams(location.search).get('lang');
      if (q === 'vi' || q === 'en') return setLang(q);
      try {
        var saved = localStorage.getItem('kf_lang_v1');
        if (saved === 'vi' || saved === 'en') setLang(saved);
      } catch (e) {}
    })();
  </script>
</body>
</html>`;
}

const PRIVACY_VI = `
<p><strong>${DEVELOPER_NAME}</strong> tôn trọng quyền riêng tư của người chơi. Chính sách này giải thích rõ loại dữ liệu ứng dụng <strong>${APP_NAME_VI} (${APP_NAME_EN})</strong> thu thập, cách sử dụng, bảo vệ và quyền kiểm soát dữ liệu của bạn trên cả phiên bản Web và ứng dụng Android (<code>${PACKAGE_ID}</code>).</p>

<h2>1. Dữ liệu chúng tôi thu thập</h2>
<table>
  <thead>
    <tr><th>Loại dữ liệu</th><th>Mục đích sử dụng</th><th>Bắt buộc?</th></tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Thông tin tài khoản Google / Gmail</strong> (Email, Firebase UID, tên hiển thị mặc định)</td>
      <td>Xác thực đăng nhập và đồng bộ dữ liệu lưu đám mây (Cloud Save) xuyên suốt thiết bị.</td>
      <td>Tùy chọn (có thể chơi Chế độ Khách cục bộ không cần đăng nhập)</td>
    </tr>
    <tr>
      <td><strong>Hồ sơ & Tiến độ trò chơi</strong> (Tên hiển thị, Avatar võ sĩ, Cấp độ, EXP, Know Coin, tướng/sàn đấu đã mở, Nhiệm vụ, 42 Danh hiệu, thống kê trận đấu)</td>
      <td>Lưu trữ tiến độ chơi, ghép trận Online 1vs1 và tính điểm nhiệm vụ/thành tựu.</td>
      <td>Tự động lưu trên máy (Khách) hoặc Cloud Firestore (khi đăng nhập Gmail)</td>
    </tr>
    <tr>
      <td><strong>Tin nhắn phòng chờ Online & Báo cáo vi phạm (UGC)</strong></td>
      <td>Cho phép 2 người chơi trao đổi chọn chủ đề trong phòng chờ PvP. Tin nhắn chat chỉ tồn tại tạm thời trong phiên phòng đấu; riêng báo cáo vi phạm (Report) được lưu trên máy chủ để xử lý an toàn cộng đồng.</td>
      <td>Chỉ khi tham gia chế độ Online PvP</td>
    </tr>
  </tbody>
</table>

<h2>2. Dữ liệu chúng tôi KHÔNG thu thập</h2>
<ul>
  <li>Không thu thập vị trí GPS, danh bạ, ảnh cá nhân trong thư viện máy, micro, camera hay tin nhắn SMS.</li>
  <li>Không bán dữ liệu người dùng cho bên thứ ba và không chạy mạng quảng cáo theo dõi hành vi (Ad Tracking).</li>
</ul>

<h2>3. Dịch vụ bên thứ ba & Bảo mật truyền tải</h2>
<p>Ứng dụng sử dụng hạ tầng bảo mật của <strong>Google Cloud Platform & Firebase</strong> (Firebase Authentication, Cloud Firestore, Cloud Run). Toàn bộ dữ liệu trao đổi giữa thiết bị và máy chủ đều được mã hóa bằng giao thức <strong>HTTPS / TLS</strong>.</p>

<h2>4. An toàn cộng đồng & Nội dung do người dùng tạo (UGC)</h2>
<p>Khung Chat phòng chờ Online tích hợp bộ lọc tự động ngôn từ nhạy cảm/thù hận/link spam cho cả Tiếng Việt và Tiếng Anh, đồng thời cung cấp nút <strong>Báo cáo (Report)</strong> và <strong>Chặn (Block)</strong> ngay trong phòng đấu.</p>

<h2>5. Quyền riêng tư trẻ em</h2>
<p>Trò chơi hướng tới đối tượng người chơi từ <strong>13 tuổi trở lên</strong>. Chúng tôi không cố ý thu thập thông tin cá nhân của trẻ em dưới 13 tuổi. Nếu phụ huynh phát hiện trẻ nhỏ đăng ký tài khoản, vui lòng sử dụng trang <a href="/delete-account">Xóa tài khoản</a> hoặc liên hệ <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> để xóa ngay lập tức.</p>

<h2>6. Quyền kiểm soát & Xóa tài khoản vĩnh viễn</h2>
<p>Bạn có toàn quyền chỉnh sửa tên hiển thị hoặc <strong>xóa vĩnh viễn toàn bộ tài khoản và dữ liệu trò chơi</strong> bất cứ lúc nào:</p>
<ul>
  <li><strong>Ngay trong game:</strong> Mở <em>Hồ sơ (Profile) → XÓA TÀI KHOẢN → nhập DELETE → Xác nhận xóa vĩnh viễn</em>.</li>
  <li><strong>Trực tiếp trên Web (kể cả khi đã gỡ ứng dụng):</strong> Truy cập <a href="/delete-account">https://knowfightonline.cloud.run/delete-account</a>.</li>
</ul>

<h2>7. Liên hệ</h2>
<p>Mọi thắc mắc về quyền riêng tư hoặc yêu cầu hỗ trợ dữ liệu, vui lòng gửi email đến <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>
`;

const PRIVACY_EN = `
<p><strong>${DEVELOPER_NAME}</strong> respects your privacy. This Privacy Policy explains what data <strong>${APP_NAME_EN} (${APP_NAME_VI})</strong> collects, how it is used and protected, and how you control or permanently delete your data across both the Web version and Android app (<code>${PACKAGE_ID}</code>).</p>

<h2>1. Data We Collect</h2>
<table>
  <thead>
    <tr><th>Data Category</th><th>Purpose</th><th>Required?</th></tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Google / Gmail Account Info</strong> (Email address, Firebase UID, default display name)</td>
      <td>User authentication and cross-device Cloud Save synchronization.</td>
      <td>Optional (Guest Mode plays offline/locally without signing in)</td>
    </tr>
    <tr>
      <td><strong>Gameplay Profile & Progress</strong> (Display name, selected fighter avatar, Level, EXP, Know Coins, unlocked fighters & arenas, Missions, 42 Titles, match statistics)</td>
      <td>Save gameplay progress, run 1vs1 Online PvP matchmaking, and evaluate mission/title milestones.</td>
      <td>Stored locally (Guest) or in Cloud Firestore (signed-in Gmail accounts)</td>
    </tr>
    <tr>
      <td><strong>Online Lobby Chat & Abuse Reports (UGC)</strong></td>
      <td>Allows two matched players to discuss quiz topics before a match. Room chat messages are ephemeral in memory for the active room; user abuse reports are stored securely on our server for safety review.</td>
      <td>Only when using Online PvP rooms</td>
    </tr>
  </tbody>
</table>

<h2>2. Data We Do NOT Collect</h2>
<ul>
  <li>We do NOT access GPS location, contacts, device photo gallery, microphone, camera, or SMS.</li>
  <li>We do NOT sell user data to third parties and do NOT run third-party behavioral ad trackers.</li>
</ul>

<h2>3. Third-Party Infrastructure & Encryption</h2>
<p>The game runs on <strong>Google Cloud Platform & Firebase</strong> (Firebase Authentication, Cloud Firestore, Cloud Run). All network traffic between your device and our servers is encrypted in transit using <strong>HTTPS / TLS</strong>.</p>

<h2>4. User-Generated Content (UGC) Safety</h2>
<p>Online Lobby Chat enforces automated bilingual (Vietnamese & English) profanity, hate-speech, and scam-link filtering, and provides immediate in-lobby <strong>Report</strong> and <strong>Block</strong> controls.</p>

<h2>5. Children’s Privacy</h2>
<p>This game is intended for players aged <strong>13 and older</strong>. We do not knowingly collect personal information from children under 13. Parents or guardians may request immediate removal via <a href="/delete-account">/delete-account</a> or <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>

<h2>6. Your Rights & Permanent Account Deletion</h2>
<p>You may edit your display name or <strong>permanently delete your account and all associated data</strong> at any time:</p>
<ul>
  <li><strong>In-App:</strong> Open <em>Profile → DELETE ACCOUNT → type DELETE → Permanently Delete</em>.</li>
  <li><strong>Online via Web (even after uninstalling the app):</strong> Visit <a href="/delete-account">https://knowfightonline.cloud.run/delete-account</a>.</li>
</ul>

<h2>7. Contact Us</h2>
<p>For privacy questions or data requests, email us at <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>
`;

const TERMS_VI = `
<p>Khi truy cập hoặc chơi <strong>${APP_NAME_VI} (${APP_NAME_EN})</strong>, bạn đồng ý tuân thủ các điều khoản sử dụng và quy tắc cộng đồng dưới đây.</p>

<h2>1. Quy tắc ứng xử & Nội dung người dùng (UGC)</h2>
<ul>
  <li>Không sử dụng tên hiển thị hoặc tin nhắn phòng chờ Online chứa ngôn từ thô tục, lăng mạ, kích động thù hận, phân biệt đối xử, đe dọa hoặc phát tán đường dẫn lừa đảo/quảng cáo rác.</li>
  <li>Hệ thống có quyền tự động lọc/che ký tự (<code>***</code>), chặn gửi tin nhắn vi phạm và xử lý các tài khoản bị người chơi khác báo cáo nhiều lần.</li>
</ul>

<h2>2. Chơi công bằng (Fair Play)</h2>
<ul>
  <li>Không sử dụng phần mềm can thiệp, giả mạo gói tin máy chủ hoặc cố tình khai thác lỗi để trục lợi EXP, Know Coin, Nhiệm vụ hoặc Danh hiệu.</li>
  <li>Đơn vị tiền tệ <strong>Know Coin (KC)</strong> chỉ là vật phẩm ảo trong game, không có giá trị quy đổi tiền thật.</li>
</ul>

<h2>3. Tài khoản & Dữ liệu</h2>
<ul>
  <li>Người dùng Chế độ Khách lưu dữ liệu cục bộ trên thiết bị; việc gỡ ứng dụng hoặc xóa bộ nhớ trình duyệt có thể làm mất dữ liệu nếu chưa đồng bộ Gmail.</li>
  <li>Bạn có thể chủ động xóa vĩnh viễn tài khoản bất kỳ lúc nào tại <a href="/delete-account">/delete-account</a> hoặc trong mục Hồ sơ của game.</li>
</ul>

<h2>4. Liên hệ hỗ trợ</h2>
<p>Email hỗ trợ chính thức: <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>
`;

const TERMS_EN = `
<p>By accessing or playing <strong>${APP_NAME_EN} (${APP_NAME_VI})</strong>, you agree to the following Terms of Service and Community Guidelines.</p>

<h2>1. Community Conduct & User-Generated Content (UGC)</h2>
<ul>
  <li>Display names and Online Lobby Chat messages must not contain profanity, harassment, hate speech, threats, discrimination, spam, or phishing/external scam links.</li>
  <li>Our servers enforce automated filtering (blocking severe violations and masking mild profanity as <code>***</code>) and log user-submitted abuse reports for moderation action.</li>
</ul>

<h2>2. Fair Play</h2>
<ul>
  <li>Cheating, packet tampering, automation bots, or exploiting match progression (EXP, Know Coins, Missions, Titles) is prohibited.</li>
  <li><strong>Know Coins (KC)</strong> are virtual in-game currency with no real-world monetary value.</li>
</ul>

<h2>3. Accounts & Deletion</h2>
<ul>
  <li>Guest Mode data is stored locally on your device and may be lost if you uninstall the app or clear storage without syncing to Gmail.</li>
  <li>You may permanently delete your account at any time in-app or at <a href="/delete-account">/delete-account</a>.</li>
</ul>

<h2>4. Support Contact</h2>
<p>Official support email: <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>
`;

const DELETE_VI = `
<p>Trang này dành cho người chơi <strong>${APP_NAME_VI} (${APP_NAME_EN})</strong> (<code>${PACKAGE_ID}</code>) muốn <strong>xóa vĩnh viễn tài khoản và toàn bộ dữ liệu liên quan</strong>, kể cả khi bạn đã gỡ cài đặt ứng dụng Android.</p>

<div class="callout-danger">
  <strong>⚠ Lưu ý quan trọng:</strong> Hành động xóa tài khoản là <strong>vĩnh viễn và không thể hoàn tác</strong>. Dữ liệu bị xóa ngay lập tức (thời gian lưu giữ sau xóa: <strong>0 ngày</strong>).
</div>

<h2>Cách 1: Xóa trực tiếp trên Web ngay bây giờ (Không cần cài app)</h2>
<p>Nhấn nút bên dưới, đăng nhập đúng tài khoản Google/Gmail đã liên kết với game, nhập chính xác chữ <code>DELETE</code> để máy chủ xóa ngay lập tức:</p>
<p>
  <a href="/?web_delete=1" class="btn btn-danger" data-testid="btn-web-delete-launch">🗑 XÓA TÀI KHOẢN TRỰC TIẾP TRÊN WEB →</a>
</p>

<h2>Cách 2: Xóa trực tiếp bên trong ứng dụng Đấu Trường Tri Thức</h2>
<ol>
  <li>Mở ứng dụng <strong>${APP_NAME_VI}</strong> (bản Android hoặc Web).</li>
  <li>Chọn <strong>VÀO TRÒ CHƠI</strong> → nhấn nút <strong>HỒ SƠ (Profile)</strong> ở thanh trên cùng.</li>
  <li>Nhấn nút <strong>XÓA TÀI KHOẢN</strong> (đặt ngay cạnh nút Đăng xuất).</li>
  <li>Nhập chính xác chữ <code>DELETE</code> vào ô xác nhận và bấm <strong>XÁC NHẬN XÓA VĨNH VIỄN</strong>.</li>
</ol>

<h2>Các loại dữ liệu bị xóa vĩnh viễn</h2>
<ul>
  <li>Tài khoản xác thực <strong>Firebase Authentication</strong> (Email & UID liên kết với trò chơi).</li>
  <li>Toàn bộ hồ sơ người chơi trên <strong>Cloud Firestore</strong>: Tên hiển thị, Avatar, Cấp độ, EXP, số dư Know Coin, danh sách Tướng & Sàn đấu đã mở khóa, tiến độ Nhiệm vụ, 42 Danh hiệu.</li>
  <li>Toàn bộ lịch sử trận đấu (<code>/matches</code>) thuộc tài khoản của bạn.</li>
  <li>Dữ liệu lưu cục bộ trên trình duyệt / ứng dụng (nếu thực hiện trực tiếp trên thiết bị).</li>
</ul>

<div class="callout">
  <strong>Cần hỗ trợ xóa thủ công?</strong> Gửi email từ đúng địa chỉ Gmail đăng ký game tới <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> với tiêu đề <code>[DELETE ACCOUNT] ${APP_NAME_EN}</code> — chúng tôi xử lý trong vòng tối đa 7 ngày làm việc.
</div>
`;

const DELETE_EN = `
<p>This page allows players of <strong>${APP_NAME_EN} (${APP_NAME_VI})</strong> (<code>${PACKAGE_ID}</code>) to <strong>permanently delete their account and all associated data</strong>, even if you have already uninstalled the Android app.</p>

<div class="callout-danger">
  <strong>⚠ Important Notice:</strong> Account deletion is <strong>permanent and irreversible</strong>. All account data is erased immediately upon confirmation (post-deletion retention period: <strong>0 days</strong>).
</div>

<h2>Option 1: Delete Directly on the Web (No App Required)</h2>
<p>Click the button below, sign in with the Google/Gmail account linked to the game, and type <code>DELETE</code> to erase your account immediately:</p>
<p>
  <a href="/?web_delete=1" class="btn btn-danger" data-testid="btn-web-delete-launch">🗑 DELETE ACCOUNT ONLINE NOW →</a>
</p>

<h2>Option 2: Delete Directly Inside the App</h2>
<ol>
  <li>Open <strong>${APP_NAME_EN}</strong> on Android or Web.</li>
  <li>Tap <strong>PLAY NOW</strong> → open <strong>PROFILE</strong> in the top bar.</li>
  <li>Tap <strong>DELETE ACCOUNT</strong> (located right next to Sign Out).</li>
  <li>Type exact <code>DELETE</code> in the confirmation box and tap <strong>PERMANENTLY DELETE</strong>.</li>
</ol>

<h2>Data Permanently Erased</h2>
<ul>
  <li>Your <strong>Firebase Authentication</strong> account record (linked Email & User ID).</li>
  <li>Your entire <strong>Cloud Firestore</strong> player profile: Display Name, Avatar, Level, EXP, Know Coin balance, unlocked Fighters & Arenas, Mission progress, and 42 Titles.</li>
  <li>All match history records (<code>/matches</code>) owned by your account.</li>
  <li>Local device storage / guest profile data (when performed in-app).</li>
</ul>

<div class="callout">
  <strong>Need manual assistance?</strong> Email <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> from the Gmail address registered with the game using subject <code>[DELETE ACCOUNT] ${APP_NAME_EN}</code>; requests are completed within 7 business days.
</div>
`;

function pickLang(req: Request): 'vi' | 'en' {
  const q = String(req.query.lang || '').toLowerCase();
  if (q === 'en') return 'en';
  if (q === 'vi') return 'vi';
  const accept = String(req.headers['accept-language'] || '').toLowerCase();
  return accept.startsWith('en') ? 'en' : 'vi';
}

export function registerLegalPages(app: Express): void {
  const sendHtml = (res: Response, html: string) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).send(html);
  };

  app.get(['/privacy', '/privacy-policy'], (req, res) => {
    sendHtml(
      res,
      renderLegalShell({
        titleVi: 'Chính Sách Quyền Riêng Tư',
        titleEn: 'Privacy Policy',
        badgeVi: 'CHÍNH SÁCH BẢO MẬT • GOOGLE PLAY',
        badgeEn: 'PRIVACY POLICY • GOOGLE PLAY',
        activeNav: 'privacy',
        bodyVi: PRIVACY_VI,
        bodyEn: PRIVACY_EN,
        defaultLang: pickLang(req),
      }),
    );
  });

  app.get(['/terms', '/terms-of-service'], (req, res) => {
    sendHtml(
      res,
      renderLegalShell({
        titleVi: 'Điều Khoản Sử Dụng & Quy Tắc Cộng Đồng',
        titleEn: 'Terms of Service & Community Guidelines',
        badgeVi: 'ĐIỀU KHOẢN & AN TOÀN CỘNG ĐỒNG',
        badgeEn: 'TERMS & COMMUNITY SAFETY',
        activeNav: 'terms',
        bodyVi: TERMS_VI,
        bodyEn: TERMS_EN,
        defaultLang: pickLang(req),
      }),
    );
  });

  app.get(['/delete-account', '/account-deletion'], (req, res) => {
    sendHtml(
      res,
      renderLegalShell({
        titleVi: 'Yêu Cầu Xóa Tài Khoản & Dữ Liệu',
        titleEn: 'Account & Data Deletion Request',
        badgeVi: 'QUYỀN XÓA DỮ LIỆU • DATA SAFETY',
        badgeEn: 'DATA DELETION • GOOGLE PLAY DATA SAFETY',
        activeNav: 'delete',
        bodyVi: DELETE_VI,
        bodyEn: DELETE_EN,
        defaultLang: pickLang(req),
      }),
    );
  });

  // Android App Links verification file for Google Play Signing / Upload Keystore
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const extra = String(process.env.ANDROID_PLAY_SHA256_FINGERPRINT || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const fingerprints = Array.from(new Set([DEFAULT_UPLOAD_SHA256, ...extra]));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: PACKAGE_ID,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ]);
  });
}
