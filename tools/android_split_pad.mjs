import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const APP_ASSETS_ROOT = path.join(ROOT, 'android/app/src/main/assets/public/assets');
const PAD_ASSETS_ROOT = path.join(ROOT, 'android/asset_pack_media/src/main/assets/public/assets');
const PACK_DIRS = ['fields', 'music'];

function dirSizeBytes(dir) {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSizeBytes(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

function mb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

function splitForPad() {
  fs.mkdirSync(PAD_ASSETS_ROOT, { recursive: true });
  for (const sub of PACK_DIRS) {
    const src = path.join(APP_ASSETS_ROOT, sub);
    const dst = path.join(PAD_ASSETS_ROOT, sub);
    if (fs.existsSync(src)) {
      if (fs.existsSync(dst)) {
        fs.rmSync(dst, { recursive: true, force: true });
      }
      fs.renameSync(src, dst);
      console.log(`Moved ${sub}/ -> asset_pack_media (${mb(dirSizeBytes(dst))} MiB)`);
    } else if (fs.existsSync(dst)) {
      console.log(`Already split: ${sub}/ in asset_pack_media (${mb(dirSizeBytes(dst))} MiB)`);
    } else {
      throw new Error(`Missing required asset directory: ${src}`);
    }
  }

  const basePublic = path.join(ROOT, 'android/app/src/main/assets/public');
  const baseBytes = dirSizeBytes(basePublic);
  const padBytes = dirSizeBytes(path.join(ROOT, 'android/asset_pack_media/src/main/assets'));
  console.log(`PAD split summary: base public = ${mb(baseBytes)} MiB | asset_pack_media = ${mb(padBytes)} MiB`);
  if (baseBytes > 165 * 1024 * 1024) {
    throw new Error(`Base public assets (${mb(baseBytes)} MiB) exceed safe 165 MiB budget for 200 MB Play Store limit!`);
  }
}

function restoreFromPad() {
  fs.mkdirSync(APP_ASSETS_ROOT, { recursive: true });
  for (const sub of PACK_DIRS) {
    const dst = path.join(APP_ASSETS_ROOT, sub);
    const src = path.join(PAD_ASSETS_ROOT, sub);
    if (fs.existsSync(src)) {
      if (fs.existsSync(dst)) {
        fs.rmSync(dst, { recursive: true, force: true });
      }
      fs.renameSync(src, dst);
      console.log(`Restored ${sub}/ -> app/src/main/assets/public/assets/`);
    }
  }
}

function verifyAab(aabPath) {
  const fullPath = path.resolve(ROOT, aabPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`AAB file not found: ${fullPath}`);
  }
  const pyScript = `
import sys, zipfile
aab = sys.argv[1]
base_comp = base_raw = pad_comp = pad_raw = 0
entries = set()
with zipfile.ZipFile(aab, 'r') as zf:
    for info in zf.infolist():
        entries.add(info.filename)
        if info.filename.startswith('base/'):
            base_comp += info.compress_size
            base_raw += info.file_size
        elif info.filename.startswith('asset_pack_media/'):
            pad_comp += info.compress_size
            pad_raw += info.file_size

required = [
    'base/assets/public/index.html',
    'base/assets/public/data/assets_catalog.json',
    'base/assets/public/data/catalog_en.json',
    'base/assets/public/assets/ranking/badges/novice_stage1.webp',
    'base/assets/public/assets/ranking/badges/sage_stage5.webp',
    'base/assets/public/assets/ranking/titles/novice_1.webp',
    'base/assets/public/assets/ranking/titles/sage_5.webp',
    'base/assets/public/assets/ranking/banner/ranked_mode_banner_21x9.webp',
    'asset_pack_media/manifest/AndroidManifest.xml',
    'asset_pack_media/assets/public/assets/fields/history/chars/c04.webp',
    'asset_pack_media/assets/public/assets/fields/anime/chars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/literature/chars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/fashion/chars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/vehicles/chars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/prehistoric/chars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/vietnam/splash/c01.webp',
    'asset_pack_media/assets/public/assets/fields/fashion/splash/c01.webp',
    'asset_pack_media/assets/public/assets/fields/vehicles/splash/c01.webp',
    'asset_pack_media/assets/public/assets/fields/prehistoric/splash/c01.webp',
    'asset_pack_media/assets/public/assets/fields/math/avatars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/history/avatars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/geo/avatars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/anime/avatars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/literature/avatars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/fashion/avatars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/vehicles/avatars/c01.webp',
    'asset_pack_media/assets/public/assets/fields/prehistoric/avatars/c01.webp',
    'asset_pack_media/assets/public/assets/music/lobby.mp3',
    'asset_pack_media/assets/public/assets/music/anime.mp3',
    'asset_pack_media/assets/public/assets/music/literature.mp3',
    'asset_pack_media/assets/public/assets/music/fashion.mp3',
    'asset_pack_media/assets/public/assets/music/vehicles.mp3',
    'asset_pack_media/assets/public/assets/music/prehistoric.mp3',
]
missing = [r for r in required if r not in entries]
print(f"AAB_BASE_MIB={base_comp/1048576:.2f} (raw {base_raw/1048576:.2f} MiB)")
print(f"AAB_PAD_MIB={pad_comp/1048576:.2f} (raw {pad_raw/1048576:.2f} MiB)")
if missing:
    print("MISSING:", missing, file=sys.stderr)
    sys.exit(2)
if base_comp > 195 * 1024 * 1024:
    print(f"ERROR: Base module compressed size {base_comp/1048576:.2f} MiB exceeds 195 MiB Play Store safety limit!", file=sys.stderr)
    sys.exit(3)
print("AAB_PAD_VERIFIED_OK")
`;
  const out = execFileSync('python3', ['-c', pyScript, fullPath], { encoding: 'utf8' });
  process.stdout.write(out);
}

const cmd = process.argv[2];
if (cmd === '--split') {
  splitForPad();
} else if (cmd === '--restore') {
  restoreFromPad();
} else if (cmd === '--verify-aab') {
  verifyAab(process.argv[3] || 'android/app/build/outputs/bundle/release/app-release.aab');
} else {
  console.error('Usage: node tools/android_split_pad.mjs <--split|--restore|--verify-aab <path>>');
  process.exit(1);
}
