import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { UserProfile } from '../shared/economy';
import {
  compareLeaderboardEntries,
  getCurrentSeasonInfo,
  getRankTier,
  getRankVnDateKey,
  normalizeRankingState,
  RANKING_RULES,
  type DailyLeaderboardSnapshot,
  type LeaderboardEntry,
  type PlayerRankingState,
  type RankMatchPerformance,
} from '../shared/ranking';

const ELO_CACHE_TTL_MS = 5 * 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

interface CachedEloEntry {
  elo: number;
  cachedAt: number;
}

interface LocalRankedRecord extends Omit<LeaderboardEntry, 'rank'> {
  seasonNumber: number;
}

function buildCanonicalProofPayload(uid: string, perf: RankMatchPerformance): string {
  const speedPermille = Math.max(0, Math.min(1000, Math.round((Number(perf.avgSpeedRatio) || 0) * 1000)));
  return [
    String(uid || ''),
    String(perf.matchId || ''),
    Math.max(0, Math.round(Number(perf.easyCorrect) || 0)),
    Math.max(0, Math.round(Number(perf.mediumCorrect) || 0)),
    Math.max(0, Math.round(Number(perf.hardCorrect) || 0)),
    Math.max(0, Math.round(Number(perf.totalAnswered) || 0)),
    Math.max(0, Math.round(Number(perf.totalCorrect) || 0)),
    speedPermille,
    Math.max(RANKING_RULES.MIN_HIDDEN_ELO, Math.min(RANKING_RULES.MAX_HIDDEN_ELO, Math.round(Number(perf.opponentHiddenElo) || RANKING_RULES.INITIAL_HIDDEN_ELO))),
    Math.max(0, Math.round(Number(perf.totalMatchTurns) || 0)),
    perf.selfForfeit ? 1 : 0,
    perf.won ? 1 : 0,
    perf.draw ? 1 : 0,
  ].join('|');
}

export class RankingService {
  private readonly secret: string;
  private readonly hasFirestoreAdc: boolean;
  private readonly eloCache = new Map<string, CachedEloEntry>();
  private readonly localRankedPlayers = new Map<string, LocalRankedRecord>();
  private cachedDailyLeaderboard: DailyLeaderboardSnapshot | null = null;
  private inFlightRefresh: Promise<DailyLeaderboardSnapshot> | null = null;

  constructor(
    private readonly adminDb: Firestore | null,
    projectId?: string,
  ) {
    this.secret =
      process.env.RANK_PROOF_SECRET ||
      crypto.createHash('sha256').update(`${projectId || 'local'}:kf_rank_proof_v1_90d`).digest('hex');
    this.hasFirestoreAdc = Boolean(
      adminDb &&
        (process.env.K_SERVICE || process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.FIRESTORE_EMULATOR_HOST),
    );
  }

  /** Signs an authoritative Ranked Quick Match performance record for a specific player UID. */
  signRankProof(uid: string, perf: RankMatchPerformance): string {
    const payload = buildCanonicalProofPayload(uid, perf);
    return crypto.createHmac('sha256', this.secret).update(payload).digest('base64url');
  }

