import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ShieldAlert, Sparkles, Swords, X, Zap } from 'lucide-react';
import { BonusRow } from './components/BonusRow';
import { GameOverModal } from './components/GameOverModal';
import { CardBack, PlayingCard } from './components/PlayingCard';
import { RoomModal } from './components/RoomModal';
import { SabotageToast } from './components/SabotageToast';
import { ScoringDrawer } from './components/ScoringDrawer';
import { ShopView } from './components/ShopView';
import { ShowdownArena } from './components/ShowdownArena';
import { ShowdownEntry } from './components/ShowdownEntry';
import { TableHUD } from './components/TableHUD';
import { TitleScreen } from './components/TitleScreen';
import { sound } from './game/audio';
import { BotDifficulty, normalizeRoomCode } from './game/showdownTypes';
import {
  createLocalShowdownRoom,
  createSupabaseShowdownRoom,
  joinSupabaseShowdownRoom,
  ShowdownSnapshot,
} from './lib/showdownService';
import {
  activateBonusItem,
  applyDiscard,
  applyPlayHand,
  applySabotage,
  changeSortMode,
  clearSelection,
  createDefaultMatchConfig,
  createInitialTitleState,
  finishRoundEarly,
  getEffectiveHandSize,
  getEffectiveMaxDiscards,
  getEffectiveMaxPlays,
  getLiveHandPreview,
  loadBestStats,
  purchaseShopItem,
  runBotDuelRound,
  saveBestStats,
  startNewRun,
  startNextRound,
  startPlayer2Turn,
  toggleBankedJokerSelection,
  toggleCardSelection,
  toggleDoubleScore,
} from './game/engine';
import {
  BestStats,
  Card,
  formatWildAssignment,
  GameState,
  MatchConfig,
  MAX_SELECTED_CARDS,
  SabotageKind,
  SabotageNotice,
  ShopItemId,
  TableEvent,
} from './game/types';

interface PlayAnimationBatch {
  id: number;
  cards: Card[];
  label: string;
  points: number;
  doubled: boolean;
  wildAsLabel: string | null;
}

