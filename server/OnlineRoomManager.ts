import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  COMBAT_CONFIG,
  createFighterState,
  resetForNextRound,
  resolveSingleActorTurn,
  resolveTimeoutRound,
  type FighterState,
  type Side,
} from '../shared/combat';
import { computeUnionArenas } from '../shared/economy';
import { isFieldId, isProceduralField, type FieldId } from '../shared/fields';
import { normalizeLanguage, type Language } from '../shared/i18n';
import { moderateChatMessage, sanitizeDisplayName } from '../shared/moderation';
import type {
  ChatMessage,
  ClientToServerEvents,
  MatchFoundEvent,
  MatchFoundOpponentInfo,
  OnlineMatchEndEvent,
  OnlineProfilePayload,
  OnlineQuestionEvent,
  RoomMember,
  RoomPhase,
  RoomSnapshot,
  ServerToClientEvents,
} from '../shared/protocol';
import { createMathQuizEngine, QuizEngine, toPublicQuestion } from '../shared/quiz';
import { getEloMatchTolerance, RANKING_RULES, type RankMatchPerformance } from '../shared/ranking';
import type { Question } from '../shared/types';
import type { ServerDataStore } from './dataStore';
import type { PersistUgcReportFn } from './playerApi';
import type { RankingService } from './rankingService';

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type GameIO = Server<ClientToServerEvents, ServerToClientEvents>;

const DISCONNECT_GRACE_MS = 60_000;
const IDLE_ROOM_TTL_MS = 15 * 60_000;
const CHAT_RATE_WINDOW_MS = 10_000;
const CHAT_RATE_MAX_MSGS = 6;
const MATCH_CONFIRM_TIMEOUT_MS = Math.max(1_500, Math.min(30_000, Number(process.env.MATCH_CONFIRM_TIMEOUT_MS) || 10_000));

interface MemberInternal extends RoomMember {
  socketId: string;
  hiddenElo: number;
  disconnectTimer?: NodeJS.Timeout;
  blockedUids: Set<string>;
  chatHistoryMs: number[];
}

interface SlotPerfAccumulator {
  easyCorrect: number;
  mediumCorrect: number;
  hardCorrect: number;
  totalAnswered: number;
  totalCorrect: number;
  speedRatioSum: number;
}

interface PlayerTurn {
  turn: number;
  question: Question;
  timeLimitMs: number;
  sentAt: number;
  timer?: NodeJS.Timeout;
  nextTimeout?: NodeJS.Timeout;
  resolved: boolean;
}

interface RoomInternal {
  code: string;
  phase: RoomPhase;
  hostSlot: Side;
  isPrivateRoom: boolean;
  isRankedMatch: boolean;
  members: { p1: MemberInternal; p2: MemberInternal | null };
  field: FieldId;
  unionArenas: string[];
  arenaId: string | null;
  chat: ChatMessage[];
  round: number;
  roundTimeLeft: number;
  fighters?: { p1: FighterState; p2: FighterState };
  /** Independent non-repeating quiz deck per player so each player sees ONLY their own private question stream. */
  quizzes?: { p1: QuizEngine; p2: QuizEngine };
  activeTurns: { p1?: PlayerTurn; p2?: PlayerTurn };
  turnCounters: { p1: number; p2: number };
  rankStats: { p1: SlotPerfAccumulator; p2: SlotPerfAccumulator };
  roundInterval?: NodeJS.Timeout;
  phaseTimeout?: NodeJS.Timeout;
  matchStartedAt?: number;
  matchSeq: number;
  lastMatchResult?: OnlineMatchEndEvent;
  lastActivityAt: number;
}

interface QueueEntry {
  socket: GameSocket;
  profile: OnlineProfilePayload;
  hiddenElo: number;
  queuedAt: number;
}

