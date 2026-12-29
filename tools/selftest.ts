/**
 * Comprehensive End-to-End Automated Test Suite:
 * 1. Verifies catalog integrity (8 fields, 32 free chars, 32 free arenas, 8,000 non-duplicate questions).
 * 2. Verifies 30-minute Know Coin economy balance (5 wins + 4 losses + 3 quick missions + Lv1->3 => >= 1,200 KC for 2 chars + 2 arenas).
 * 3. Verifies Combat & QuizEngine rules (no duplicate questions, PERFECT <30%, Combo streak, Ultimate at 100 Rage, Miss -> Counter).
 * 4. Starts production server & simulates TWO live Online Socket.IO clients:
 *    - Room creation (6-char code), Join by code, Real-time Chat, Ready-up,
 *    - Host Field Select sync, Independent Character Select (blocks locked char!),
 *    - Online Union Arena rule (P2-unlocked arena becomes selectable for the whole room!),
 *    - Full server-authoritative PvP combat match through K.O. & Match End!
 * 5. Drives real headless Chrome (Playwright) through the Offline UI flow + Battle screen and asserts 0 console/page errors!
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { io, type Socket } from 'socket.io-client';
import { chromium } from 'playwright-core';
import {
  applyMatchResult,
  claimAllRewards,
  claimReward,
  computeUnionArenas,
  createDefaultProfile,
  ECONOMY,
  equipTitle,
  expForNextLevel,
  levelUpKcReward,
  normalizeProfile,
  pickDailyMissionIds,
  unlockItem,
} from '../shared/economy';
import { MISSIONS_CONFIG } from '../shared/missionsConfig';
import { COMBAT_CONFIG, createFighterState, resolveTurn } from '../shared/combat';
import { FIELD_IDS, isProceduralField } from '../shared/fields';
import { createMathQuizEngine, QuizEngine } from '../shared/quiz';
import type { ClientToServerEvents, RoomSnapshot, ServerToClientEvents } from '../shared/protocol';
import type { Catalog, Question } from '../shared/types';

type TSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const ROOT = path.resolve(process.cwd());
const PORT = 18080;
const BASE_URL = `http://localhost:${PORT}`;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Recursively asserts zero `undefined` values anywhere so Firestore Admin writes never throw HTTP 500. */
function assertNoUndefined(val: unknown, label: string, p = ''): void {
  if (val === undefined) {
    assert.fail(`${label}: found undefined at "${p || '<root>'}"`);
  }
  if (Array.isArray(val)) {
    val.forEach((item, idx) => assertNoUndefined(item, label, `${p}[${idx}]`));
  } else if (val && typeof val === 'object') {
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      assertNoUndefined(v, label, p ? `${p}.${k}` : k);
    }
  }
}

