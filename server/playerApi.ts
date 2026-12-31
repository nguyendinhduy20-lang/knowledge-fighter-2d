import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import {
  applyMatchResult,
  claimAllRewards,
  claimReward,
  createDefaultProfile,
  equipTitle,
  normalizeProfile,
  refreshProfilePeriods,
  unlockItem,
  type ClaimTarget,
  type MatchSummary,
  type UserProfile,
} from '../shared/economy';
import { isFieldId } from '../shared/fields';
import { sanitizeDisplayName, type UgcReportReason } from '../shared/moderation';
import { getCurrentSeasonInfo, RANKING_RULES, type RankMatchPerformance } from '../shared/ranking';
import type { ServerDataStore } from './dataStore';
import { RankingService } from './rankingService';

export interface StoredUgcReportInput {
  reporterUid: string;
  reporterName: string;
  targetUid: string;
  targetName: string;
  reason: UgcReportReason;
  roomCode?: string;
  messageId?: string;
  messageText?: string;
  details?: string;
  source: 'socket' | 'http';
}

export type PersistUgcReportFn = (input: StoredUgcReportInput) => Promise<{ ok: true; reportId: string } | { ok: false; error: string }>;

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig | null {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8')) as FirebaseAppletConfig;
    }
  }
  return null;
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.filter((item) => item !== undefined).map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return value;
}

function toFirestorePlayerDoc(p: UserProfile) {
  return stripUndefinedDeep({
    uid: p.uid,
    displayName: sanitizeDisplayName(p.displayName, 'Võ Sĩ Tri Thức'),
    avatar: p.avatar.slice(0, 512),
    level: Math.max(1, Math.min(50, Math.round(p.level))),
    exp: Math.max(0, Math.round(p.exp)),
    knowCoins: Math.max(0, Math.round(p.knowCoins)),
    equippedTitleId: p.equippedTitleId || null,
    stats: p.stats,
    unlockedChars: Array.from(new Set(p.unlockedChars)).slice(0, 300),
    unlockedArenas: Array.from(new Set(p.unlockedArenas)).slice(0, 300),
    missions: p.missions || {},
    progression: p.progression,
    ranking: p.ranking,
    createdAt: p.createdAt,
    updatedAt: Date.now(),
  });
}

function sanitizeRankPerf(raw: unknown): RankMatchPerformance | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rp = raw as Record<string, unknown>;
  const matchId = typeof rp.matchId === 'string' ? rp.matchId.trim().slice(0, 80) : '';
  if (!matchId) return undefined;
  const totalAnswered = Math.max(0, Math.min(150, Math.round(Number(rp.totalAnswered) || 0)));
  const easyCorrect = Math.max(0, Math.min(totalAnswered, Math.round(Number(rp.easyCorrect) || 0)));
  const mediumCorrect = Math.max(0, Math.min(totalAnswered, Math.round(Number(rp.mediumCorrect) || 0)));
  const hardCorrect = Math.max(0, Math.min(totalAnswered, Math.round(Number(rp.hardCorrect) || 0)));
  const totalCorrect = Math.max(
    0,
    Math.min(totalAnswered, Math.round(Number(rp.totalCorrect) || easyCorrect + mediumCorrect + hardCorrect)),
  );
  const avgSpeedRatio =
    typeof rp.avgSpeedRatio === 'number' && Number.isFinite(rp.avgSpeedRatio)
      ? Math.max(0, Math.min(1, rp.avgSpeedRatio))
      : 0;
  const opponentHiddenElo = Math.max(
    RANKING_RULES.MIN_HIDDEN_ELO,
    Math.min(RANKING_RULES.MAX_HIDDEN_ELO, Math.round(Number(rp.opponentHiddenElo) || RANKING_RULES.INITIAL_HIDDEN_ELO)),
  );
  const totalMatchTurns = Math.max(0, Math.min(300, Math.round(Number(rp.totalMatchTurns) || 0)));
  return {
    matchId,
    easyCorrect,
    mediumCorrect,
    hardCorrect,
    totalAnswered,
    totalCorrect,
    avgSpeedRatio,
    opponentHiddenElo,
    totalMatchTurns,
    selfForfeit: Boolean(rp.selfForfeit),
    won: Boolean(rp.won),
    ...(rp.draw ? { draw: true } : {}),
  };
}

