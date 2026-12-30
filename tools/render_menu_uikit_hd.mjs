/**
 * Renders ALL 17 Main Menu UI Kit sprites (`client/public/assets/update2/menu/ui_kit/*.webp`)
 * at ultra-sharp 2x–3x HiDPI vector resolution via headless Chromium + bundled Be Vietnam Pro fonts,
 * then packs them cleanly as lossless WebP so every slant edge, icon, and Vietnamese glyph is
 * razor-sharp on 2K/4K monitors and 3x Retina Android phones.
 *
 * Strictly preserves exact aspect ratios, colors, visual hierarchy, and layout anchors of
 * `manifest_main_menu.json` (zero layout shift).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const ROOT = '/home/antigravity/knowledge-fighter';
const OUT_DIR = path.join(ROOT, 'client/public/assets/update2/menu/ui_kit');
const TMP_DIR = '/tmp/menu_uikit_hd_png';
fs.mkdirSync(TMP_DIR, { recursive: true });

function fontDataUri(fileName) {
  const p = path.join(ROOT, 'node_modules/@fontsource/be-vietnam-pro/files', fileName);
  return `data:font/woff2;base64,${fs.readFileSync(p).toString('base64')}`;
}

const FONT_CSS = `
@font-face {
  font-family: 'Be Vietnam Pro';
  font-style: normal;
  font-weight: 600;
  src: url('${fontDataUri('be-vietnam-pro-vietnamese-600-normal.woff2')}') format('woff2');
}
@font-face {
  font-family: 'Be Vietnam Pro';
  font-style: normal;
  font-weight: 600;
  src: url('${fontDataUri('be-vietnam-pro-latin-600-normal.woff2')}') format('woff2');
}
@font-face {
  font-family: 'Be Vietnam Pro';
  font-style: italic;
  font-weight: 900;
  src: url('${fontDataUri('be-vietnam-pro-vietnamese-900-italic.woff2')}') format('woff2');
}
@font-face {
  font-family: 'Be Vietnam Pro';
  font-style: italic;
  font-weight: 900;
  src: url('${fontDataUri('be-vietnam-pro-latin-900-italic.woff2')}') format('woff2');
}
@font-face {
  font-family: 'Be Vietnam Pro';
  font-style: normal;
  font-weight: 900;
  src: url('${fontDataUri('be-vietnam-pro-vietnamese-900-normal.woff2')}') format('woff2');
}
@font-face {
  font-family: 'Be Vietnam Pro';
  font-style: normal;
  font-weight: 900;
  src: url('${fontDataUri('be-vietnam-pro-latin-900-normal.woff2')}') format('woff2');
}
`;

function pageHtml(w, h, bodyHtml) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
${FONT_CSS}
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body {
  width: ${w}px;
  height: ${h}px;
  background: transparent;
  overflow: hidden;
  font-family: 'Be Vietnam Pro', sans-serif;
  -webkit-font-smoothing: antialiased;
  text-rendering: geometricPrecision;
}
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

// 1. Primary CTA: VÀO TRÒ CHƠI / PLAY NOW (logical 760x196 @ 2x => 1520x392)
function vaoTroChoiHtml(pressed, label = 'VÀO TRÒ CHƠI') {
  const dx = pressed ? 8 : 0;
  const dy = pressed ? 8 : 0;
  const shadow = pressed ? '' : `
    <polygon points="56,22 752,22 708,186 12,186" fill="#0B0E18" />
  `;
  const gradTop = pressed ? '#FF9E00' : '#FFEA1A';
  const gradBot = pressed ? '#EE5400' : '#FF8A00';
  const dotColor = pressed ? 'rgba(180,45,0,0.34)' : 'rgba(230,90,0,0.28)';
  return `
  <svg width="760" height="196" viewBox="0 0 760 196" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="ctaGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${gradTop}"/>
        <stop offset="55%" stop-color="${pressed ? '#F97300' : '#FFC400'}"/>
        <stop offset="100%" stop-color="${gradBot}"/>
      </linearGradient>
      <pattern id="ctaDots" width="14" height="14" patternUnits="userSpaceOnUse">
        <circle cx="7" cy="7" r="3.6" fill="${dotColor}" />
      </pattern>
      <clipPath id="ctaClip">
        <polygon points="62,24 726,24 686,162 22,162" />
      </clipPath>
    </defs>
    ${shadow}
    <g transform="translate(${dx},${dy})">
      <polygon points="48,10 744,10 698,176 2,176" fill="#0B0E18" />
      <polygon points="55,17 735,17 692,169 12,169" fill="#FFFDF5" />
      <polygon points="60,22 729,22 688,164 19,164" fill="#0B0E18" />
      <g clip-path="url(#ctaClip)">
        <rect x="0" y="0" width="760" height="196" fill="url(#ctaGrad)" />
        <rect x="0" y="0" width="760" height="196" fill="url(#ctaDots)" />
        <polygon points="56,22 728,22 714,72 42,72" fill="rgba(255,255,255,0.28)" />
        <polygon points="20,148 690,148 686,164 18,164" fill="rgba(160,40,0,0.22)" />
      </g>
      <g transform="translate(82, 52)">
        <polygon points="10,6 78,42 4,84" fill="#0B0E18" stroke="#0B0E18" stroke-width="10" stroke-linejoin="round"/>
        <polygon points="12,11 72,42 8,79" fill="#FFFDF5" stroke="#0B0E18" stroke-width="4" stroke-linejoin="round"/>
        <polygon points="28,24 17,46 28,46 21,67 45,41 33,41" fill="#FFE600" stroke="#0B0E18" stroke-width="3" stroke-linejoin="round"/>
      </g>
      <text x="415" y="118"
        text-anchor="middle"
        font-family="Be Vietnam Pro"
        font-weight="900"
        font-style="italic"
        font-size="${label.length > 10 ? 68 : 74}"
        letter-spacing="-0.5"
        fill="#FFFDF5"
        stroke="#0B0E18"
        stroke-width="16"
        stroke-linejoin="round"
        paint-order="stroke fill">${label}</text>
    </g>
  </svg>`;
}

// 2. Secondary Left: ĐĂNG NHẬP GMAIL / SIGN IN WITH GMAIL (logical 472x114 @ 2x => 944x228)
function gmailBtnHtml(pressed, label = 'ĐĂNG NHẬP GMAIL') {
  const dx = pressed ? 5 : 0;
  const dy = pressed ? 5 : 0;
  const shadow = pressed ? '' : `<polygon points="40,18 468,18 438,110 10,110" fill="#0B0E18" />`;
  const bgFill = pressed ? '#DCE4F0' : '#FFFFFF';
  const hiFill = pressed ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.65)';
  return `
  <svg width="472" height="114" viewBox="0 0 472 114" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <clipPath id="gmClip">
        <polygon points="38,13 453,13 426,95 11,95" />
      </clipPath>
    </defs>
    ${shadow}
    <g transform="translate(${dx},${dy})">
      <polygon points="34,8 460,8 431,100 5,100" fill="#0B0E18" />
      <g clip-path="url(#gmClip)">
        <rect x="0" y="0" width="472" height="114" fill="${bgFill}" />
        <rect x="0" y="0" width="472" height="44" fill="${hiFill}" />
      </g>
      <g transform="translate(50, 30) scale(1.92)">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
        <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
      </g>
      <text x="272" y="65"
        text-anchor="middle"
        font-family="Be Vietnam Pro"
        font-weight="900"
        font-style="italic"
        font-size="${label.length > 16 ? 27 : 31}"
        letter-spacing="-0.2"
        fill="#0B0E18">${label}</text>
    </g>
  </svg>`;
}

// 3. Secondary Right: CHẾ ĐỘ KHÁCH / GUEST MODE (logical 472x114 @ 2x => 944x228)
function guestBtnHtml(pressed, label = 'CHẾ ĐỘ KHÁCH') {
  const dx = pressed ? 5 : 0;
  const dy = pressed ? 5 : 0;
  const shadow = pressed ? '' : `<polygon points="40,18 468,18 438,110 10,110" fill="#0B0E18" />`;
  const borderCol = pressed ? '#00E5FF' : '#0B0E18';
  return `
  <svg width="472" height="114" viewBox="0 0 472 114" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="guestBg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${pressed ? '#0E243C' : '#1B2D45'}"/>
        <stop offset="100%" stop-color="${pressed ? '#091829' : '#0F1A2C'}"/>
      </linearGradient>
      <clipPath id="gClip">
        <polygon points="38,13 453,13 426,95 11,95" />
      </clipPath>
    </defs>
    ${shadow}
    <g transform="translate(${dx},${dy})">
      <polygon points="34,8 460,8 431,100 5,100" fill="${borderCol}" />
      ${pressed ? `<polygon points="38,12 454,12 427,96 11,96" fill="#0B0E18" />` : ''}
      <g clip-path="url(#gClip)">
        <rect x="0" y="0" width="472" height="114" fill="url(#guestBg)" />
        <rect x="0" y="0" width="472" height="44" fill="rgba(255,255,255,0.06)" />
        <rect x="0" y="${pressed ? 84 : 87}" width="472" height="${pressed ? 14 : 10}" fill="#00E5FF" />
      </g>
      <g transform="translate(88, 28)" fill="#FFFDF5">
        <circle cx="20" cy="14" r="10.5" />
        <path d="M3,47 C3,34 10,27 20,27 C30,27 37,34 37,47 Z" />
      </g>
      <text x="275" y="65"
        text-anchor="middle"
        font-family="Be Vietnam Pro"
        font-weight="900"
        font-style="italic"
        font-size="33"
        letter-spacing="0.3"
        fill="#FFFDF5">${label}</text>
    </g>
  </svg>`;
}

// 4. Audio Panel Background (logical 956x94 @ 2x => 1912x188)
function audioPanelBgHtml() {
  return `
  <svg width="956" height="94" viewBox="0 0 956 94" xmlns="http://www.w3.org/2000/svg">
    <polygon points="36,12 952,12 924,90 8,90" fill="rgba(0,0,0,0.68)" />
    <polygon points="30,6 946,6 918,84 2,84" fill="#0B0E18" />
    <polygon points="33,9 942,9 915,81 6,81" fill="#3B4D6B" />
    <polygon points="35,11 939,11 913,79 9,79" fill="rgba(12, 19, 34, 0.94)" />
    <polygon points="35,11 939,11 936,22 32,22" fill="rgba(255,255,255,0.05)" />
    <line x1="487" y1="20" x2="469" y2="70" stroke="#475B7A" stroke-width="2.6" stroke-linecap="round" />
  </svg>`;
}

// 5. Footer Notice Bar (logical 1120x48 @ 2x => 2240x96)
function footerBarHtml(withText, text = 'Khuyến khích đăng nhập tài khoản để lưu dữ liệu nhân vật và sân đấu') {
  return `
  <svg width="1120" height="48" viewBox="0 0 1120 48" xmlns="http://www.w3.org/2000/svg">
    <rect x="4" y="4" width="1112" height="40" rx="20" ry="20"
      fill="rgba(11, 16, 30, 0.88)"
      stroke="#384B68"
      stroke-width="2.2" />
    ${withText ? `
    <text x="560" y="30"
      text-anchor="middle"
      font-family="Be Vietnam Pro"
      font-weight="600"
      font-size="20"
      fill="#F1F5F9">${text}</text>
    ` : ''}
  </svg>`;
}

// 5b. Crisp Neo-Comic Pop English Logo (logical 980x458 @ 2x => 1960x916)
function logoEnHtml() {
  return `
  <svg width="980" height="458" viewBox="0 0 980 458" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="enGold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#FFF58A"/>
        <stop offset="48%" stop-color="#FFD000"/>
        <stop offset="100%" stop-color="#FF7A00"/>
      </linearGradient>
      <linearGradient id="enCyan" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#E0F9FF"/>
        <stop offset="50%" stop-color="#00E5FF"/>
        <stop offset="100%" stop-color="#0284C7"/>
      </linearGradient>
      <linearGradient id="enBadge" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#FF2A85"/>
        <stop offset="100%" stop-color="#FF6B00"/>
      </linearGradient>
    </defs>
    <!-- Dynamic comic starburst backdrop -->
    <polygon points="490,14 548,88 656,34 652,126 780,98 730,186 854,218 742,272 820,348 686,336 670,420 558,364 490,438 422,364 310,420 294,336 160,348 238,272 126,218 250,186 200,98 328,126 324,34 432,88"
      fill="rgba(11,14,24,0.72)" stroke="#00E5FF" stroke-width="6" stroke-linejoin="round"/>
    <!-- Top ribbon -->
    <g transform="translate(0, 6)">
      <polygon points="274,48 734,48 708,96 248,96" fill="#0B0E18"/>
      <polygon points="268,42 726,42 702,90 244,90" fill="url(#enBadge)" stroke="#0B0E18" stroke-width="6"/>
      <text x="486" y="75" text-anchor="middle" font-family="Be Vietnam Pro" font-weight="900" font-style="italic" font-size="28" letter-spacing="3" fill="#FFFDF5">2D 1VS1 QUIZ FIGHTER</text>
    </g>
    <!-- Line 1: KNOWLEDGE -->
    <g transform="skewX(-8) translate(68, 0)">
      <text x="490" y="232" text-anchor="middle" font-family="Be Vietnam Pro" font-weight="900" font-style="italic" font-size="116" letter-spacing="-2"
        fill="#0B0E18" stroke="#0B0E18" stroke-width="30" stroke-linejoin="round" dx="10" dy="12">KNOWLEDGE</text>
      <text x="490" y="232" text-anchor="middle" font-family="Be Vietnam Pro" font-weight="900" font-style="italic" font-size="116" letter-spacing="-2"
        fill="url(#enGold)" stroke="#0B0E18" stroke-width="22" stroke-linejoin="round" paint-order="stroke fill">KNOWLEDGE</text>
    </g>
    <!-- Line 2: ARENA -->
    <g transform="skewX(-8) translate(92, 0)">
      <text x="490" y="362" text-anchor="middle" font-family="Be Vietnam Pro" font-weight="900" font-style="italic" font-size="132" letter-spacing="4"
        fill="#0B0E18" stroke="#0B0E18" stroke-width="32" stroke-linejoin="round" dx="10" dy="12">ARENA</text>
      <text x="490" y="362" text-anchor="middle" font-family="Be Vietnam Pro" font-weight="900" font-style="italic" font-size="132" letter-spacing="4"
        fill="url(#enCyan)" stroke="#0B0E18" stroke-width="24" stroke-linejoin="round" paint-order="stroke fill">ARENA</text>
    </g>
    <!-- Lightning accent -->
    <polygon points="154,194 218,162 192,226 240,226 160,312 184,248 136,248" fill="#FFE600" stroke="#0B0E18" stroke-width="7" stroke-linejoin="round"/>
    <polygon points="826,184 878,150 852,216 896,216 812,304 838,240 792,240" fill="#00E5FF" stroke="#0B0E18" stroke-width="7" stroke-linejoin="round"/>
  </svg>`;
}

// 6. Audio Icons (logical 72x72 @ 3x => 216x216 pure vector!)
function iconMusicHtml(on) {
  const col = on ? '#FFFDF5' : '#94A3B8';
  return `
  <svg width="72" height="72" viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg">
    <g fill="${col}">
      <path d="M27,16 L54,11 L54,47 C54,53.2 48.8,57.5 42.8,57.5 C37.2,57.5 33.2,53.6 33.2,48.6 C33.2,43.6 37.5,39.8 43.3,39.8 C45.2,39.8 46.9,40.2 48.4,41.0 L48.4,24.5 L32.6,27.5 L32.6,51.2 C32.6,57.2 27.4,61.5 21.4,61.5 C15.8,61.5 11.8,57.6 11.8,52.6 C11.8,47.6 16.1,43.8 21.9,43.8 C23.8,43.8 25.5,44.2 27.0,45.0 Z" />
    </g>
    ${on ? '' : `<line x1="14" y1="14" x2="58" y2="58" stroke="#EF4444" stroke-width="6.5" stroke-linecap="round" />`}
  </svg>`;
}

function iconSfxHtml(on) {
  const col = on ? '#FFFDF5' : '#94A3B8';
  return `
  <svg width="72" height="72" viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg">
    <polygon points="10,27 23,27 38,14 38,58 23,45 10,45" fill="${col}" stroke="${col}" stroke-width="2" stroke-linejoin="round" />
    ${on ? `
      <path d="M45,25 C50,30 50,42 45,47" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round" />
      <path d="M52,18 C61,27 61,45 52,54" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round" />
    ` : `
      <line x1="46" y1="25" x2="62" y2="47" stroke="#EF4444" stroke-width="6" stroke-linecap="round" />
      <line x1="62" y1="25" x2="46" y2="47" stroke="#EF4444" stroke-width="6" stroke-linecap="round" />
    `}
  </svg>`;
}

// 7. 8-Segment Slanted Audio Sliders (logical 224x44 @ 3x => 672x132 pure vector!)
function sliderHtml(colorTop, colorBot, borderColor, filled) {
  const segs = 8;
  const skew = 11;
  const startX = 12;
  const step = 24.5;
  const segW = 19.5;
  const topY = 9;
  const botY = 35;

  if (!filled) {
    let inner = '';
    for (let i = 0; i < segs; i++) {
      const x = startX + i * step;
      inner += `<polygon points="${x + skew},${topY + 2} ${x + skew + segW},${topY + 2} ${x + segW},${botY - 2} ${x},${botY - 2}" fill="#182438" stroke="#0B111E" stroke-width="1.2" />`;
    }
    return `
    <svg width="224" height="44" viewBox="0 0 224 44" xmlns="http://www.w3.org/2000/svg">
      <polygon points="18,4 220,4 206,40 4,40" fill="#0B111E" stroke="${borderColor}" stroke-width="2.6" stroke-linejoin="miter" />
      ${inner}
    </svg>`;
  }

  let bars = '';
  for (let i = 0; i < segs; i++) {
    const x = startX + i * step;
    bars += `<polygon points="${x + skew},${topY + 1} ${x + skew + segW},${topY + 1} ${x + segW},${botY - 1} ${x},${botY - 1}" fill="url(#slG)" />`;
  }
  return `
  <svg width="224" height="44" viewBox="0 0 224 44" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="slG" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${colorTop}" />
        <stop offset="100%" stop-color="${colorBot}" />
      </linearGradient>
    </defs>
    ${bars}
  </svg>`;
}

const SPECS = [
  { name: 'btn_vao_tro_choi_normal', w: 760, h: 196, scale: 2, html: vaoTroChoiHtml(false, 'VÀO TRÒ CHƠI') },
  { name: 'btn_vao_tro_choi_pressed', w: 760, h: 196, scale: 2, html: vaoTroChoiHtml(true, 'VÀO TRÒ CHƠI') },
  { name: 'btn_vao_tro_choi_en_normal', w: 760, h: 196, scale: 2, html: vaoTroChoiHtml(false, 'PLAY NOW') },
  { name: 'btn_vao_tro_choi_en_pressed', w: 760, h: 196, scale: 2, html: vaoTroChoiHtml(true, 'PLAY NOW') },
  { name: 'btn_dang_nhap_gmail_normal', w: 472, h: 114, scale: 2, html: gmailBtnHtml(false, 'ĐĂNG NHẬP GMAIL') },
  { name: 'btn_dang_nhap_gmail_pressed', w: 472, h: 114, scale: 2, html: gmailBtnHtml(true, 'ĐĂNG NHẬP GMAIL') },
  { name: 'btn_dang_nhap_gmail_en_normal', w: 472, h: 114, scale: 2, html: gmailBtnHtml(false, 'SIGN IN GMAIL') },
  { name: 'btn_dang_nhap_gmail_en_pressed', w: 472, h: 114, scale: 2, html: gmailBtnHtml(true, 'SIGN IN GMAIL') },
  { name: 'btn_che_do_khach_normal', w: 472, h: 114, scale: 2, html: guestBtnHtml(false, 'CHẾ ĐỘ KHÁCH') },
  { name: 'btn_che_do_khach_pressed', w: 472, h: 114, scale: 2, html: guestBtnHtml(true, 'CHẾ ĐỘ KHÁCH') },
  { name: 'btn_che_do_khach_en_normal', w: 472, h: 114, scale: 2, html: guestBtnHtml(false, 'GUEST MODE') },
  { name: 'btn_che_do_khach_en_pressed', w: 472, h: 114, scale: 2, html: guestBtnHtml(true, 'GUEST MODE') },
  { name: 'audio_panel_bg', w: 956, h: 94, scale: 2, html: audioPanelBgHtml() },
  { name: 'footer_notice_bar_bg', w: 1120, h: 48, scale: 2, html: footerBarHtml(false) },
  { name: 'footer_notice_bar_with_text', w: 1120, h: 48, scale: 2, html: footerBarHtml(true) },
  { name: 'footer_notice_bar_en_with_text', w: 1120, h: 48, scale: 2, html: footerBarHtml(true, 'Sign in with Gmail to save your fighters, arenas & progress to the cloud') },
  { name: 'logo_knowledge_arena_en', w: 980, h: 458, scale: 2, html: logoEnHtml() },
  { name: 'icon_nhac_nen_on', w: 72, h: 72, scale: 3, html: iconMusicHtml(true) },
  { name: 'icon_nhac_nen_off', w: 72, h: 72, scale: 3, html: iconMusicHtml(false) },
  { name: 'icon_hieu_ung_on', w: 72, h: 72, scale: 3, html: iconSfxHtml(true) },
  { name: 'icon_hieu_ung_off', w: 72, h: 72, scale: 3, html: iconSfxHtml(false) },
  { name: 'slider_nhac_nen_empty', w: 224, h: 44, scale: 3, html: sliderHtml('#38BDF8', '#0284C7', '#00E5FF', false) },
  { name: 'slider_nhac_nen_full', w: 224, h: 44, scale: 3, html: sliderHtml('#67E8F9', '#00B8D4', '#00E5FF', true) },
  { name: 'slider_hieu_ung_empty', w: 224, h: 44, scale: 3, html: sliderHtml('#FDBA74', '#EA580C', '#FF9500', false) },
  { name: 'slider_hieu_ung_full', w: 224, h: 44, scale: 3, html: sliderHtml('#FDE047', '#F97316', '#FF9500', true) },
];

async function main() {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox'],
  });
  try {
    for (const sp of SPECS) {
      const ctx = await browser.newContext({
        viewport: { width: sp.w, height: sp.h },
        deviceScaleFactor: sp.scale,
      });
      const page = await ctx.newPage();
      await page.setContent(pageHtml(sp.w, sp.h, sp.html), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const pngPath = path.join(TMP_DIR, `${sp.name}.png`);
      await page.screenshot({ path: pngPath, omitBackground: true });
      await ctx.close();
    }
  } finally {
    await browser.close();
  }

  // Convert all 17 crisp PNGs to lossless WebP via system Pillow!
  execFileSync(
    '/usr/bin/python3',
    [
      '-c',
      `
import os
from PIL import Image
tmp = '${TMP_DIR}'
out = '${OUT_DIR}'
total = 0
for f in sorted(os.listdir(tmp)):
    if not f.endswith('.png'): continue
    im = Image.open(os.path.join(tmp, f)).convert('RGBA')
    dst = os.path.join(out, f.replace('.png', '.webp'))
    im.save(dst, 'WEBP', lossless=True, quality=100, method=6)
    sz = os.path.getsize(dst)
    total += sz
    print(f'  ✓ {os.path.basename(dst):36s} {im.size[0]:4d}x{im.size[1]:3d} ({sz/1024:5.1f} KB lossless)')
print(f'Total 17 HD Menu UI Kit lossless WebP: {total/1024:.1f} KB')
`,
    ],
    { stdio: 'inherit' },
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