export default function App() {
  const [matchConfig, setMatchConfig] = useState<MatchConfig>(() => createDefaultMatchConfig());
  const [gameState, setGameState] = useState<GameState>(() => createInitialTitleState());
  const [bestStats, setBestStats] = useState<BestStats>(() => loadBestStats());
  const [rulesOpen, setRulesOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [muted, setMuted] = useState(() => sound.isMuted());

  // Solatro Showdown multiplayer state
  const [showdownView, setShowdownView] = useState<'none' | 'entry' | 'arena'>(() => {
    if (typeof window === 'undefined') return 'none';
    const roomParam = new URLSearchParams(window.location.search).get('room');
    return roomParam ? 'entry' : 'none';
  });
  const [showdownInviteCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return normalizeRoomCode(new URLSearchParams(window.location.search).get('room') ?? '');
  });
  const [showdownSnapshot, setShowdownSnapshot] = useState<ShowdownSnapshot | null>(null);

  // Visual animation state (transient, compositor-only)
  const [dealAnimIds, setDealAnimIds] = useState<Set<string>>(new Set());
  const [discardingIds, setDiscardingIds] = useState<Set<string>>(new Set());
  const [playBatch, setPlayBatch] = useState<PlayAnimationBatch | null>(null);
  const [jokerAnim, setJokerAnim] = useState<'banked' | 'destroyed' | null>(null);
  const [toast, setToast] = useState<TableEvent | null>(null);
  const [sabotageToast, setSabotageToast] = useState<SabotageNotice | null>(null);
  const [sabotageShake, setSabotageShake] = useState(false);
  const [isAnimatingAction, setIsAnimatingAction] = useState(false);

  const timersRef = useRef<number[]>([]);
  const batchCounterRef = useRef(0);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  // Mirror state machine phase to document.body.dataset.state for accessibility & automation
  useEffect(() => {
    document.body.dataset.state =
      gameState.phase === 'shop' ? 'playing' : gameState.phase;
    document.body.dataset.phase = gameState.phase;
  }, [gameState.phase]);

  const showToast = useCallback(
    (event: TableEvent | null, durationMs = 2400) => {
      if (!event) return;
      setToast(event);
      scheduleTimer(() => {
        setToast((current) => (current?.id === event.id ? null : current));
      }, durationMs);
    },
    [scheduleTimer]
  );

  const triggerDealAnim = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      setDealAnimIds(new Set(ids));
      scheduleTimer(() => {
        setDealAnimIds(new Set());
      }, 420);
    },
    [scheduleTimer]
  );

  const handleJokerEvents = useCallback(
    (events: TableEvent['kind'][], latestEvent: TableEvent | null) => {
      if (events.includes('joker_destroyed')) {
        sound.jokerDestroyed();
        setJokerAnim('destroyed');
        showToast(latestEvent, 3200);
        scheduleTimer(() => setJokerAnim(null), 500);
      } else if (events.includes('joker_banked')) {
        sound.jokerBanked();
        setJokerAnim('banked');
        showToast(latestEvent, 2800);
        scheduleTimer(() => setJokerAnim(null), 460);
      }
    },
    [scheduleTimer, showToast]
  );

  const triggerSabotageToast = useCallback(
    (notice: SabotageNotice) => {
      sound.sabotageSnap();
      setSabotageToast(notice);
      if (notice.incoming) {
        setSabotageShake(true);
        scheduleTimer(() => setSabotageShake(false), 420);
      }
    },
    [scheduleTimer]
  );

  const handleStartNewRun = useCallback(
    (options?: { silent?: boolean; config?: MatchConfig }) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
      setDiscardingIds(new Set());
      setPlayBatch(null);
      setIsAnimatingAction(false);
      setToast(null);
      setSabotageToast(null);
      setSabotageShake(false);
      setRulesOpen(false);
      setRoomModalOpen(false);

      const effectiveConfig = options?.config ?? matchConfig;
      if (options?.config) {
        setMatchConfig(options.config);
      }

      const { state, drawnCardIds, jokerEvents } = startNewRun(Math.random, effectiveConfig);
      setGameState(state);
      triggerDealAnim(drawnCardIds);
      if (!options?.silent) {
        handleJokerEvents(jokerEvents, state.lastEvent);
        if (jokerEvents.length === 0) {
          sound.cardFlip(1.08);
        }
      } else if (jokerEvents.length > 0) {
        setJokerAnim(jokerEvents.includes('joker_destroyed') ? 'destroyed' : 'banked');
        showToast(state.lastEvent, 2800);
        scheduleTimer(() => setJokerAnim(null), 460);
      }
    },
    [handleJokerEvents, matchConfig, scheduleTimer, showToast, triggerDealAnim]
  );

  const handleCreateRoom = useCallback(
    (config: MatchConfig) => {
      handleStartNewRun({ config });
    },
    [handleStartNewRun]
  );

  // Support ?autostart=1 to jump directly into active gameplay
  const autostartHandledRef = useRef(false);
  useEffect(() => {
    if (autostartHandledRef.current) return;
    autostartHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      handleStartNewRun({ silent: true });
    }
  }, [handleStartNewRun]);

  // Enter / Space on Title screen starts the game
  useEffect(() => {
    if (gameState.phase !== 'title' || rulesOpen || roomModalOpen || showdownView !== 'none') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleStartNewRun();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState.phase, rulesOpen, roomModalOpen, showdownView, handleStartNewRun]);

  // Save best stats when run ends
  useEffect(() => {
    if (gameState.phase === 'gameover') {
      setBestStats(saveBestStats(gameState));
    }
  }, [gameState]);

  const livePreview = useMemo(() => getLiveHandPreview(gameState), [gameState]);

  const selectedCount =
    gameState.selectedCardIds.length +
    (gameState.includeBankedJoker && gameState.bankedJoker ? 1 : 0);

  const scoringIdSet = useMemo(
    () => new Set(livePreview?.scoringCardIds ?? []),
    [livePreview]
  );

  const jokerWildLabel = useMemo(() => {
    if (!gameState.bankedJoker || !gameState.includeBankedJoker || !livePreview) return null;
    const assignment = livePreview.wildAssignments.find(
      (w) => w.cardId === gameState.bankedJoker?.id
    );
    return assignment ? formatWildAssignment(assignment) : null;
  }, [gameState.bankedJoker, gameState.includeBankedJoker, livePreview]);

  const handleToggleCard = useCallback(
    (cardId: string) => {
      if (isAnimatingAction || gameState.phase !== 'playing') return;
      const wasSelected = gameState.selectedCardIds.includes(cardId);
      setGameState((prev) => {
        const next = toggleCardSelection(prev, cardId);
        if (next !== prev) {
          sound.select(!wasSelected);
        }
        return next;
      });
    },
    [gameState.phase, gameState.selectedCardIds, isAnimatingAction]
  );

  const handleToggleJoker = useCallback(() => {
    if (isAnimatingAction || gameState.phase !== 'playing' || !gameState.bankedJoker) return;
    const wasSelected = gameState.includeBankedJoker;
    setGameState((prev) => {
      const next = toggleBankedJokerSelection(prev);
      if (next !== prev) {
        sound.select(!wasSelected);
      }
      return next;
    });
  }, [gameState.bankedJoker, gameState.includeBankedJoker, gameState.phase, isAnimatingAction]);

  const handlePlayHand = useCallback(() => {
    if (isAnimatingAction || gameState.phase !== 'playing') return;
    if (selectedCount === 0 || gameState.playsLeft <= 0) return;

    const result = applyPlayHand(gameState);
    if (!result) return;

    const jokerAssignment = result.evaluated.wildAssignments[0];
    const wildAsLabel = jokerAssignment ? formatWildAssignment(jokerAssignment) : null;

    setIsAnimatingAction(true);
    batchCounterRef.current += 1;
    const batchId = batchCounterRef.current;

    sound.playHand(result.evaluated.strength);
    setPlayBatch({
      id: batchId,
      cards: result.playedCards,
      label: result.evaluated.label,
      points: result.effectivePoints,
      doubled: result.doubled,
      wildAsLabel,
    });

    // Apply next state smoothly after launch frame
    scheduleTimer(() => {
      setGameState(result.state);
      if (!result.roundEnded) {
        triggerDealAnim(result.drawnCardIds);
        handleJokerEvents(result.jokerEvents, result.state.lastEvent);
      } else {
        setBestStats(saveBestStats(result.state));
        if (result.state.phase === 'gameover') {
          setSabotageToast(null);
          if (result.state.outcome === 'victory' || result.state.outcome === 'duel_win') {
            sound.roundClear();
            sound.jokerChime();
          } else {
            sound.gameOver();
          }
        } else if (result.state.shieldSavedThisRound) {
          sound.shieldSave();
          showToast(result.state.lastEvent, 3200);
        } else {
          sound.roundClear();
        }
      }
      setIsAnimatingAction(false);
    }, 340);

    // Let floating play banner linger gracefully
    scheduleTimer(() => {
      setPlayBatch((curr) => (curr?.id === batchId ? null : curr));
    }, 1150);
  }, [
    gameState,
    handleJokerEvents,
    isAnimatingAction,
    scheduleTimer,
    selectedCount,
    showToast,
    triggerDealAnim,
  ]);

  const handleDiscard = useCallback(() => {
    if (isAnimatingAction || gameState.phase !== 'playing') return;
    if (gameState.selectedCardIds.length === 0 || gameState.discardsLeft <= 0) return;

    const idsToDiscard = new Set(gameState.selectedCardIds);
    const result = applyDiscard(gameState);
    if (!result) return;

    setIsAnimatingAction(true);
    setDiscardingIds(idsToDiscard);
    sound.discard();

    scheduleTimer(() => {
      setDiscardingIds(new Set());
      setGameState(result.state);
      triggerDealAnim(result.drawnCardIds);
      handleJokerEvents(result.jokerEvents, result.state.lastEvent);
      setIsAnimatingAction(false);
    }, 240);
  }, [gameState, handleJokerEvents, isAnimatingAction, scheduleTimer, triggerDealAnim]);

  const handleFinishRound = useCallback(() => {
    if (isAnimatingAction) return;
    setGameState((prev) => {
      const next = finishRoundEarly(prev);
      if (next.phase === 'shop') {
        sound.roundClear();
        setBestStats(saveBestStats(next));
      }
      return next;
    });
  }, [isAnimatingAction]);

  const handlePurchase = useCallback((itemId: ShopItemId) => {
    setGameState((prev) => {
      const next = purchaseShopItem(prev, itemId);
      if (next !== prev) {
        sound.shopBuy();
      }
      return next;
    });
  }, []);

  const handleStartNextRound = useCallback(() => {
    setPlayBatch(null);
    setToast(null);
    const { state, drawnCardIds, jokerEvents } = startNextRound(gameState);
    setGameState(state);
    triggerDealAnim(drawnCardIds);
    handleJokerEvents(jokerEvents, state.lastEvent);
    if (jokerEvents.length === 0) {
      sound.select(true);
    }
  }, [gameState, handleJokerEvents, triggerDealAnim]);

  const handleActivateBonus = useCallback(
    (itemId: ShopItemId) => {
      if (isAnimatingAction || gameState.phase !== 'playing') return;
      const result = activateBonusItem(gameState, itemId);
      if (!result) return;
      setGameState(result.state);
      sound.shopBuy();
      if (result.drawnCardIds.length > 0) {
        triggerDealAnim(result.drawnCardIds);
      }
      if (result.jokerEvents.length > 0) {
        handleJokerEvents(result.jokerEvents, result.state.lastEvent);
      } else {
        showToast(result.state.lastEvent, 2400);
      }
    },
    [gameState, handleJokerEvents, isAnimatingAction, showToast, triggerDealAnim]
  );

  const handleToggleDoubleScore = useCallback(() => {
    if (isAnimatingAction || gameState.phase !== 'playing') return;
    const willArm = !gameState.doubleScoreArmed;
    setGameState((prev) => {
      const next = toggleDoubleScore(prev);
      if (next !== prev) {
        sound.select(willArm);
      }
      return next;
    });
  }, [gameState.doubleScoreArmed, gameState.phase, isAnimatingAction]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = sound.toggleMute();
    setMuted(nextMuted);
  }, []);

  const handleApplySabotage = useCallback(
    (kind: SabotageKind) => {
      if (isAnimatingAction || gameState.phase !== 'playing') return;
      const result = applySabotage(gameState, kind);
      if (!result) return;
      setGameState(result.state);
      triggerSabotageToast(result.notice);
    },
    [gameState, isAnimatingAction, triggerSabotageToast]
  );

  const handleContinueHandoff = useCallback(() => {
    if (gameState.phase !== 'handoff' || !gameState.players) return;
    if (gameState.players[1].isBot) {
      const botRes = runBotDuelRound(gameState);
      setGameState(botRes.state);
      if (botRes.state.phase === 'gameover') {
        setSabotageToast(null);
        if (botRes.state.outcome === 'duel_win') {
          sound.roundClear();
        } else {
          sound.gameOver();
        }
      } else if (botRes.sabotageNotice) {
        triggerSabotageToast(botRes.sabotageNotice);
      } else {
        sound.roundClear();
      }
      return;
    }

    const res = startPlayer2Turn(gameState);
    setGameState(res.state);
    triggerDealAnim(res.drawnCardIds);
    handleJokerEvents(res.jokerEvents, res.state.lastEvent);
    if (res.jokerEvents.length === 0) {
      sound.cardFlip(1.06);
    }
  }, [gameState, handleJokerEvents, triggerDealAnim, triggerSabotageToast]);

  // Keyboard shortcuts during play: Enter plays selected hand, Escape clears selection
  useEffect(() => {
    if (gameState.phase !== 'playing' || rulesOpen || roomModalOpen || showdownView !== 'none') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedCount > 0) {
        setGameState((prev) => clearSelection(prev));
      } else if (e.key === 'Enter' && selectedCount > 0 && gameState.playsLeft > 0) {
        e.preventDefault();
        handlePlayHand();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState.phase, gameState.playsLeft, handlePlayHand, rulesOpen, roomModalOpen, selectedCount, showdownView]);

  if (showdownView === 'entry') {
    return (
      <>
        <ShowdownEntry
          initialRoomCode={showdownInviteCode}
          onBack={() => {
            setShowdownView('none');
            if (window.location.search.includes('room=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
          onEnteredSupabase={async (
            mode,
            userId,
            displayName,
            roomCode,
            initialBots = 0,
            botDifficulty: BotDifficulty = 'balanced'
          ) => {
            const res =
              mode === 'create'
                ? await createSupabaseShowdownRoom(
                    userId,
                    displayName,
                    1,
                    initialBots,
                    botDifficulty
                  )
                : await joinSupabaseShowdownRoom(userId, roomCode ?? '', displayName);
            if (res.error || !res.snapshot) {
              return res.error ?? 'Unable to enter room.';
            }
            setShowdownSnapshot(res.snapshot);
            setShowdownView('arena');
            return null;
          }}
          onStartLocalBots={(displayName, botCount, botDifficulty) => {
            const localSnap = createLocalShowdownRoom(
              displayName,
              botCount,
              1,
              botDifficulty
            );
            setShowdownSnapshot(localSnap);
            setShowdownView('arena');
          }}
        />
        <ScoringDrawer open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </>
    );
  }

  if (showdownView === 'arena' && showdownSnapshot) {
    return (
      <>
        <ShowdownArena
          initialSnapshot={showdownSnapshot}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenRules={() => setRulesOpen(true)}
          onLeave={() => {
            setShowdownSnapshot(null);
            setShowdownView('none');
            if (window.location.search.includes('room=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
        />
        <ScoringDrawer open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </>
    );
  }

  if (gameState.phase === 'title') {
    return (
      <>
        <TitleScreen
          onStart={() => handleStartNewRun()}
          onOpenShowdown={() => setShowdownView('entry')}
          onOpenRoom={() => setRoomModalOpen(true)}
          onOpenRules={() => setRulesOpen(true)}
          bestStats={bestStats}
          muted={muted}
          onToggleMute={handleToggleMute}
        />
        <ScoringDrawer open={rulesOpen} onClose={() => setRulesOpen(false)} />
        <RoomModal
          open={roomModalOpen}
          initialConfig={matchConfig}
          onClose={() => setRoomModalOpen(false)}
          onCreate={handleCreateRoom}
        />
      </>
    );
  }

  if (gameState.phase === 'shop') {
    return (
      <>
        <SabotageToast notice={sabotageToast} onDismiss={() => setSabotageToast(null)} />
        <ShopView
          state={gameState}
          muted={muted}
          onToggleMute={handleToggleMute}
          onPurchase={handlePurchase}
          onContinue={handleStartNextRound}
        />
        <ScoringDrawer open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </>
    );
  }

  if (gameState.phase === 'handoff' && gameState.players) {
    const p1 = gameState.players[0];
    const p2 = gameState.players[1];
    return (
      <main className="min-h-screen w-full solatro-table-surface solatro-felt-grain flex flex-col items-center justify-center p-4 sm:p-6">
        <SabotageToast notice={sabotageToast} onDismiss={() => setSabotageToast(null)} />
        <div className="w-full max-w-md rounded-[18px] bg-[#152036] border border-[#E6B84C]/40 p-7 text-center shadow-[0_24px_60px_-14px_rgba(0,0,0,0.85)] animate-modal-rise">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#101829] border border-[#2C3F63] text-[11px] font-semibold text-[#F2D27E] tracking-wide uppercase">
            <Swords className="w-3.5 h-3.5 text-[#E6B84C]" aria-hidden="true" />
            <span>Single-Deck Duel · Round {gameState.round}{gameState.maxRounds ? `/${gameState.maxRounds}` : ''}</span>
          </div>

          <h1
            className="text-[26px] font-extrabold text-[#FBF8F1] mt-3 tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {p2.isBot ? 'Rival Bot’s Turn' : `Pass to ${p2.name}`}
          </h1>

          <p className="text-[13px] text-[#9FB0CB] mt-2 leading-relaxed tabular-nums">
            {p1.name} scored <span className="text-[#F1EDE4] font-semibold">{p1.roundScore}</span> pts
            {' '}({p1.busted ? 'Missed target' : 'Cleared'}).{' '}
            <span className="text-[#E6B84C] font-semibold">{gameState.deck.length}</span> cards remain in the shared deck.
          </p>

          <button
            type="button"
            data-testid="continue-handoff-btn"
            onClick={handleContinueHandoff}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 py-3 rounded-[10px] bg-[#E6B84C] text-[#0B1221] font-bold text-[15px] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] active:translate-y-[1px] transition-all cursor-pointer"
          >
            <span>{p2.isBot ? 'Play Rival Bot Turn' : `Start ${p2.name}'s Turn`}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </main>
    );
  }

  const targetMet = gameState.roundScore >= gameState.roundTarget;
  const effectiveHandSize = getEffectiveHandSize(gameState);
  const effectiveMaxPlays = getEffectiveMaxPlays(gameState);
  const effectiveMaxDiscards = getEffectiveMaxDiscards(gameState);
  const canPlay = !isAnimatingAction && selectedCount > 0 && gameState.playsLeft > 0;
  const canDiscard =
    !isAnimatingAction && gameState.selectedCardIds.length > 0 && gameState.discardsLeft > 0;
  const selectionFull = selectedCount >= MAX_SELECTED_CARDS;

  return (
    <div className="min-h-screen w-full solatro-table-surface solatro-felt-grain flex flex-col justify-between overflow-x-hidden">
      <SabotageToast notice={sabotageToast} onDismiss={() => setSabotageToast(null)} />

      {/* Top Perimeter HUD */}
      <TableHUD
        state={gameState}
        muted={muted}
        sabotageShake={sabotageShake}
        onToggleMute={handleToggleMute}
        onOpenRules={() => setRulesOpen(true)}
        onRestart={() => handleStartNewRun()}
      />

      {/* Main Playfield */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-2.5 sm:py-4 flex flex-col justify-between gap-2.5 sm:gap-4">
        {/* Compact Active & Held Bonuses Row */}
        <BonusRow
          state={gameState}
          disabled={isAnimatingAction}
          onActivate={handleActivateBonus}
          onToggleDoubleScore={handleToggleDoubleScore}
        />

        {/* Middle Row: Joker Wildcard Slot | Live Preview & Played Animation Stage | Draw Deck */}
        <section className="flex-1 grid grid-cols-2 md:grid-cols-[170px_1fr_170px] items-center gap-3 sm:gap-6 min-h-[146px] sm:min-h-[210px]">
          {/* Dedicated Joker Wildcard Slot */}
          <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-2 order-1">
            <span className="text-[11px] font-semibold tracking-[0.1em] text-[#9FB0CB]">
              Joker Slot
            </span>

            {gameState.bankedJoker ? (
              <div
                className={
                  jokerAnim === 'banked'
                    ? 'animate-joker-bank'
                    : jokerAnim === 'destroyed'
                      ? 'animate-joker-shatter'
                      : ''
                }
              >
                <PlayingCard
                  card={gameState.bankedJoker}
                  selected={gameState.includeBankedJoker}
                  disabled={!gameState.includeBankedJoker && selectionFull}
                  onClick={handleToggleJoker}
                  wildAsLabel={jokerWildLabel}
                  size="md"
                />
              </div>
            ) : (
              <div
                className={`w-[60px] h-[86px] sm:w-[88px] sm:h-[126px] md:w-[98px] md:h-[140px] rounded-[9px] sm:rounded-[10px] border border-dashed border-[#E6B84C]/35 bg-[#111A2E]/65 flex flex-col items-center justify-center text-center px-1.5 sm:px-2 ${
                  jokerAnim === 'destroyed' ? 'animate-joker-shatter' : ''
                }`}
                aria-label="Joker wildcard slot empty"
              >
                <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-[#E6B84C]/45 mb-1 sm:mb-1.5" aria-hidden="true" />
                <span className="text-[10px] sm:text-[11px] font-medium text-[#7F92B2] leading-tight">
                  Empty Wild
                </span>
              </div>
            )}

            <span className="text-[11px] text-[#7D90B0] h-4 leading-none">
              {gameState.bankedJoker
                ? gameState.includeBankedJoker
                  ? 'Included in hand'
                  : 'Click to use'
                : '2nd Joker destroys'}
            </span>
          </div>

          {/* Center Stage: Played Cards Animation + Live Hand Preview */}
          <div className="col-span-2 md:col-span-1 order-3 md:order-2 flex flex-col items-center justify-center relative min-h-[96px] sm:min-h-[170px] rounded-[14px] sm:rounded-[16px] bg-[#101829]/60 border border-[#202E49] px-3 py-3 sm:px-4 sm:py-5">
            {/* Transient Toast for Joker Bank/Destroy or Shield */}
            {toast && (
              <div
                role="status"
                aria-live="polite"
                className={`absolute -top-3.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-1.5 rounded-[8px] text-[12px] font-semibold shadow-lg whitespace-nowrap border animate-modal-rise ${
                  toast.kind === 'joker_destroyed'
                    ? 'bg-[#361A1D] border-[#C85A53]/70 text-[#F8D0CC]'
                    : 'bg-[#1D2A44] border-[#E6B84C]/65 text-[#F2D27E]'
                }`}
              >
                <span>{toast.title}</span>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  aria-label="Dismiss message"
                  className="opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Played Hand Flight Animation */}
            {playBatch && (
              <div
                className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none"
                aria-hidden="true"
              >
                <div className="flex items-center justify-center -space-x-3 sm:-space-x-2">
                  {playBatch.cards.map((card, i) => (
                    <div
                      key={`${playBatch.id}-${card.id}`}
                      style={{ animationDelay: `${i * 35}ms` }}
                      className="animate-card-play"
                    >
                      <PlayingCard
                        card={card}
                        size="sm"
                        wildAsLabel={card.isJoker ? playBatch.wildAsLabel : null}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2 animate-played-banner flex items-baseline gap-2.5 px-4 py-1.5 rounded-[8px] bg-[#152036] border border-[#E6B84C]/70 shadow-xl">
                  <span
                    className="text-[16px] font-bold text-[#FBF8F1]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {playBatch.label}
                  </span>
                  <span className="font-mono font-bold text-[16px] text-[#E6B84C] tabular-nums">
                    +{playBatch.points}
                  </span>
                </div>
              </div>
            )}

            {/* Live Poker Hand Preview */}
            <div
              className={`flex flex-col items-center text-center transition-opacity duration-150 ${
                playBatch ? 'opacity-15' : 'opacity-100'
              }`}
              aria-live="polite"
              data-testid="hand-preview"
            >
              {livePreview ? (
                <>
                  <span className="text-[11px] font-medium tracking-[0.12em] text-[#8FA2C1]">
                    HAND PREVIEW · {selectedCount}/{MAX_SELECTED_CARDS} CARDS
                  </span>
                  <div className="flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1 mt-1.5">
                    <span
                      className="text-[28px] sm:text-[34px] font-extrabold text-[#FBF8F1] leading-none tracking-tight"
                      style={{ fontFamily: 'var(--font-display)' }}
                      data-testid="preview-hand-label"
                    >
                      {livePreview.label}
                    </span>
                    <span
                      className="font-mono font-bold text-[24px] sm:text-[28px] text-[#E6B84C] leading-none tabular-nums"
                      data-testid="preview-hand-points"
                    >
                      +{livePreview.effectivePoints}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 mt-2 text-[12px] text-[#9FB0CB] tabular-nums">
                    {livePreview.doubled && (
                      <span className="text-[#E6B84C] font-medium">
                        {livePreview.points} × 2 Double Score
                      </span>
                    )}
                    {jokerWildLabel && (
                      <span className="text-[#F2D27E] font-medium">
                        Joker plays as {jokerWildLabel}
                      </span>
                    )}
                    {!livePreview.doubled && !jokerWildLabel && (
                      <span>
                        Base score {livePreview.points} pts
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <span className="text-[11px] font-medium tracking-[0.12em] text-[#7D90B0]">
                    READY TO PLAY
                  </span>
                  <p className="text-[16px] sm:text-[18px] font-semibold text-[#C6D2E4] mt-1.5">
                    Select 1–5 cards from your hand
                  </p>
                  <p className="text-[12px] text-[#7D90B0] mt-1">
                    {gameState.lastPlayedHand
                      ? `Last played: ${gameState.lastPlayedHand.label} (+${gameState.lastPlayedHand.points})`
                      : 'Live poker hand score appears here before you play'}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Draw Deck Stack */}
          <div className="flex flex-col items-center justify-center gap-2 order-2 md:order-3">
            <span className="text-[11px] font-semibold tracking-[0.1em] text-[#9FB0CB]">
              Deck
            </span>
            <div className="relative">
              {/* Subtle card stack offset layers */}
              {gameState.deck.length > 2 && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 translate-x-1 translate-y-1 rounded-[9px] bg-[#0F182A] border border-[#22324D]"
                />
              )}
              <CardBack count={gameState.deck.length} className="relative z-10" />
            </div>
            <span className="text-[11px] text-[#7D90B0] h-4 leading-none tabular-nums">
              {gameState.discardPile.length} used
            </span>
          </div>
        </section>

        {/* Bottom Tray: Counters + Hand + Actions */}
        <section className="rounded-[16px] bg-[#152036] border border-[#24334F] px-3 py-4 sm:px-6 sm:py-5 shadow-[0_14px_34px_-12px_rgba(0,0,0,0.75)]">
          {/* Tray Toolbar: Plays/Discards Pips + Sort/Clear */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-5 sm:gap-7">
              {/* Plays Remaining */}
              <div className="flex items-center gap-2.5">
                <span className="text-[12px] font-medium text-[#9FB0CB]">Plays</span>
                <div className="flex items-center gap-1" aria-label={`${gameState.playsLeft} of ${effectiveMaxPlays} plays left`}>
                  {Array.from({ length: effectiveMaxPlays }).map((_, idx) => {
                    const active = idx < gameState.playsLeft;
                    return (
                      <span
                        key={`play-${idx}`}
                        className={`w-2.5 h-2.5 rounded-full transition-colors ${
                          active ? 'bg-[#E6B84C]' : 'bg-[#0C1425] border border-[#2E4063]'
                        }`}
                      />
                    );
                  })}
                </div>
                <span
                  className="font-mono font-bold text-[14px] text-[#FBF8F1] tabular-nums"
                  data-testid="plays-left"
                >
                  {gameState.playsLeft}
                </span>
              </div>

              {/* Discards Remaining */}
              <div className="flex items-center gap-2.5">
                <span className="text-[12px] font-medium text-[#9FB0CB]">Discards</span>
                <div className="flex items-center gap-1" aria-label={`${gameState.discardsLeft} of ${effectiveMaxDiscards} discards left`}>
                  {Array.from({ length: effectiveMaxDiscards }).map((_, idx) => {
                    const active = idx < gameState.discardsLeft;
                    return (
                      <span
                        key={`discard-${idx}`}
                        className={`w-2.5 h-2.5 rounded-full transition-colors ${
                          active ? 'bg-[#6F93C9]' : 'bg-[#0C1425] border border-[#2E4063]'
                        }`}
                      />
                    );
                  })}
                </div>
                <span
                  className="font-mono font-bold text-[14px] text-[#FBF8F1] tabular-nums"
                  data-testid="discards-left"
                >
                  {gameState.discardsLeft}
                </span>
              </div>
            </div>

            {/* Sort Segmented Control & Clear */}
            <div className="flex items-center gap-2">
              <div className="flex items-center p-0.5 rounded-[8px] bg-[#0E1626] border border-[#22324D]">
                <button
                  type="button"
                  onClick={() => setGameState((prev) => changeSortMode(prev, 'rank'))}
                  className={`px-2.5 py-1 text-[12px] font-medium rounded-[6px] transition-colors cursor-pointer whitespace-nowrap ${
                    gameState.sortMode === 'rank'
                      ? 'bg-[#22324D] text-[#FBF8F1]'
                      : 'text-[#8FA2C1] hover:text-[#DCE4F0]'
                  }`}
                >
                  Rank
                </button>
                <button
                  type="button"
                  onClick={() => setGameState((prev) => changeSortMode(prev, 'suit'))}
                  className={`px-2.5 py-1 text-[12px] font-medium rounded-[6px] transition-colors cursor-pointer whitespace-nowrap ${
                    gameState.sortMode === 'suit'
                      ? 'bg-[#22324D] text-[#FBF8F1]'
                      : 'text-[#8FA2C1] hover:text-[#DCE4F0]'
                  }`}
                >
                  Suit
                </button>
              </div>

              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setGameState((prev) => clearSelection(prev))}
                  className="px-2.5 py-1 text-[12px] font-medium text-[#9FB0CB] hover:text-[#FBF8F1] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Card Hand Row */}
          <div
            className="flex flex-wrap justify-center items-end gap-1.5 sm:gap-2.5 md:gap-3 pt-3 sm:pt-5 pb-2 sm:pb-3 min-h-[120px] sm:min-h-[168px] md:min-h-[178px]"
            data-testid="player-hand"
            aria-label="Your hand of playing cards"
          >
            {gameState.hand.map((card, index) => {
              const isSelected = gameState.selectedCardIds.includes(card.id);
              const isScoring = scoringIdSet.has(card.id);
              const isDealing = dealAnimIds.has(card.id);
              const isDiscarding = discardingIds.has(card.id);

              return (
                <PlayingCard
                  key={card.id}
                  card={card}
                  selected={isSelected}
                  isScoring={isScoring}
                  disabled={!isSelected && selectionFull}
                  isDealing={isDealing}
                  isDiscarding={isDiscarding}
                  dealDelayMs={isDealing ? index * 32 : 0}
                  onClick={() => handleToggleCard(card.id)}
                  size="md"
                />
              );
            })}
          </div>

          {/* Action Buttons */}
          <div className="mt-3 pt-4 border-t border-[#22324D] flex flex-wrap items-center justify-center sm:justify-between gap-3">
            <p className="hidden sm:block text-[12px] text-[#7D90B0] tabular-nums">
              Hand {gameState.hand.length}/{effectiveHandSize}
              <span aria-hidden="true" className="mx-2 text-[#3B4E70]">·</span>
              Selected {selectedCount}/{MAX_SELECTED_CARDS}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 w-full sm:w-auto">
              {gameState.players && gameState.sabotageCharges > 0 && (
                <div className="flex items-center gap-1.5 w-full sm:w-auto justify-center">
                  <button
                    type="button"
                    disabled={isAnimatingAction}
                    onClick={() => handleApplySabotage('target_tax')}
                    data-testid="sabotage-target-btn"
                    title="Raise opponent target by +15 points"
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-[10px] text-[12px] font-bold border bg-[#361A1D] border-[#C85A53]/70 text-[#F8D0CC] hover:bg-[#492226] hover:border-[#E06D65] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E06D65]"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-[#FF9B9B]" aria-hidden="true" />
                    <span>Sabotage +15 Target</span>
                  </button>
                  <button
                    type="button"
                    disabled={isAnimatingAction}
                    onClick={() => handleApplySabotage('discard_snatch')}
                    data-testid="sabotage-discard-btn"
                    title="Remove 1 discard from opponent next turn"
                    className="inline-flex items-center gap-1 px-2.5 py-2.5 rounded-[10px] text-[12px] font-bold border bg-[#2E2216] border-[#E6B84C]/60 text-[#F2D27E] hover:bg-[#3D2D1C] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]"
                  >
                    <Zap className="w-3.5 h-3.5 text-[#E6B84C]" aria-hidden="true" />
                    <span>−1 Discard</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleDiscard}
                disabled={!canDiscard}
                data-testid="discard-btn"
                className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-[10px] text-[14px] font-semibold border transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C] ${
                  canDiscard
                    ? 'bg-[#101829] border-[#39507A] text-[#F1EDE4] hover:bg-[#192640] hover:border-[#5574AC] cursor-pointer active:translate-y-[1px]'
                    : 'bg-[#0F1727] border-[#1F2D46] text-[#5C6F91] cursor-not-allowed'
                }`}
              >
                Discard{gameState.selectedCardIds.length > 0 ? ` (${gameState.selectedCardIds.length})` : ''}
              </button>

              <button
                type="button"
                onClick={handlePlayHand}
                disabled={!canPlay}
                data-testid="play-hand-btn"
                className={`flex-1 sm:flex-initial px-7 py-2.5 rounded-[10px] text-[14px] font-bold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBF8F1] ${
                  canPlay
                    ? 'bg-[#E6B84C] text-[#0B1221] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] cursor-pointer active:translate-y-[1px]'
                    : 'bg-[#1C2740] text-[#66799C] cursor-not-allowed'
                }`}
              >
                Play Hand{livePreview ? ` (+${livePreview.effectivePoints})` : ''}
              </button>

              {targetMet && gameState.playsLeft > 0 && (
                <button
                  type="button"
                  onClick={handleFinishRound}
                  data-testid="finish-round-btn"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[10px] bg-[#1E2E4A] border border-[#E6B84C]/45 text-[#F2D27E] font-semibold text-[13px] hover:bg-[#24385A] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]"
                >
                  <span>
                    {gameState.players
                      ? gameState.activePlayerIndex === 0
                        ? 'End Turn'
                        : 'Finish Round'
                      : gameState.maxRounds !== null && gameState.round >= gameState.maxRounds
                        ? 'Finish Match'
                        : 'Bonus Shoppe'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </section>
      </main>

      <ScoringDrawer
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        activeHandRank={livePreview?.rank ?? null}
      />

      {gameState.phase === 'gameover' && !roomModalOpen && (
        <GameOverModal
          state={gameState}
          bestStats={bestStats}
          onRestart={() => handleStartNewRun()}
          onOpenRoom={() => setRoomModalOpen(true)}
          onTitle={() => setGameState(createInitialTitleState(matchConfig))}
        />
      )}

      <RoomModal
        open={roomModalOpen}
        initialConfig={matchConfig}
        onClose={() => setRoomModalOpen(false)}
        onCreate={handleCreateRoom}
      />
    </div>
  );
}
