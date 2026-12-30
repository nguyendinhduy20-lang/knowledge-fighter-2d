import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COMBAT_CONFIG,
  createFighterState,
  resetForNextRound,
  resolveTimeoutRound,
  resolveTurn,
  type FighterState,
  type Side,
  type TurnResolution,
} from '@shared/combat';
import { FIELD_MAP, isProceduralField, type FieldId } from '@shared/fields';
import type { OnlineQuestionEvent } from '@shared/protocol';
import { createMathQuizEngine, QuizEngine, toPublicQuestion } from '@shared/quiz';
import type { ArenaDef, CharacterDef, PublicQuestion, Question } from '@shared/types';
import type { MatchSummary } from '@shared/economy';
import { ArenaCanvas } from '../engine/ArenaCanvas';
import { CombatAIController } from '../engine/CombatAI';
import { assetLoader, resolveAvatarUrl } from '../engine/AssetLoader';
import { soundEngine } from '../engine/SoundEngine';
import { CombatHUD, type HudHpDelta } from '../components/CombatHUD';
import { QuizOverlay } from '../components/QuizOverlay';
import {
  CombatCallouts,
  type ActiveCalloutItem,
  type CutinBannerState,
  type DamagePopup,
} from '../components/CombatCallouts';
import { getOnlineSocket } from '../services/OnlineClient';
import { useLanguage } from '../services/LanguageContext';
import { AudioSettingsControl } from '../components/AudioSettingsControl';
import { TitleBadge } from '../components/TitleBadge';

interface BattleScreenProps {
  mode: 'offline' | 'online';
  mySlot: Side;
  field: FieldId;
  arena: ArenaDef;
  p1Char: CharacterDef;
  p2Char: CharacterDef;
  p1Name: string;
  p2Name: string;
  p1TitleId?: string | null;
  p2TitleId?: string | null;
  muted: boolean;
  syncedFighters?: { p1: FighterState; p2: FighterState };
  syncedRound?: number;
  syncedRoundTimeLeft?: number;
  recoveredQuestion?: OnlineQuestionEvent | null;
  reconnecting?: boolean;
  opponentDisconnected?: boolean;
  onToggleMute: () => void;
  onFinish: (summary: MatchSummary) => void;
  onForfeit: () => void;
}