interface PendingMatchInternal {
  matchId: string;
  first: QueueEntry;
  second: QueueEntry;
  firstAccepted: boolean;
  secondAccepted: boolean;
  expiresAt: number;
  timeoutMs: number;
  timer: NodeJS.Timeout;
  resolved: boolean;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class OnlineRoomManager {
  private readonly rooms = new Map<string, RoomInternal>();
  private readonly socketRoom = new Map<string, { code: string; slot: Side }>();
  private readonly quickQueue: QueueEntry[] = [];
  private readonly pendingMatches = new Map<string, PendingMatchInternal>();
  private readonly socketPendingMatch = new Map<string, string>();

  constructor(
    private readonly io: GameIO,
    private readonly store: ServerDataStore,
    private readonly persistUgcReport?: PersistUgcReportFn,
    private readonly rankingService?: RankingService,
  ) {
    // Periodic cleanup of disconnected queue entries & idle/abandoned rooms so 500+ concurrent rooms stay lean in 512 MiB RAM
    const janitor = setInterval(() => this.pruneIdleResources(), 60_000);
    janitor.unref();
    // Periodic 1s ELO matchmaking sweep so expanding tolerance & low-population bypass pair waiting players smoothly
    const matcher = setInterval(() => this.tryMatchQuickQueue(), 1_000);
    matcher.unref();
  }

  private pruneIdleResources() {
    const now = Date.now();
    for (let i = this.quickQueue.length - 1; i >= 0; i--) {
      if (!this.quickQueue[i].socket.connected) {
        this.quickQueue.splice(i, 1);
      }
    }
    for (const room of this.rooms.values()) {
      const bothOffline = !room.members.p1.connected && (!room.members.p2 || !room.members.p2.connected);
      const staleNonActive =
        (room.phase === 'waiting' || room.phase === 'result') && now - room.lastActivityAt > IDLE_ROOM_TTL_MS;
      if (bothOffline || staleNonActive) {
        this.destroyRoom(room);
      }
    }
  }

  getStats() {
    return {
      activeRooms: this.rooms.size,
      queuedPlayers: this.quickQueue.length,
      connectedSockets: this.io.sockets.sockets.size,
    };
  }

  attachSocket(socket: GameSocket) {
    // If Socket.IO connectionStateRecovery restored this socket before grace expiry, cancel any pending disconnect timer
    if (socket.recovered) {
      for (const room of this.rooms.values()) {
        for (const slot of ['p1', 'p2'] as const) {
          const m = slot === 'p1' ? room.members.p1 : room.members.p2;
          if (m && m.socketId === socket.id) {
            if (m.disconnectTimer) {
              clearTimeout(m.disconnectTimer);
              m.disconnectTimer = undefined;
            }
            m.connected = true;
            this.socketRoom.set(socket.id, { code: room.code, slot });
            socket.join(room.code);
            this.broadcastRoom(room);
          }
        }
      }
    }

    socket.on('room:create', (payload, cb) => {
      try {
        this.cancelPendingMatchForSocket(socket.id, 'self_declined');
        this.leaveCurrentRoom(socket);
        this.removeFromQueue(socket.id);
        const code = this.generateCode();
        const p1 = this.makeMember('p1', socket.id, payload.profile, RANKING_RULES.INITIAL_HIDDEN_ELO);
        const field: FieldId = 'vietnam';
        const room: RoomInternal = {
          code,
          phase: 'waiting',
          hostSlot: 'p1',
          isPrivateRoom: true,
          isRankedMatch: false,
          members: { p1, p2: null },
          field,
          unionArenas: computeUnionArenas(p1.unlockedArenas, [], field, this.store.catalog),
          arenaId: null,
          chat: [this.sysMsg(`Phòng ${code} đã tạo. Chia sẻ mã cho bạn bè để vào đấu! (Phòng riêng: Giao hữu, không tính Xếp hạng.)`)],
          round: 1,
          roundTimeLeft: COMBAT_CONFIG.ROUND_TIME_SEC,
          activeTurns: {},
          turnCounters: { p1: 0, p2: 0 },
          rankStats: this.emptyRankStats(),
          matchSeq: 0,
          lastActivityAt: Date.now(),
        };
        this.rooms.set(code, room);
        this.socketRoom.set(socket.id, { code, slot: 'p1' });
        socket.join(code);
        cb({ ok: true, room: this.snapshot(room), slot: 'p1' });
      } catch (err) {
        cb({ ok: false, error: err instanceof Error ? err.message : 'Không thể tạo phòng.' });
      }
    });

    socket.on('room:join', (payload, cb) => {
      try {
        const code = String(payload.code || '').trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) return cb({ ok: false, error: `Không tìm thấy phòng "${code}".` });
        if (room.members.p2) return cb({ ok: false, error: 'Phòng đã đủ 2 người chơi.' });
        if (room.phase !== 'waiting') return cb({ ok: false, error: 'Trận đấu trong phòng đã bắt đầu.' });

        this.cancelPendingMatchForSocket(socket.id, 'self_declined');
        this.leaveCurrentRoom(socket);
        this.removeFromQueue(socket.id);

        const p2 = this.makeMember('p2', socket.id, payload.profile, RANKING_RULES.INITIAL_HIDDEN_ELO);
        room.members.p2 = p2;
        room.members.p1.ready = false;
        room.unionArenas = computeUnionArenas(
          room.members.p1.unlockedArenas,
          p2.unlockedArenas,
          room.field,
          this.store.catalog,
        );
        this.socketRoom.set(socket.id, { code, slot: 'p2' });
        socket.join(code);
        this.pushChat(room, this.sysMsg(`${p2.name} đã vào phòng! Hãy trao đổi chủ đề và bấm Sẵn sàng.`));
        this.broadcastRoom(room);
        cb({ ok: true, room: this.snapshot(room), slot: 'p2' });
      } catch (err) {
        cb({ ok: false, error: err instanceof Error ? err.message : 'Không thể vào phòng.' });
      }
    });

    socket.on('room:rejoin', (payload, cb) => {
      try {
        const code = String(payload.code || '').trim().toUpperCase();
        const uid = String(payload.uid || '').trim();
        const room = this.rooms.get(code);
        if (!room) return cb({ ok: false, error: 'Phòng đấu đã đóng hoặc không còn tồn tại.' });

        let slot: Side | null = null;
        let member: MemberInternal | null = null;
        if (room.members.p1.uid === uid) {
          slot = 'p1';
          member = room.members.p1;
        } else if (room.members.p2?.uid === uid) {
          slot = 'p2';
          member = room.members.p2;
        }
        if (!slot || !member) {
          return cb({ ok: false, error: 'Tài khoản không thuộc phòng đấu này.' });
        }

        if (member.disconnectTimer) {
          clearTimeout(member.disconnectTimer);
          member.disconnectTimer = undefined;
        }
        if (member.socketId && member.socketId !== socket.id) {
          this.socketRoom.delete(member.socketId);
        }
        member.socketId = socket.id;
        member.connected = true;
        if (payload.lang) member.lang = normalizeLanguage(payload.lang);
        this.socketRoom.set(socket.id, { code, slot });
        socket.join(code);
        this.broadcastRoom(room);

        let activeQuestion: OnlineQuestionEvent | undefined;
        if (room.phase === 'fighting') {
          const pt = room.activeTurns[slot];
          if (pt && !pt.resolved) {
            const remaining = Math.max(1200, pt.timeLimitMs - (Date.now() - pt.sentAt));
            activeQuestion = {
              turn: pt.turn,
              round: room.round,
              question: toPublicQuestion(pt.question),
              timeLimitMs: remaining,
              serverSentAt: Date.now(),
            };
          }
        }
        cb({ ok: true, room: this.snapshot(room), slot, activeQuestion });
      } catch (err) {
        cb({ ok: false, error: err instanceof Error ? err.message : 'Không thể kết nối lại phòng.' });
      }
    });

    socket.on('room:quick_match', async (payload, cb) => {
      try {
        this.cancelPendingMatchForSocket(socket.id, 'self_declined');
        this.leaveCurrentRoom(socket);
        this.removeFromQueue(socket.id);

        const profile = payload.profile;
        let hiddenElo: number = RANKING_RULES.INITIAL_HIDDEN_ELO;
        const rawDebugElo = (profile as OnlineProfilePayload & { debugElo?: unknown }).debugElo;
        if (process.env.ALLOW_TEST_ELO === '1' && typeof rawDebugElo === 'number' && Number.isFinite(rawDebugElo)) {
          hiddenElo = Math.max(RANKING_RULES.MIN_HIDDEN_ELO, Math.min(RANKING_RULES.MAX_HIDDEN_ELO, Math.round(rawDebugElo)));
        } else if (this.rankingService) {
          hiddenElo = await this.rankingService.getAuthoritativeHiddenElo(profile.uid, profile.isGuest);
        }

        if (!socket.connected) {
          cb({ ok: false, error: 'Kết nối đã ngắt.' });
          return;
        }
        if (this.socketRoom.has(socket.id)) {
          cb({ ok: false, error: 'Bạn đã ở trong phòng đấu.' });
          return;
        }

        // Deduplicate by socketId or non-empty uid so a player never queues twice
        this.removeFromQueue(socket.id);
        const uid = String(profile.uid || '');
        if (uid) {
          for (let i = this.quickQueue.length - 1; i >= 0; i--) {
            if (this.quickQueue[i].profile.uid === uid) {
              this.quickQueue.splice(i, 1);
            }
          }
        }

        this.quickQueue.push({
          socket,
          profile,
          hiddenElo,
          queuedAt: Date.now(),
        });

        const proposal = this.tryMatchQuickQueue(socket.id);
        if (proposal) {
          cb({ ok: true, status: 'match_found', proposal });
          return;
        }
        cb({ ok: true, status: 'queued' });
      } catch (err) {
        cb({ ok: false, error: err instanceof Error ? err.message : 'Không thể tìm trận lúc này.' });
      }
    });

    socket.on('room:cancel_queue', () => {
      this.removeFromQueue(socket.id);
      this.cancelPendingMatchForSocket(socket.id, 'self_declined');
    });

    socket.on('match:accept', (payload) => {
      const matchId = String(payload?.matchId || '');
      if (!matchId) return;
      this.handlePendingMatchAccept(socket.id, matchId);
    });

    socket.on('match:decline', (payload) => {
      const matchId = String(payload?.matchId || '');
      const tracked = this.socketPendingMatch.get(socket.id);
      if (matchId && tracked && tracked !== matchId) return;
      this.cancelPendingMatchForSocket(socket.id, 'self_declined');
    });

    socket.on('room:leave', () => {
      this.removeFromQueue(socket.id);
      this.cancelPendingMatchForSocket(socket.id, 'self_declined');
      this.leaveCurrentRoom(socket);
    });

    socket.on('room:chat', (rawText) => {
      const ctx = this.getContext(socket.id);
      if (!ctx) return;

      const now = Date.now();
      const lang = ctx.member.lang ?? 'vi';
      ctx.member.chatHistoryMs = ctx.member.chatHistoryMs.filter((ts) => now - ts < CHAT_RATE_WINDOW_MS);
      if (ctx.member.chatHistoryMs.length >= CHAT_RATE_MAX_MSGS) {
        socket.emit('room:moderation_notice', {
          level: 'blocked',
          message:
            lang === 'en'
              ? 'You are sending messages too fast. Please wait a few seconds.'
              : 'Bạn đang gửi tin nhắn quá nhanh. Vui lòng chờ vài giây!',
        });
        return;
      }

      const mod = moderateChatMessage(String(rawText || ''), lang);
      if (mod.action === 'blocked') {
        socket.emit('room:moderation_notice', {
          level: 'blocked',
          message:
            mod.notice ||
            (lang === 'en'
              ? 'Message blocked for violating Community Guidelines.'
              : 'Tin nhắn bị chặn do vi phạm Tiêu chuẩn Cộng đồng.'),
        });
        return;
      }

      if (!mod.text) return;
      ctx.member.chatHistoryMs.push(now);

      if (mod.action === 'masked' && mod.notice) {
        socket.emit('room:moderation_notice', {
          level: 'warn',
          message: mod.notice,
        });
      }

      const msg: ChatMessage = {
        id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
        senderSlot: ctx.slot,
        senderUid: ctx.member.uid,
        senderName: ctx.member.name,
        text: mod.text,
        ...(mod.action === 'masked' ? { censored: true } : {}),
        ts: now,
      };
      this.pushChat(ctx.room, msg);
    });

    socket.on('room:block_user', (payload) => {
      const ctx = this.getContext(socket.id);
      if (!ctx || !payload) return;
      const targetUid = String(payload.targetUid || '').trim().slice(0, 64);
      if (!targetUid || targetUid === ctx.member.uid) return;
      if (payload.blocked) {
        if (ctx.member.blockedUids.size >= 200) {
          const oldest = ctx.member.blockedUids.values().next().value;
          if (oldest) ctx.member.blockedUids.delete(oldest);
        }
        ctx.member.blockedUids.add(targetUid);
      } else {
        ctx.member.blockedUids.delete(targetUid);
      }
    });

    socket.on('room:report_user', async (payload, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      const ctx = this.getContext(socket.id);
      if (!ctx || !payload) {
        reply({ ok: false, error: 'Bạn không ở trong phòng đấu nào.' });
        return;
      }
      const targetUid = String(payload.targetUid || '').trim().slice(0, 64);
      if (!targetUid) {
        reply({ ok: false, error: 'Thiếu thông tin người chơi bị báo cáo.' });
        return;
      }
      const input = {
        reporterUid: ctx.member.uid,
        reporterName: ctx.member.name,
        targetUid,
        targetName: String(payload.targetName || 'Player').trim().slice(0, 40),
        reason: payload.reason,
        roomCode: ctx.room.code,
        messageId: payload.messageId,
        messageText: payload.messageText,
        details: payload.details,
        source: 'socket' as const,
      };
      try {
        if (this.persistUgcReport) {
          const res = await this.persistUgcReport(input);
          reply(res);
          return;
        }
        reply({ ok: true, reportId: `rep-${Date.now()}` });
      } catch (err) {
        reply({
          ok: false,
          error: err instanceof Error ? err.message : 'Không thể gửi báo cáo lúc này.',
        });
      }
    });

    socket.on('room:ready', (ready) => {
      const ctx = this.getContext(socket.id);
      if (!ctx || ctx.room.phase !== 'waiting') return;
      ctx.member.ready = Boolean(ready);
      const { p1, p2 } = ctx.room.members;
      if (p2 && p1.ready && p2.ready) {
        ctx.room.phase = 'select_field';
        this.pushChat(ctx.room, this.sysMsg(`Cả hai đã sẵn sàng! Chủ phòng ${p1.name} đang chọn lĩnh vực kiến thức.`));
      }
      this.broadcastRoom(ctx.room);
    });

    socket.on('room:select_field', (field) => {
      const ctx = this.getContext(socket.id);
      if (!ctx || ctx.room.phase !== 'select_field') return;
      if (ctx.slot !== ctx.room.hostSlot) {
        socket.emit('room:error', ctx.member.lang === 'en' ? 'Only the room Host can pick the knowledge field.' : 'Chỉ Chủ phòng mới có quyền chọn lĩnh vực.');
        return;
      }
      if (!isFieldId(field)) return;
      ctx.room.field = field;
      ctx.room.unionArenas = computeUnionArenas(
        ctx.room.members.p1.unlockedArenas,
        ctx.room.members.p2?.unlockedArenas ?? [],
        field,
        this.store.catalog,
      );
      this.broadcastRoom(ctx.room);
    });

    socket.on('room:confirm_field', () => {
      const ctx = this.getContext(socket.id);
      if (!ctx || ctx.room.phase !== 'select_field') return;
      if (ctx.slot !== ctx.room.hostSlot) return;
      const { room } = ctx;
      room.unionArenas = computeUnionArenas(
        room.members.p1.unlockedArenas,
        room.members.p2?.unlockedArenas ?? [],
        room.field,
        this.store.catalog,
      );
      const firstChar = this.store.catalog.characters.find((c) => c.field === room.field && c.free)?.id ?? null;
      room.members.p1.charId = firstChar;
      room.members.p1.charConfirmed = false;
      if (room.members.p2) {
        room.members.p2.charId = firstChar;
        room.members.p2.charConfirmed = false;
      }
      room.arenaId = room.unionArenas[0] ?? null;
      room.phase = 'select_char';
      this.broadcastRoom(room);
    });

    socket.on('room:select_char', ({ charId, confirmed }) => {
      const ctx = this.getContext(socket.id);
      if (!ctx || ctx.room.phase !== 'select_char') return;
      const { room, member } = ctx;
      if (!this.store.isCharAllowedForPlayer(charId, room.field, member.unlockedChars)) {
        socket.emit('room:error', member.lang === 'en' ? 'You have not unlocked this fighter yet.' : 'Bạn chưa mở khóa nhân vật này.');
        return;
      }
      member.charId = charId;
      if (confirmed !== undefined) member.charConfirmed = Boolean(confirmed);

      if (room.members.p1.charConfirmed && room.members.p2?.charConfirmed) {
        room.phase = 'select_arena';
        room.arenaId = room.unionArenas[0] ?? null;
      }
      this.broadcastRoom(room);
    });

    socket.on('room:select_arena', ({ arenaId, confirmed }) => {
      const ctx = this.getContext(socket.id);
      if (!ctx || ctx.room.phase !== 'select_arena') return;
      const { room, slot, member } = ctx;
      if (slot !== room.hostSlot) {
        socket.emit('room:error', member.lang === 'en' ? 'The Host is selecting the shared arena.' : 'Chủ phòng đang chọn sàn đấu chung của phòng.');
        return;
      }
      if (!room.unionArenas.includes(arenaId)) {
        socket.emit('room:error', member.lang === 'en' ? 'This arena is not unlocked by anyone in the room.' : 'Sàn đấu này chưa được mở khóa bởi bất kỳ ai trong phòng.');
        return;
      }
      room.arenaId = arenaId;
      if (confirmed) {
        this.startMatch(room);
      } else {
        this.broadcastRoom(room);
      }
    });

    socket.on('room:sync_unlocks', ({ unlockedChars, unlockedArenas, equippedTitleId, lang, rankBadge }) => {
      const ctx = this.getContext(socket.id);
      if (!ctx) return;
      const prevUnion = new Set(ctx.room.unionArenas);
      ctx.member.unlockedChars = Array.isArray(unlockedChars)
        ? Array.from(new Set(unlockedChars.filter((id): id is string => typeof id === 'string')))
        : [];
      ctx.member.unlockedArenas = Array.isArray(unlockedArenas)
        ? Array.from(new Set(unlockedArenas.filter((id): id is string => typeof id === 'string')))
        : [];
      if (equippedTitleId !== undefined) {
        ctx.member.equippedTitleId = typeof equippedTitleId === 'string' ? equippedTitleId.slice(0, 64) : null;
      }
      if (lang !== undefined) {
        ctx.member.lang = normalizeLanguage(lang);
      }
      if (rankBadge !== undefined) {
        ctx.member.rankBadge = rankBadge ?? null;
      }
      ctx.room.unionArenas = computeUnionArenas(
        ctx.room.members.p1.unlockedArenas,
        ctx.room.members.p2?.unlockedArenas ?? [],
        ctx.room.field,
        this.store.catalog,
      );
      const newlyAdded = ctx.room.unionArenas.filter((id) => !prevUnion.has(id));
      if (newlyAdded.length > 0) {
        const addedNames = newlyAdded
          .map((id) => this.store.catalog.arenas.find((a) => a.id === id)?.name || id)
          .slice(0, 2)
          .join(', ');
        this.pushChat(ctx.room, this.sysMsg(`${ctx.member.name} vừa mở khóa sàn đấu ${addedNames} cho cả phòng!`));
      }
      this.broadcastRoom(ctx.room);
    });

    socket.on('room:set_lang', (lang) => {
      const ctx = this.getContext(socket.id);
      if (!ctx) return;
      const nextLang = normalizeLanguage(lang);
      ctx.member.lang = nextLang;
      // If switched mid-battle, seamlessly swap that player's upcoming quiz deck to the new language
      if (ctx.room.phase === 'fighting' && ctx.room.quizzes) {
        const seed = Date.now() ^ (ctx.room.turnCounters[ctx.slot] * 2654435761);
        ctx.room.quizzes[ctx.slot] = isProceduralField(ctx.room.field)
          ? createMathQuizEngine(seed, nextLang)
          : new QuizEngine(this.store.getQuestionBuckets(ctx.room.field, nextLang), seed);
      }
      this.broadcastRoom(ctx.room);
    });

    // Independent per-player answer handler: resolves immediately for that player only!
    socket.on('match:answer', ({ turn, choice }) => {
      const ctx = this.getContext(socket.id);
      if (!ctx || ctx.room.phase !== 'fighting') return;
      const { room, slot } = ctx;
      const pt = room.activeTurns[slot];
      if (!pt || pt.resolved || pt.turn !== turn) return;
      if (typeof choice !== 'number' || choice < 0 || choice > 3) return;
      const elapsedMs = Math.max(50, Math.min(pt.timeLimitMs, Date.now() - pt.sentAt));
      this.resolvePlayerTurn(room, slot, choice, elapsedMs);
    });

    socket.on('room:rematch', () => {
      const ctx = this.getContext(socket.id);
      if (!ctx || ctx.room.phase !== 'result') return;
      const { room } = ctx;
      this.clearTimers(room);
      room.phase = 'waiting';
      // Anti-win-trading: Quick Match rematches are strictly friendly (unranked)
      const wasRanked = room.isRankedMatch;
      room.isRankedMatch = false;
      room.lastMatchResult = undefined;
      room.members.p1.ready = false;
      room.members.p1.charConfirmed = false;
      if (room.members.p2) {
        room.members.p2.ready = false;
        room.members.p2.charConfirmed = false;
      }
      room.fighters = undefined;
      room.quizzes = undefined;
      room.round = 1;
      room.roundTimeLeft = COMBAT_CONFIG.ROUND_TIME_SEC;
      this.pushChat(
        room,
        this.sysMsg(
          wasRanked
            ? 'Đã quay lại phòng chờ cho ván tái đấu! (Ván Đấu lại là trận Giao hữu — không tính Xếp hạng / KP.)'
            : 'Đã quay lại phòng chờ cho ván tái đấu!',
        ),
      );
      this.broadcastRoom(room);
    });

    socket.on('disconnect', () => {
      this.removeFromQueue(socket.id);
      this.cancelPendingMatchForSocket(socket.id, 'opponent_disconnected');
      this.handleSocketDisconnect(socket);
    });
  }