function sanitizeMatchSummary(raw: unknown): MatchSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isFieldId(r.field)) return null;
  if (r.mode !== 'offline' && r.mode !== 'online') return null;
  if (typeof r.won !== 'boolean') return null;

  const answered = Math.max(0, Math.min(150, Math.round(Number(r.answered) || 0)));
  const correct = Math.max(0, Math.min(answered, Math.round(Number(r.correct) || 0)));
  const maxCombo = Math.max(0, Math.min(correct, Math.round(Number(r.maxCombo) || 0)));
  const perfectHits = Math.max(0, Math.min(correct, Math.round(Number(r.perfectHits) || 0)));
  const ultimatesUsed = Math.max(0, Math.min(25, Math.round(Number(r.ultimatesUsed) || 0)));
  const roundsWon = Math.max(0, Math.min(3, Math.round(Number(r.roundsWon) || 0)));
  const roundsLost = Math.max(0, Math.min(3, Math.round(Number(r.roundsLost) || 0)));
  const durationSec = Math.max(1, Math.min(3600, Math.round(Number(r.durationSec) || 1)));

  const charId = String(r.charId || '').slice(0, 48);
  const opponentCharId = String(r.opponentCharId || '').slice(0, 48);
  const arenaId = String(r.arenaId || '').slice(0, 48);
  const opponentName = String(r.opponentName || 'Đối thủ').trim().slice(0, 48) || 'Đối thủ';
  if (!charId || !opponentCharId || !arenaId) return null;

  const endReason = r.endReason === 'ko' || r.endReason === 'timeout' || r.endReason === 'forfeit' ? r.endReason : undefined;
  const selfForfeit = typeof r.selfForfeit === 'boolean' ? r.selfForfeit : undefined;
  const totalMatchTurns =
    typeof r.totalMatchTurns === 'number' ? Math.max(0, Math.min(300, Math.round(r.totalMatchTurns))) : undefined;
  const isPrivateRoom = typeof r.isPrivateRoom === 'boolean' ? r.isPrivateRoom : undefined;
  const isRankedMatch = typeof r.isRankedMatch === 'boolean' ? r.isRankedMatch : undefined;
  const rankPerf = sanitizeRankPerf(r.rankPerf);
  const rankProof = typeof r.rankProof === 'string' ? r.rankProof.trim().slice(0, 128) : undefined;
  const opponentUid = typeof r.opponentUid === 'string' ? r.opponentUid.slice(0, 64) : undefined;
  const criticalHits =
    typeof r.criticalHits === 'number' ? Math.max(0, Math.min(correct, Math.round(r.criticalHits))) : undefined;
  const counterHits =
    typeof r.counterHits === 'number' ? Math.max(0, Math.min(150, Math.round(r.counterHits))) : undefined;
  const armorBreaks =
    typeof r.armorBreaks === 'number' ? Math.max(0, Math.min(150, Math.round(r.armorBreaks))) : undefined;
  const defenseOrHealTriggers =
    typeof r.defenseOrHealTriggers === 'number'
      ? Math.max(0, Math.min(40, Math.round(r.defenseOrHealTriggers)))
      : undefined;
  const comboX3Triggers =
    typeof r.comboX3Triggers === 'number'
      ? Math.max(0, Math.min(Math.floor(correct / 3), Math.round(r.comboX3Triggers)))
      : undefined;
  const minHpPct =
    typeof r.minHpPct === 'number' && Number.isFinite(r.minHpPct)
      ? Math.max(0, Math.min(1, r.minHpPct))
      : undefined;
  const finalHpPct =
    typeof r.finalHpPct === 'number' && Number.isFinite(r.finalHpPct)
      ? Math.max(0, Math.min(1, r.finalHpPct))
      : undefined;
  const koUnder1Sec = typeof r.koUnder1Sec === 'boolean' ? r.koUnder1Sec : undefined;
  const maxWrongStreak =
    typeof r.maxWrongStreak === 'number' ? Math.max(0, Math.min(answered, Math.round(r.maxWrongStreak))) : undefined;

  return {
    field: r.field,
    mode: r.mode,
    won: r.won,
    answered,
    correct,
    maxCombo,
    perfectHits,
    ultimatesUsed,
    roundsWon,
    roundsLost,
    charId,
    opponentCharId,
    arenaId,
    opponentName,
    durationSec,
    ...(endReason ? { endReason } : {}),
    ...(selfForfeit !== undefined ? { selfForfeit } : {}),
    ...(totalMatchTurns !== undefined ? { totalMatchTurns } : {}),
    ...(isPrivateRoom !== undefined ? { isPrivateRoom } : {}),
    ...(isRankedMatch !== undefined ? { isRankedMatch } : {}),
    ...(rankPerf ? { rankPerf } : {}),
    ...(rankProof ? { rankProof } : {}),
    ...(opponentUid ? { opponentUid } : {}),
    ...(criticalHits !== undefined ? { criticalHits } : {}),
    ...(counterHits !== undefined ? { counterHits } : {}),
    ...(armorBreaks !== undefined ? { armorBreaks } : {}),
    ...(defenseOrHealTriggers !== undefined ? { defenseOrHealTriggers } : {}),
    ...(comboX3Triggers !== undefined ? { comboX3Triggers } : {}),
    ...(minHpPct !== undefined ? { minHpPct } : {}),
    ...(finalHpPct !== undefined ? { finalHpPct } : {}),
    ...(koUnder1Sec !== undefined ? { koUnder1Sec } : {}),
    ...(maxWrongStreak !== undefined ? { maxWrongStreak } : {}),
  };
}

