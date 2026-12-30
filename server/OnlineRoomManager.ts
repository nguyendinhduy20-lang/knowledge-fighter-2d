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
  OnlineMatchEndEvent,
  OnlineQuestionEvent,
  RoomMember,
  RoomPhase,
  RoomSnapshot,
  ServerToClientEvents,
} from '../shared/protocol';
import { createMathQuizEngine, QuizEngine, toPublicQuestion } from '../shared/quiz';
import type { Question } from '../shared/types';
import type { ServerDataStore } from './dataStore';
import type { PersistUgcReportFn } from './playerApi';

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type GameIO = Server<ClientToServerEvents, ServerToClientEvents>;

const DISCONNECT_GRACE_MS = 60_000;
const IDLE_ROOM_TTL_MS = 15 * 60_000;
const CHAT_RATE_WINDOW_MS = 10_000;
const CHAT_RATE_MAX_MSGS = 6;

interface MemberInternal extends RoomMember {
  socketId: string;
  disconnectTimer?: NodeJS.Timeout;
  blockedUids: Set<string>;
  chatHistoryMs: number[];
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
  roundInterval?: NodeJS.Timeout;
  phaseTimeout?: NodeJS.Timeout;
  matchStartedAt?: number;
  matchSeq: number;
  lastMatchResult?: OnlineMatchEndEvent;
  lastActivityAt: number;
}

interface QueueEntry {
  socket: GameSocket;
  profile: MemberPayload;
}