export const BattleScreen: React.FC<BattleScreenProps> = ({
  mode,
  mySlot,
  field,
  arena,
  p1Char,
  p2Char,
  p1Name,
  p2Name,
  p1TitleId,
  p2TitleId,
  muted,
  syncedFighters,
  syncedRound,
  syncedRoundTimeLeft,
  recoveredQuestion,
  reconnecting = false,
  opponentDisconnected = false,
  onToggleMute,
  onFinish,
  onForfeit,
}) => {
  const { lang, t, fieldText } = useLanguage();
  const langRef = useRef(lang);
  langRef.current = lang;
  const fieldDef = FIELD_MAP[field];
  const fieldTexts = fieldText(fieldDef);
  const controller = useMemo(() => new CombatAIController(), []);

  const [p1, setP1] = useState<FighterState>(() => createFighterState('p1', p1Char.id));
  const [p2, setP2] = useState<FighterState>(() => createFighterState('p2', p2Char.id));
  const p1Ref = useRef(p1);
  const p2Ref = useRef(p2);
  p1Ref.current = p1;
  p2Ref.current = p2;

  const [round, setRound] = useState(1);
  const roundRef = useRef(1);
  const [roundTimeLeft, setRoundTimeLeft] = useState<number>(COMBAT_CONFIG.ROUND_TIME_SEC);
  const [countdownLabel, setCountdownLabel] = useState<string | null>(() => (lang === 'en' ? 'ROUND 1' : 'HIỆP 1'));
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const [offlineLoadError, setOfflineLoadError] = useState<string | null>(null);
  const [offlineRetry, setOfflineRetry] = useState(0);

  // Private quiz state (ONLY my own question is ever rendered)
  const [question, setQuestion] = useState<PublicQuestion | null>(null);
  const [turnNum, setTurnNum] = useState(0);
  const [timeLimitMs, setTimeLimitMs] = useState<number>(COMBAT_CONFIG.QUESTION_TIME_MS.medium);
  const [timeRemainingMs, setTimeRemainingMs] = useState<number>(COMBAT_CONFIG.QUESTION_TIME_MS.medium);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [correctIndex, setCorrectIndex] = useState<number | null>(null);
  const [explanation, setExplanation] = useState<string | undefined>(undefined);
  const [showcaseMode, setShowcaseMode] = useState(false);

  // Visual callouts, arena damage popups, Total HP bar loss deltas, and brief comic speed-lines
  const [p1Hit, setP1Hit] = useState(false);
  const [p2Hit, setP2Hit] = useState(false);
  const [callouts, setCallouts] = useState<ActiveCalloutItem[]>([]);
  const [damages, setDamages] = useState<DamagePopup[]>([]);
  const [hpDeltas, setHpDeltas] = useState<HudHpDelta[]>([]);
  const [cutin, setCutin] = useState<CutinBannerState | null>(null);
  const [speedLinesKey, setSpeedLinesKey] = useState(0);

  const fxIdRef = useRef(1);
  const matchStartRef = useRef(Date.now());
  const finishedRef = useRef(false);
  const neutralGuardCountRef = useRef(0);
  const quizRef = useRef<QuizEngine | null>(null);
  const activeFullQRef = useRef<Question | null>(null);
  const qStartRef = useRef(0);
  const qDeadlineRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) clearTimeout(id);
    timersRef.current = [];
  }, []);

  const pushCallout = useCallback(
    (type: ActiveCalloutItem['type'], text?: string) => {
      const id = fxIdRef.current++;
      setCallouts((prev) => [...prev.slice(-2), { id, type, text }]);
      if (type === 'PERFECT' || type === 'KO') {
        setSpeedLinesKey((k) => k + 1);
      }
      schedule(() => {
        setCallouts((prev) => prev.filter((x) => x.id !== id));
      }, 1050);
    },
    [schedule],
  );

  const pushDamageEffects = useCallback(
    (defenderSide: Side, damage: number, crit: boolean, ult: boolean, moveName?: string) => {
      const isDealing = defenderSide !== mySlot;
      const arenaId = fxIdRef.current++;
      const dx = Math.round((Math.random() - 0.5) * 48); // ±24px parabolic scatter
      setDamages((prev) => [...prev, { id: arenaId, side: defenderSide, damage, crit, ult, isDealing, moveName, dx }]);
      schedule(() => {
        setDamages((prev) => prev.filter((x) => x.id !== arenaId));
      }, 1420);

      // Simultaneous floating text directly off the Total HP Bar
      const hudId = fxIdRef.current++;
      setHpDeltas((prev) => [
        ...prev,
        { id: hudId, side: defenderSide, amount: damage, crit, ult, isMine: defenderSide === mySlot },
      ]);
      schedule(() => {
        setHpDeltas((prev) => prev.filter((x) => x.id !== hudId));
      }, 1420);
    },
    [mySlot, schedule],
  );

  const emitFinishSummary = useCallback(
    (
      winner: Side | 'draw',
      finalP1: FighterState,
      finalP2: FighterState,
      durationSec?: number,
      endReason: 'ko' | 'timeout' = 'ko',
    ) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      soundEngine.stopBGM();
      const me = mySlot === 'p1' ? finalP1 : finalP2;
      const opp = mySlot === 'p1' ? finalP2 : finalP1;
      const won = winner === mySlot;
      soundEngine.playVictory(won);
      onFinish({
        field,
        mode,
        won,
        answered: me.answered,
        correct: me.correct,
        maxCombo: me.maxCombo,
        perfectHits: me.perfectHits,
        ultimatesUsed: me.ultimatesUsed,
        roundsWon: me.roundsWon,
        roundsLost: opp.roundsWon,
        charId: mySlot === 'p1' ? p1Char.id : p2Char.id,
        opponentCharId: mySlot === 'p1' ? p2Char.id : p1Char.id,
        arenaId: arena.id,
        opponentName: mySlot === 'p1' ? p2Name : p1Name,
        durationSec: durationSec ?? Math.max(1, Math.round((Date.now() - matchStartRef.current) / 1000)),
        endReason,
        totalMatchTurns: finalP1.answered + finalP2.answered,
        criticalHits: me.critHits ?? 0,
        counterHits: me.counterHits ?? 0,
        armorBreaks: me.armorBreaks ?? 0,
        defenseOrHealTriggers: (me.defenseOrHealTriggers ?? 0) + neutralGuardCountRef.current,
        comboX3Triggers: me.comboX3Triggers ?? 0,
        minHpPct: typeof me.minHpPct === 'number' ? me.minHpPct : undefined,
        finalHpPct: me.maxHp > 0 ? Math.max(0, Math.min(1, me.hp / me.maxHp)) : 0,
        koUnder1Sec: Boolean(me.koUnder1Sec),
        maxWrongStreak: me.maxWrongStreak ?? 0,
      });
    },
    [arena.id, field, mode, mySlot, onFinish, p1Char.id, p1Name, p2Char.id, p2Name],
  );

  /**
   * Play combat visuals, 3-Tier Studio SFX, floating arena damage numbers, and HUD Total HP loss text.
   * When `isMyQuizTurn` is true (offline or my own online turn), triggers quiz reveal & Action Showcase slide-away.
   * When `isMyQuizTurn` is false (opponent's hidden online turn), updates combat live WITHOUT disturbing my quiz!
   */
  const playResolution = useCallback(
    (res: TurnResolution, isMyQuizTurn: boolean) => {
      if (isMyQuizTurn) {
        const myChoice = mySlot === 'p1' ? res.p1Choice : res.p2Choice;
        const myCorrect = res.correctIndex >= 0 && myChoice !== null && myChoice === res.correctIndex;
        soundEngine.playQuizResult(myCorrect);
        setCorrectIndex(res.correctIndex >= 0 ? res.correctIndex : null);
        setExplanation(res.explanation);
        schedule(() => {
          setShowcaseMode(true);
          controller.setShowcase(true);
        }, 240);
      } else if (res.roundWinner !== null) {
        setShowcaseMode(true);
        controller.setShowcase(true);
      }

      res.events.forEach((ev, idx) => {
        const delay = isMyQuizTurn ? (idx === 0 ? 260 : 620) : idx === 0 ? 40 : 460;
        schedule(() => {
          const isKoHit =
            res.roundWinner !== null &&
            ((ev.defender === 'p1' && res.p1.hp <= 0) || (ev.defender === 'p2' && res.p2.hp <= 0));
          const atkChar = ev.attacker === 'p1' ? p1Char : p2Char;
          const moveName =
            ev.kind === 'ultimate'
              ? atkChar.moveset?.[3] || atkChar.ultimate
              : ev.kind === 'heavy' || ev.kind === 'crit'
                ? atkChar.moveset?.[2] || atkChar.skill
                : ev.kind === 'medium'
                  ? atkChar.moveset?.[1] || atkChar.skill
                  : atkChar.moveset?.[0] || atkChar.skill;

          if (ev.kind === 'ultimate') {
            const cid = fxIdRef.current++;
            setSpeedLinesKey((k) => k + 1);
            setCutin({ id: cid, side: ev.attacker, char: atkChar, accentColor: fieldDef.accent });
            schedule(() => setCutin((cur) => (cur?.id === cid ? null : cur)), 1350);
          }

          controller.triggerCombatEvent(ev, isKoHit);
          // 3-Tier Combat Audio: Tier 3 Ultimate -> Tier 2 (1 of 18 materials) -> Tier 1 Impact
          soundEngine.playCombatAttack(ev, atkChar, moveName, field, isKoHit);

          if (ev.damage > 0) {
            pushDamageEffects(ev.defender, ev.damage, ev.kind === 'crit', ev.kind === 'ultimate', moveName);
            if (ev.defender === 'p1') {
              setP1Hit(true);
              schedule(() => setP1Hit(false), 420);
            } else {
              setP2Hit(true);
              schedule(() => setP2Hit(false), 420);
            }
          }

          if (ev.callouts.length > 0 && (isMyQuizTurn || ev.attacker !== mySlot)) {
            const main = ev.callouts[0];
            if (main !== 'ULTIMATE') pushCallout(main);
            if (ev.callouts.includes('PERFECT')) {
              schedule(() => soundEngine.playPerfect(), 90);
            }
            if (ev.callouts.includes('PHA_GIAP')) {
              schedule(() => pushCallout('PHA_GIAP'), 260);
            }
          }

          if (ev.comboAfter >= 2 && ev.kind !== 'whiff' && (isMyQuizTurn || ev.attacker !== mySlot)) {
            schedule(() => soundEngine.playCombo(ev.comboAfter), 180);
          }

          if (isKoHit) {
            schedule(
              () => {
                // Ultimate KO already layers Tier-1 core_ko cleanly at +460ms inside playTier3Ultimate
                if (ev.kind !== 'ultimate') {
                  soundEngine.playKO();
                }
                pushCallout('KO');
              },
              ev.kind === 'ultimate' ? 460 : 260,
            );
          }
        }, delay);
      });

      schedule(() => {
        const rageHitFull =
          (p1Ref.current.rage < 99 && res.p1.rage >= 99) ||
          (p2Ref.current.rage < 99 && res.p2.rage >= 99);
        if (rageHitFull) {
          soundEngine.playRageFull();
        }
        setP1(res.p1);
        setP2(res.p2);
        controller.setRage(res.p1.rage, res.p2.rage);
      }, isMyQuizTurn ? 320 : 110);
    },
    [controller, field, fieldDef.accent, mySlot, p1Char, p2Char, pushCallout, pushDamageEffects, schedule],
  );

  const runCountdownSequence = useCallback(
    (roundNumber: number, onComplete?: () => void) => {
      setShowcaseMode(true);
      setQuestion(null);
      controller.resetRound();
      controller.setRage(p1Ref.current.rage, p2Ref.current.rage);
      if (roundNumber > 1) {
        soundEngine.playHeal(0.22);
      }

      const steps: [string, number, boolean][] = [
        [langRef.current === 'en' ? `ROUND ${roundNumber}` : `HIỆP ${roundNumber}`, 0, false],
        ['3', 650, false],
        ['2', 1300, false],
        ['1', 1950, false],
        [langRef.current === 'en' ? 'FIGHT!' : 'CHIẾN!', 2550, true],
      ];
      steps.forEach(([lbl, at, isFight]) => {
        schedule(() => {
          setCountdownLabel(lbl);
          if (isFight) setSpeedLinesKey((k) => k + 1);
          soundEngine.playCountdown(isFight);
        }, at);
      });
      schedule(() => {
        setCountdownLabel(null);
        setShowcaseMode(false);
        controller.setShowcase(false);
        onComplete?.();
      }, 3150);
    },
    [controller, schedule],
  );

  useEffect(() => {
    soundEngine.startBGM(field);
    return () => {
      soundEngine.stopBGM();
      clearAllTimers();
    };
  }, [field, clearAllTimers]);

  // Passive neutral parry / guard SFX hook (subtle ambiance during AI neutral sparring)
  const lastNeutralBlockMsRef = useRef(0);
  useEffect(() => {
    controller.onNeutralGuard = () => {
      if (pausedRef.current || finishedRef.current) return;
      const now = Date.now();
      if (now - lastNeutralBlockMsRef.current < 2400) return;
      lastNeutralBlockMsRef.current = now;
      if (neutralGuardCountRef.current < 6) {
        neutralGuardCountRef.current += 1;
      }
      soundEngine.playBlock(0.28);
    };
    return () => {
      controller.onNeutralGuard = undefined;
    };
  }, [controller]);

  // Smooth 60fps quiz laser countdown bar + urgent 3-second countdown tick SFX
  const urgentTickSecRef = useRef<number | null>(null);
  useEffect(() => {
    urgentTickSecRef.current = null;
    if (!question || showcaseMode) return;
    let raf = 0;
    const step = () => {
      if (pausedRef.current) {
        qDeadlineRef.current += 16;
        qStartRef.current += 16;
      } else {
        const left = Math.max(0, qDeadlineRef.current - Date.now());
        setTimeRemainingMs(left);
        if (selectedIndex === null && left > 0 && left <= 3000) {
          const secLeft = Math.ceil(left / 1000);
          if (secLeft !== urgentTickSecRef.current && secLeft >= 1 && secLeft <= 3) {
            urgentTickSecRef.current = secLeft;
            soundEngine.playUrgentTick();
          }
        }
        if (left <= 0 && mode === 'offline' && selectedIndex === null) {
          handleOfflineAnswerRef.current(null);
          return;
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [question, showcaseMode, mode, selectedIndex]);

  // =================== OFFLINE MODE ENGINE ===================
  const drawOfflineQuestion = useCallback(() => {
    const q = quizRef.current?.next(roundRef.current);
    if (!q) {
      const out = resolveTimeoutRound(p1Ref.current, p2Ref.current);
      setP1(out.p1);
      setP2(out.p2);
      emitFinishSummary(out.matchWinner ?? (out.p1.hp >= out.p2.hp ? 'p1' : 'p2'), out.p1, out.p2, undefined, 'timeout');
      return;
    }
    const limit = COMBAT_CONFIG.QUESTION_TIME_MS[q.difficulty] ?? 19500;
    activeFullQRef.current = q;
    qStartRef.current = Date.now();
    qDeadlineRef.current = qStartRef.current + limit;
    setTurnNum((tNum) => tNum + 1);
    setTimeLimitMs(limit);
    setTimeRemainingMs(limit);
    setSelectedIndex(null);
    setCorrectIndex(null);
    setExplanation(undefined);
    setShowcaseMode(false);
    controller.setShowcase(false);
    setQuestion(toPublicQuestion(q));
  }, [controller, emitFinishSummary]);

  const handleOfflineAnswer = useCallback(
    (choice: number | null) => {
      const q = activeFullQRef.current;
      if (!q || finishedRef.current) return;
      activeFullQRef.current = null;
      const limit = COMBAT_CONFIG.QUESTION_TIME_MS[q.difficulty] ?? 19500;
      const elapsedMs = choice === null ? limit : Math.max(80, Math.min(limit, Date.now() - qStartRef.current));
      setSelectedIndex(choice ?? -1);

      const aiAccuracy = q.difficulty === 'easy' ? 0.72 : q.difficulty === 'medium' ? 0.58 : 0.44;
      const aiRight = Math.random() < aiAccuracy;
      const aiChoice = aiRight ? q.correct_index : (q.correct_index + 1) % 4;
      const aiElapsed = Math.round(limit * (0.45 + Math.random() * 0.4));

      const res = resolveTurn({
        p1: p1Ref.current,
        p2: p2Ref.current,
        p1Stats: p1Char.stats,
        p2Stats: p2Char.stats,
        difficulty: q.difficulty,
        timeLimitMs: limit,
        correctIndex: q.correct_index,
        explanation: q.explanation,
        p1Ans: { choice, elapsedMs },
        p2Ans: { choice: aiChoice, elapsedMs: aiElapsed },
        mode: 'offline',
      });

      playResolution(res, true);

      if (res.matchWinner) {
        schedule(() => emitFinishSummary(res.matchWinner!, res.p1, res.p2), res.showcaseMs + 950);
      } else if (res.roundWinner) {
        schedule(() => {
          const nextRound = roundRef.current + 1;
          roundRef.current = nextRound;
          setRound(nextRound);
          const rP1 = resetForNextRound(res.p1);
          const rP2 = resetForNextRound(res.p2);
          setP1(rP1);
          setP2(rP2);
          p1Ref.current = rP1;
          p2Ref.current = rP2;
          setRoundTimeLeft(COMBAT_CONFIG.ROUND_TIME_SEC);
          runCountdownSequence(nextRound, drawOfflineQuestion);
        }, res.showcaseMs + 1250);
      } else {
        schedule(() => drawOfflineQuestion(), res.showcaseMs + 140);
      }
    },
    [drawOfflineQuestion, emitFinishSummary, p1Char.stats, p2Char.stats, playResolution, runCountdownSequence, schedule],
  );

  const handleOfflineAnswerRef = useRef(handleOfflineAnswer);
  handleOfflineAnswerRef.current = handleOfflineAnswer;
  const drawOfflineQuestionRef = useRef(drawOfflineQuestion);
  drawOfflineQuestionRef.current = drawOfflineQuestion;
  const emitFinishSummaryRef = useRef(emitFinishSummary);
  emitFinishSummaryRef.current = emitFinishSummary;
  const runCountdownSequenceRef = useRef(runCountdownSequence);
  runCountdownSequenceRef.current = runCountdownSequence;

  useEffect(() => {
    if (mode !== 'offline') return;
    let alive = true;
    setOfflineLoadError(null);
    matchStartRef.current = Date.now();
    const initialLang = langRef.current;
    if (isProceduralField(field)) {
      quizRef.current = createMathQuizEngine(Date.now(), initialLang);
      runCountdownSequenceRef.current(1, () => drawOfflineQuestionRef.current());
    } else {
      assetLoader
        .loadQuestions(field, initialLang)
        .then((qs) => {
          if (!alive) return;
          quizRef.current = new QuizEngine(qs, Date.now());
          runCountdownSequenceRef.current(1, () => drawOfflineQuestionRef.current());
        })
        .catch((err) => {
          if (!alive) return;
          console.error('Offline question load error:', err);
          setCountdownLabel(null);
          setOfflineLoadError(
            langRef.current === 'en'
              ? 'Could not load questions for this field. Press Retry to enter the match.'
              : 'Không thể tải bộ câu hỏi của lĩnh vực này. Hãy bấm Thử lại để vào trận.',
          );
        });
    }

    const secTimer = window.setInterval(() => {
      if (pausedRef.current || finishedRef.current || !activeFullQRef.current) return;
      setRoundTimeLeft((prev) => {
        if (prev <= 1) {
          activeFullQRef.current = null;
          const out = resolveTimeoutRound(p1Ref.current, p2Ref.current);
          setP1(out.p1);
          setP2(out.p2);
          if (out.matchWinner) {
            schedule(() => emitFinishSummaryRef.current(out.matchWinner!, out.p1, out.p2, undefined, 'timeout'), 900);
          } else {
            const nextR = roundRef.current + 1;
            roundRef.current = nextR;
            setRound(nextR);
            const rP1 = resetForNextRound(out.p1);
            const rP2 = resetForNextRound(out.p2);
            setP1(rP1);
            setP2(rP2);
            runCountdownSequenceRef.current(nextR, () => drawOfflineQuestionRef.current());
          }
          return COMBAT_CONFIG.ROUND_TIME_SEC;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      alive = false;
      clearInterval(secTimer);
    };
  }, [mode, field, offlineRetry, schedule]);

  // Hot-swap offline quiz bank if player toggles language mid-match in Pause Settings (preserves HP/rounds!)
  const loadedOfflineLangRef = useRef(lang);
  useEffect(() => {
    if (mode !== 'offline' || loadedOfflineLangRef.current === lang) return;
    loadedOfflineLangRef.current = lang;
    let alive = true;
    if (isProceduralField(field)) {
      quizRef.current = createMathQuizEngine(Date.now(), lang);
    } else {
      assetLoader
        .loadQuestions(field, lang)
        .then((qs) => {
          if (!alive) return;
          quizRef.current = new QuizEngine(qs, Date.now());
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [mode, field, lang]);

  // =================== ONLINE MODE PRIVATE QUIZ STREAM ===================
  useEffect(() => {
    if (mode !== 'online') return;
    const socket = getOnlineSocket();
    matchStartRef.current = Date.now();
    let round1Started = false;

    const onCountdown = ({ round: r }: { round: number; startsInMs: number }) => {
      if (r === 1 && round1Started) return;
      if (r === 1) round1Started = true;
      roundRef.current = r;
      setRound(r);
      setRoundTimeLeft(COMBAT_CONFIG.ROUND_TIME_SEC);
      runCountdownSequence(r);
    };

    // Only MY private questions arrive on match:question — opponent's questions are completely hidden
    const onQuestion = (ev: OnlineQuestionEvent) => {
      roundRef.current = ev.round;
      setRound(ev.round);
      setTurnNum(ev.turn);
      setTimeLimitMs(ev.timeLimitMs);
      setTimeRemainingMs(ev.timeLimitMs);
      qStartRef.current = Date.now();
      qDeadlineRef.current = qStartRef.current + ev.timeLimitMs;
      setSelectedIndex(null);
      setCorrectIndex(null);
      setExplanation(undefined);
      setShowcaseMode(false);
      controller.setShowcase(false);
      setQuestion(ev.question);
    };

    const onTurnResult = ({ actorSide, resolution }: { turn: number; actorSide: Side; resolution: TurnResolution }) => {
      const isMyTurn = actorSide === mySlot;
      playResolution(resolution, isMyTurn);
    };

    const onRoundTick = ({ roundTimeLeft: tLeft }: { roundTimeLeft: number }) => {
      setRoundTimeLeft(tLeft);
    };

    socket.on('match:countdown', onCountdown);
    socket.on('match:question', onQuestion);
    socket.on('match:turn_result', onTurnResult);
    socket.on('match:round_tick', onRoundTick);

    // Kick off Round 1 countdown visually right on mount
    round1Started = true;
    runCountdownSequence(1);

    return () => {
      socket.off('match:countdown', onCountdown);
      socket.off('match:question', onQuestion);
      socket.off('match:turn_result', onTurnResult);
      socket.off('match:round_tick', onRoundTick);
    };
  }, [mode, mySlot, controller, playResolution, runCountdownSequence]);

  // Restore exact server fighter state & active private question seamlessly after a mid-battle reconnect
  useEffect(() => {
    if (mode !== 'online' || !recoveredQuestion) return;
    if (syncedFighters) {
      setP1(syncedFighters.p1);
      setP2(syncedFighters.p2);
      controller.setRage(syncedFighters.p1.rage, syncedFighters.p2.rage);
    }
    if (syncedRound) {
      roundRef.current = syncedRound;
      setRound(syncedRound);
    }
    if (typeof syncedRoundTimeLeft === 'number') {
      setRoundTimeLeft(syncedRoundTimeLeft);
    }
    setCountdownLabel(null);
    setTurnNum(recoveredQuestion.turn);
    setTimeLimitMs(recoveredQuestion.timeLimitMs);
    setTimeRemainingMs(recoveredQuestion.timeLimitMs);
    qStartRef.current = Date.now();
    qDeadlineRef.current = qStartRef.current + recoveredQuestion.timeLimitMs;
    setSelectedIndex(null);
    setCorrectIndex(null);
    setExplanation(undefined);
    setShowcaseMode(false);
    controller.setShowcase(false);
    setQuestion(recoveredQuestion.question);
  }, [mode, recoveredQuestion, syncedFighters, syncedRound, syncedRoundTimeLeft, controller]);

  const handleAnswer = useCallback(
    (idx: number) => {
      if (selectedIndex !== null || showcaseMode) return;
      soundEngine.unlock();
      soundEngine.playClick();
      if (mode === 'offline') {
        handleOfflineAnswer(idx);
      } else {
        setSelectedIndex(idx);
        getOnlineSocket().emit('match:answer', { turn: turnNum, choice: idx });
      }
    },
    [selectedIndex, showcaseMode, mode, handleOfflineAnswer, turnNum],
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#060912]">
      {/* Layer 1: 19:9 WebGL Arena & Grounded Fighters */}
      <ArenaCanvas
        arena={arena}
        p1Char={p1Char}
        p2Char={p2Char}
        accentColor={fieldDef.accent}
        controller={controller}
        dimForQuiz={Boolean(question) && !showcaseMode}
      />

      {/* Layer 2: Combat HUD with Floating Total HP Loss Text */}
      <CombatHUD
        p1={p1}
        p2={p2}
        p1Char={p1Char}
        p2Char={p2Char}
        p1Name={p1Name}
        p2Name={p2Name}
        p1TitleId={p1TitleId}
        p2TitleId={p2TitleId}
        p1Hit={p1Hit}
        p2Hit={p2Hit}
        hpDeltas={hpDeltas}
        round={round}
        roundTimeLeft={roundTimeLeft}
        accentColor={fieldDef.accent}
        accentColor2={fieldDef.accent2}
        muted={muted}
        onToggleMute={onToggleMute}
        onPause={() => {
          soundEngine.playPopupOpen();
          setPaused(true);
        }}
      />

      {/* Seamless Online Reconnection Status Pill (non-blocking Neo-Comic Pop) */}
      {mode === 'online' && (reconnecting || opponentDisconnected) && (
        <div className="absolute top-[15.5%] left-1/2 -translate-x-1/2 z-40 pointer-events-none px-4 py-1 bg-[#FFE600] border-[3px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] comic-skew text-xs font-black text-[#0B0E18] animate-pulse">
          <span>
            {reconnecting
              ? t('🔄 ĐANG TỰ ĐỘNG KẾT NỐI LẠI PHÒNG ĐẤU...', '🔄 RECONNECTING TO MATCH ROOM...')
              : t('⏳ ĐỐI THỦ ĐANG KẾT NỐI LẠI (CHỜ TỐI ĐA 60 GIÂY)...', '⏳ OPPONENT RECONNECTING (UP TO 60s)...')}
          </span>
        </div>
      )}

      {/* Layer 3: Paper Cream Neo-Comic Quiz Overlay (Overlaps Fighters for Focus, Slides Away on Strike) */}
      <QuizOverlay
        question={question}
        fieldName={fieldTexts.name}
        accentColor={fieldDef.accent}
        timeRemainingMs={timeRemainingMs}
        timeLimitMs={timeLimitMs}
        selectedIndex={selectedIndex}
        correctIndex={correctIndex}
        showcaseMode={showcaseMode}
        explanation={explanation}
        onAnswer={handleAnswer}
      />

      {/* Layer 4: Neo-Comic Combat Floating Text Engine (Callouts, Combo, Cut-in, Damage Numbers) */}
      <CombatCallouts
        callouts={callouts}
        damages={damages}
        cutin={cutin}
        p1Combo={p1.combo}
        p2Combo={p2.combo}
        countdownLabel={countdownLabel}
        speedLinesKey={speedLinesKey}
      />

      {/* Pre-Battle VS Matchup Card during Round 1 Intro Countdown (100% upright 0° tilt, symmetrical Neo-Comic style) */}
      {round === 1 && (countdownLabel === 'HIỆP 1' || countdownLabel === 'ROUND 1' || countdownLabel === '3' || countdownLabel === '2') && (
        <div
          data-testid="vs-matchup-banner"
          className="absolute bottom-[5%] left-1/2 -translate-x-1/2 z-40 pointer-events-none w-[min(88%,820px)] flex items-center justify-center gap-2 sm:gap-3.5"
        >
          {/* Left Player Plate (Electric Cyan — 100% Level & Horizontal) */}
          <div className="anim-vs-left relative flex-1 min-w-0 rounded-xl overflow-hidden bg-[#0B0E18]/94 border-[3px] border-[#00E5FF] shadow-[4px_4px_0_#0B0E18] px-2.5 sm:px-3.5 py-2 flex items-center gap-2.5 sm:gap-3">
            <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#00E5FF] via-[#67E8F9] to-transparent" />
            <div className="shrink-0 w-[clamp(36px,4.6vw,58px)] h-[clamp(36px,4.6vw,58px)] rounded-lg overflow-hidden border-[2.5px] border-[#00E5FF] bg-[#151B2E] shadow-[2px_2px_0_#0B0E18]">
              <img
                src={resolveAvatarUrl(p1Char.avatar)}
                alt={p1Char.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-col items-start min-w-0 flex-1">
              <span className="text-[clamp(11px,1.25vw,19px)] font-black text-[#FFFDF5] uppercase truncate max-w-full leading-tight">
                {p1Name}
              </span>
              <span className="text-[clamp(9px,0.9vw,13px)] font-bold text-[#00E5FF] truncate max-w-full leading-snug">
                {p1Char.name}
              </span>
              {p1TitleId && (
                <div className="mt-1 max-w-full">
                  <TitleBadge titleId={p1TitleId} size="xs" upright />
                </div>
              )}
            </div>
          </div>

          {/* Center Upright Golden VS Emblem (0° straight, crisp comic border) */}
          <div className="anim-vs-emblem shrink-0 w-[clamp(44px,4.8vw,68px)] h-[clamp(44px,4.8vw,68px)] rounded-full bg-gradient-to-b from-[#FFF04D] via-[#FFE600] to-[#FF9500] border-[3.5px] border-[#0B0E18] ring-2 ring-[#FFFDF5] shadow-[4px_4px_0_#0B0E18] flex items-center justify-center">
            <span className="font-comic-title text-[clamp(15px,1.85vw,26px)] leading-none text-[#0B0E18] tracking-tight">
              VS
            </span>
          </div>

          {/* Right Opponent Plate (Hot Magenta — Mirror Symmetrical, 100% Level) */}
          <div className="anim-vs-right relative flex-1 min-w-0 rounded-xl overflow-hidden bg-[#0B0E18]/94 border-[3px] border-[#FF2A85] shadow-[4px_4px_0_#0B0E18] px-2.5 sm:px-3.5 py-2 flex items-center justify-end gap-2.5 sm:gap-3">
            <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-l from-[#FF2A85] via-[#FB7185] to-transparent" />
            <div className="flex flex-col items-end text-right min-w-0 flex-1">
              <span className="text-[clamp(11px,1.25vw,19px)] font-black text-[#FFFDF5] uppercase truncate max-w-full leading-tight">
                {p2Name}
              </span>
              <span className="text-[clamp(9px,0.9vw,13px)] font-bold text-[#FF2A85] truncate max-w-full leading-snug">
                {p2Char.name}
              </span>
              {p2TitleId && (
                <div className="mt-1 max-w-full">
                  <TitleBadge titleId={p2TitleId} size="xs" upright />
                </div>
              )}
            </div>
            <div className="shrink-0 w-[clamp(36px,4.6vw,58px)] h-[clamp(36px,4.6vw,58px)] rounded-lg overflow-hidden border-[2.5px] border-[#FF2A85] bg-[#151B2E] shadow-[2px_2px_0_#0B0E18]">
              <img
                src={resolveAvatarUrl(p2Char.avatar)}
                alt={p2Char.name}
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      )}

      {/* Offline Load Error Recovery Modal */}
      {offlineLoadError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0E18]/85 p-4">
          <div className="comic-panel-lg rounded-2xl p-6 max-w-sm w-full text-center space-y-4 bg-[#151B2E]">
            <h3 className="font-comic-title text-lg text-[#FF3B30] comic-stroke-sm uppercase">
              {t('LỖI TẢI BỘ CÂU HỎI', 'QUESTION BANK ERROR')}
            </h3>
            <p className="text-xs font-semibold text-slate-200">{offlineLoadError}</p>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => {
                  soundEngine.playSelect();
                  setCountdownLabel(t('HIỆP 1', 'ROUND 1'));
                  setOfflineLoadError(null);
                  setOfflineRetry((r) => r + 1);
                }}
                className="comic-skew-btn w-full py-2.5 bg-[#FFE600] text-[#0B0E18] font-black text-sm uppercase cursor-pointer"
              >
                <span>{t('THỬ TẢI LẠI', 'RETRY')}</span>
              </button>
              <button
                onClick={() => {
                  soundEngine.playBack();
                  soundEngine.stopBGM();
                  onForfeit();
                }}
                className="comic-skew-btn w-full py-2.5 bg-[#FFFDF5] text-[#0B0E18] font-black text-sm uppercase cursor-pointer"
              >
                <span>{t('VỀ SẢNH CHÍNH', 'MAIN LOBBY')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause / Settings / Forfeit Neo-Comic Modal */}
      {paused && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0E18]/82 p-4">
          <div className="comic-panel-lg rounded-2xl p-5 max-w-md w-full text-center space-y-3.5 bg-[#151B2E]">
            <h3 className="font-comic-title text-xl text-[#FFE600] comic-stroke-sm uppercase">
              {mode === 'offline' ? t('TẠM DỪNG & CÀI ĐẶT', 'PAUSED & SETTINGS') : t('CÀI ĐẶT & RỜI TRẬN?', 'SETTINGS & LEAVE?')}
            </h3>
            <p className="text-xs font-semibold text-slate-200">
              {mode === 'offline'
                ? t('Điều chỉnh âm lượng, ngôn ngữ hoặc tiếp tục trận đấu của bạn.', 'Adjust audio, language, or resume your match.')
                : t('Trận đấu Online vẫn đang tiếp diễn. Rời trận sẽ tính thua cuộc.', 'The Online match is still running. Leaving counts as a defeat.')}
            </p>
            <div className="text-left">
              <AudioSettingsControl compact />
            </div>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => {
                  soundEngine.playBack();
                  setPaused(false);
                }}
                className="comic-skew-btn w-full py-2.5 bg-[#FFE600] text-[#0B0E18] font-black text-sm uppercase cursor-pointer"
              >
                <span>{t('TIẾP TỤC CHIẾN ĐẤU', 'RESUME BATTLE')}</span>
              </button>
              <button
                onClick={() => {
                  soundEngine.playBack();
                  soundEngine.stopBGM();
                  onForfeit();
                }}
                className="comic-skew-btn w-full py-2.5 bg-[#FF3B30] text-white font-black text-sm uppercase cursor-pointer"
              >
                <span>{t('RỜI TRẬN VỀ SẢNH', 'LEAVE TO LOBBY')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
