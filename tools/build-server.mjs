import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['server/index.ts'],
  outfile: 'dist/server/index.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  sourcemap: false,
});

// Pre-compress both Vietnamese (`questions/`) and English (`questions_en/`) question banks
// into lossless .json.gz + meta.json inside dist/ (saves ~90 MB for Cloud Run 250 MiB limit!)
for (const subDir of ['questions', 'questions_en']) {
  const qDir = path.resolve(process.cwd(), 'dist/client/data', subDir);
  if (!fs.existsSync(qDir)) continue;
  let rawBytes = 0;
  let gzBytes = 0;
  let totalQuestions = 0;
  const byField = {};
  for (const name of fs.readdirSync(qDir)) {
    if (!name.endsWith('.json') || name === 'meta.json') continue;
    const field = name.slice(0, -5);
    const full = path.join(qDir, name);
    const buf = fs.readFileSync(full);
    const count = JSON.parse(buf.toString('utf8')).length;
    byField[field] = count;
    totalQuestions += count;
    const gz = zlib.gzipSync(buf, { level: 6 });
    fs.writeFileSync(`${full}.gz`, gz);
    fs.unlinkSync(full);
    rawBytes += buf.length;
    gzBytes += gz.length;
  }
  fs.writeFileSync(path.join(qDir, 'meta.json'), JSON.stringify({ totalQuestions, byField }));
  console.log(
    `Packed [${subDir}] ${totalQuestions.toLocaleString()} questions: ${(rawBytes / 1048576).toFixed(1)} MB raw -> ${(gzBytes / 1048576).toFixed(1)} MB (.json.gz only in dist)`,
  );
}
console.log('Server bundled to dist/server/index.mjs');
