import type { FighterState, Side, TurnResolution } from './combat';
export type { Side };
import type { FieldId } from './fields';
import type { Language } from './i18n';
import type { UgcReportReason } from './moderation';
export type { UgcReportReason };
import type { PublicRankBadgeInfo, RankMatchPerformance } from './ranking';
import type { PublicQuestion } from './types';

export type RoomPhase =
  | 'waiting'       // Waiting for guest or ready-up in room lobby
  | 'select_field'  // Host chooses knowledge field (synced live to guest)
  | 'select_char'   // Both players pick from their own unlocked fighters
  | 'select_arena'  // Host (or consensus) picks from UNION of both players' unlocked arenas
  | 'countdown'     // 3-2-1-CHIẾN!
  | 'fighting'      // Active battle
  | 'result';       // Match result

export interface RoomMember {
  slot: Side;
  uid: string;
  name: string;
  avatar: string;
  level: number;
  lang?: Language;
  isGuest?: boolean;
  equippedTitleId?: string | null;
  rankBadge?: PublicRankBadgeInfo | null;
  ready: boolean;
  charId: string | null;
  charConfirmed: boolean;
  unlockedChars: string[];
  unlockedArenas: string[];
  connected: boolean;
}

export interface ChatMessage {
  id: string;
  senderSlot: Side | 'system';
  senderUid?: string;
  senderName: string;
  text: string;
  censored?: boolean;
  ts: number;
}

export interface UgcReportPayload {
  targetUid: string;
  targetName: string;
  reason: UgcReportReason;
  messageId?: string;
  messageText?: string;
  details?: string;
}

export interface RoomSnapshot {
  code: string;
  phase: RoomPhase;
  hostSlot: Side;
  isPrivateRoom?: boolean;
  /** True ONLY for match #1 of an Online Quick Match pairing (false for private rooms & Quick Match rematches). */
  isRankedMatch?: boolean;
  members: { p1: RoomMember; p2: RoomMember | null };
  field: FieldId;
  unionArenas: string[]; // Union of unlocked arenas in the selected field
  arenaId: string | null;
  chat: ChatMessage[];
  round: number;
  roundTimeLeft: number;
  fighters?: { p1: FighterState; p2: FighterState };
  /** Persisted match end payload while phase === 'result' so neither client can ever drop the result screen. */
  lastMatchResult?: OnlineMatchEndEvent;
}

export interface OnlineQuestionEvent {
  turn: number;
  round: number;
  question: PublicQuestion;
  timeLimitMs: number;
  serverSentAt: number;
}

export interface OnlineMatchEndEvent {
  matchSeq: number;
  matchId?: string;
  winner: Side | 'draw';
  reason: 'ko' | 'timeout' | 'forfeit';
  p1: FighterState;
  p2: FighterState;
  durationSec: number;
  isPrivateRoom?: boolean;
  isRankedMatch?: boolean;
  totalMatchTurns?: number;
  /** Server-authoritative quiz performance & HMAC proof per slot for Ranked Quick Matches. */
  rankPerf?: { p1: RankMatchPerformance; p2: RankMatchPerformance };
  rankProofs?: { p1: string; p2: string };
}

export interface OnlineProfilePayload {
  uid: string;
  name: string;
  avatar: string;
  level: number;
  lang?: Language;
  isGuest?: boolean;
  equippedTitleId?: string | null;
  rankBadge?: PublicRankBadgeInfo | null;
  unlockedChars: string[];
  unlockedArenas: string[];
}

export interface MatchFoundOpponentInfo {
  name: string;
  avatar: string;
  level: number;
  equippedTitleId?: string | null;
  rankBadge?: PublicRankBadgeInfo | null;
}

export interface MatchFoundEvent {
  matchId: string;
  expiresAt: number;
  timeoutMs: number;
  opponent: MatchFoundOpponentInfo;
  myAccepted: boolean;
  opponentAccepted: boolean;
}

export interface MatchCancelledEvent {
  matchId: string;
  reason: 'self_declined' | 'opponent_declined' | 'timeout' | 'opponent_disconnected';
}

export interface ClientToServerEvents {
  'room:create': (
    payload: { profile: OnlineProfilePayload },
    cb: (res: { ok: true; room: RoomSnapshot; slot: Side } | { ok: false; error: string }) => void,
  ) => void;
  'room:join': (
    payload: { code: string; profile: OnlineProfilePayload },
    cb: (res: { ok: true; room: RoomSnapshot; slot: Side } | { ok: false; error: string }) => void,
  ) => void;
  'room:rejoin': (
    payload: { code: string; uid: string; lang?: Language },
    cb: (
      res:
        | { ok: true; room: RoomSnapshot; slot: Side; activeQuestion?: OnlineQuestionEvent }
        | { ok: false; error: string },
    ) => void,
  ) => void;
  'room:quick_match': (
    payload: { profile: OnlineProfilePayload },
    cb: (
      res:
        | { ok: true; status: 'queued' | 'match_found' | 'matched'; proposal?: MatchFoundEvent; room?: RoomSnapshot; slot?: Side }
        | { ok: false; error: string },
    ) => void,
  ) => void;
  'room:cancel_queue': () => void;
  'match:accept': (payload: { matchId: string }) => void;
  'match:decline': (payload: { matchId: string }) => void;
  'room:leave': () => void;
  'room:chat': (text: string) => void;
  'room:ready': (ready: boolean) => void;
  'room:select_field': (field: FieldId) => void;
  'room:confirm_field': () => void;
  'room:select_char': (payload: { charId: string; confirmed?: boolean }) => void;
  'room:select_arena': (payload: { arenaId: string; confirmed?: boolean }) => void;
  'room:sync_unlocks': (payload: { unlockedChars: string[]; unlockedArenas: string[]; equippedTitleId?: string | null; lang?: Language; rankBadge?: PublicRankBadgeInfo | null }) => void;
  'room:set_lang': (lang: Language) => void;
  'room:block_user': (payload: { targetUid: string; blocked: boolean }) => void;
  'room:report_user': (
    payload: UgcReportPayload,
    cb: (res: { ok: true; reportId: string } | { ok: false; error: string }) => void,
  ) => void;
  'match:answer': (payload: { turn: number; choice: number }) => void;
  'room:rematch': () => void;
}

export interface ServerToClientEvents {
  'room:update': (room: RoomSnapshot) => void;
  'room:matched': (payload: { room: RoomSnapshot; slot: Side }) => void;
  'match:found': (payload: MatchFoundEvent) => void;
  'match:found_update': (payload: { matchId: string; myAccepted: boolean; opponentAccepted: boolean }) => void;
  'match:cancelled': (payload: MatchCancelledEvent) => void;
  'room:chat': (msg: ChatMessage) => void;
  'room:moderation_notice': (payload: { level: 'warn' | 'blocked'; message: string }) => void;
  'room:error': (msg: string) => void;
  'match:countdown': (payload: { round: number; startsInMs: number }) => void;
  'match:question': (payload: OnlineQuestionEvent) => void;
  'match:opponent_answered': (payload: { slot: Side; remainingMs: number }) => void;
  'match:turn_result': (payload: { turn: number; actorSide: Side; resolution: TurnResolution }) => void;
  'match:round_tick': (payload: { roundTimeLeft: number }) => void;
  'match:end': (payload: OnlineMatchEndEvent) => void;
}