  private startMatch(room: RoomInternal) {
    if (!room.members.p2 || !room.members.p1.charId || !room.members.p2.charId) return;
    this.clearTimers(room);
    room.phase = 'countdown';
    room.matchSeq += 1;
    // Strictly ranked ONLY on match #1 of an Online Quick Match pairing
    room.isRankedMatch = !room.isPrivateRoom && room.matchSeq === 1;
    room.rankStats = this.emptyRankStats();
    room.lastMatchResult = undefined;
    room.round = 1;
    room.roundTimeLeft = COMBAT_CONFIG.ROUND_TIME_SEC;
    room.matchStartedAt = Date.now();
    room.turnCounters = { p1: 0, p2: 0 };
    room.fighters = {
      p1: createFighterState('p1', room.members.p1.charId),
      p2: createFighterState('p2', room.members.p2.charId),
    };
    const seed = Date.now() ^ (room.matchSeq * 2654435761);
    const p1Lang = normalizeLanguage(room.members.p1.lang);
    const p2Lang = normalizeLanguage(room.members.p2.lang);
    if (isProceduralField(room.field)) {
      // Infinite server-authoritative procedural Math quiz engines (0 KB static bank RAM, per-player VI/EN!)
      room.quizzes = {
        p1: createMathQuizEngine(seed, p1Lang),
        p2: createMathQuizEngine(seed ^ 0x9e3779b9, p2Lang),
      };
    } else {
      // O(1)-init lazy decks over pre-bucketed 5,000 questions/field in each player's chosen language
      room.quizzes = {
        p1: new QuizEngine(this.store.getQuestionBuckets(room.field, p1Lang), seed),
        p2: new QuizEngine(this.store.getQuestionBuckets(room.field, p2Lang), seed ^ 0x9e3779b9),
      };
    }
    this.broadcastRoom(room);

    const startsInMs = 3100;
    this.io.to(room.code).emit('match:countdown', { round: 1, startsInMs });
    room.phaseTimeout = setTimeout(() => {
      if (room.phase !== 'countdown') return;
      room.phase = 'fighting';
      this.broadcastRoom(room);
      this.startRoundClock(room);
      this.sendPrivateQuestion(room, 'p1');
      this.sendPrivateQuestion(room, 'p2');
    }, startsInMs);
  }