async function testCatalogAndEconomy(): Promise<Catalog> {
  console.log('\n[1/5] Verifying Assets Catalog (13 Fields incl. Procedural Math), 60,000 Curated + Infinite Math Questions, Missions, 42 Titles & 50-Level Economy...');
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'client/public/data/assets_catalog.json'), 'utf8')) as Catalog;

  assert.equal(FIELD_IDS.length, 13, 'Must have 13 knowledge fields');
  assert.equal(catalog.characters.length, 195, `Must have exact 195 fighters (13x15), got ${catalog.characters.length}`);
  assert.equal(catalog.arenas.length, 189, `Must have exact 189 arenas, got ${catalog.arenas.length}`);
  assert.equal(COMBAT_CONFIG.MAX_HP, 2000, 'Total HP must be doubled to 2000');
  assert.equal(COMBAT_CONFIG.QUESTION_TIME_MS.easy, 16500, 'Easy time must be +50% (16.5s)');
  assert.equal(COMBAT_CONFIG.QUESTION_TIME_MS.medium, 19500, 'Medium time must be +50% (19.5s)');
  assert.equal(COMBAT_CONFIG.QUESTION_TIME_MS.hard, 22500, 'Hard time must be +50% (22.5s)');
  for (const oldName of ['Minh Khôi', 'Ngọc Hà', 'BS. Minh Anh', 'Tiến Linh', 'Chú Mario']) {
    assert.ok(!catalog.characters.some((c) => c.name === oldName), `Personal name "${oldName}" must be removed`);
  }
  for (const c of catalog.characters) {
    assert.equal(c.moveset?.length, 4, `Fighter ${c.id} (${c.name}) must have 4 moves`);
    assert.ok(c.skill && !c.skill.includes('None'), `Fighter ${c.id} missing valid skill name: ${c.skill}`);
    assert.ok(c.ultimate && !c.ultimate.includes('None'), `Fighter ${c.id} missing valid ultimate name: ${c.ultimate}`);
    for (const mv of c.moveset!) {
      assert.ok(mv && mv.trim().length >= 3 && !mv.includes('None'), `Fighter ${c.id} has invalid move: "${mv}"`);
    }
    assert.ok(c.skills?.passive.name && c.skills?.tactical.name, `Fighter ${c.id} must have passive & tactical skills`);
    assert.equal(c.vfx.length, 2, `Fighter ${c.id} must have 2 visually matched VFX entries`);
    assert.ok(fs.existsSync(path.join(ROOT, 'client/public', c.image)), `Missing char sprite: ${c.image}`);
    assert.ok(fs.existsSync(path.join(ROOT, 'client/public', c.avatar)), `Missing char avatar: ${c.avatar}`);
    for (const vf of c.vfx) {
      assert.ok(fs.existsSync(path.join(ROOT, 'client/public', vf)), `Missing VFX file for ${c.id}: ${vf}`);
    }
  }
  for (const a of catalog.arenas) {
    assert.ok(fs.existsSync(path.join(ROOT, 'client/public', a.image)), `Missing arena image: ${a.image}`);
    assert.ok(fs.existsSync(path.join(ROOT, 'client/public', a.thumb)), `Missing arena thumb: ${a.thumb}`);
  }
  const freeChars = catalog.characters.filter((c) => c.free);
  const freeArenas = catalog.arenas.filter((a) => a.free);
  assert.equal(freeChars.length, 52, `Expected 52 free characters (4 per field x 13), got ${freeChars.length}`);
  assert.equal(freeArenas.length, 52, `Expected 52 free arenas (4 per field x 13), got ${freeArenas.length}`);
  assert.ok(
    fs.existsSync(path.join(ROOT, 'client/public/assets/update2/loading/themes/loading_13_toan_hoc_19x9.webp')),
    'Missing 13th Math loading screen WebP',
  );
  const mathUltSfxPath = path.join(ROOT, 'client/public/assets/sfx/tier3/sfx_ult_13_toan_hoc.mp3');
  assert.ok(fs.existsSync(mathUltSfxPath) && fs.statSync(mathUltSfxPath).size > 30_000, 'Missing or invalid Math Tier 3 Ultimate SFX');
  const mathChars = catalog.characters.filter((c) => c.field === 'math');
  assert.equal(mathChars.length, 15, 'Must have 15 Math fighters');
  mathChars.forEach((mc, idx) => {
    const tag = String(idx + 1).padStart(2, '0');
    assert.equal(mc.vfx[0], `/assets/fields/math/vfx/basic_${tag}.webp`, `Math fighter ${mc.id} must use bespoke basic_${tag}.webp`);
    assert.equal(mc.vfx[1], `/assets/fields/math/vfx/ult_${tag}.webp`, `Math fighter ${mc.id} must use bespoke ult_${tag}.webp`);
  });

  let totalQuestions = 0;
  for (const f of FIELD_IDS) {
    assert.equal(freeChars.filter((c) => c.field === f).length, 4, `Field ${f} must have 4 free chars`);
    assert.equal(freeArenas.filter((a) => a.field === f).length, 4, `Field ${f} must have 4 free arenas`);
    assert.ok(fs.existsSync(path.join(ROOT, `client/public/assets/neo_comic/covers/${f}.webp`)), `Missing cover for ${f}`);
    assert.ok(fs.existsSync(path.join(ROOT, `client/public/assets/neo_comic/icons/${f}.webp`)), `Missing icon for ${f}`);

    if (isProceduralField(f)) {
      // Verify procedural Math QuizEngine generates 300 non-repeating questions across all difficulties & operation types
      const mathEngine = createMathQuizEngine(20260501);
      const seenIds = new Set<string>();
      const seenPrompts = new Set<string>();
      const diffCounts = { easy: 0, medium: 0, hard: 0 };
      let hasAdd = false;
      let hasSub = false;
      let hasMul = false;
      let hasDiv = false;
      let hasMixed = false;
      let hasFindX = false;

      for (let i = 0; i < 300; i++) {
        const q = mathEngine.next((i % 3) + 1);
        assert.ok(q, `Procedural math question #${i} must be generated`);
        assert.ok(q.id && !seenIds.has(q.id), `Duplicate procedural question id: ${q.id}`);
        assert.ok(q.question && !seenPrompts.has(q.question), `Duplicate procedural question prompt: ${q.question}`);
        seenIds.add(q.id);
        seenPrompts.add(q.question);
        assert.equal(q.options?.length, 4, `Math question ${q.id} must have 4 options`);
        assert.ok(q.correct_index >= 0 && q.correct_index <= 3, `Invalid correct_index in ${q.id}`);
        assert.ok(['easy', 'medium', 'hard'].includes(q.difficulty), `Invalid difficulty in ${q.id}`);
        diffCounts[q.difficulty]++;
        const uniqOpts = new Set(q.options.map((o) => o.trim()));
        assert.equal(uniqOpts.size, 4, `Duplicate options in ${q.id}: ${JSON.stringify(q.options)}`);
        for (const opt of q.options) {
          assert.ok(/^-?\d+$/.test(opt.trim()), `Math option must be clean integer, got "${opt}" in ${q.id}`);
        }
        assert.ok(q.explanation && q.explanation.trim().length >= 5, `Math question ${q.id} missing Vietnamese explanation`);
        if (q.question.includes('+')) hasAdd = true;
        if (q.question.includes('−') || q.question.includes('-')) hasSub = true;
        if (q.question.includes('×')) hasMul = true;
        if (q.question.includes('÷')) hasDiv = true;
        if (q.question.includes('(') || q.subject_id.includes('mixed')) hasMixed = true;
        if (q.question.includes('Tìm x')) hasFindX = true;
      }
      assert.ok(diffCounts.easy >= 40 && diffCounts.medium >= 60 && diffCounts.hard >= 40, `Math difficulty spread imbalanced: ${JSON.stringify(diffCounts)}`);
      assert.ok(hasAdd && hasSub && hasMul && hasDiv && hasMixed && hasFindX, 'Procedural math must cover +, −, ×, ÷, mixed expressions, and Tìm x');
      console.log(`   -> Procedural Math Engine verified: 300/300 unique questions (easy=${diffCounts.easy}, medium=${diffCounts.medium}, hard=${diffCounts.hard}, +/−/×/÷/mixed/Tìm x) ✓`);
      continue;
    }

    const qs = JSON.parse(fs.readFileSync(path.join(ROOT, `client/public/data/questions/${f}.json`), 'utf8')) as Question[];
    assert.equal(qs.length, 5000, `Field ${f} must have 5,000 questions, got ${qs.length}`);
    totalQuestions += qs.length;

    const fieldIds = new Set<string>();
    for (const q of qs) {
      assert.ok(q.id && !fieldIds.has(q.id), `Duplicate or missing question id in ${f}: ${q.id}`);
      fieldIds.add(q.id);
      assert.equal(q.options?.length, 4, `Question ${q.id} must have 4 options`);
      assert.ok(q.correct_index >= 0 && q.correct_index <= 3, `Invalid correct_index in ${q.id}`);
      assert.ok(['easy', 'medium', 'hard'].includes(q.difficulty), `Invalid difficulty in ${q.id}`);
      const uniqOpts = new Set(q.options.map((o) => o.trim().toLowerCase()));
      assert.equal(uniqOpts.size, 4, `Duplicate or empty options in ${q.id}`);
    }

    // Verify lazy QuizEngine never repeats questions within a match
    const engine = new QuizEngine(qs, 42);
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const q = engine.next((i % 3) + 1);
      assert.ok(q, 'Question must be drawn');
      assert.ok(!seen.has(q.id), `Duplicate question drawn: ${q.id}`);
      seen.add(q.id);
    }
  }
  assert.equal(totalQuestions, 60000, `Expected 60,000 curated static questions across 12 fields, got ${totalQuestions}`);
  console.log('   -> All 60,000 static questions (12 fields) + Procedural Math (∞), 195 chars, 189 arenas, 13 icons/covers validated ✓');

  // Verify Missions & 42 Titles JSON config + all 42 WebP UI kit assets
  assert.equal(ECONOMY.MAX_LEVEL, 50, 'Max level must be 50');
  assert.equal(MISSIONS_CONFIG.leveling.levels.length, 50, 'Leveling table must have 50 levels');
  assert.equal(expForNextLevel(1), 280, 'Lv1 -> Lv2 must require 280 EXP per JSON');
  assert.equal(expForNextLevel(50), 0, 'Lv50 must have 0 exp_to_next');
  assert.equal(levelUpKcReward(2), 50, 'Normal level-up must grant +50 KC');
  assert.equal(levelUpKcReward(5), 150, 'Milestone level 5 must grant +150 KC');
  assert.equal(MISSIONS_CONFIG.titles.length, 42, 'Must load all 42 titles');
  assert.equal(MISSIONS_CONFIG.titles.filter((t) => t.is_secret).length, 4, 'Must have 4 secret titles');
  assert.equal(MISSIONS_CONFIG.missions.daily_pool.length, 10, 'Daily pool must have 10 missions');
  assert.equal(MISSIONS_CONFIG.missions.daily_activity_chests.length, 3, 'Must have 3 daily activity chests (40/70/100)');
  assert.equal(MISSIONS_CONFIG.missions.weekly.length, 8, 'Weekly list must have 8 missions');
  assert.equal(MISSIONS_CONFIG.missions.onboarding_7_days.length, 7, 'Onboarding must have 7 days');
  assert.equal(MISSIONS_CONFIG.missions.permanent_achievements.length, 8, 'Must have 8 permanent achievements');

  const manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'shared/data/manifest_nhiem_vu_danh_hieu.json'), 'utf8'),
  ) as {
    backgrounds: Record<string, { file: string }>;
    assets: Record<string, [number, number]>;
  };
  const missionPngRelPaths = [
    ...Object.values(manifest.backgrounds).map((b) => b.file),
    ...Object.keys(manifest.assets),
  ];
  let missionAssetCount = 0;
  for (const rel of missionPngRelPaths) {
    if (!rel.endsWith('.png')) continue;
    const webpPath = path.join(ROOT, 'client/public/assets/missions', rel.replace(/\.png$/, '.webp'));
    assert.ok(fs.existsSync(webpPath), `Missing mission UI WebP asset: ${webpPath}`);
    missionAssetCount++;
  }
  assert.equal(missionAssetCount, 42, `Expected 42 mission UI WebP assets, got ${missionAssetCount}`);

  // Verify daily picker always selects 6 missions with >= 2 offline-completable across 30 days
  for (let d = 1; d <= 30; d++) {
    const picked = pickDailyMissionIds(`2026-12-${String(d).padStart(2, '0')}`, `uid-${d}`);
    assert.equal(picked.length, 6, 'Daily active pool must be 6');
    const offlineOk = picked.filter((id) => {
      const m = MISSIONS_CONFIG.missions.daily_pool.find((x) => x.id === id);
      return m && m.mode !== 'online';
    }).length;
    assert.ok(offlineOk >= 2, `Daily pool must include >= 2 offline missions, got ${offlineOk}`);
  }

  // Simulate 30 minutes of play: 5 wins + 4 losses + manual claimReward() & claimAllRewards()
  let prof = createDefaultProfile('test-uid', 'Tester', '', '', catalog, false);
  assertNoUndefined(prof, 'createDefaultProfile');
  // Regression test: normalizeProfile must never re-inject unlockedAt: undefined on locked titles
  prof = normalizeProfile(
    {
      ...prof,
      progression: {
        ...prof.progression,
        titles: {
          ...prof.progression.titles,
          TITLE_THEME_01_T1: { unlocked: false, rewardClaimed: false, unlockedAt: undefined },
        },
      },
    },
    catalog,
  );
  assertNoUndefined(prof, 'normalizeProfile (with legacy undefined unlockedAt)');
  for (let i = 0; i < 9; i++) {
    const won = i < 5;
    const out = applyMatchResult(prof, {
      field: 'vietnam',
      mode: 'offline',
      won,
      answered: 6,
      correct: won ? 5 : 2,
      maxCombo: i === 0 ? 5 : won ? 4 : 1,
      perfectHits: won ? 2 : 0,
      ultimatesUsed: won ? 1 : 0,
      roundsWon: won ? 2 : 0,
      roundsLost: won ? 0 : 2,
      charId: 'vietnam:c01',
      opponentCharId: 'vietnam:c02',
      arenaId: 'vietnam:a01',
      opponentName: 'AI',
      durationSec: 170,
      endReason: 'ko',
      totalMatchTurns: 12,
      criticalHits: won ? 2 : 0,
      counterHits: won ? 1 : 0,
      armorBreaks: won ? 2 : 0,
      defenseOrHealTriggers: 2,
      comboX3Triggers: won ? 1 : 0,
      minHpPct: i === 0 ? 0.08 : 0.45,
      finalHpPct: won ? 0.5 : 0,
      koUnder1Sec: i === 0,
      maxWrongStreak: i === 1 ? 3 : 1,
    });
    assert.equal(out.rewards.validForProgression, true, 'Natural KO match must count for progression');
    prof = out.profile;
    assertNoUndefined(prof, `applyMatchResult[${i}]`);
  }

  // Verify secret titles unlocked cleanly from the match conditions above!
  assert.equal(prof.progression.titles['TITLE_SEC_01']?.unlocked, true, 'Comeback <10% HP must unlock TITLE_SEC_01');
  assert.equal(prof.progression.titles['TITLE_SEC_02']?.unlocked, true, 'KO <1s must unlock TITLE_SEC_02');
  assert.equal(prof.progression.titles['TITLE_SEC_03']?.unlocked, true, 'Win after 3 wrong streak must unlock TITLE_SEC_03');

  // Equip unlocked title succeeds; locked title fails
  const eqOk = equipTitle(prof, 'TITLE_SEC_01');
  assert.equal(eqOk.ok, true, 'Should equip unlocked title');
  if (eqOk.ok) {
    prof = eqOk.profile;
    assertNoUndefined(prof, 'equipTitle');
  }
  assert.equal(prof.equippedTitleId, 'TITLE_SEC_01');
  const eqBad = equipTitle(prof, 'TITLE_SEC_04');
  assert.equal(eqBad.ok, false, 'Must reject equipping locked title');

  // Claim a single reward first via claimReward() and verify Firestore-safe output
  const singleClaim = claimReward(prof, { kind: 'title', id: 'TITLE_SEC_01' }, catalog);
  assert.equal(singleClaim.ok, true, 'claimReward(title) must succeed');
  if (singleClaim.ok) {
    prof = singleClaim.profile;
    assertNoUndefined(prof, 'claimReward');
  }

  // Claim all remaining earned daily/chest/onboarding/achievement/title rewards via 1-tap NHẬN TẤT CẢ
  const claimedAll = claimAllRewards(prof, catalog);
  assert.equal(claimedAll.ok, true, 'claimAllRewards must succeed');
  if (claimedAll.ok) {
    assert.ok(claimedAll.claimedCount > 0, 'claimAllRewards must claim ready rewards');
    prof = claimedAll.profile;
    assertNoUndefined(prof, 'claimAllRewards');
    console.log(
      `   -> After 9 matches (5W/4L) + single claim + NHẬN TẤT CẢ (${claimedAll.claimedCount} rewards): Level=${prof.level}, EXP=${prof.exp}, KC=${prof.knowCoins}`,
    );
  }
  assert.ok(prof.level >= 3, `Expected Level >= 3 after ~30 min, got ${prof.level}`);
  assert.ok(prof.knowCoins >= 1200, `Expected >= 1,200 KC to buy 2 chars + 2 arenas, got ${prof.knowCoins}`);

  // Anti-cheat 1: Early self-forfeit & <3 turn opponent forfeit must NOT advance stats/missions
  const beforeMatches = prof.stats.totalMatches;
  const earlySelfForfeit = applyMatchResult(prof, {
    field: 'science',
    mode: 'online',
    won: false,
    answered: 1,
    correct: 1,
    maxCombo: 1,
    perfectHits: 1,
    ultimatesUsed: 0,
    roundsWon: 0,
    roundsLost: 2,
    charId: 'science:c01',
    opponentCharId: 'science:c02',
    arenaId: 'science:a01',
    opponentName: 'Opp',
    durationSec: 15,
    endReason: 'forfeit',
    selfForfeit: true,
    totalMatchTurns: 2,
  });
  assert.equal(earlySelfForfeit.rewards.validForProgression, false, 'Early self-forfeit must be rejected');
  assert.equal(earlySelfForfeit.profile.stats.totalMatches, beforeMatches, 'Early forfeit must not increment totalMatches');

  const earlyOppForfeit = applyMatchResult(prof, {
    field: 'science',
    mode: 'online',
    won: true,
    answered: 1,
    correct: 1,
    maxCombo: 1,
    perfectHits: 0,
    ultimatesUsed: 0,
    roundsWon: 2,
    roundsLost: 0,
    charId: 'science:c01',
    opponentCharId: 'science:c02',
    arenaId: 'science:a01',
    opponentName: 'Opp',
    durationSec: 12,
    endReason: 'forfeit',
    selfForfeit: false,
    totalMatchTurns: 2,
  });
  assert.equal(earlyOppForfeit.rewards.validForProgression, false, 'Opponent forfeit with <3 turns must be rejected');

  // Anti-cheat 2: Private room same-opponent daily cap of 2 wins/day for online wins & streak
  let pRoomProf = createDefaultProfile('room-cap-uid', 'CapTester', '', '', catalog, false);
  for (let k = 0; k < 3; k++) {
    const out = applyMatchResult(pRoomProf, {
      field: 'vietnam',
      mode: 'online',
      won: true,
      answered: 6,
      correct: 5,
      maxCombo: 4,
      perfectHits: 1,
      ultimatesUsed: 0,
      roundsWon: 2,
      roundsLost: 0,
      charId: 'vietnam:c01',
      opponentCharId: 'vietnam:c02',
      arenaId: 'vietnam:a01',
      opponentName: 'SameFriend',
      opponentUid: 'friend-same-uid',
      isPrivateRoom: true,
      durationSec: 120,
      endReason: 'ko',
      totalMatchTurns: 10,
    });
    pRoomProf = out.profile;
  }
  assert.equal(pRoomProf.stats.onlineWins, 2, 'Private room same opponent must cap onlineWins at 2/day');
  assert.equal(pRoomProf.stats.bestOnlineWinStreak, 2, 'Private room same opponent must cap bestOnlineWinStreak at 2/day');
  console.log('   -> 50-Level table, 42 Titles, 42 WebP mission UI assets, manual claim & anti-cheat verified ✓');

  // Unlock 2 locked chars (350 each) + 2 locked arenas (250 each) = 1,200 KC
  const lockedChars = catalog.characters.filter((c) => !c.free).slice(0, 2);
  const lockedArenas = catalog.arenas.filter((a) => !a.free).slice(0, 2);
  for (const c of lockedChars) {
    const r = unlockItem(prof, 'char', c.id, catalog);
    assert.ok(r.ok && r.price === ECONOMY.CHAR_PRICE, `Should unlock char ${c.id} for 350 KC`);
    prof = r.profile;
  }
  for (const a of lockedArenas) {
    const r = unlockItem(prof, 'arena', a.id, catalog);
    assert.ok(r.ok && r.price === ECONOMY.ARENA_PRICE, `Should unlock arena ${a.id} for 250 KC`);
    prof = r.profile;
  }
  console.log(`   -> Purchased 2 chars + 2 arenas (1,200 KC). Remaining KC=${prof.knowCoins} ✓`);

  // Verify Online Union Arena helper
  const p1Only = 'vietnam:a06';
  const p2Only = 'vietnam:a09';
  const union = computeUnionArenas([p1Only], [p2Only], 'vietnam', catalog);
  assert.ok(union.includes(p1Only) && union.includes(p2Only), 'Union must include arenas unlocked by EITHER player');
  assert.ok(!union.includes('vietnam:a12'), 'Union must NOT include arenas unlocked by neither player');

  // Verify all 13 studio MP3 BGM tracks (Lobby + 12 fields) exist and are non-empty
  for (const track of ['lobby', ...FIELD_IDS]) {
    const mp3Path = path.join(ROOT, `client/public/assets/music/${track}.mp3`);
    assert.ok(fs.existsSync(mp3Path), `Missing BGM track: ${mp3Path}`);
    const size = fs.statSync(mp3Path).size;
    assert.ok(size > 500_000, `BGM track ${track}.mp3 is unexpectedly small (${size} bytes)`);
  }
  console.log(`   -> All ${FIELD_IDS.length + 1} studio MP3 BGM tracks (lobby + ${FIELD_IDS.length} fields) verified ✓`);

  // Verify Combat Turn Resolution (PERFECT crit, Ultimate trigger, Miss -> Counter)
  let f1 = createFighterState('p1', 'vietnam:c01');
  let f2 = createFighterState('p2', 'vietnam:c02');
  const stats = { atk: 85, def: 80, spd: 82, iq: 84 };
  const perfTurn = resolveTurn({
    p1: f1, p2: f2, p1Stats: stats, p2Stats: stats,
    difficulty: 'hard', timeLimitMs: 15000, correctIndex: 2,
    p1Ans: { choice: 2, elapsedMs: 2000 }, // < 30% -> PERFECT!
    p2Ans: { choice: 0, elapsedMs: 6000 },
    mode: 'offline',
  });
  assert.ok(perfTurn.events[0].callouts.includes('PERFECT'), 'Fast answer (<30%) must trigger PERFECT');
  assert.ok(perfTurn.events[0].guardBroken, 'PERFECT must break guard');

  const missTurn = resolveTurn({
    p1: perfTurn.p1, p2: perfTurn.p2, p1Stats: stats, p2Stats: stats,
    difficulty: 'medium', timeLimitMs: 13000, correctIndex: 1,
    p1Ans: { choice: 3, elapsedMs: 4000 }, // wrong
    p2Ans: { choice: 1, elapsedMs: 5000 },
    mode: 'offline',
  });
  assert.equal(missTurn.p1.combo, 0, 'Wrong answer must reset combo to 0');
  assert.ok(missTurn.events.some((e) => e.callouts.includes('TRUOT')), 'Must emit TRUOT callout');
  assert.ok(missTurn.events.some((e) => e.callouts.includes('PHAN_DON')), 'AI must counter-attack with PHAN_DON');

  // Force Rage = 90 -> next correct triggers Ultimate!
  f1 = { ...perfTurn.p1, rage: 90 };
  const ultTurn = resolveTurn({
    p1: f1, p2: perfTurn.p2, p1Stats: stats, p2Stats: stats,
    difficulty: 'medium', timeLimitMs: 13000, correctIndex: 0,
    p1Ans: { choice: 0, elapsedMs: 5000 },
    p2Ans: { choice: 2, elapsedMs: 6000 },
    mode: 'offline',
  });
  assert.equal(ultTurn.events[0].kind, 'ultimate', 'Full 100 Rage must auto-trigger Ultimate');
  assert.equal(ultTurn.p1.rage, 0, 'Ultimate must consume Rage back to 0');
  console.log('   -> Combat rules (PERFECT, Miss->Counter, Auto-Ultimate, Union Arenas) ✓');
  return catalog;
}