  /** Verifies that the ranked performance submitted to /api/player/match-result was issued by this server. */
  verifyRankProof(uid: string, perf: RankMatchPerformance | undefined, proof: string | undefined): boolean {
    if (!uid || !perf || !proof || typeof proof !== 'string') return false;
    const expected = this.signRankProof(uid, perf);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(proof, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  /** Returns the player's authoritative hidden matchmaking ELO (never exposed in client UI). */
  async getAuthoritativeHiddenElo(uid: string, isGuest?: boolean): Promise<number> {
    if (isGuest || !uid || uid.startsWith('guest-')) {
      return RANKING_RULES.INITIAL_HIDDEN_ELO;
    }
    const now = Date.now();
    const cached = this.eloCache.get(uid);
    if (cached && now - cached.cachedAt < ELO_CACHE_TTL_MS) {
      return cached.elo;
    }

    if (this.adminDb && this.hasFirestoreAdc) {
      try {
        const docSnap = await Promise.race([
          this.adminDb.collection('players').doc(uid).get(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
        ]);
        if (docSnap && docSnap.exists) {
          const data = docSnap.data() as { ranking?: Partial<PlayerRankingState> } | undefined;
          const normalized = normalizeRankingState(data?.ranking, now);
          this.cacheElo(uid, normalized.hiddenElo, now);
          return normalized.hiddenElo;
        }
      } catch (err) {
        console.warn('getAuthoritativeHiddenElo fallback:', err instanceof Error ? err.message : err);
      }
    }

    this.cacheElo(uid, RANKING_RULES.INITIAL_HIDDEN_ELO, now);
    return RANKING_RULES.INITIAL_HIDDEN_ELO;
  }

  private cacheElo(uid: string, elo: number, now = Date.now()) {
    this.eloCache.set(uid, { elo, cachedAt: now });
    if (this.eloCache.size > 5000) {
      const oldest = this.eloCache.keys().next().value;
      if (oldest) this.eloCache.delete(oldest);
    }
  }

  /** Records a Gmail player's latest ranking state into the in-memory ELO & leaderboard mirror. */
  recordRankedPlayerSnapshot(profile: UserProfile, nowMs = Date.now()) {
    if (!profile || profile.isGuest || !profile.uid || profile.uid.startsWith('guest-')) return;
    const r = normalizeRankingState(profile.ranking, nowMs);
    this.cacheElo(profile.uid, r.hiddenElo, nowMs);

    if (r.seasonMatches > 0 || r.masteredCount > 0 || r.seasonKpTotal > 0) {
      const tier = getRankTier(r.masteredCount);
      const winRate = r.seasonMatches > 0 ? Math.round((r.seasonWins / r.seasonMatches) * 100) : 0;
      this.localRankedPlayers.set(profile.uid, {
        seasonNumber: r.seasonNumber,
        uid: profile.uid,
        displayName: String(profile.displayName || 'Võ Sĩ Tri Thức').slice(0, 32),
        avatar: String(profile.avatar || '').slice(0, 512),
        level: Math.max(1, Math.min(50, Math.round(profile.level || 1))),
        equippedTitleId: profile.equippedTitleId || null,
        tierIndex: tier.index,
        tierId: tier.id,
        masteredCount: r.masteredCount,
        winsInTitle: r.winsInTitle,
        seasonKpTotal: r.seasonKpTotal,
        seasonWins: r.seasonWins,
        seasonMatches: r.seasonMatches,
        winRate,
      });
      if (this.localRankedPlayers.size > 2000) {
        const oldest = this.localRankedPlayers.keys().next().value;
        if (oldest) this.localRankedPlayers.delete(oldest);
      }
    }
  }

  /** Removes a deleted player from caches so they no longer appear in active memory. */
  removePlayer(uid: string) {
    this.eloCache.delete(uid);
    this.localRankedPlayers.delete(uid);
  }

  /**
   * Returns the daily Top 100 Leaderboard snapshot, automatically refreshing once per day
   * at 00:00 Vietnam time (UTC+7). Persists daily snapshot to Firestore `leaderboards/season_{N}_daily`.
   */
  async getDailyLeaderboard(nowMs = Date.now(), forceRefresh = false): Promise<DailyLeaderboardSnapshot> {
    const season = getCurrentSeasonInfo(nowMs);
    const dateKey = getRankVnDateKey(nowMs);

    if (
      !forceRefresh &&
      this.cachedDailyLeaderboard &&
      this.cachedDailyLeaderboard.dateKey === dateKey &&
      this.cachedDailyLeaderboard.season.seasonNumber === season.seasonNumber
    ) {
      return this.cachedDailyLeaderboard;
    }

    if (!forceRefresh && this.inFlightRefresh) {
      return this.inFlightRefresh;
    }

    const work = this.loadOrComputeDailyLeaderboard(nowMs, forceRefresh);
    if (!forceRefresh) this.inFlightRefresh = work;
    try {
      const snap = await work;
      this.cachedDailyLeaderboard = snap;
      return snap;
    } finally {
      if (this.inFlightRefresh === work) {
        this.inFlightRefresh = null;
      }
    }
  }

  private async loadOrComputeDailyLeaderboard(nowMs: number, forceRefresh: boolean): Promise<DailyLeaderboardSnapshot> {
    const season = getCurrentSeasonInfo(nowMs);
    const dateKey = getRankVnDateKey(nowMs);
    const nextRefreshDateKey = getRankVnDateKey(nowMs + DAY_MS);
    const docId = `season_${season.seasonNumber}_daily`;

    // 1) Try existing daily Firestore snapshot so restarts within the same day serve the exact same frozen daily Top 100
    if (this.adminDb && this.hasFirestoreAdc && !forceRefresh) {
      try {
        const snapDoc = await this.adminDb.collection('leaderboards').doc(docId).get();
        if (snapDoc.exists) {
          const data = snapDoc.data() as Partial<DailyLeaderboardSnapshot> | undefined;
          if (
            data &&
            data.dateKey === dateKey &&
            data.season?.seasonNumber === season.seasonNumber &&
            Array.isArray(data.entries)
          ) {
            return {
              season,
              dateKey,
              generatedAt: Number(data.generatedAt) || nowMs,
              nextRefreshDateKey: data.nextRefreshDateKey || nextRefreshDateKey,
              totalRankedPlayers: Math.max(data.entries.length, Number(data.totalRankedPlayers) || 0),
              entries: data.entries.slice(0, RANKING_RULES.LEADERBOARD_LIMIT),
            };
          }
        }
      } catch (err) {
        console.warn('leaderboard snapshot read fallback:', err instanceof Error ? err.message : err);
      }
    }

    // 2) Compute fresh daily Top 100 from Firestore `/players` + local mirror (for local/dev)
    const merged = new Map<string, Omit<LeaderboardEntry, 'rank'>>();

    for (const rec of this.localRankedPlayers.values()) {
      if (rec.seasonNumber !== season.seasonNumber) continue;
      const { seasonNumber: _s, ...entry } = rec;
      merged.set(entry.uid, entry);
    }

    if (this.adminDb && this.hasFirestoreAdc) {
      try {
        const querySnap = await this.adminDb
          .collection('players')
          .where('ranking.seasonNumber', '==', season.seasonNumber)
          .limit(2000)
          .get();

        for (const doc of querySnap.docs) {
          const data = doc.data() as Partial<UserProfile> & { ranking?: Partial<PlayerRankingState> };
          const uid = String(data.uid || doc.id || '');
          if (!uid || data.isGuest || uid.startsWith('guest-')) continue;
          const r = normalizeRankingState(data.ranking, nowMs);
          if (r.seasonNumber !== season.seasonNumber) continue;
          if (r.seasonMatches <= 0 && r.masteredCount <= 0 && r.seasonKpTotal <= 0) continue;

          const tier = getRankTier(r.masteredCount);
          const winRate = r.seasonMatches > 0 ? Math.round((r.seasonWins / r.seasonMatches) * 100) : 0;
          merged.set(uid, {
            uid,
            displayName: String(data.displayName || 'Võ Sĩ Tri Thức').slice(0, 32),
            avatar: String(data.avatar || '').slice(0, 512),
            level: Math.max(1, Math.min(50, Math.round(Number(data.level) || 1))),
            equippedTitleId: typeof data.equippedTitleId === 'string' ? data.equippedTitleId : null,
            tierIndex: tier.index,
            tierId: tier.id,
            masteredCount: r.masteredCount,
            winsInTitle: r.winsInTitle,
            seasonKpTotal: r.seasonKpTotal,
            seasonWins: r.seasonWins,
            seasonMatches: r.seasonMatches,
            winRate,
          });
        }
      } catch (err) {
        console.warn('leaderboard player scan fallback:', err instanceof Error ? err.message : err);
      }
    }

    const sorted = Array.from(merged.values()).sort(compareLeaderboardEntries);
    const entries: LeaderboardEntry[] = sorted
      .slice(0, RANKING_RULES.LEADERBOARD_LIMIT)
      .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

    const snapshot: DailyLeaderboardSnapshot = {
      season,
      dateKey,
      generatedAt: nowMs,
      nextRefreshDateKey,
      totalRankedPlayers: sorted.length,
      entries,
    };

    if (this.adminDb && this.hasFirestoreAdc) {
      try {
        await this.adminDb.collection('leaderboards').doc(docId).set(snapshot);
      } catch (err) {
        console.warn('leaderboard snapshot save fallback:', err instanceof Error ? err.message : err);
      }
    }

    return snapshot;
  }

  /** Finds a player's exact rank inside the current daily Top 100 snapshot. */
  lookupPlayerRank(
    snapshot: DailyLeaderboardSnapshot,
    uid: string | null | undefined,
  ): { myRank: number | null; myEntry: LeaderboardEntry | null } {
    if (!uid) return { myRank: null, myEntry: null };
    const found = snapshot.entries.find((e) => e.uid === uid);
    if (found) return { myRank: found.rank, myEntry: found };
    const local = this.localRankedPlayers.get(uid);
    if (local && local.seasonNumber === snapshot.season.seasonNumber) {
      const { seasonNumber: _s, ...entry } = local;
      return { myRank: null, myEntry: { ...entry, rank: 0 } };
    }
    return { myRank: null, myEntry: null };
  }
}