  private startRoundClock(room: RoomInternal) {
    if (room.roundInterval) clearInterval(room.roundInterval);
    room.roundTimeLeft = COMBAT_CONFIG.ROUND_TIME_SEC;
    room.roundInterval = setInterval(() => {
      if (room.phase !== 'fighting' || !room.fighters) return;
      room.roundTimeLeft = Math.max(0, room.roundTimeLeft - 1);
      this.io.to(room.code).emit('match:round_tick', { roundTimeLeft: room.roundTimeLeft });
      if (room.roundTimeLeft <= 0) {
        this.handleRoundTimeout(room);
      }
    }, 1000);
  }

  private handleRoundTimeout(room: RoomInternal) {
    if (!room.fighters) return;
    this.clearTurnTimers(room);
    if (room.roundInterval) clearInterval(room.roundInterval);
    const out = resolveTimeoutRound(room.fighters.p1, room.fighters.p2);
    room.fighters = { p1: out.p1, p2: out.p2 };
    if (out.matchWinner) {
      this.finishMatch(room, out.matchWinner, 'timeout');
    } else {
      this.advanceRound(room);
    }
  }

  /** Sends a private question ONLY to `slot`'s socket — completely hidden from the opponent. */
  private sendPrivateQuestion(room: RoomInternal, slot: Side) {
    if (room.phase !== 'fighting' || !room.quizzes) return;
    const member = slot === 'p1' ? room.members.p1 : room.members.p2;
    if (!member) return;

    const q = room.quizzes[slot].next(room.round);
    if (!q) {
      this.handleRoundTimeout(room);
      return;
    }

    const turn = ++room.turnCounters[slot];
    const timeLimitMs = COMBAT_CONFIG.QUESTION_TIME_MS[q.difficulty] ?? 19500;
    const sentAt = Date.now();
    const pt: PlayerTurn = {
      turn,
      question: q,
      timeLimitMs,
      sentAt,
      resolved: false,
    };
    pt.timer = setTimeout(() => this.resolvePlayerTurn(room, slot, null, timeLimitMs), timeLimitMs + 150);
    room.activeTurns[slot] = pt;

    // Emit ONLY to this player's own socket (opponent never sees this question!)
    this.io.to(member.socketId).emit('match:question', {
      turn,
      round: room.round,
      question: toPublicQuestion(q),
      timeLimitMs,
      serverSentAt: sentAt,
    });
  }