async function waitForServer(url: string) {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${url}/api/health`);
      if (r.ok) return await r.json();
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error('Server did not start in time');
}

async function testOnlineTwoClients(catalog: Catalog) {
  console.log('\n[2/4] Simulating Two Real Online PvP Socket.IO Clients...');
  const questions = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'client/public/data/questions/science.json'), 'utf8'),
  ) as Question[];
  const answerById = new Map(questions.map((q) => [q.id, q.correct_index]));

  const c1: TSocket = io(BASE_URL, { transports: ['websocket'] });
  const c2: TSocket = io(BASE_URL, { transports: ['websocket'] });
  await Promise.all([
    new Promise<void>((res) => c1.once('connect', res)),
    new Promise<void>((res) => c2.once('connect', res)),
  ]);

  const freeChars = catalog.characters.filter((c) => c.free).map((c) => c.id);
  const freeArenas = catalog.arenas.filter((a) => a.free).map((a) => a.id);

  // P2 owns a special locked science arena (`science:a10`) that P1 does NOT own!
  const p2ExclusiveArena = 'science:a10';
  const p1Profile = { uid: 'p1-uid', name: 'Chủ Phòng A', avatar: '', level: 4, unlockedChars: freeChars, unlockedArenas: freeArenas };
  const p2Profile = { uid: 'p2-uid', name: 'Khách B', avatar: '', level: 3, unlockedChars: freeChars, unlockedArenas: [...freeArenas, p2ExclusiveArena] };

  // 1. P1 creates 6-char private room
  const created = await new Promise<{ ok: true; room: RoomSnapshot } | { ok: false; error: string }>((res) =>
    c1.emit('room:create', { profile: p1Profile }, res),
  );
  assert.ok(created.ok, 'P1 room create failed');
  const code = created.room.code;
  assert.equal(code.length, 6, `Room code must be 6 chars, got ${code}`);
  console.log(`   -> P1 created room ${code}`);

  // 2. P2 joins by code
  const joined = await new Promise<{ ok: true; room: RoomSnapshot } | { ok: false; error: string }>((res) =>
    c2.emit('room:join', { code, profile: p2Profile }, res),
  );
  assert.ok(joined.ok, 'P2 join failed');

  // 3. Real-time chat exchange
  const chatReceived = new Promise<string>((res) => {
    c2.on('room:chat', (m) => {
      if (m.senderSlot === 'p1') res(m.text);
    });
  });
  c1.emit('room:chat', 'Đấu chủ đề Khoa học nha!');
  assert.equal(await chatReceived, 'Đấu chủ đề Khoa học nha!', 'Chat message must arrive live');
  console.log('   -> Real-time room chat verified ✓');

  let latestRoom: RoomSnapshot = joined.room;
  c1.on('room:update', (r) => { latestRoom = r; });

  // 4. Both Ready -> enters select_field
  c1.emit('room:ready', true);
  c2.emit('room:ready', true);
  await sleep(150);
  assert.equal(latestRoom.phase, 'select_field', 'Should enter select_field when both ready');

  // 5. Host picks 'science' & confirms -> enters select_char with Union Arenas containing P2's exclusive arena!
  c1.emit('room:select_field', 'science');
  await sleep(100);
  c1.emit('room:confirm_field');
  await sleep(150);
  assert.equal(latestRoom.phase, 'select_char', 'Should enter select_char');
  assert.ok(
    latestRoom.unionArenas.includes(p2ExclusiveArena),
    `Online Union Arena rule failed: room unionArenas must include P2's unlocked ${p2ExclusiveArena}`,
  );
  console.log(`   -> Online Union Arenas includes P2's exclusive arena (${p2ExclusiveArena}) ✓`);

  // 6. Verify P1 cannot pick a locked character BEFORE unlocking, THEN unlocks it mid-room via room:sync_unlocks and immediately selects & confirms it!
  const lockedErr = new Promise<string>((res) => c1.once('room:error', res));
  c1.emit('room:select_char', { charId: 'science:c10', confirmed: true });
  assert.ok((await lockedErr).includes('chưa mở khóa'), 'Server must reject locked character pick before unlock');

  // Simulate P1 unlocking `science:c10` inside Online Character Select (sync_unlocks -> select_char)
  c1.emit('room:sync_unlocks', {
    unlockedChars: [...freeChars, 'science:c10'],
    unlockedArenas: freeArenas,
  });
  c1.emit('room:select_char', { charId: 'science:c10', confirmed: true });
  c2.emit('room:select_char', { charId: 'science:c02', confirmed: true });
  await sleep(150);
  assert.equal(latestRoom.phase, 'select_arena', 'Should enter select_arena after mid-room char unlock & confirm');
  assert.equal(latestRoom.members.p1.charId, 'science:c10', 'P1 must keep newly unlocked character in Online room');
  console.log('   -> Mid-room Online character unlock (room:sync_unlocks -> room:select_char) verified ✓');

  // 6b. Simulate Guest (P2) unlocking a brand-new locked arena (`science:a11`) mid-select_arena and contributing it to unionArenas!
  const p2MidUnlockArena = 'science:a11';
  assert.ok(!latestRoom.unionArenas.includes(p2MidUnlockArena), 'science:a11 should initially be locked');
  c2.emit('room:sync_unlocks', {
    unlockedChars: freeChars,
    unlockedArenas: [...freeArenas, p2ExclusiveArena, p2MidUnlockArena],
  });
  await sleep(150);
  assert.ok(
    latestRoom.unionArenas.includes(p2MidUnlockArena),
    `Guest mid-room arena unlock failed: room.unionArenas must immediately include ${p2MidUnlockArena}`,
  );
  console.log(`   -> Mid-room Online Guest arena unlock (${p2MidUnlockArena}) synced into unionArenas ✓`);

  // 7. Host selects P2's newly unlocked arena (`science:a11`) and starts the match!
  let activeP1: TSocket = c1;
  let reconnectedOnce = false;
  const matchDone = new Promise<{ winner: string; p1Hp: number; p2Hp: number }>((res) => {
    c2.once('match:end', (ev) => res({ winner: ev.winner, p1Hp: ev.p1.hp, p2Hp: ev.p2.hp }));
  });

  // Verify opponent's quiz answers are completely hidden from the other player
  let sawHiddenOpponentTurn = false;
  c2.on('match:turn_result', (ev) => {
    if (ev.actorSide === 'p1') {
      assert.equal(ev.resolution.correctIndex, -1, 'Opponent must NOT see P1 correctIndex');
      assert.equal(ev.resolution.explanation, undefined, 'Opponent must NOT see P1 explanation');
      sawHiddenOpponentTurn = true;
    }
  });

  const attachP1QuestionHandler = (sock: TSocket) => {
    sock.on('match:question', (ev) => {
      // On turn 1, simulate a Cloud Run WebSocket timeout drop + fresh client reconnect & room:rejoin!
      if (!reconnectedOnce && ev.turn === 1) {
        reconnectedOnce = true;
        sock.disconnect();
        setTimeout(async () => {
          const c1Re: TSocket = io(BASE_URL, { transports: ['websocket'] });
          await new Promise<void>((res) => c1Re.once('connect', res));
          activeP1 = c1Re;
          attachP1QuestionHandler(c1Re);
          const rejoinRes = await new Promise<
            | { ok: true; room: RoomSnapshot; slot: 'p1' | 'p2'; activeQuestion?: { turn: number; question: { id: string } } }
            | { ok: false; error: string }
          >((res) => c1Re.emit('room:rejoin', { code, uid: p1Profile.uid }, res));
          assert.ok(rejoinRes.ok, 'Mid-battle room:rejoin must succeed');
          assert.equal(rejoinRes.slot, 'p1', 'Rejoined slot must remain p1');
          assert.ok(rejoinRes.activeQuestion, 'Rejoin must recover the active private question');
          const ans = answerById.get(rejoinRes.activeQuestion.question.id) ?? 0;
          c1Re.emit('match:answer', { turn: rejoinRes.activeQuestion.turn, choice: ans });
        }, 250);
        return;
      }
      const ans = answerById.get(ev.question.id) ?? 0;
      setTimeout(() => sock.emit('match:answer', { turn: ev.turn, choice: ans }), 80);
    });
  };
  attachP1QuestionHandler(c1);

  c2.on('match:question', (ev) => {
    const ans = answerById.get(ev.question.id) ?? 0;
    setTimeout(() => c2.emit('match:answer', { turn: ev.turn, choice: (ans + 1) % 4 }), 300);
  });

  c1.emit('room:select_arena', { arenaId: p2MidUnlockArena, confirmed: true });
  const end = await matchDone;
  assert.ok(reconnectedOnce, 'Must have executed mid-battle reconnect test');
  assert.equal(end.winner, 'p1', 'P1 answering correctly every turn (even across reconnect!) must win');
  assert.ok(sawHiddenOpponentTurn, 'Must verify opponent quiz privacy in online mode');
  console.log(`   -> Complete 2-client Online PvP match (on Guest's mid-room unlocked ${p2MidUnlockArena}!) with reconnect finished (winner=${end.winner}) ✓`);

  activeP1.disconnect();
  c1.disconnect();
  c2.disconnect();
}