function sanitizeClaimTarget(raw: unknown): ClaimTarget | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const kind = r.kind;
  const id = typeof r.id === 'string' ? r.id.trim().slice(0, 64) : '';
  if (!id) return null;
  if (
    kind === 'daily' ||
    kind === 'chest' ||
    kind === 'weekly' ||
    kind === 'onboarding' ||
    kind === 'achievement' ||
    kind === 'title'
  ) {
    return { kind, id };
  }
  return null;
}

export function registerPlayerApi(app: Express, store: ServerDataStore) {
  const cfg = loadFirebaseConfig();
  let adminDb: Firestore | null = null;
  let adminAuth: ReturnType<typeof getAuth> | null = null;

  if (cfg?.projectId) {
    try {
      const adminApp = getApps().length > 0 ? getApps()[0] : initializeApp({ projectId: cfg.projectId });
      adminAuth = getAuth(adminApp);
      adminDb = cfg.firestoreDatabaseId
        ? getFirestore(adminApp, cfg.firestoreDatabaseId)
        : getFirestore(adminApp);
      try {
        adminDb.settings({ ignoreUndefinedProperties: true });
      } catch {
        // ignore if Firestore settings were already initialized in this process
      }
    } catch (err) {
      console.warn('Firebase Admin initialization note:', err);
    }
  }

  const rankingService = new RankingService(adminDb, cfg?.projectId);

  const verifyCaller = async (req: Request, res: Response): Promise<DecodedIdToken | null> => {
    if (!adminAuth || !adminDb) {
      res.status(503).json({ error: 'Dịch vụ lưu đám mây chưa sẵn sàng.' });
      return null;
    }
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Thiếu token xác thực Google.' });
      return null;
    }
    const token = header.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Token xác thực không hợp lệ.' });
      return null;
    }
    try {
      return await adminAuth.verifyIdToken(token);
    } catch {
      res.status(401).json({ error: 'Phiên đăng nhập Google đã hết hạn hoặc không hợp lệ.' });
      return null;
    }
  };

  const loadOrCreateProfileFromSnap = (
    snap: DocumentSnapshot,
    decoded: DecodedIdToken,
  ): UserProfile => {
    const uid = decoded.uid;
    return snap.exists
      ? normalizeProfile(
          { ...(snap.data() as Partial<UserProfile>), uid, email: decoded.email || '', isGuest: false },
          store.catalog,
        )
      : createDefaultProfile(
          uid,
          String(decoded.name || 'Võ Sĩ Tri Thức').slice(0, 32),
          decoded.email || '',
          String(decoded.picture || store.catalog.characters[0]?.avatar || ''),
          store.catalog,
          false,
        );
  };

  /** Initialize / load player profile on Gmail sign-in, refreshing 00:00 VN periods and login day. */
  app.post('/api/player/bootstrap', async (req, res) => {
    const decoded = await verifyCaller(req, res);
    if (!decoded || !adminDb) return;

    const uid = decoded.uid;
    const playerRef = adminDb.collection('players').doc(uid);
    const rawGuestMatches = Array.isArray(req.body?.guestMatches) ? req.body.guestMatches.slice(0, 3) : [];

    try {
      const result = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(playerRef);
        let current: UserProfile;
        let newlyUnlockedTitleIds: string[] = [];

        if (snap.exists) {
          const loaded = normalizeProfile(
            { ...(snap.data() as Partial<UserProfile>), uid, email: decoded.email || '', isGuest: false },
            store.catalog,
          );
          const refreshed = refreshProfilePeriods(loaded, store.catalog);
          current = refreshed.profile;
          newlyUnlockedTitleIds = refreshed.newlyUnlockedTitleIds;
          tx.set(playerRef, toFirestorePlayerDoc(current));
        } else {
          current = createDefaultProfile(
            uid,
            String(decoded.name || 'Võ Sĩ Tri Thức').slice(0, 32),
            decoded.email || '',
            String(decoded.picture || store.catalog.characters[0]?.avatar || ''),
            store.catalog,
            false,
          );
          for (const rawM of rawGuestMatches) {
            const clean = sanitizeMatchSummary(rawM);
            if (!clean) continue;
            // Imported guest offline matches can never award Ranked progression
            clean.isRankedMatch = false;
            delete clean.rankPerf;
            delete clean.rankProof;
            const applied = applyMatchResult(current, clean, store.catalog);
            current = applied.profile;
            newlyUnlockedTitleIds.push(...applied.rewards.newlyUnlockedTitleIds);
            const mRef = adminDb!.collection('matches').doc();
            tx.set(
              mRef,
              stripUndefinedDeep({
                ...clean,
                ownerId: uid,
                expGained: applied.rewards.expGained,
                kcGained: applied.rewards.kcGained,
                createdAt: Date.now(),
              }),
            );
          }
          tx.set(playerRef, toFirestorePlayerDoc(current));
        }
        return { profile: current, newlyUnlockedTitleIds: Array.from(new Set(newlyUnlockedTitleIds)) };
      });
      rankingService.recordRankedPlayerSnapshot(result.profile);
      res.json({ ok: true, profile: result.profile, newlyUnlockedTitleIds: result.newlyUnlockedTitleIds });
    } catch (err) {
      console.error('bootstrap error:', err);
      res.status(500).json({ error: 'Không thể khởi tạo hồ sơ đám mây.' });
    }
  });

  /** Server-authoritative match reward calculation, mission/title progress credit, and immutable match log write. */
  app.post('/api/player/match-result', async (req, res) => {
    const decoded = await verifyCaller(req, res);
    if (!decoded || !adminDb) return;

    const summary = sanitizeMatchSummary(req.body?.summary);
    if (!summary) {
      res.status(400).json({ error: 'Dữ liệu kết quả trận đấu không hợp lệ.' });
      return;
    }

    const uid = decoded.uid;

    // Strictly verify server-signed HMAC proof before crediting Ranked Quick Match progress
    if (summary.isRankedMatch) {
      const validRankProof =
        summary.mode === 'online' &&
        !summary.isPrivateRoom &&
        Boolean(summary.rankPerf) &&
        rankingService.verifyRankProof(uid, summary.rankPerf, summary.rankProof);
      if (!validRankProof) {
        summary.isRankedMatch = false;
        delete summary.rankPerf;
        delete summary.rankProof;
      }
    }

    const playerRef = adminDb.collection('players').doc(uid);

    try {
      const out = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(playerRef);
        const base = loadOrCreateProfileFromSnap(snap, decoded);

        const applied = applyMatchResult(base, summary, store.catalog);
        tx.set(playerRef, toFirestorePlayerDoc(applied.profile));

        const matchRef = adminDb!.collection('matches').doc();
        tx.set(
          matchRef,
          stripUndefinedDeep({
            ...summary,
            ownerId: uid,
            expGained: applied.rewards.expGained,
            kcGained: applied.rewards.kcGained,
            createdAt: Date.now(),
          }),
        );

        return applied;
      });

      rankingService.recordRankedPlayerSnapshot(out.profile);
      res.json({ ok: true, profile: out.profile, rewards: out.rewards });
    } catch (err) {
      console.error('match-result error:', err);
      res.status(500).json({ error: 'Không thể lưu kết quả trận đấu.' });
    }
  });

  /** Server-authoritative single mission / activity chest / achievement / title reward claim. */
  app.post('/api/player/claim', async (req, res) => {
    const decoded = await verifyCaller(req, res);
    if (!decoded || !adminDb) return;

    const target = sanitizeClaimTarget(req.body?.target);
    if (!target) {
      res.status(400).json({ ok: false, error: 'Yêu cầu nhận thưởng không hợp lệ.' });
      return;
    }

    const uid = decoded.uid;
    const playerRef = adminDb.collection('players').doc(uid);

    try {
      const result = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(playerRef);
        const current = loadOrCreateProfileFromSnap(snap, decoded);
        const claimed = claimReward(current, target, store.catalog);
        if (!claimed.ok) return claimed;
        tx.set(playerRef, toFirestorePlayerDoc(claimed.profile));
        return claimed;
      });

      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('claim error:', err);
      res.status(500).json({ ok: false, error: 'Không thể nhận phần thưởng.' });
    }
  });

  /** Server-authoritative 1-tap NHẬN TẤT CẢ across all 4 mission groups, activity chests, and unlocked titles. */
  app.post('/api/player/claim-all', async (req, res) => {
    const decoded = await verifyCaller(req, res);
    if (!decoded || !adminDb) return;

    const uid = decoded.uid;
    const playerRef = adminDb.collection('players').doc(uid);

    try {
      const result = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(playerRef);
        const current = loadOrCreateProfileFromSnap(snap, decoded);
        const claimed = claimAllRewards(current, store.catalog);
        if (!claimed.ok) return claimed;
        tx.set(playerRef, toFirestorePlayerDoc(claimed.profile));
        return claimed;
      });

      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('claim-all error:', err);
      res.status(500).json({ ok: false, error: 'Không thể nhận tất cả phần thưởng.' });
    }
  });

  /** Server-authoritative title equip (max 1 unlocked title at a time). */
  app.post('/api/player/equip-title', async (req, res) => {
    const decoded = await verifyCaller(req, res);
    if (!decoded || !adminDb) return;

    const rawId = req.body?.titleId;
    const titleId = rawId === null || rawId === '' ? null : typeof rawId === 'string' ? rawId.trim().slice(0, 64) : undefined;
    if (titleId === undefined) {
      res.status(400).json({ ok: false, error: 'Mã danh hiệu không hợp lệ.' });
      return;
    }

    const uid = decoded.uid;
    const playerRef = adminDb.collection('players').doc(uid);

    try {
      const result = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(playerRef);
        const current = loadOrCreateProfileFromSnap(snap, decoded);
        const equipped = equipTitle(current, titleId);
        if (!equipped.ok) return equipped;
        tx.set(playerRef, toFirestorePlayerDoc(equipped.profile));
        return equipped;
      });

      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json({ ok: true, profile: result.profile });
    } catch (err) {
      console.error('equip-title error:', err);
      res.status(500).json({ ok: false, error: 'Không thể trang bị danh hiệu.' });
    }
  });

  /** Server-authoritative Know Coin unlock transaction for characters (350 KC) and arenas (250 KC). */
  app.post('/api/player/unlock', async (req, res) => {
    const decoded = await verifyCaller(req, res);
    if (!decoded || !adminDb) return;

    const kind = req.body?.kind;
    const itemId = String(req.body?.itemId || '');
    if ((kind !== 'char' && kind !== 'arena') || !itemId || itemId.length > 48) {
      res.status(400).json({ ok: false, error: 'Yêu cầu mở khóa không hợp lệ.' });
      return;
    }

    const uid = decoded.uid;
    const playerRef = adminDb.collection('players').doc(uid);

    try {
      const result = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(playerRef);
        const current = loadOrCreateProfileFromSnap(snap, decoded);
        const unlocked = unlockItem(current, kind, itemId, store.catalog);
        if (!unlocked.ok) return unlocked;
        tx.set(playerRef, toFirestorePlayerDoc(unlocked.profile));
        return unlocked;
      });

      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json({
        ok: true,
        profile: result.profile,
        price: result.price,
        newlyUnlockedTitleIds: result.newlyUnlockedTitleIds,
      });
    } catch (err) {
      console.error('unlock error:', err);
      res.status(500).json({ ok: false, error: 'Không thể xử lý mở khóa vật phẩm.' });
    }
  });

  /** Permanently deletes a player's Firestore profile, match history, and Firebase Auth account after explicit DELETE confirmation. */
  app.post('/api/player/delete-account', async (req, res) => {
    const decoded = await verifyCaller(req, res);
    if (!decoded || !adminDb || !adminAuth) return;

    const confirmation = typeof req.body?.confirmation === 'string' ? req.body.confirmation.trim() : '';
    if (confirmation !== 'DELETE') {
      res.status(400).json({ ok: false, error: 'Vui lòng nhập chính xác DELETE để xác nhận xóa tài khoản.' });
      return;
    }

    const uid = decoded.uid;
    try {
      // 1) Delete player document in Firestore
      await adminDb.collection('players').doc(uid).delete();

      // 2) Delete all match history records owned by this user in safe batches
      while (true) {
        const snap = await adminDb.collection('matches').where('ownerId', '==', uid).limit(400).get();
        if (snap.empty) break;
        const batch = adminDb.batch();
        for (const docSnap of snap.docs) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
        if (snap.size < 400) break;
      }

      // 3) Delete Firebase Auth user (idempotent if already deleted)
      try {
        await adminAuth.deleteUser(uid);
      } catch (authErr: unknown) {
        const code = (authErr as { code?: string })?.code || '';
        if (code !== 'auth/user-not-found') {
          throw authErr;
        }
      }

      rankingService.removePlayer(uid);
      res.json({ ok: true, deletedUid: uid });
    } catch (err) {
      console.error('delete-account error:', err);
      res.status(500).json({ ok: false, error: 'Không thể xóa tài khoản lúc này. Vui lòng thử lại.' });
    }
  });

  // Short-lived, single-use OAuth credential handoff for native Android APK (Chrome browser -> deep link -> WebView)
  interface MobileHandoffEntry {
    idToken: string;
    accessToken: string;
    customToken: string;
    state: string;
    expiresAt: number;
  }
  const mobileHandoffs = new Map<string, MobileHandoffEntry>();

  const pruneMobileHandoffs = () => {
    const now = Date.now();
    for (const [k, v] of mobileHandoffs) {
      if (v.expiresAt <= now) mobileHandoffs.delete(k);
    }
    while (mobileHandoffs.size > 500) {
      const oldest = mobileHandoffs.keys().next().value;
      if (!oldest) break;
      mobileHandoffs.delete(oldest);
    }
  };

  app.post('/api/auth/mobile-handoff', async (req, res) => {
    const decoded = await verifyCaller(req, res);
    if (!decoded || !adminAuth) return;

    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.slice(0, 8192) : '';
    const accessToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken.slice(0, 8192) : '';
    const state = typeof req.body?.state === 'string' ? req.body.state.slice(0, 128) : '';

    let customToken = '';
    if (!idToken && !accessToken) {
      try {
        customToken = await adminAuth.createCustomToken(decoded.uid);
      } catch (err) {
        console.warn('createCustomToken fallback unavailable:', err);
      }
    }

    if (!idToken && !accessToken && !customToken) {
      res.status(400).json({ ok: false, error: 'Không nhận được phiên xác thực Google hợp lệ.' });
      return;
    }

    pruneMobileHandoffs();
    const code = crypto.randomBytes(24).toString('base64url');
    mobileHandoffs.set(code, {
      idToken,
      accessToken,
      customToken,
      state,
      expiresAt: Date.now() + 180_000,
    });
    res.json({ ok: true, code, expiresInSec: 180 });
  });

  app.post('/api/auth/mobile-redeem', (req, res) => {
    pruneMobileHandoffs();
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const state = typeof req.body?.state === 'string' ? req.body.state.trim() : '';
    if (!code || code.length > 128) {
      res.status(400).json({ ok: false, error: 'Mã đăng nhập không hợp lệ.' });
      return;
    }

    const entry = mobileHandoffs.get(code);
    mobileHandoffs.delete(code); // strictly single-use
    if (!entry || entry.expiresAt <= Date.now()) {
      res.status(401).json({ ok: false, error: 'Mã đăng nhập đã hết hạn hoặc đã sử dụng. Vui lòng thử lại.' });
      return;
    }
    if (entry.state && state && entry.state !== state) {
      res.status(401).json({ ok: false, error: 'Phiên xác thực không khớp. Vui lòng đăng nhập lại.' });
      return;
    }

    res.json({
      ok: true,
      idToken: entry.idToken || undefined,
      accessToken: entry.accessToken || undefined,
      customToken: entry.customToken || undefined,
    });
  });

  // -------------------------------------------------------------------------
  // UGC Abuse Reporting (Play Store UGC Policy Compliance)
  // Persists reports to Firestore `/ugc_reports` (server Admin SDK only) with
  // per-reporter rate-limiting and local fallback when running offline.
  // -------------------------------------------------------------------------
  const VALID_UGC_REASONS = new Set<UgcReportReason>(['profanity', 'hate_speech', 'spam_scam', 'inappropriate_name']);
  const reportRateLimit = new Map<string, number[]>();
  const localReportFallback: Array<Record<string, unknown>> = [];

  const checkReportRateLimit = (key: string): boolean => {
    const now = Date.now();
    const recent = (reportRateLimit.get(key) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 6) return false;
    recent.push(now);
    reportRateLimit.set(key, recent);
    if (reportRateLimit.size > 500) {
      const oldest = reportRateLimit.keys().next().value;
      if (oldest) reportRateLimit.delete(oldest);
    }
    return true;
  };

  const persistUgcReport: PersistUgcReportFn = async (input) => {
    if (!VALID_UGC_REASONS.has(input.reason)) {
      return { ok: false, error: 'Lý do báo cáo không hợp lệ.' };
    }
    const targetUid = String(input.targetUid || '').trim().slice(0, 64);
    const reporterUid = String(input.reporterUid || 'guest').trim().slice(0, 64);
    if (!targetUid) {
      return { ok: false, error: 'Thiếu thông tin người chơi bị báo cáo.' };
    }
    if (!checkReportRateLimit(reporterUid)) {
      return { ok: false, error: 'Bạn đã gửi quá nhiều báo cáo trong thời gian ngắn. Vui lòng thử lại sau 1 phút.' };
    }

    const docData = stripUndefinedDeep({
      reporterUid,
      reporterName: String(input.reporterName || 'Player').trim().slice(0, 40),
      targetUid,
      targetName: String(input.targetName || 'Player').trim().slice(0, 40),
      reason: input.reason,
      roomCode: input.roomCode ? String(input.roomCode).trim().slice(0, 12) : undefined,
      messageId: input.messageId ? String(input.messageId).trim().slice(0, 64) : undefined,
      messageText: input.messageText ? String(input.messageText).trim().slice(0, 260) : undefined,
      details: input.details ? String(input.details).trim().slice(0, 400) : undefined,
      source: input.source,
      status: 'open',
      createdAt: Date.now(),
    });

    const hasFirestoreAdc = Boolean(
      process.env.K_SERVICE || process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.FIRESTORE_EMULATOR_HOST,
    );
    if (adminDb && hasFirestoreAdc) {
      try {
        const ref = await adminDb.collection('ugc_reports').add(docData);
        return { ok: true, reportId: ref.id };
      } catch (err) {
        console.warn('ugc_reports Firestore write fell back to local log:', err instanceof Error ? err.message : err);
      }
    }

    const fallbackId = `rep-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    localReportFallback.push({ id: fallbackId, ...docData });
    if (localReportFallback.length > 200) localReportFallback.shift();
    return { ok: true, reportId: fallbackId };
  };

  app.post('/api/ugc/report', async (req, res) => {
    let reporterUid = typeof req.body?.reporterUid === 'string' ? req.body.reporterUid.trim().slice(0, 64) : '';
    let reporterName = typeof req.body?.reporterName === 'string' ? req.body.reporterName.trim().slice(0, 40) : 'Guest';

    // If a Firebase Bearer token is attached, trust its verified UID
    const header = req.headers.authorization || '';
    if (adminAuth && header.startsWith('Bearer ')) {
      const token = header.slice(7).trim();
      if (token) {
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          reporterUid = decoded.uid;
          if (decoded.name) reporterName = String(decoded.name).slice(0, 40);
        } catch {
          // fall back to guest/body reporterUid if token expired
        }
      }
    }

    if (!reporterUid) {
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'anon').split(',')[0].trim();
      reporterUid = `anon-${crypto.createHash('sha256').update(ip).digest('hex').slice(0, 12)}`;
    }

    const reason = req.body?.reason as UgcReportReason;
    const result = await persistUgcReport({
      reporterUid,
      reporterName,
      targetUid: String(req.body?.targetUid || ''),
      targetName: String(req.body?.targetName || ''),
      reason,
      roomCode: typeof req.body?.roomCode === 'string' ? req.body.roomCode : undefined,
      messageId: typeof req.body?.messageId === 'string' ? req.body.messageId : undefined,
      messageText: typeof req.body?.messageText === 'string' ? req.body.messageText : undefined,
      details: typeof req.body?.details === 'string' ? req.body.details : undefined,
      source: 'http',
    });

    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  // -------------------------------------------------------------------------
  // Ranked Season Info & Daily Top 100 Leaderboard (Refreshed Daily 00:00 VN)
  // -------------------------------------------------------------------------
  app.get('/api/ranking/season', (_req, res) => {
    res.json({ ok: true, season: getCurrentSeasonInfo() });
  });

  app.get('/api/ranking/leaderboard', async (req, res) => {
    try {
      let callerUid = typeof req.query?.uid === 'string' ? req.query.uid.trim().slice(0, 64) : '';
      const header = req.headers.authorization || '';
      if (adminAuth && header.startsWith('Bearer ')) {
        const token = header.slice(7).trim();
        if (token) {
          try {
            const decoded = await adminAuth.verifyIdToken(token);
            callerUid = decoded.uid;
          } catch {
            // Public leaderboard read still succeeds even if token is stale
          }
        }
      }
      const leaderboard = await rankingService.getDailyLeaderboard();
      const { myRank, myEntry } = rankingService.lookupPlayerRank(leaderboard, callerUid || null);
      res.json({ ok: true, leaderboard, myRank, myEntry });
    } catch (err) {
      console.error('ranking/leaderboard error:', err);
      res.status(500).json({ ok: false, error: 'Không thể tải bảng xếp hạng lúc này.' });
    }
  });

  return { persistUgcReport, rankingService };
}