  private resolvePlayerTurn(room: RoomInternal, slot: Side, choice: number | null, elapsedMs: number) {
    const pt = room.activeTurns[slot];
    if (!pt || pt.resolved || !room.fighters || room.phase !== 'fighting') return;
    pt.resolved = true;
    if (pt.timer) clearTimeout(pt.timer);

    // Accumulate authoritative quiz performance for Knowledge Point (KP) scoring in Ranked Quick Matches
    const acc = room.rankStats[slot];
    acc.totalAnswered += 1;
    if (choice !== null && choice === pt.question.correct_index) {
      acc.totalCorrect += 1;
      if (pt.question.difficulty === 'easy') acc.easyCorrect += 1;
      else if (pt.question.difficulty === 'medium') acc.mediumCorrect += 1;
      else acc.hardCorrect += 1;
      const speedRatio = Math.max(0, Math.min(1, 1 - elapsedMs / Math.max(1, pt.timeLimitMs)));
      acc.speedRatioSum += speedRatio;
    }

    const res = resolveSingleActorTurn({
      actorSide: slot,
      p1: room.fighters.p1,
      p2: room.fighters.p2,
      p1Stats: this.store.getCharStats(room.fighters.p1.charId),
      p2Stats: this.store.getCharStats(room.fighters.p2.charId),
      difficulty: pt.question.difficulty,
      timeLimitMs: pt.timeLimitMs,
      correctIndex: pt.question.correct_index,
      explanation: pt.question.explanation,
      answer: { choice, elapsedMs },
    });

    room.fighters = { p1: res.p1, p2: res.p2 };

    // Send full resolution (with correctIndex/explanation) to the answering player,
    // and send combat-only visual update (without leaking question details) to the opponent!
    const actorMember = slot === 'p1' ? room.members.p1 : room.members.p2;
    const oppMember = slot === 'p1' ? room.members.p2 : room.members.p1;
    if (actorMember) {
      this.io.to(actorMember.socketId).emit('match:turn_result', { turn: pt.turn, actorSide: slot, resolution: res });
    }
    if (oppMember) {
      this.io.to(oppMember.socketId).emit('match:turn_result', {
        turn: pt.turn,
        actorSide: slot,
        resolution: { ...res, correctIndex: -1, explanation: undefined },
      });
    }

    if (res.matchWinner) {
      this.clearTurnTimers(room);
      if (room.roundInterval) clearInterval(room.roundInterval);
      room.phaseTimeout = setTimeout(() => {
        this.finishMatch(room, res.matchWinner!, 'ko');
      }, res.showcaseMs + 900);
    } else if (res.roundWinner) {
      this.clearTurnTimers(room);
      if (room.roundInterval) clearInterval(room.roundInterval);
      room.phaseTimeout = setTimeout(() => this.advanceRound(room), res.showcaseMs + 1300);
    } else {
      // Immediately queue the next private question for this player right after their Action Showcase!
      pt.nextTimeout = setTimeout(() => this.sendPrivateQuestion(room, slot), res.showcaseMs + 150);
    }
  }

  private advanceRound(room: RoomInternal) {
    if (!room.fighters || room.phase !== 'fighting') return;
    this.clearTurnTimers(room);
    room.round += 1;
    room.fighters = {
      p1: resetForNextRound(room.fighters.p1),
      p2: resetForNextRound(room.fighters.p2),
    };
    room.roundTimeLeft = COMBAT_CONFIG.ROUND_TIME_SEC;
    this.broadcastRoom(room);

    const startsInMs = 2400;
    this.io.to(room.code).emit('match:countdown', { round: room.round, startsInMs });
    room.phaseTimeout = setTimeout(() => {
      if (room.phase !== 'fighting') return;
      this.startRoundClock(room);
      this.sendPrivateQuestion(room, 'p1');
      this.sendPrivateQuestion(room, 'p2');
    }, startsInMs);
  }

