import type { Express, Request, Response } from 'express';

const APP_NAME_VI = 'Đấu Trường Tri Thức';
const APP_NAME_EN = 'Knowledge Arena';
const PLAY_URL = 'https://knowfightonline.cloud.run/';
const IOS_PAGE_URL = 'https://knowfightonline.cloud.run/ios';
const OG_IMAGE_URL = 'https://knowfightonline.cloud.run/assets/icon-512.png?v=2';

function renderIOSSafariLaunchPage(defaultLang: 'vi' | 'en'): string {
  return `<!DOCTYPE html>
<html lang="${defaultLang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#0B0E18" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="${APP_NAME_VI}" />
  <meta name="format-detection" content="telephone=no" />
  <meta name="description" content="Chơi Đấu Trường Tri Thức trực tiếp trên trình duyệt Safari iOS (iPhone & iPad) — 19 lĩnh vực, 285 tướng, 279 sàn đấu, Offline AI & Online PvP xếp hạng." />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${APP_NAME_VI} — KnowFight Online" />
  <meta property="og:title" content="${APP_NAME_VI} — Chơi Trực Tiếp Trên Safari iOS" />
  <meta property="og:description" content="Mở trên Safari iPhone/iPad và xoay ngang để đấu trí 1vs1 ngay! Không cần cài App Store, hỗ trợ thêm ra Màn hình chính toàn màn hình." />
  <meta property="og:url" content="${IOS_PAGE_URL}" />
  <meta property="og:image" content="${OG_IMAGE_URL}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${APP_NAME_VI} — Safari iOS Web Game" />
  <meta name="twitter:description" content="19 lĩnh vực tri thức, 285 tướng, Offline AI & Online PvP xếp hạng mượt mà trên iOS Safari." />
  <meta name="twitter:image" content="${OG_IMAGE_URL}" />
  <link rel="icon" type="image/png" href="/favicon.png?v=2" />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png?v=1" />
  <link rel="manifest" href="/manifest.webmanifest?v=2" />
  <title>${defaultLang === 'en' ? `${APP_NAME_EN} — Play on iOS Safari` : `${APP_NAME_VI} — Chơi trên Safari iOS`}</title>
  <style>
    :root {
      --bg: #0b0e18;
      --panel: #151b2e;
      --panel-2: #1e2742;
      --ink: #0b0e18;
      --gold: #ffe600;
      --cyan: #00e5ff;
      --pink: #ff2a85;
      --green: #22c55e;
      --amber: #f59e0b;
      --text: #f8fafc;
      --muted: #cbd5e1;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100%;
      background:
        radial-gradient(circle at 18% 12%, rgba(0, 229, 255, 0.16) 0%, transparent 45%),
        radial-gradient(circle at 82% 85%, rgba(255, 42, 133, 0.16) 0%, transparent 48%),
        var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, sans-serif;
      -webkit-text-size-adjust: 100%;
      -webkit-tap-highlight-color: transparent;
    }
    .wrap {
      max-width: 720px;
      margin: 0 auto;
      padding: calc(18px + env(safe-area-inset-top, 0px)) calc(16px + env(safe-area-inset-right, 0px)) calc(44px + env(safe-area-inset-bottom, 0px)) calc(16px + env(safe-area-inset-left, 0px));
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 18px;
      padding: 10px 14px;
      background: var(--panel);
      border: 3px solid var(--ink);
      border-radius: 14px;
      box-shadow: 5px 5px 0 var(--ink);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--gold);
      font-weight: 900;
      font-size: 15px;
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }
    .brand img {
      width: 36px;
      height: 36px;
      border-radius: 9px;
      border: 2px solid var(--ink);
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
      padding: 6px 10px;
      font-weight: 900;
      font-size: 12px;
      cursor: pointer;
      background: transparent;
      color: #94a3b8;
    }
    .lang-switch button.active {
      background: var(--gold);
      color: var(--ink);
    }
    .hero {
      position: relative;
      background: var(--panel);
      border: 4px solid var(--ink);
      border-radius: 20px;
      box-shadow: 8px 8px 0 var(--ink);
      padding: 22px 18px 22px;
      text-align: center;
      overflow: hidden;
    }
    .hero-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 999px;
      background: var(--cyan);
      color: var(--ink);
      border: 2.5px solid var(--ink);
      box-shadow: 3px 3px 0 var(--ink);
      font-weight: 900;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .hero-icon {
      display: block;
      width: 96px;
      height: 96px;
      margin: 16px auto 12px;
      border-radius: 22px;
      border: 4px solid var(--ink);
      box-shadow: 5px 5px 0 var(--ink);
    }
    h1 {
      margin: 0 0 8px;
      font-size: clamp(24px, 6vw, 34px);
      line-height: 1.15;
      font-weight: 900;
      color: var(--gold);
      text-shadow: 3px 3px 0 var(--ink);
      text-transform: uppercase;
    }
    .subtitle {
      margin: 0 auto 16px;
      max-width: 520px;
      font-size: 14px;
      font-weight: 600;
      color: var(--muted);
      line-height: 1.55;
    }
    .stats {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
      margin-bottom: 18px;
    }
    .stat-pill {
      padding: 5px 10px;
      border-radius: 10px;
      background: var(--panel-2);
      border: 2px solid var(--ink);
      font-size: 12px;
      font-weight: 800;
      color: #f8fafc;
    }
    .env-banner {
      display: none;
      margin: 0 0 16px;
      padding: 12px 14px;
      border-radius: 14px;
      border: 3px solid var(--ink);
      box-shadow: 4px 4px 0 var(--ink);
      text-align: left;
      font-size: 13px;
      font-weight: 700;
      line-height: 1.5;
    }
    .env-banner.show { display: block; }
    .env-banner.warn {
      background: #fef3c7;
      color: #1e1b0a;
    }
    .env-banner.ok {
      background: #dcfce7;
      color: #052e16;
    }
    .cta-stack {
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 420px;
      margin: 0 auto;
    }
    .btn-play {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      padding: 15px 20px;
      border-radius: 14px;
      background: linear-gradient(180deg, #ffe600 0%, #f59e0b 100%);
      color: var(--ink);
      border: 4px solid var(--ink);
      box-shadow: 6px 6px 0 var(--ink);
      font-weight: 900;
      font-size: 17px;
      text-transform: uppercase;
      text-decoration: none;
      letter-spacing: 0.03em;
      cursor: pointer;
    }
    .btn-play:active {
      transform: translate(4px, 4px);
      box-shadow: 0 0 0 var(--ink);
    }
    .btn-copy {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      padding: 11px 16px;
      border-radius: 12px;
      background: var(--panel-2);
      color: var(--cyan);
      border: 3px solid var(--ink);
      box-shadow: 4px 4px 0 var(--ink);
      font-weight: 800;
      font-size: 14px;
      cursor: pointer;
    }
    .btn-copy:active {
      transform: translate(3px, 3px);
      box-shadow: 0 0 0 var(--ink);
    }
    .url-box {
      margin-top: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 13px;
      font-weight: 800;
      color: var(--cyan);
      word-break: break-all;
    }
    .card {
      margin-top: 16px;
      background: var(--panel);
      border: 3.5px solid var(--ink);
      border-radius: 16px;
      box-shadow: 6px 6px 0 var(--ink);
      padding: 16px 18px;
    }
    .card h2 {
      margin: 0 0 12px;
      font-size: 16px;
      font-weight: 900;
      color: var(--cyan);
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    .steps {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .steps li {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      font-size: 13.5px;
      color: #e2e8f0;
      line-height: 1.5;
    }
    .step-num {
      flex: 0 0 26px;
      height: 26px;
      border-radius: 8px;
      background: var(--gold);
      color: var(--ink);
      border: 2px solid var(--ink);
      font-weight: 900;
      font-size: 13px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .tips-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
    }
    .tip-item {
      background: var(--panel-2);
      border: 2.5px solid var(--ink);
      border-radius: 12px;
      padding: 10px 12px;
      font-size: 13px;
      line-height: 1.45;
      color: #e2e8f0;
    }
    .tip-item strong {
      display: block;
      color: var(--gold);
      margin-bottom: 3px;
      font-size: 13px;
    }
    .footer-links {
      margin-top: 20px;
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 12px;
      font-size: 12px;
      font-weight: 700;
    }
    .footer-links a {
      color: #94a3b8;
      text-decoration: none;
    }
    .footer-links a:hover { color: var(--gold); }
    [data-lang] { display: none; }
    html[data-ui-lang="vi"] [data-lang="vi"] { display: block; }
    html[data-ui-lang="en"] [data-lang="en"] { display: block; }
    html[data-ui-lang="vi"] span[data-lang="vi"], html[data-ui-lang="vi"] a[data-lang="vi"] { display: inline-flex; }
    html[data-ui-lang="en"] span[data-lang="en"], html[data-ui-lang="en"] a[data-lang="en"] { display: inline-flex; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="topbar">
      <a class="brand" href="/">
        <img src="/assets/apple-touch-icon.png?v=1" alt="${APP_NAME_VI}" />
        <span data-lang="vi">${APP_NAME_VI}</span>
        <span data-lang="en">${APP_NAME_EN}</span>
      </a>
      <div class="lang-switch" role="group" aria-label="Language">
        <button id="btn-vi" type="button" onclick="setLang('vi')">VI</button>
        <button id="btn-en" type="button" onclick="setLang('en')">EN</button>
      </div>
    </div>

    <section class="hero">
      <div class="hero-badge">
        <span>🧭</span>
        <span data-lang="vi">Tối ưu cho Safari trên iPhone &amp; iPad</span>
        <span data-lang="en">Optimized for iPhone &amp; iPad Safari</span>
      </div>

      <img class="hero-icon" src="/assets/apple-touch-icon.png?v=1" alt="${APP_NAME_VI}" />

      <div data-lang="vi">
        <h1>${APP_NAME_VI}</h1>
        <p class="subtitle">
          Game đối kháng kiến thức 2D 1vs1 (Offline AI &amp; Online PvP Xếp Hạng). Chơi trực tiếp trên Safari iOS không cần tải App Store, giữ nguyên 100% tính năng, đồ họa và âm thanh 3 tầng!
        </p>
      </div>
      <div data-lang="en">
        <h1>${APP_NAME_EN}</h1>
        <p class="subtitle">
          2D 1vs1 Knowledge Fighting Game (Offline AI &amp; Ranked Online PvP). Play directly in iOS Safari with zero App Store download — 100% of features, graphics, and 3-tier audio intact!
        </p>
      </div>

      <div class="stats">
        <span class="stat-pill">19 <span data-lang="vi">Lĩnh vực</span><span data-lang="en">Fields</span></span>
        <span class="stat-pill">285 <span data-lang="vi">Võ sĩ</span><span data-lang="en">Fighters</span></span>
        <span class="stat-pill">279 <span data-lang="vi">Sàn đấu 19:9</span><span data-lang="en">19:9 Arenas</span></span>
        <span class="stat-pill">90.000+ <span data-lang="vi">Câu hỏi + Toán ∞</span><span data-lang="en">Questions + Math ∞</span></span>
      </div>

      <div id="env-inapp" class="env-banner warn">
        <div data-lang="vi">
          ⚠️ <strong>Bạn đang mở trong trình duyệt tích hợp (Zalo / Messenger / Facebook)</strong>.<br />
          Để chơi mượt toàn màn hình và đăng nhập Gmail không bị chặn, hãy bấm biểu tượng <strong>La bàn Safari (🧭)</strong> hoặc dấu <strong>⋯ → Mở bằng Safari</strong>, hoặc bấm sao chép link bên dưới rồi dán vào Safari!
        </div>
        <div data-lang="en">
          ⚠️ <strong>You are inside an in-app browser (Zalo / Messenger / Facebook)</strong>.<br />
          For smooth fullscreen gameplay and Gmail Sign-In, tap the <strong>Safari icon (🧭)</strong> or <strong>⋯ → Open in Safari</strong>, or copy the link below and open it in Safari!
        </div>
      </div>

      <div id="env-safari-ok" class="env-banner ok">
        <div data-lang="vi">
          ✅ <strong>Đã nhận diện trình duyệt Safari trên iOS!</strong> Bấm nút vàng bên dưới và xoay ngang máy để vào trận ngay.
        </div>
        <div data-lang="en">
          ✅ <strong>iOS Safari detected!</strong> Tap the yellow button below and rotate your device to landscape to jump straight into battle.
        </div>
      </div>

      <div class="cta-stack">
        <a class="btn-play" href="/?from=ios">
          <span>⚔️</span>
          <span data-lang="vi">CHƠI NGAY TRÊN SAFARI</span>
          <span data-lang="en">PLAY NOW ON SAFARI</span>
        </a>
        <button id="copy-link-btn" class="btn-copy" type="button" onclick="copyPlayLink()">
          <span>🔗</span>
          <span id="copy-label-vi" data-lang="vi">SAO CHÉP LINK CHƠI GAME (KNOWFIGHTONLINE)</span>
          <span id="copy-label-en" data-lang="en">COPY GAME LINK (KNOWFIGHTONLINE)</span>
        </button>
      </div>
      <div class="url-box">${PLAY_URL}</div>
    </section>

    <section class="card">
      <div data-lang="vi">
        <h2>📲 Cài lên Màn hình chính iPhone / iPad (Chơi toàn màn hình như App)</h2>
        <ol class="steps">
          <li><span class="step-num">1</span><span>Mở đường dẫn <strong>${PLAY_URL}</strong> bằng trình duyệt <strong>Safari</strong> trên iPhone hoặc iPad.</span></li>
          <li><span class="step-num">2</span><span>Chạm biểu tượng <strong>Chia sẻ (⎋)</strong> ở thanh công cụ dưới cùng của Safari, kéo xuống chọn <strong>“Thêm vào MH chính” (Add to Home Screen)</strong> rồi bấm <strong>Thêm</strong>.</span></li>
          <li><span class="step-num">3</span><span>Mở biểu tượng <strong>Đấu Trường Tri Thức</strong> ngoài màn hình chính, tắt khóa xoay dọc và xoay ngang thiết bị (19:9) để chơi toàn màn hình không thanh địa chỉ!</span></li>
        </ol>
      </div>
      <div data-lang="en">
        <h2>📲 Add to iPhone / iPad Home Screen (Fullscreen App Experience)</h2>
        <ol class="steps">
          <li><span class="step-num">1</span><span>Open <strong>${PLAY_URL}</strong> in <strong>Safari</strong> on your iPhone or iPad.</span></li>
          <li><span class="step-num">2</span><span>Tap the <strong>Share (⎋)</strong> button in Safari's toolbar, scroll down and tap <strong>“Add to Home Screen”</strong>, then tap <strong>Add</strong>.</span></li>
          <li><span class="step-num">3</span><span>Launch the <strong>Knowledge Arena</strong> icon from your Home Screen and rotate to landscape (19:9) for true fullscreen gameplay without Safari's address bar!</span></li>
        </ol>
      </div>
    </section>

    <section class="card">
      <div data-lang="vi">
        <h2>⚙️ Lưu ý nhỏ để có trải nghiệm tốt nhất trên iOS Safari</h2>
        <div class="tips-grid">
          <div class="tip-item">
            <strong>🔄 Xoay ngang màn hình</strong>
            Tắt biểu tượng <em>Khóa hướng dọc</em> trong Trung tâm điều khiển iPhone/iPad để hiển thị trọn vẹn sàn đấu 19:9.
          </div>
          <div class="tip-item">
            <strong>🔊 Âm thanh 3 tầng &amp; Nhạc nền</strong>
            Nhạc nền và hiệu ứng chiến đấu tự động kích hoạt sau lần chạm đầu tiên; có thể chỉnh âm lượng độc lập 0–100% ngay trong Sảnh Chính.
          </div>
          <div class="tip-item">
            <strong>🔐 Đăng nhập Gmail đồng bộ</strong>
            Đăng nhập Gmail trực tiếp trên Safari để lưu Cấp độ, Know Coin, Danh hiệu, Hạng Online và đồng bộ xuyên suốt PC / Android / iOS.
          </div>
        </div>
      </div>
      <div data-lang="en">
        <h2>⚙️ Quick Tips for the Best iOS Safari Experience</h2>
        <div class="tips-grid">
          <div class="tip-item">
            <strong>🔄 Landscape Orientation</strong>
            Unlock Portrait Orientation Lock in iOS Control Center to enjoy the full 19:9 arena stage.
          </div>
          <div class="tip-item">
            <strong>🔊 3-Tier SFX &amp; Studio BGM</strong>
            Audio unlocks automatically on your first tap with full 0–100% independent BGM &amp; SFX slider control on iOS WebKit.
          </div>
          <div class="tip-item">
            <strong>🔐 Gmail Cloud Sync</strong>
            Sign in with Gmail directly in Safari to sync your Level, Know Coins, Titles, and Ranked progression across PC, Android &amp; iOS.
          </div>
        </div>
      </div>
    </section>

    <nav class="footer-links">
      <a href="/">⚔️ Play Web</a>
      <a href="/privacy">Privacy Policy</a>
      <a href="/terms">Terms</a>
      <a href="/delete-account">Delete Account</a>
    </nav>
  </div>

  <script>
    function setLang(lang) {
      document.documentElement.setAttribute('data-ui-lang', lang);
      document.documentElement.lang = lang;
      document.getElementById('btn-vi').classList.toggle('active', lang === 'vi');
      document.getElementById('btn-en').classList.toggle('active', lang === 'en');
    }

    function detectIOSContext() {
      var ua = navigator.userAgent || '';
      var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      var isStandalone = window.navigator.standalone === true;
      var isInApp = isIOS && (
        /FBAN|FBAV|Instagram|Zalo|Line\\/|MicroMessenger|BytedanceWebview|musical_ly|TikTok|Snapchat|Twitter/i.test(ua) ||
        (!isStandalone && !/Safari\\//i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua))
      );
      if (isInApp) {
        document.getElementById('env-inapp').classList.add('show');
      } else if (isIOS) {
        document.getElementById('env-safari-ok').classList.add('show');
      }
    }

    function copyPlayLink() {
      var text = '${PLAY_URL}';
      var done = function() {
        var vi = document.getElementById('copy-label-vi');
        var en = document.getElementById('copy-label-en');
        vi.textContent = 'ĐÃ SAO CHÉP LINK! DÁN VÀO SAFARI ĐỂ CHƠI ✓';
        en.textContent = 'LINK COPIED! PASTE INTO SAFARI TO PLAY ✓';
        setTimeout(function() {
          vi.textContent = 'SAO CHÉP LINK CHƠI GAME (KNOWFIGHTONLINE)';
          en.textContent = 'COPY GAME LINK (KNOWFIGHTONLINE)';
        }, 2400);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(fallbackCopy);
      } else {
        fallbackCopy();
      }
      function fallbackCopy() {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.fontSize = '16px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
        done();
      }
    }

    setLang('${defaultLang}');
    detectIOSContext();
  </script>
</body>
</html>`;
}

export function registerIOSSafariPage(app: Express): void {
  const handler = (req: Request, res: Response) => {
    const langParam = String(req.query.lang || '').toLowerCase();
    const defaultLang: 'vi' | 'en' = langParam === 'en' ? 'en' : 'vi';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.send(renderIOSSafariLaunchPage(defaultLang));
  };
  app.get('/ios', handler);
  app.get('/safari', handler);
}
