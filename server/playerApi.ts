import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  applyMatchResult,
  createDefaultProfile,
  normalizeProfile,
  unlockItem,
  type MatchSummary,
  type UserProfile,
} from '../shared/economy';
import { isFieldId } from '../shared/fields';
import type { ServerDataStore } from './dataStore';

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

function toFirestorePlayerDoc(p: UserProfile) {
  return {
    uid: p.uid,
    displayName: p.displayName.slice(0, 40) || 'Võ Sĩ Tri Thức',
    avatar: p.avatar.slice(0, 512),
    level: Math.max(1, Math.min(999, Math.round(p.level))),
    exp: Math.max(0, Math.round(p.exp)),
    knowCoins: Math.max(0, Math.round(p.knowCoins)),
    stats: p.stats,
    unlockedChars: Array.from(new Set(p.unlockedChars)).slice(0, 300),
    unlockedArenas: Array.from(new Set(p.unlockedArenas)).slice(0, 300),
    missions: p.missions,
    createdAt: p.createdAt,
    updatedAt: Date.now(),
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
  };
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
    } catch (err) {
      console.warn('Firebase Admin initialization note:', err);
    }
  }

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

  /** Initialize / load player profile on Gmail sign-in, safely applying up to 3 Guest-session matches if provided. */
  app.post('/api/player/bootstrap', async (req, res) => {
    const decoded = await verifyCaller(req, res);
    if (!decoded || !adminDb) return;

    const uid = decoded.uid;
    const playerRef = adminDb.collection('players').doc(uid);
    const rawGuestMatches = Array.isArray(req.body?.guestMatches) ? req.body.guestMatches.slice(0, 3) : [];

    try {
      const profile = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(playerRef);
        let current: UserProfile;
        if (snap.exists) {
          current = normalizeProfile(
            { ...(snap.data() as Partial<UserProfile>), uid, email: decoded.email || '', isGuest: false },
            store.catalog,
          );
        } else {
          current = createDefaultProfile(
            uid,
            String(decoded.name || 'Võ Sĩ Tri Thức').slice(0, 32),
            decoded.email || '',
            String(decoded.picture || store.catalog.characters[0]?.avatar || ''),
            store.catalog,
            false,
          );
          // Only apply guest matches when bootstrapping a brand-new cloud profile
          for (const rawM of rawGuestMatches) {
            const clean = sanitizeMatchSummary(rawM);
            if (!clean) continue;
            const applied = applyMatchResult(current, clean);
            current = applied.profile;
            const mRef = adminDb!.collection('matches').doc();
            tx.set(mRef, {
              ...clean,
              ownerId: uid,
              expGained: applied.rewards.expGained,
              kcGained: applied.rewards.kcGained,
              createdAt: Date.now(),
            });
          }
          tx.set(playerRef, toFirestorePlayerDoc(current));
        }
        return current;
      });
      res.json({ ok: true, profile });
    } catch (err) {
      console.error('bootstrap error:', err);
      res.status(500).json({ error: 'Không thể khởi tạo hồ sơ đám mây.' });
    }
  });

  /** Server-authoritative match reward calculation, mission credit, and immutable match log write. */
  app.post('/api/player/match-result', async (req, res) => {
    const decoded = await verifyCaller(req, res);
    if (!decoded || !adminDb) return;

    const summary = sanitizeMatchSummary(req.body?.summary);
    if (!summary) {
      res.status(400).json({ error: 'Dữ liệu kết quả trận đấu không hợp lệ.' });
      return;
    }

    const uid = decoded.uid;
    const playerRef = adminDb.collection('players').doc(uid);

    try {
      const out = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(playerRef);
        const base = snap.exists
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

        const applied = applyMatchResult(base, summary);
        tx.set(playerRef, toFirestorePlayerDoc(applied.profile));

        const matchRef = adminDb!.collection('matches').doc();
        tx.set(matchRef, {
          ...summary,
          ownerId: uid,
          expGained: applied.rewards.expGained,
          kcGained: applied.rewards.kcGained,
          createdAt: Date.now(),
        });

        return applied;
      });

      res.json({ ok: true, profile: out.profile, rewards: out.rewards });
    } catch (err) {
      console.error('match-result error:', err);
      res.status(500).json({ error: 'Không thể lưu kết quả trận đấu.' });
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
        if (!snap.exists) {
          return { ok: false as const, error: 'Không tìm thấy hồ sơ người chơi.' };
        }
        const current = normalizeProfile(
          { ...(snap.data() as Partial<UserProfile>), uid, email: decoded.email || '', isGuest: false },
          store.catalog,
        );
        const unlocked = unlockItem(current, kind, itemId, store.catalog);
        if (!unlocked.ok) return unlocked;
        tx.set(playerRef, toFirestorePlayerDoc(unlocked.profile));
        return unlocked;
      });

      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json({ ok: true, profile: result.profile, price: result.price });
    } catch (err) {
      console.error('unlock error:', err);
      res.status(500).json({ ok: false, error: 'Không thể xử lý mở khóa vật phẩm.' });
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
}