  private finishMatch(
    room: RoomInternal,
    winner: Side | 'draw',
    reason: 'ko' | 'timeout' | 'forfeit',
    forfeitedSlot?: Side,
  ) {
    if (room.phase === 'result') return;
    this.clearTimers(room);
    room.quizzes = undefined;
    const durationSec = Math.max(1, Math.round((Date.now() - (room.matchStartedAt ?? Date.now())) / 1000));
    const totalMatchTurns = room.fighters ? (room.fighters.p1.answered || 0) + (room.fighters.p2.answered || 0) : 0;
    const isRanked = Boolean(room.isRankedMatch && !room.isPrivateRoom && room.matchSeq === 1);
    const matchId = `rm-${room.code}-${Math.max(1, room.matchSeq)}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    let rankPerf: { p1: RankMatchPerformance; p2: RankMatchPerformance } | undefined;
    let rankProofs: { p1: string; p2: string } | undefined;

    if (isRanked && room.fighters && room.members.p2) {
      const buildPerf = (slot: Side, oppElo: number): RankMatchPerformance => {
        const acc = room.rankStats[slot];
        const avgSpeedRatio = acc.totalCorrect > 0 ? Number((acc.speedRatioSum / acc.totalCorrect).toFixed(3)) : 0;
        return {
          matchId,
          easyCorrect: acc.easyCorrect,
          mediumCorrect: acc.mediumCorrect,
          hardCorrect: acc.hardCorrect,
          totalAnswered: acc.totalAnswered,
          totalCorrect: acc.totalCorrect,
          avgSpeedRatio,
          opponentHiddenElo: oppElo,
          totalMatchTurns,
          selfForfeit: reason === 'forfeit' && forfeitedSlot === slot,
          won: winner === slot,
          ...(winner === 'draw' ? { draw: true } : {}),
        };
      };
      const p1Perf = buildPerf('p1', room.members.p2.hiddenElo);
      const p2Perf = buildPerf('p2', room.members.p1.hiddenElo);
      rankPerf = { p1: p1Perf, p2: p2Perf };
      if (this.rankingService) {
        rankProofs = {
          p1: this.rankingService.signRankProof(room.members.p1.uid, p1Perf),
          p2: this.rankingService.signRankProof(room.members.p2.uid, p2Perf),
        };
      }
    }

    const matchEndPayload: OnlineMatchEndEvent | undefined = room.fighters
      ? {
          matchSeq: Math.max(1, room.matchSeq),
          matchId,
          winner,
          reason,
          p1: room.fighters.p1,
          p2: room.fighters.p2,
          durationSec,
          isPrivateRoom: room.isPrivateRoom,
          isRankedMatch: isRanked,
          totalMatchTurns,
          ...(rankPerf ? { rankPerf } : {}),
          ...(rankProofs ? { rankProofs } : {}),
        }
      : undefined;

    room.lastMatchResult = matchEndPayload;
    room.phase = 'result';
    // Emit match:end BEFORE room:update AND also embed lastMatchResult inside room:update so neither client can ever drop ResultScreen!
    if (matchEndPayload) {
      this.io.to(room.code).emit('match:end', matchEndPayload);
    }
    this.broadcastRoom(room);
  }

  private handleSocketDisconnect(socket: GameSocket) {
    const ref = this.socketRoom.get(socket.id);
    if (!ref) return;
    this.socketRoom.delete(socket.id);
    const room = this.rooms.get(ref.code);
    if (!room) return;
    const member = ref.slot === 'p1' ? room.members.p1 : room.members.p2;
    if (!member || member.socketId !== socket.id) return;

    member.connected = false;
    this.broadcastRoom(room);

    if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
    const expectedUid = member.uid;
    member.disconnectTimer = setTimeout(() => {
      this.finalizeMemberLeave(ref.code, ref.slot, expectedUid, true);
    }, DISCONNECT_GRACE_MS);
  }

  private leaveCurrentRoom(socket: GameSocket) {
    const ref = this.socketRoom.get(socket.id);
    if (!ref) return;
    this.socketRoom.delete(socket.id);
    socket.leave(ref.code);
    const room = this.rooms.get(ref.code);
    if (!room) return;
    const member = ref.slot === 'p1' ? room.members.p1 : room.members.p2;
    if (!member) return;
    this.finalizeMemberLeave(ref.code, ref.slot, member.uid, false);
  }

  private finalizeMemberLeave(code: string, slot: Side, uid: string, fromTimeout: boolean) {
    const room = this.rooms.get(code);
    if (!room) return;
    const member = slot === 'p1' ? room.members.p1 : room.members.p2;
    if (!member || member.uid !== uid) return;
    if (fromTimeout && member.connected) return;

    if (member.disconnectTimer) {
      clearTimeout(member.disconnectTimer);
      member.disconnectTimer = undefined;
    }
    this.socketRoom.delete(member.socketId);

    const wasFighting = room.phase === 'fighting' || room.phase === 'countdown';
    if (wasFighting && room.fighters) {
      const winner: Side = slot === 'p1' ? 'p2' : 'p1';
      this.pushChat(
        room,
        this.sysMsg(
          fromTimeout
            ? 'Đối thủ mất kết nối quá lâu — xử thắng mặc định!'
            : 'Đối thủ đã rời trận — xử thắng mặc định!',
        ),
      );
      this.finishMatch(room, winner, 'forfeit', slot);
    }

    if (slot === 'p1') {
      if (room.members.p2 && !wasFighting) {
        const promoted: MemberInternal = { ...room.members.p2, slot: 'p1', ready: false, charConfirmed: false };
        room.members = { p1: promoted, p2: null };
        room.hostSlot = 'p1';
        room.phase = 'waiting';
        if (promoted.connected) {
          this.socketRoom.set(promoted.socketId, { code: room.code, slot: 'p1' });
        }
        this.pushChat(room, this.sysMsg(`Chủ phòng đã rời đi. ${promoted.name} trở thành Chủ phòng mới.`));
        this.broadcastRoom(room);
      } else if (!room.members.p2 || !room.members.p2.connected) {
        this.destroyRoom(room);
      } else {
        room.members.p1.connected = false;
        this.broadcastRoom(room);
      }
    } else {
      if (!wasFighting) {
        const leftName = room.members.p2?.name ?? 'Khách';
        room.members.p2 = null;
        if (!room.members.p1.connected) {
          this.destroyRoom(room);
          return;
        }
        room.members.p1.ready = false;
        room.phase = 'waiting';
        room.unionArenas = computeUnionArenas(room.members.p1.unlockedArenas, [], room.field, this.store.catalog);
        this.pushChat(room, this.sysMsg(`${leftName} đã rời phòng.`));
        this.broadcastRoom(room);
      } else if (room.members.p2) {
        room.members.p2.connected = false;
        if (!room.members.p1.connected) {
          this.destroyRoom(room);
          return;
        }
        this.broadcastRoom(room);
      }
    }
  }

  private destroyRoom(room: RoomInternal) {
    this.clearTimers(room);
    if (room.members.p1.disconnectTimer) clearTimeout(room.members.p1.disconnectTimer);
    if (room.members.p2?.disconnectTimer) clearTimeout(room.members.p2.disconnectTimer);
    this.socketRoom.delete(room.members.p1.socketId);
    if (room.members.p2) this.socketRoom.delete(room.members.p2.socketId);
    this.rooms.delete(room.code);
  }

  private removeFromQueue(socketId: string) {
    const idx = this.quickQueue.findIndex((q) => q.socket.id === socketId);
    if (idx >= 0) this.quickQueue.splice(idx, 1);
  }

  private toOpponentInfo(p: OnlineProfilePayload): MatchFoundOpponentInfo {
    return {
      name: sanitizeDisplayName(String(p.name || 'Võ Sĩ'), 'Võ Sĩ'),
      avatar: String(p.avatar || '').slice(0, 512),
      level: Math.max(1, Math.min(50, Number(p.level) || 1)),
      equippedTitleId: typeof p.equippedTitleId === 'string' ? p.equippedTitleId.slice(0, 64) : null,
      rankBadge: p.isGuest ? null : (p.rankBadge ?? null),
    };
  }

  private clearPendingMatch(pm: PendingMatchInternal) {
    pm.resolved = true;
    clearTimeout(pm.timer);
    this.pendingMatches.delete(pm.matchId);
    if (this.socketPendingMatch.get(pm.first.socket.id) === pm.matchId) {
      this.socketPendingMatch.delete(pm.first.socket.id);
    }
    if (this.socketPendingMatch.get(pm.second.socket.id) === pm.matchId) {
      this.socketPendingMatch.delete(pm.second.socket.id);
    }
  }

  private handlePendingMatchTimeout(matchId: string) {
    const pm = this.pendingMatches.get(matchId);
    if (!pm || pm.resolved) return;
    this.clearPendingMatch(pm);
    if (pm.first.socket.connected) {
      pm.first.socket.emit('match:cancelled', { matchId, reason: 'timeout' });
    }
    if (pm.second.socket.connected) {
      pm.second.socket.emit('match:cancelled', { matchId, reason: 'timeout' });
    }
  }

  private cancelPendingMatchForSocket(socketId: string, actorReason: 'self_declined' | 'opponent_disconnected') {
    const matchId = this.socketPendingMatch.get(socketId);
    if (!matchId) return;
    const pm = this.pendingMatches.get(matchId);
    if (!pm || pm.resolved) {
      this.socketPendingMatch.delete(socketId);
      return;
    }
    this.clearPendingMatch(pm);
    const isFirst = pm.first.socket.id === socketId;
    const actor = isFirst ? pm.first : pm.second;
    const other = isFirst ? pm.second : pm.first;
    if (actorReason === 'self_declined' && actor.socket.connected) {
      actor.socket.emit('match:cancelled', { matchId, reason: 'self_declined' });
    }
    if (other.socket.connected) {
      other.socket.emit('match:cancelled', {
        matchId,
        reason: actorReason === 'opponent_disconnected' ? 'opponent_disconnected' : 'opponent_declined',
      });
    }
  }

  private handlePendingMatchAccept(socketId: string, matchId: string) {
    const pm = this.pendingMatches.get(matchId);
    if (!pm || pm.resolved) return;
    const isFirst = pm.first.socket.id === socketId;
    const isSecond = pm.second.socket.id === socketId;
    if (!isFirst && !isSecond) return;

    if (isFirst) pm.firstAccepted = true;
    else pm.secondAccepted = true;

    if (pm.firstAccepted && pm.secondAccepted) {
      this.clearPendingMatch(pm);
      if (!pm.first.socket.connected || !pm.second.socket.connected) {
        if (pm.first.socket.connected) {
          pm.first.socket.emit('match:cancelled', { matchId, reason: 'opponent_disconnected' });
        }
        if (pm.second.socket.connected) {
          pm.second.socket.emit('match:cancelled', { matchId, reason: 'opponent_disconnected' });
        }
        return;
      }
      this.finalizeMatchedRoom(pm.first, pm.second);
      return;
    }

    if (pm.first.socket.connected) {
      pm.first.socket.emit('match:found_update', {
        matchId,
        myAccepted: pm.firstAccepted,
        opponentAccepted: pm.secondAccepted,
      });
    }
    if (pm.second.socket.connected) {
      pm.second.socket.emit('match:found_update', {
        matchId,
        myAccepted: pm.secondAccepted,
        opponentAccepted: pm.firstAccepted,
      });
    }
  }

  private finalizeMatchedRoom(first: QueueEntry, second: QueueEntry) {
    const now = Date.now();
    const code = this.generateCode();
    const p1 = this.makeMember('p1', first.socket.id, first.profile, first.hiddenElo);
    const p2 = this.makeMember('p2', second.socket.id, second.profile, second.hiddenElo);
    const field: FieldId = 'vietnam';
    const room: RoomInternal = {
      code,
      phase: 'waiting',
      hostSlot: 'p1',
      isPrivateRoom: false,
      isRankedMatch: true,
      members: { p1, p2 },
      field,
      unionArenas: computeUnionArenas(p1.unlockedArenas, p2.unlockedArenas, field, this.store.catalog),
      arenaId: null,
      chat: [
        this.sysMsg(
          `Ghép trận Xếp Hạng thành công! ${p1.name} (Chủ phòng) vs ${p2.name}. Hãy bàn luận và bấm Sẵn sàng!`,
        ),
      ],
      round: 1,
      roundTimeLeft: COMBAT_CONFIG.ROUND_TIME_SEC,
      activeTurns: {},
      turnCounters: { p1: 0, p2: 0 },
      rankStats: this.emptyRankStats(),
      matchSeq: 0,
      lastActivityAt: now,
    };

    this.rooms.set(code, room);
    this.socketRoom.set(first.socket.id, { code, slot: 'p1' });
    this.socketRoom.set(second.socket.id, { code, slot: 'p2' });
    first.socket.join(code);
    second.socket.join(code);
    const snap = this.snapshot(room);
    first.socket.emit('room:matched', { room: snap, slot: 'p1' });
    second.socket.emit('room:matched', { room: snap, slot: 'p2' });
  }

  /**
   * Pairs waiting Quick Match players by closest Hidden ELO within dynamic tolerance.
   * Sends a 10-second Match Found confirmation modal to both players before creating the Ranked room.
   */
  private tryMatchQuickQueue(triggerSocketId?: string): MatchFoundEvent | null {
    // Prune disconnected sockets first
    for (let i = this.quickQueue.length - 1; i >= 0; i--) {
      if (!this.quickQueue[i].socket.connected) {
        this.quickQueue.splice(i, 1);
      }
    }

    let triggerProposal: MatchFoundEvent | null = null;
    const now = Date.now();

    while (this.quickQueue.length >= 2) {
      let bestI = -1;
      let bestJ = -1;
      let bestDiff = Number.POSITIVE_INFINITY;
      let bestEarliest = Number.POSITIVE_INFINITY;

      for (let i = 0; i < this.quickQueue.length; i++) {
        const a = this.quickQueue[i];
        for (let j = i + 1; j < this.quickQueue.length; j++) {
          const b = this.quickQueue[j];
          if (a.socket.id === b.socket.id) continue;
          if (a.profile.uid && b.profile.uid && a.profile.uid === b.profile.uid) continue;

          const diff = Math.abs(a.hiddenElo - b.hiddenElo);
          const maxWaitSec = Math.max((now - a.queuedAt) / 1000, (now - b.queuedAt) / 1000);
          const tolerance = getEloMatchTolerance(maxWaitSec, this.quickQueue.length);
          if (diff > tolerance) continue;

          const earliest = Math.min(a.queuedAt, b.queuedAt);
          if (diff < bestDiff || (diff === bestDiff && earliest < bestEarliest)) {
            bestDiff = diff;
            bestEarliest = earliest;
            bestI = i;
            bestJ = j;
          }
        }
      }

      if (bestI < 0 || bestJ < 0) break;

      const entryB = this.quickQueue.splice(bestJ, 1)[0];
      const entryA = this.quickQueue.splice(bestI, 1)[0];
      // Earlier-queued player becomes Host (p1) once both accept
      const [first, second] = entryA.queuedAt <= entryB.queuedAt ? [entryA, entryB] : [entryB, entryA];

      const matchId = `pm-${crypto.randomBytes(6).toString('hex')}`;
      const expiresAt = now + MATCH_CONFIRM_TIMEOUT_MS;
      const timer = setTimeout(() => this.handlePendingMatchTimeout(matchId), MATCH_CONFIRM_TIMEOUT_MS);
      const pm: PendingMatchInternal = {
        matchId,
        first,
        second,
        firstAccepted: false,
        secondAccepted: false,
        expiresAt,
        timeoutMs: MATCH_CONFIRM_TIMEOUT_MS,
        timer,
        resolved: false,
      };
      this.pendingMatches.set(matchId, pm);
      this.socketPendingMatch.set(first.socket.id, matchId);
      this.socketPendingMatch.set(second.socket.id, matchId);

      const proposalForFirst: MatchFoundEvent = {
        matchId,
        expiresAt,
        timeoutMs: MATCH_CONFIRM_TIMEOUT_MS,
        opponent: this.toOpponentInfo(second.profile),
        myAccepted: false,
        opponentAccepted: false,
      };
      const proposalForSecond: MatchFoundEvent = {
        matchId,
        expiresAt,
        timeoutMs: MATCH_CONFIRM_TIMEOUT_MS,
        opponent: this.toOpponentInfo(first.profile),
        myAccepted: false,
        opponentAccepted: false,
      };

      first.socket.emit('match:found', proposalForFirst);
      second.socket.emit('match:found', proposalForSecond);

      if (triggerSocketId && first.socket.id === triggerSocketId) {
        triggerProposal = proposalForFirst;
      } else if (triggerSocketId && second.socket.id === triggerSocketId) {
        triggerProposal = proposalForSecond;
      }
    }

    return triggerProposal;
  }

  private emptyRankStats(): { p1: SlotPerfAccumulator; p2: SlotPerfAccumulator } {
    return {
      p1: { easyCorrect: 0, mediumCorrect: 0, hardCorrect: 0, totalAnswered: 0, totalCorrect: 0, speedRatioSum: 0 },
      p2: { easyCorrect: 0, mediumCorrect: 0, hardCorrect: 0, totalAnswered: 0, totalCorrect: 0, speedRatioSum: 0 },
    };
  }

  private clearTurnTimers(room: RoomInternal) {
    for (const s of ['p1', 'p2'] as const) {
      const pt = room.activeTurns[s];
      if (pt?.timer) clearTimeout(pt.timer);
      if (pt?.nextTimeout) clearTimeout(pt.nextTimeout);
      room.activeTurns[s] = undefined;
    }
  }

  private clearTimers(room: RoomInternal) {
    this.clearTurnTimers(room);
    if (room.roundInterval) clearInterval(room.roundInterval);
    if (room.phaseTimeout) clearTimeout(room.phaseTimeout);
    room.roundInterval = undefined;
    room.phaseTimeout = undefined;
  }

  private getContext(socketId: string): { room: RoomInternal; slot: Side; member: MemberInternal } | null {
    const ref = this.socketRoom.get(socketId);
    if (!ref) return null;
    const room = this.rooms.get(ref.code);
    if (!room) return null;
    const member = ref.slot === 'p1' ? room.members.p1 : room.members.p2;
    if (!member) return null;
    return { room, slot: ref.slot, member };
  }

  private makeMember(slot: Side, socketId: string, p: OnlineProfilePayload, hiddenElo: number): MemberInternal {
    return {
      slot,
      socketId,
      hiddenElo,
      uid: String(p.uid || socketId).slice(0, 64),
      name: sanitizeDisplayName(String(p.name || 'Võ Sĩ'), 'Võ Sĩ'),
      avatar: String(p.avatar || '').slice(0, 512),
      level: Math.max(1, Math.min(50, Number(p.level) || 1)),
      lang: normalizeLanguage(p.lang),
      isGuest: Boolean(p.isGuest),
      equippedTitleId: typeof p.equippedTitleId === 'string' ? p.equippedTitleId.slice(0, 64) : null,
      rankBadge: p.isGuest ? null : (p.rankBadge ?? null),
      ready: false,
      charId: null,
      charConfirmed: false,
      unlockedChars: Array.isArray(p.unlockedChars) ? p.unlockedChars : [],
      unlockedArenas: Array.isArray(p.unlockedArenas) ? p.unlockedArenas : [],
      connected: true,
      blockedUids: new Set<string>(),
      chatHistoryMs: [],
    };
  }

  private pushChat(room: RoomInternal, msg: ChatMessage) {
    room.lastActivityAt = Date.now();
    room.chat.push(msg);
    if (room.chat.length > 60) room.chat.shift();
    if (msg.senderSlot === 'system' || !msg.senderUid) {
      this.io.to(room.code).emit('room:chat', msg);
      return;
    }
    const members = [room.members.p1, room.members.p2].filter((m): m is MemberInternal => Boolean(m && m.connected));
    for (const recipient of members) {
      if (recipient.uid !== msg.senderUid && recipient.blockedUids.has(msg.senderUid)) {
        continue;
      }
      this.io.to(recipient.socketId).emit('room:chat', msg);
    }
  }

  private sysMsg(text: string): ChatMessage {
    return { id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, senderSlot: 'system', senderName: 'Hệ thống', text, ts: Date.now() };
  }

  private snapshot(room: RoomInternal): RoomSnapshot {
    const strip = (m: MemberInternal): RoomMember => {
      const { socketId: _s, disconnectTimer: _t, blockedUids: _b, chatHistoryMs: _c, hiddenElo: _e, ...pub } = m;
      return pub;
    };
    return {
      code: room.code,
      phase: room.phase,
      hostSlot: room.hostSlot,
      isPrivateRoom: room.isPrivateRoom,
      isRankedMatch: room.isRankedMatch,
      members: { p1: strip(room.members.p1), p2: room.members.p2 ? strip(room.members.p2) : null },
      field: room.field,
      unionArenas: room.unionArenas,
      arenaId: room.arenaId,
      chat: room.chat.slice(-40),
      round: room.round,
      roundTimeLeft: room.roundTimeLeft,
      fighters: room.fighters,
      lastMatchResult: room.lastMatchResult,
    };
  }

  private broadcastRoom(room: RoomInternal) {
    room.lastActivityAt = Date.now();
    this.io.to(room.code).emit('room:update', this.snapshot(room));
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(code)) return code;
    }
    return `VN${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }
}