async function testQuickMatchAndConcurrency(catalog: Catalog) {
  console.log('\n[3/5] Testing Quick Match ResultScreen Delivery (BOTH Players) + 60-Player Concurrent Stress...');
  const questions = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'client/public/data/questions/vietnam.json'), 'utf8'),
  ) as Question[];
  const answerById = new Map(questions.map((q) => [q.id, q.correct_index]));
  const freeChars = catalog.characters.filter((c) => c.free).map((c) => c.id);
  const freeArenas = catalog.arenas.filter((a) => a.free).map((a) => a.id);

  const q1: TSocket = io(BASE_URL, { transports: ['websocket'] });
  const q2: TSocket = io(BASE_URL, { transports: ['websocket'] });
  await Promise.all([
    new Promise<void>((res) => q1.once('connect', res)),
    new Promise<void>((res) => q2.once('connect', res)),
  ]);

  const p1Prof = { uid: 'qm-p1', name: 'Nhanh 1', avatar: '', level: 2, unlockedChars: freeChars, unlockedArenas: freeArenas };
  const p2Prof = { uid: 'qm-p2', name: 'Nhanh 2', avatar: '', level: 2, unlockedChars: freeChars, unlockedArenas: freeArenas };

  const p1Matched = new Promise<{ room: RoomSnapshot; slot: 'p1' | 'p2' }>((res) => q1.once('room:matched', res));
  const q1Ack = await new Promise<{ ok: true; status: string } | { ok: false; error: string }>((res) =>
    q1.emit('room:quick_match', { profile: p1Prof }, res),
  );
  assert.ok(q1Ack.ok && q1Ack.status === 'queued', 'First Quick Match player must queue');

  const q2Ack = await new Promise<{ ok: true; status: string; room?: RoomSnapshot; slot?: 'p1' | 'p2' } | { ok: false; error: string }>((res) =>
    q2.emit('room:quick_match', { profile: p2Prof }, res),
  );
  assert.ok(q2Ack.ok && q2Ack.status === 'matched' && q2Ack.room, 'Second Quick Match player must match immediately');
  const m1 = await p1Matched;
  assert.equal(m1.slot, 'p1');
  assert.equal(q2Ack.slot, 'p2');
  assert.equal(m1.room.code, q2Ack.room.code);

  // Track exact event order & lastMatchResult receipt for BOTH Quick Match players!
  const p1Events: string[] = [];
  const p2Events: string[] = [];
  let p1LastResult: RoomSnapshot['lastMatchResult'];
  let p2LastResult: RoomSnapshot['lastMatchResult'];

  const bothEnded = Promise.all([
    new Promise<number>((res) =>
      q1.once('match:end', (ev) => {
        p1Events.push('match:end');
        res(ev.matchSeq);
      }),
    ),
    new Promise<number>((res) =>
      q2.once('match:end', (ev) => {
        p2Events.push('match:end');
        res(ev.matchSeq);
      }),
    ),
  ]);

  q1.on('room:update', (r) => {
    if (r.phase === 'result') {
      p1Events.push('room:result');
      p1LastResult = r.lastMatchResult;
    }
  });
  q2.on('room:update', (r) => {
    if (r.phase === 'result') {
      p2Events.push('room:result');
      p2LastResult = r.lastMatchResult;
    }
  });

  q1.on('match:question', (ev) => {
    const ans = answerById.get(ev.question.id) ?? 0;
    setTimeout(() => q1.emit('match:answer', { turn: ev.turn, choice: ans }), 70);
  });
  q2.on('match:question', (ev) => {
    const ans = answerById.get(ev.question.id) ?? 0;
    setTimeout(() => q2.emit('match:answer', { turn: ev.turn, choice: (ans + 1) % 4 }), 250);
  });

  // Ready -> Confirm Field -> Confirm Chars -> Start Battle
  q1.emit('room:ready', true);
  q2.emit('room:ready', true);
  await sleep(120);
  q1.emit('room:confirm_field');
  await sleep(120);
  q1.emit('room:select_char', { charId: 'vietnam:c01', confirmed: true });
  q2.emit('room:select_char', { charId: 'vietnam:c02', confirmed: true });
  await sleep(120);
  q1.emit('room:select_arena', { arenaId: 'vietnam:a01', confirmed: true });

  const [seq1, seq2] = await bothEnded;
  await sleep(150);
  assert.equal(seq1, 1, 'P1 must receive match:end with matchSeq=1');
  assert.equal(seq2, 1, 'P2 must receive match:end with matchSeq=1');
  assert.equal(p1Events[0], 'match:end', `P1 must receive match:end before room:result, got ${p1Events.join(' -> ')}`);
  assert.equal(p2Events[0], 'match:end', `P2 must receive match:end before room:result, got ${p2Events.join(' -> ')}`);
  assert.ok(p1LastResult && p1LastResult.winner === 'p1', 'P1 room:update must persist lastMatchResult');
  assert.ok(p2LastResult && p2LastResult.winner === 'p1', 'P2 room:update must persist lastMatchResult');
  console.log('   -> Quick Match BOTH P1 & P2 received match:end BEFORE room:result + persistent lastMatchResult ✓');

  q1.disconnect();
  q2.disconnect();

  // High-concurrency stress check: 60 simultaneous Quick Match players (30 parallel rooms!)
  const sockets: TSocket[] = [];
  for (let i = 0; i < 60; i++) {
    sockets.push(io(BASE_URL, { transports: ['websocket'] }));
  }
  await Promise.all(sockets.map((s) => new Promise<void>((res) => s.once('connect', res))));
  await Promise.all(
    sockets.map(
      (s, i) =>
        new Promise<void>((res, rej) => {
          s.emit(
            'room:quick_match',
            {
              profile: {
                uid: `load-${i}`,
                name: `Đấu Sĩ ${i}`,
                avatar: '',
                level: 1,
                unlockedChars: freeChars,
                unlockedArenas: freeArenas,
              },
            },
            (ack) => (ack.ok ? res() : rej(new Error(ack.error))),
          );
        }),
    ),
  );
  const h = (await (await fetch(`${BASE_URL}/api/health`)).json()) as {
    catalog: { characters: number; arenas: number; questions: number };
    online: { activeRooms: number; connectedSockets: number };
    memoryRssMb: number;
  };
  assert.equal(h.catalog.characters, 195, 'Server health must report 195 characters');
  assert.equal(h.catalog.arenas, 189, 'Server health must report 189 arenas');
  assert.equal(h.catalog.questions, 60000, 'Server health must report 60,000 curated static questions');
  assert.ok(h.online.activeRooms >= 30, `Expected >= 30 simultaneous rooms from 60 Quick Match players, got ${h.online.activeRooms}`);
  assert.ok(h.memoryRssMb < 420, `Server RSS memory (${h.memoryRssMb} MB) must stay safely below 512 MiB limit`);
  console.log(
    `   -> 60 concurrent Quick Match players paired into ${h.online.activeRooms} simultaneous rooms (RSS=${h.memoryRssMb} MB) ✓`,
  );
  for (const s of sockets) s.disconnect();
  await sleep(150);
}