interface MemberPayload {
  uid: string;
  name: string;
  avatar: string;
  level: number;
  lang?: Language;
  equippedTitleId?: string | null;
  unlockedChars: string[];
  unlockedArenas: string[];
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class OnlineRoomManager {
  private readonly rooms = new Map<string, RoomInternal>();
  private readonly socketRoom = new Map<string, { code: string; slot: Side }>();
  private readonly quickQueue: QueueEntry[] = [];

  constructor(
    private readonly io: GameIO,
    private readonly store: ServerDataStore,
    private readonly persistUgcReport?: PersistUgcReportFn,
  ) {
    // Periodic cleanup of disconnected queue entries & idle/abandoned rooms so 500+ concurrent rooms stay lean in 512 MiB RAM
    const janitor = setInterval(() => this.pruneIdleResources(), 60_000);
    janitor.unref();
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
        this.leaveCurrentRoom(socket);
        this.removeFromQueue(socket.id);
        const code = this.generateCode();
        const p1 = this.makeMember('p1', socket.id, payload.profile);
        const field: FieldId = 'vietnam';
        const room: RoomInternal = {
          code,
          phase: 'waiting',
          hostSlot: 'p1',
          isPrivateRoom: true,
          members: { p1, p2: null },
          field,
          unionArenas: computeUnionArenas(p1.unlockedArenas, [], field, this.store.catalog),
          arenaId: null,
          chat: [this.sysMsg(`Phòng ${code} đã tạo. Chia sẻ mã cho bạn bè để vào đấu!`)],
          round: 1,
          roundTimeLeft: COMBAT_CONFIG.ROUND_TIME_SEC,
          activeTurns: {},
          turnCounters: { p1: 0, p2: 0 },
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

        this.leaveCurrentRoom(socket);
        this.removeFromQueue(socket.id);

        const p2 = this.makeMember('p2', socket.id, payload.profile);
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

    socket.on('room:quick_match', (payload, cb) => {
      this.leaveCurrentRoom(socket);
      this.removeFromQueue(socket.id);

      while (this.quickQueue.length > 0) {
        const other = this.quickQueue.shift()!;
        if (!other.socket.connected || other.socket.id === socket.id) continue;
        const code = this.generateCode();
        const p1 = this.makeMember('p1', other.socket.id, other.profile);
        const p2 = this.makeMember('p2', socket.id, payload.profile);
        const field: FieldId = 'vietnam';
        const room: RoomInternal = {
          code,
          phase: 'waiting',
          hostSlot: 'p1',
          isPrivateRoom: false,
          members: { p1, p2 },
          field,
          unionArenas: computeUnionArenas(p1.unlockedArenas, p2.unlockedArenas, field, this.store.catalog),
          arenaId: null,
          chat: [this.sysMsg(`Ghép trận thành công! ${p1.name} (Chủ phòng) vs ${p2.name}. Hãy bàn luận và bấm Sẵn sàng!`)],
          round: 1,
          roundTimeLeft: COMBAT_CONFIG.ROUND_TIME_SEC,
          activeTurns: {},
          turnCounters: { p1: 0, p2: 0 },
          matchSeq: 0,
          lastActivityAt: Date.now(),
        };
        this.rooms.set(code, room);
        this.socketRoom.set(other.socket.id, { code, slot: 'p1' });
        this.socketRoom.set(socket.id, { code, slot: 'p2' });
        other.socket.join(code);
        socket.join(code);
        const snap = this.snapshot(room);
        other.socket.emit('room:matched', { room: snap, slot: 'p1' });
        cb({ ok: true, status: 'matched', room: snap, slot: 'p2' });
        return;
      }

      this.quickQueue.push({ socket, profile: payload.profile });
      cb({ ok: true, status: 'queued' });
    });

    socket.on('room:cancel_queue', () => this.removeFromQueue(socket.id));

    socket.on('room:leave', () => {
      this.removeFromQueue(socket.id);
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

    socket.on('room:sync_unlocks', ({ unlockedChars, unlockedArenas, equippedTitleId, lang }) => {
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
      this.pushChat(room, this.sysMsg('Đã quay lại phòng chờ cho ván tái đấu!'));
      this.broadcastRoom(room);
    });

    socket.on('disconnect', () => {
      this.removeFromQueue(socket.id);
      this.handleSocketDisconnect(socket);
    });
  }

  private startMatch(room: RoomInternal) {
    if (!room.members.p2 || !room.members.p1.charId || !room.members.p2.charId) return;
    this.clearTimers(room);
    room.phase = 'countdown';
    room.matchSeq += 1;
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

  private finishMatch(room: RoomInternal, winner: Side | 'draw', reason: 'ko' | 'timeout' | 'forfeit') {
    if (room.phase === 'result') return;
    this.clearTimers(room);
    room.quizzes = undefined;
    const durationSec = Math.max(1, Math.round((Date.now() - (room.matchStartedAt ?? Date.now())) / 1000));
    const matchEndPayload: OnlineMatchEndEvent | undefined = room.fighters
      ? {
          matchSeq: Math.max(1, room.matchSeq),
          winner,
          reason,
          p1: room.fighters.p1,
          p2: room.fighters.p2,
          durationSec,
          isPrivateRoom: room.isPrivateRoom,
          totalMatchTurns: (room.fighters.p1.answered || 0) + (room.fighters.p2.answered || 0),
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
      this.finishMatch(room, winner, 'forfeit');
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

  private makeMember(slot: Side, socketId: string, p: MemberPayload): MemberInternal {
    return {
      slot,
      socketId,
      uid: String(p.uid || socketId).slice(0, 64),
      name: sanitizeDisplayName(String(p.name || 'Võ Sĩ'), 'Võ Sĩ'),
      avatar: String(p.avatar || '').slice(0, 512),
      level: Math.max(1, Math.min(50, Number(p.level) || 1)),
      lang: normalizeLanguage(p.lang),
      equippedTitleId: typeof p.equippedTitleId === 'string' ? p.equippedTitleId.slice(0, 64) : null,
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
      const { socketId: _s, disconnectTimer: _t, blockedUids: _b, chatHistoryMs: _c, ...pub } = m;
      return pub;
    };
    return {
      code: room.code,
      phase: room.phase,
      hostSlot: room.hostSlot,
      isPrivateRoom: room.isPrivateRoom,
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