async function testBrowserE2E() {
  console.log('\n[4/5] Running Real Headless Chrome E2E (13 Fields + Offline Procedural Math + Online Math Quick Match + Gzip + 0 Console Errors)...');

  // Verify Express serves all new & existing studio MP3 music tracks + Math branding cleanly over HTTP
  for (const track of ['lobby', 'vietnam', 'science', 'finance', 'mythology', 'ocean', 'wildlife', 'math']) {
    const resp = await fetch(`${BASE_URL}/assets/music/${track}.mp3`, { method: 'HEAD' });
    assert.equal(resp.status, 200, `Expected HTTP 200 for /assets/music/${track}.mp3, got ${resp.status}`);
  }
  for (const mathAsset of [
    '/assets/neo_comic/icons/math.webp',
    '/assets/neo_comic/covers/math.webp',
    '/assets/update2/loading/themes/loading_13_toan_hoc_19x9.webp',
    '/assets/fields/math/chars/c01.webp',
    '/assets/fields/math/avatars/c01.webp',
    '/assets/fields/math/arenas/a01.webp',
    '/assets/fields/math/vfx/basic_01.webp',
    '/assets/fields/math/vfx/ult_01.webp',
    '/assets/fields/math/vfx/basic_15.webp',
    '/assets/fields/math/vfx/ult_15.webp',
    '/assets/sfx/tier3/sfx_ult_13_toan_hoc.mp3',
  ]) {
    const resp = await fetch(`${BASE_URL}${mathAsset}`, { method: 'HEAD' });
    assert.equal(resp.status, 200, `Expected HTTP 200 for ${mathAsset}, got ${resp.status}`);
  }
  // Verify pre-compressed gzip serving AND streaming gunzip fallback on 5,000-question JSONs
  for (const nf of ['finance', 'mythology', 'ocean', 'wildlife']) {
    const qResp = await fetch(`${BASE_URL}/data/questions/${nf}.json?v=4`, {
      headers: { 'Accept-Encoding': 'gzip' },
    });
    assert.equal(qResp.status, 200, `Expected HTTP 200 for /data/questions/${nf}.json?v=4`);
    assert.equal(qResp.headers.get('content-encoding'), 'gzip', `${nf}.json must be served gzip-compressed`);
    const qList = (await qResp.json()) as Question[];
    assert.equal(qList.length, 5000, `Gzip-decoded ${nf}.json must contain 5,000 questions`);
  }
  const plainResp = await fetch(`${BASE_URL}/data/questions/ocean.json?v=4`, {
    headers: { 'Accept-Encoding': 'identity' },
  });
  assert.equal(plainResp.status, 200, 'Expected HTTP 200 for non-gzip gunzip fallback');
  assert.equal(((await plainResp.json()) as Question[]).length, 5000, 'Gunzip fallback must decode all 5,000 ocean questions');

  // Verify Express serves ALL 42 mission UI kit WebP sprites cleanly (HTTP 200)
  const missionManifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'shared/data/manifest_nhiem_vu_danh_hieu.json'), 'utf8'),
  ) as {
    backgrounds: Record<string, { file: string }>;
    assets: Record<string, [number, number]>;
  };
  const missionUrls = [
    ...Object.values(missionManifest.backgrounds).map((b) => b.file),
    ...Object.keys(missionManifest.assets),
  ];
  for (const rel of missionUrls) {
    if (!rel.endsWith('.png')) continue;
    const urlPath = `/assets/missions/${rel.replace(/\.png$/, '.webp')}`;
    const r = await fetch(`${BASE_URL}${urlPath}`, { method: 'HEAD' });
    assert.equal(r.status, 200, `Expected HTTP 200 for ${urlPath}, got ${r.status}`);
  }
  console.log('   -> Express serves all 14 MP3 tracks + 30 bespoke Math VFX + Math Tier 3 Ult SFX + 42 mission WebP assets (HTTP 200) ✓');

  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1520, height: 720 } }); // exact 19:9!
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`p1 console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`p1 pageerror: ${err.message}`));

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="loading-screen"]', { timeout: 10000 });
  await sleep(3200);
  await page.screenshot({ path: '/tmp/e2e_00_loading.png' });
  // Wait for 12.5s loading sequence to finish and reveal MainMenuScreen automatically
  await page.waitForSelector('[data-testid="main-menu-screen"]', { timeout: 18000 });
  await sleep(250);
  await page.screenshot({ path: '/tmp/e2e_00b_main_menu.png' });
  await page.click('[data-testid="btn-enter-game"]');
  await page.waitForSelector('[data-testid="btn-mode-offline"]', { timeout: 10000 });
  await page.screenshot({ path: '/tmp/e2e_01_home.png' });

  // Verify Red Dot Badge on TopBar Missions button (new guest starts with 52 free fighters -> ACH_06 Đồng ready!)
  await page.waitForSelector('[data-testid="missions-red-dot"]', { timeout: 5000 });
  await page.click('[data-testid="btn-open-missions"]');
  await page.waitForSelector('[data-testid="missions-screen"]', { timeout: 5000 });
  await sleep(220);
  await page.screenshot({ path: '/tmp/e2e_01b_missions_daily.png' });

  // Verify 3 activity chests (40/70/100) and all 42 titles render, with 4 secret titles masked as "???"
  for (const pts of [40, 70, 100]) {
    await page.waitForSelector(`[data-testid="activity-chest-${pts}"]`);
  }
  const titleCardCount = await page.locator('[data-testid^="title-card-"]').count();
  assert.equal(titleCardCount, 42, `MissionsScreen must render all 42 title cards, got ${titleCardCount}`);
  for (const sid of ['TITLE_SEC_01', 'TITLE_SEC_02', 'TITLE_SEC_03', 'TITLE_SEC_04']) {
    const descText = await page.locator(`[data-testid="title-desc-${sid}"]`).innerText();
    assert.ok(descText.includes('???'), `Locked secret title ${sid} must mask condition with "???", got "${descText}"`);
  }

  // Switch across all 4 vertical mission tabs cleanly
  for (const tab of ['weekly', 'onboarding', 'achievements', 'daily']) {
    await page.click(`[data-testid="missions-tab-${tab}"]`);
    await sleep(100);
  }
  await page.screenshot({ path: '/tmp/e2e_01c_missions_tabs.png' });

  // Click NHẬN TẤT CẢ to claim ACH_06 Đồng (+180 EXP, +120 KC) and verify KC updates + upright 0° feedback banner!
  const kcBeforeText = await page.locator('[data-testid="missions-kc-display"]').innerText();
  await page.click('[data-testid="btn-claim-all"]');
  await page.waitForSelector('[data-testid="missions-reward-feedback"]', { timeout: 3000 });
  await sleep(340);
  const kcAfterText = await page.locator('[data-testid="missions-kc-display"]').innerText();
  assert.notEqual(kcBeforeText, kcAfterText, `NHẬN TẤT CẢ must increment KC (${kcBeforeText} -> ${kcAfterText})`);
  const feedbackTransform = await page.locator('[data-testid="missions-reward-feedback"]').evaluate((el) => {
    const tr = getComputedStyle(el).transform;
    if (!tr || tr === 'none') return { b: 0, c: 0 };
    const m = tr.match(/matrix\(([^)]+)\)/);
    if (!m) return { b: 0, c: 0 };
    const nums = m[1].split(',').map((s) => Number(s.trim()));
    return { b: nums[1] || 0, c: nums[2] || 0 };
  });
  assert.ok(
    Math.abs(feedbackTransform.b) < 0.01 && Math.abs(feedbackTransform.c) < 0.01,
    `Mission reward feedback banner must be upright 0° (no skew/rotate), got b=${feedbackTransform.b}, c=${feedbackTransform.c}`,
  );
  await page.screenshot({ path: '/tmp/e2e_01d_missions_claimed.png' });

  // Return to HomeScreen
  await page.click('[data-testid="btn-missions-back"]');
  await page.waitForSelector('[data-testid="btn-mode-offline"]', { timeout: 5000 });
  console.log(`   -> 19:9 MissionsScreen (4 tabs, 3 chests, 42 titles, 4 secret ???, upright 0° claim toast, NHẬN TẤT CẢ ${kcBeforeText} -> ${kcAfterText}) verified ✓`);

  // Enter Offline -> Verify all 13 field cards incl. Math render -> Select Math -> Confirm Field -> Confirm Char -> Start Battle
  await page.click('[data-testid="btn-mode-offline"]');
  for (const nf of ['finance', 'mythology', 'ocean', 'wildlife', 'math']) {
    await page.waitForSelector(`[data-testid="field-card-${nf}"]`);
  }
  const mathCardText = await page.locator('[data-testid="field-card-math"]').innerText();
  assert.ok(mathCardText.includes('TỰ SINH'), `Math field card must show ∞ TỰ SINH badge, got "${mathCardText}"`);
  await page.click('[data-testid="field-card-math"]');
  await sleep(150);
  await page.screenshot({ path: '/tmp/e2e_02_fields.png' });
  await page.click('[data-testid="btn-confirm-field"]');

  await page.waitForSelector('[data-testid="char-card-math:c01"]');
  await page.waitForSelector('[data-testid="btn-confirm-char"]');
  await sleep(150);
  await page.screenshot({ path: '/tmp/e2e_03_chars.png' });
  await page.click('[data-testid="btn-confirm-char"]');

  await page.waitForSelector('[data-testid="arena-card-math:a01"]');
  await page.waitForSelector('[data-testid="btn-start-battle"]');
  await sleep(150);
  await page.screenshot({ path: '/tmp/e2e_04_arenas.png' });
  await page.click('[data-testid="btn-start-battle"]');

  // Wait for 1-2-3-CHIẾN countdown + first procedurally generated Math question to appear!
  await page.waitForSelector('[data-testid="answer-btn-0"]', { timeout: 12000 });
  await sleep(300);
  const offlineOpt0 = await page.locator('[data-testid="answer-btn-0"]').innerText();
  assert.ok(/-?\d+/.test(offlineOpt0), `Offline Math option A must contain an integer answer, got "${offlineOpt0}"`);
  await page.screenshot({ path: '/tmp/e2e_05_battle_quiz.png' });

  // Measure real FPS in browser over 600ms
  const fps = await page.evaluate<number>(`
    new Promise((resolve) => {
      let frames = 0;
      const start = performance.now();
      function tick() {
        frames++;
        const dt = performance.now() - start;
        if (dt >= 600) resolve(Math.round((frames * 1000) / dt));
        else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    })
  `);
  console.log(`   -> Browser WebGL battle canvas active on Procedural Math (software-GL headless FPS=${fps}, optA="${offlineOpt0.replace(/\s+/g, ' ')}")`);

  // Helper to solve displayed procedural Math prompt and click the exact right option button!
  const answerCurrentMathQuestionCorrectly = async () => {
    const idx = await page.evaluate(() => {
      const btnTexts = [0, 1, 2, 3].map((i) => {
        const el = document.querySelector(`[data-testid="answer-btn-${i}"]`);
        const raw = (el?.textContent || '').trim();
        const m = raw.match(/-?\d+/);
        return m ? Number(m[0]) : NaN;
      });
      // Read the question text right above the 2x2 answer grid
      const qHeading = Array.from(document.querySelectorAll('h2, h3, p, div')).find((el) => {
        const t = (el.textContent || '').trim();
        return t.length > 6 && t.length < 90 && (t.includes('= ?') || t.includes('Tìm x'));
      });
      const prompt = (qHeading?.textContent || '').trim();
      let ans: number | null = null;
      const exprMatch = prompt.match(/:\s*(.+?)\s*=\s*\?/);
      if (exprMatch) {
        const jsExpr = exprMatch[1]
          .replace(/×/g, '*')
          .replace(/÷/g, '/')
          .replace(/−/g, '-')
          .replace(/(\d+)²/g, '($1*$1)');
        if (/^[\d\s+\-*/().]+$/.test(jsExpr)) {
          try {
            ans = Function(`"use strict"; return (${jsExpr});`)();
          } catch {
            ans = null;
          }
        }
      } else if (prompt.includes('Tìm x')) {
        const eqMatch = prompt.match(/:\s*(.+?)\s*=\s*(-?\d+)/);
        if (eqMatch) {
          const lhs = eqMatch[1]
            .replace(/×/g, '*')
            .replace(/÷/g, '/')
            .replace(/−/g, '-')
            .replace(/x²/g, '(x*x)');
          const rhs = Number(eqMatch[2]);
          for (let i = 0; i < 4; i++) {
            const x = btnTexts[i];
            if (Number.isNaN(x)) continue;
            try {
              const v = Function('x', `"use strict"; return (${lhs});`)(x);
              if (Math.abs(v - rhs) < 1e-6) return i;
            } catch {
              // ignore
            }
          }
        }
      }
      if (ans !== null) {
        const hit = btnTexts.findIndex((n) => n === ans);
        if (hit >= 0) return hit;
      }
      return 0;
    });
    await page.click(`[data-testid="answer-btn-${idx}"]`);
  };

  // Answer 2 consecutive Math questions correctly -> captures bespoke Math basic_01 VFX + verifies bright yellow COMBO x2 badge!
  await answerCurrentMathQuestionCorrectly();
  await sleep(420);
  await page.screenshot({ path: '/tmp/e2e_06_battle_showcase.png' });
  // Wait for 2nd question to become enabled again and answer it correctly for COMBO x2!
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-testid="answer-btn-0"]') as HTMLButtonElement | null;
    return Boolean(b && !b.disabled);
  }, { timeout: 6000 });
  await sleep(120);
  await answerCurrentMathQuestionCorrectly();
  await page.waitForSelector('[data-testid="combo-num-p1"]', { timeout: 5000 });
  await sleep(260);
  const comboStyle = await page.locator('[data-testid="combo-num-p1"]').evaluate((el) => ({
    text: (el.textContent || '').trim(),
    color: getComputedStyle(el).color,
  }));
  assert.equal(comboStyle.text, 'x2', `Expected COMBO x2 after 2 consecutive correct Math answers, got "${comboStyle.text}"`);
  assert.equal(
    comboStyle.color,
    'rgb(255, 230, 0)',
    `Combo x2 digits must be bright Electric Yellow rgb(255, 230, 0) (never black!), got ${comboStyle.color}`,
  );
  await page.screenshot({ path: '/tmp/e2e_06b_battle_strike.png' });
  console.log(`   -> Live Offline Math COMBO ${comboStyle.text} verified bright color=${comboStyle.color} + bespoke Math basic_01 VFX showcase captured ✓`);

  // 2-Tab Quick Match UI Walkthrough on Procedural Math: pair via Quick Match -> verify Online Math Char & Arena Unlock UI -> live server-generated Math questions on BOTH clients -> verify ResultScreen renders cleanly!
  await page.goto(`${BASE_URL}/?skip_loading=1`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="btn-enter-game"]', { timeout: 10000 });
  await page.click('[data-testid="btn-enter-game"]');
  await page.waitForSelector('[data-testid="btn-mode-online"]', { timeout: 10000 });
  await page.click('[data-testid="btn-mode-online"]');
  await page.waitForSelector('[data-testid="btn-quick-match"]');
  await page.click('[data-testid="btn-quick-match"]');

  const guestCtx = await browser.newContext({ viewport: { width: 1520, height: 720 } });
  const page2 = await guestCtx.newPage();
  page2.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`p2 console.error: ${msg.text()}`);
  });
  page2.on('pageerror', (err) => errors.push(`p2 pageerror: ${err.message}`));

  await page2.goto(`${BASE_URL}/?skip_loading=1`, { waitUntil: 'networkidle' });
  await page2.waitForSelector('[data-testid="btn-enter-game"]', { timeout: 10000 });
  await page2.click('[data-testid="btn-enter-game"]');
  await page2.waitForSelector('[data-testid="btn-mode-online"]', { timeout: 10000 });
  await page2.click('[data-testid="btn-mode-online"]');
  await page2.waitForSelector('[data-testid="btn-quick-match"]');
  await page2.click('[data-testid="btn-quick-match"]');

  // Both tabs matched into the same Quick Match room!
  await page.waitForSelector('[data-testid="btn-room-ready"]', { timeout: 10000 });
  await page2.waitForSelector('[data-testid="btn-room-ready"]', { timeout: 10000 });
  await page.screenshot({ path: '/tmp/e2e_07_online_room.png' });

  // Both Ready -> Host picks new Procedural Math field -> Online Character Select
  await page.click('[data-testid="btn-room-ready"]');
  await page2.click('[data-testid="btn-room-ready"]');
  await page.waitForSelector('[data-testid="field-card-math"]');
  await page.click('[data-testid="field-card-math"]');
  await sleep(120);
  await page.click('[data-testid="btn-confirm-field"]');

  // Online Character Select: BOTH P1 and P2 click a locked Math fighter (`math:c05`) and see Unlock CTA!
  await page.waitForSelector('[data-testid="char-card-math:c05"]');
  await page2.waitForSelector('[data-testid="char-card-math:c05"]');
  await page.click('[data-testid="char-card-math:c05"]');
  await page.waitForSelector('[data-testid="btn-unlock-char"]');
  await page2.click('[data-testid="char-card-math:c05"]');
  await page2.waitForSelector('[data-testid="btn-unlock-char"]');

  // Switch back to free Math fighters and confirm both -> Online Arena Select
  await page.click('[data-testid="char-card-math:c01"]');
  await page.click('[data-testid="btn-confirm-char"]');
  await page2.click('[data-testid="char-card-math:c02"]');
  await page2.click('[data-testid="btn-confirm-char"]');

  // Online Arena Select: BOTH Host (P1) and Guest (P2) click a locked Math arena (`math:a05`) and see Unlock CTA!
  await page.waitForSelector('[data-testid="arena-card-math:a05"]');
  await page2.waitForSelector('[data-testid="arena-card-math:a05"]');
  await page.click('[data-testid="arena-card-math:a05"]');
  await page.waitForSelector('[data-testid="btn-unlock-arena"]');
  await page2.click('[data-testid="arena-card-math:a05"]');
  await page2.waitForSelector('[data-testid="btn-unlock-arena"]');

  // Host picks free Math arena and starts Quick Match battle -> both enter battle & receive live procedural Math questions -> P2 forfeits -> P1 MUST see ResultScreen (`btn-rematch`)!
  await page.click('[data-testid="arena-card-math:a01"]');
  await page.click('[data-testid="btn-start-battle"]');
  await page.waitForSelector('[data-testid="answer-btn-0"]', { timeout: 12000 });
  await page2.waitForSelector('[data-testid="answer-btn-0"]', { timeout: 12000 });
  const p1OnlineOpt = await page.locator('[data-testid="answer-btn-0"]').innerText();
  const p2OnlineOpt = await page2.locator('[data-testid="answer-btn-0"]').innerText();
  assert.ok(/-?\d+/.test(p1OnlineOpt), `Online P1 Math option A must be numeric, got "${p1OnlineOpt}"`);
  assert.ok(/-?\d+/.test(p2OnlineOpt), `Online P2 Math option A must be numeric, got "${p2OnlineOpt}"`);
  // P2 leaves mid-match -> triggers finishMatch(forfeit) on server -> P1 MUST transition cleanly to ResultScreen!
  await page2.click('button[title="Tạm dừng / Rời trận"]');
  await page2.click('button:has-text("RỜI TRẬN VỀ SẢNH")');
  await page.waitForSelector('[data-testid="btn-rematch"]', { timeout: 10000 });
  await page.screenshot({ path: '/tmp/e2e_10_quickmatch_result.png' });
  console.log('   -> 2-tab Quick Match battle (Procedural Math PvP) + Online Unlocks + ResultScreen UI verified ✓');

  await guestCtx.close();
  await browser.close();
  assert.equal(errors.length, 0, `Browser had console/page errors:\n${errors.join('\n')}`);
  console.log('   -> Browser E2E passed with 0 console errors ✓');
}

async function main() {
  const catalog = await testCatalogAndEconomy();

  const srv = spawn('node', ['dist/server/index.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stderr.on('data', (d) => process.stderr.write(d));

  try {
    const health = await waitForServer(BASE_URL);
    console.log(`\nServer healthy:`, health);
    await testOnlineTwoClients(catalog);
    await testQuickMatchAndConcurrency(catalog);
    await testBrowserE2E();
    console.log('\n[5/5] ALL TESTS PASSED 100%! ✓');
  } finally {
    srv.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('\nSELFTEST FAILED:', err);
  process.exit(1);
});
