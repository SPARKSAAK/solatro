import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  LogOut,
  Shield,
  Skull,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { sound } from '../game/audio';
import { sortHand } from '../game/engine';
import { evaluatePokerHand } from '../game/poker';
import {
  allActivePlayersDone,
  allActivePlayersShopReady,
  getEffectiveRoundParams,
  scoreShowdownHand,
} from '../game/showdownRules';
import {
  BOSS_MODIFIER_MAP,
  BossModifierId,
  BotDifficulty,
  SABOTAGE_TOKEN_MAP,
  SabotagePickToken,
  ShowdownEvent,
} from '../game/showdownTypes';
import {
  Card,
  formatWildAssignment,
  MAX_SELECTED_CARDS,
  SabotageNotice,
  SHOP_ITEMS,
  ShopItemId,
  SortMode,
  TableEvent,
} from '../game/types';
import {
  addBotPlayer,
  ensureBotHandsForCurrentRound,
  ensureOwnHandForCurrentRound,
  executeOneBotStep,
  fetchSupabaseRoomSnapshot,
  markShopReady,
  maybeAdvanceAfterPlaying,
  maybeAdvanceFromShop,
  performPlayerActivateBonus,
  performPlayerDiscard,
  performPlayerFinishRoundEarly,
  performPlayerPlayHand,
  purchaseShowdownShopItem,
  rematchShowdownRoom,
  removeBotPlayer,
  selectBossModifier,
  ShowdownSnapshot,
  startShowdownMatch,
  submitSabotageDraftPick,
  subscribeToShowdownRoom,
  updateMaxRoundsSetting,
  updateStartingRoundSetting,
} from '../lib/showdownService';
import { OpponentStrip } from './OpponentStrip';
import { CardBack, PlayingCard } from './PlayingCard';
import { SabotageToast } from './SabotageToast';
import { ShowdownBossSelect } from './ShowdownBossSelect';
import { ShowdownGameOver } from './ShowdownGameOver';
import { ShowdownLobby } from './ShowdownLobby';
import { ShowdownShopView } from './ShowdownShopView';

function formatEventText(ev: ShowdownEvent): string | null {
  const p = ev.payload;
  switch (ev.eventType) {
    case 'player_joined':
      return `${String(p.display_name ?? 'Player')} joined the table`;
    case 'bot_added':
      return `Added ${String(p.display_name ?? 'CPU')} (${String(p.difficulty ?? 'balanced')})`;
    case 'boss_selected': {
      const boss = BOSS_MODIFIER_MAP[String(p.boss_id) as BossModifierId];
      return boss ? `Boss rule: ${boss.name} (${boss.effectLabel})` : 'Boss rule locked';
    }
    case 'hand_played': {
      const base = `${String(p.name ?? 'Player')} played ${String(p.label ?? 'hand')} (+${String(p.points ?? 0)})`;
      if (p.eliminated) return `${base} — ELIMINATED`;
      if (p.shield_saved) return `${base} — Shield saved!`;
      return base;
    }
    case 'sabotage_drafted': {
      const tok = SABOTAGE_TOKEN_MAP[String(p.token_id) as keyof typeof SABOTAGE_TOKEN_MAP];
      return `${String(p.attacker_name ?? 'Player')} hit ${String(p.target_name ?? 'rival')} with ${tok?.name ?? 'Sabotage'}`;
    }
    case 'sabotage_skipped':
      return `${String(p.attacker_name ?? 'Player')} skipped sabotage draft`;
    case 'round_banked':
      return `${String(p.name ?? 'Player')} banked ${String(p.score ?? 0)} pts`;
    default:
      return null;
  }
}

interface ShowdownArenaProps {
  initialSnapshot: ShowdownSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onLeave: () => void;
}

export function ShowdownArena({
  initialSnapshot,
  muted,
  onToggleMute,
  onOpenRules,
  onLeave,
}: ShowdownArenaProps) {
  const [snapshot, setSnapshot] = useState<ShowdownSnapshot>(initialSnapshot);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [includeBankedJoker, setIncludeBankedJoker] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('rank');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [botTicker, setBotTicker] = useState<string | null>(null);
  const [playBatch, setPlayBatch] = useState<{
    id: number;
    cards: Card[];
    label: string;
    points: number;
    doubled: boolean;
    wildAsLabel: string | null;
  } | null>(null);
  const [jokerAnim, setJokerAnim] = useState<'banked' | 'destroyed' | null>(null);
  const [toast, setToast] = useState<TableEvent | null>(null);
  const [sabotageToast, setSabotageToast] = useState<SabotageNotice | null>(null);
  const [sabotageShake, setSabotageShake] = useState(false);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const sortModeRef = useRef(sortMode);
  sortModeRef.current = sortMode;
  const botRunningRef = useRef(false);
  const mountedRef = useRef(true);
  const refreshSeqRef = useRef(0);
  const actionChainRef = useRef<Promise<void>>(Promise.resolve());
  const timersRef = useRef<number[]>([]);
  const batchCounterRef = useRef(0);
  const toastCounterRef = useRef(0);
  const prevPendingSabCountRef = useRef(0);
  const prevPhaseRef = useRef(initialSnapshot.room.phase);
  const prevRoundRef = useRef(initialSnapshot.room.round);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      if (mountedRef.current) fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const showToast = useCallback(
    (title: string, detail: string, kind: TableEvent['kind'], durationMs = 2600) => {
      toastCounterRef.current += 1;
      const id = toastCounterRef.current;
      setToast({ id, kind, title, detail });
      scheduleTimer(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, durationMs);
    },
    [scheduleTimer]
  );

  const triggerJokerEvents = useCallback(
    (events: Array<'joker_banked' | 'joker_destroyed'>) => {
      if (events.includes('joker_destroyed')) {
        sound.jokerDestroyed();
        setJokerAnim('destroyed');
        showToast(
          'Both Jokers Destroyed!',
          'Drew a 2nd Joker while holding one.',
          'joker_destroyed',
          3200
        );
        scheduleTimer(() => setJokerAnim(null), 500);
      } else if (events.includes('joker_banked')) {
        sound.jokerBanked();
        setJokerAnim('banked');
        showToast(
          'Joker Banked!',
          'Wildcard ready in your Joker slot.',
          'joker_banked',
          2600
        );
        scheduleTimer(() => setJokerAnim(null), 460);
      }
    },
    [scheduleTimer, showToast]
  );

  const triggerSabotageNotice = useCallback(
    (sender: string, tokenName: string, effectLabel: string, detail: string, incoming: boolean) => {
      toastCounterRef.current += 1;
      sound.sabotageSnap();
      setSabotageToast({
        id: toastCounterRef.current,
        kind: 'target_tax',
        sender,
        target: incoming ? 'You' : sender,
        effectLabel,
        detail,
        incoming,
      });
      if (incoming) {
        setSabotageShake(true);
        scheduleTimer(() => setSabotageShake(false), 420);
      }
    },
    [scheduleTimer]
  );

  const runSerialized = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    let resolveResult!: (value: T) => void;
    let rejectResult!: (err: unknown) => void;
    const resultPromise = new Promise<T>((resolve, reject) => {
      resolveResult = resolve;
      rejectResult = reject;
    });

    actionChainRef.current = actionChainRef.current
      .catch(() => {})
      .then(async () => {
        try {
          resolveResult(await task());
        } catch (err) {
          rejectResult(err);
        }
      });

    return resultPromise;
  }, []);

  const me = useMemo(
    () => snapshot.players.find((p) => p.id === snapshot.myPlayerId) ?? null,
    [snapshot.players, snapshot.myPlayerId]
  );
  const opponents = useMemo(
    () => snapshot.players.filter((p) => p.id !== snapshot.myPlayerId),
    [snapshot.players, snapshot.myPlayerId]
  );

  // Mirror state machine phase to document.body.dataset.phase
  useEffect(() => {
    document.body.dataset.state =
      snapshot.room.phase === 'GAME_OVER' ? 'gameover' : 'playing';
    document.body.dataset.phase = `showdown_${snapshot.room.phase.toLowerCase()}`;
  }, [snapshot.room.phase]);

  // Trigger dramatic Sabotage toast & sound when you get hit in SHOP or enter PLAYING with sabotages
  useEffect(() => {
    if (!me) return;
    const prevCount = prevPendingSabCountRef.current;
    const curCount = me.pendingSabotages.length;
    if (snapshot.room.phase === 'SHOP' && curCount > prevCount) {
      const latest = me.pendingSabotages[curCount - 1];
      const def = SABOTAGE_TOKEN_MAP[latest.tokenId];
      triggerSabotageNotice(
        latest.fromName,
        def.name,
        def.effectLabel,
        `${latest.fromName} hit you with ${def.name} for next round.`,
        true
      );
    }
    prevPendingSabCountRef.current = curCount;

    const enteredNewRoundPlaying =
      snapshot.room.phase === 'PLAYING' &&
      (prevPhaseRef.current !== 'PLAYING' || prevRoundRef.current !== snapshot.room.round);
    if (enteredNewRoundPlaying && me.activeEffects.length > 0) {
      const first = me.activeEffects[0];
      const def = SABOTAGE_TOKEN_MAP[first.tokenId];
      const extra = me.activeEffects.length > 1 ? ` (+${me.activeEffects.length - 1} more)` : '';
      triggerSabotageNotice(
        first.fromName,
        def.name,
        def.effectLabel,
        `${def.name} from ${first.fromName}${extra} is active this round.`,
        true
      );
    }

    if (snapshot.room.phase === 'GAME_OVER' && prevPhaseRef.current !== 'GAME_OVER') {
      if (snapshot.room.winnerPlayerId === me.id) {
        sound.roundClear();
        sound.jokerChime();
      } else {
        sound.gameOver();
      }
    }

    prevPhaseRef.current = snapshot.room.phase;
    prevRoundRef.current = snapshot.room.round;
  }, [me, snapshot.room.phase, snapshot.room.round, snapshot.room.winnerPlayerId, triggerSabotageNotice]);

  // Clear local card selection and reset scroll when round or phase shifts
  useEffect(() => {
    setSelectedCardIds([]);
    setIncludeBankedJoker(false);
    setPlayBatch(null);
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [snapshot.room.round, snapshot.room.phase]);

  // Real-time Supabase subscription (debounced + sequence-guarded, independent of sortMode)
  useEffect(() => {
    if (snapshot.mode !== 'supabase') return;
    const roomId = snapshot.room.id;
    const myUserId = me?.userId ?? '';
    const myPlayerId = snapshot.myPlayerId;
    let debounceTimer: number | null = null;

    const refresh = async () => {
      const seq = ++refreshSeqRef.current;
      const res = await fetchSupabaseRoomSnapshot(roomId, myUserId, myPlayerId);
      if (!mountedRef.current || seq !== refreshSeqRef.current || !res.snapshot) return;
      const ensured = await ensureOwnHandForCurrentRound(res.snapshot, sortModeRef.current);
      if (!mountedRef.current || seq !== refreshSeqRef.current) return;
      setSnapshot(ensured);
    };

    const unsub = subscribeToShowdownRoom(roomId, () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void refresh();
      }, 90);
    });
    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      unsub();
    };
  }, [snapshot.mode, snapshot.room.id, snapshot.myPlayerId, me?.userId]);

  // Ensure human guests & host-owned bots always have a hand matching room.round
  useEffect(() => {
    if (snapshot.mode !== 'supabase' || snapshot.room.phase !== 'PLAYING') return;
    if (!me || me.status !== 'active' || me.roundDone) return;
    const myHand = snapshot.myPrivateHand;
    const wrongRound = !myHand || myHand.round !== snapshot.room.round;
    const emptyStart =
      myHand !== null &&
      myHand.hand.length === 0 &&
      me.playedHandsThisRound.length === 0 &&
      me.roundScore === 0;
    const botsNeedDeal =
      Boolean(me.isHost) &&
      snapshot.players.some((p) => {
        if (!p.isBot || p.status !== 'active' || p.roundDone) return false;
        const priv = snapshot.botPrivateHands[p.id];
        return !priv || priv.round !== snapshot.room.round;
      });

    if (!wrongRound && !emptyStart && !botsNeedDeal) return;

    void runSerialized(async () => {
      let cur = snapshotRef.current;
      const own = await ensureOwnHandForCurrentRound(cur, sortModeRef.current);
      cur = own;
      const withBots = await ensureBotHandsForCurrentRound(cur, sortModeRef.current);
      if (mountedRef.current && withBots !== snapshotRef.current) {
        setSnapshot(withBots);
      }
    });
  }, [snapshot, me, runSerialized]);

  // Host-authoritative auto-advance when all players finish PLAYING or ready up in SHOP
  useEffect(() => {
    const canHostAdvance = snapshot.mode === 'local' || Boolean(me?.isHost);
    if (!canHostAdvance) return;

    if (snapshot.room.phase === 'PLAYING' && allActivePlayersDone(snapshot.players)) {
      const timer = window.setTimeout(() => {
        void runSerialized(async () => {
          const next = await maybeAdvanceAfterPlaying(snapshotRef.current);
          if (mountedRef.current && next !== snapshotRef.current) {
            setSnapshot(next);
          }
        });
      }, 220);
      return () => window.clearTimeout(timer);
    }

    if (
      snapshot.room.phase === 'SHOP' &&
      allActivePlayersShopReady(snapshot.room, snapshot.players)
    ) {
      const timer = window.setTimeout(() => {
        void runSerialized(async () => {
          const next = await maybeAdvanceFromShop(snapshotRef.current, sortModeRef.current);
          if (mountedRef.current && next !== snapshotRef.current) {
            setSnapshot(next);
          }
        });
      }, 220);
      return () => window.clearTimeout(timer);
    }
  }, [snapshot, me?.isHost, runSerialized]);

  // Host-driven paced CPU Bot runner (1 action per beat so solo testers can watch live!)
  useEffect(() => {
    const canDriveBots = snapshot.mode === 'local' || Boolean(me?.isHost);
    if (!canDriveBots) return;
    const { phase } = snapshot.room;
    if (phase === 'LOBBY' || phase === 'GAME_OVER') return;

    const hasBotWork =
      (phase === 'BOSS_SELECT' &&
        snapshot.players.some((p) => p.id === snapshot.room.bossSelectorPlayerId && p.isBot)) ||
      (phase === 'PLAYING' &&
        snapshot.players.some((p) => p.isBot && p.status === 'active' && !p.roundDone)) ||
      (phase === 'SHOP' &&
        ((!snapshot.room.shopDraftComplete &&
          snapshot.players.some(
            (p) => p.id === snapshot.room.shopDraftOrder[snapshot.room.shopDraftIndex] && p.isBot
          )) ||
          (snapshot.room.shopDraftComplete &&
            snapshot.players.some((p) => p.isBot && p.status === 'active' && !p.shopReady))));

    if (!hasBotWork) return;

    const delay = phase === 'BOSS_SELECT' ? 950 : phase === 'SHOP' ? 750 : 900;
    const timer = window.setTimeout(() => {
      if (botRunningRef.current) return;
      botRunningRef.current = true;
      void runSerialized(async () => {
        try {
          const res = await executeOneBotStep(snapshotRef.current);
          if (res && mountedRef.current) {
            setSnapshot(res.snapshot);
            setBotTicker(res.description);
          }
        } finally {
          botRunningRef.current = false;
        }
      });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [snapshot, me?.isHost, runSerialized]);

  // Sorted player hand
  const sortedHand: Card[] = useMemo(() => {
    if (!snapshot.myPrivateHand) return [];
    return sortHand(snapshot.myPrivateHand.hand, sortMode);
  }, [snapshot.myPrivateHand, sortMode]);

  // Live preview using exact Showdown Boss + Sabotage scoring rules!
  const livePreview = useMemo(() => {
    if (!me || !snapshot.myPrivateHand) return null;
    const selected: Card[] = selectedCardIds
      .map((id) => snapshot.myPrivateHand!.hand.find((c) => c.id === id))
      .filter((c): c is Card => Boolean(c));
    if (includeBankedJoker && me.bankedJoker) {
      selected.push(me.bankedJoker);
    }
    if (selected.length === 0) return null;
    const evaluated = evaluatePokerHand(selected);
    if (!evaluated) return null;
    const doubled = me.inventory.double_score && me.doubleScoreArmed;
    const breakdown = scoreShowdownHand(
      evaluated,
      selected,
      doubled,
      snapshot.room.activeBossId,
      me.activeEffects,
      me.playedHandsThisRound.length === 0
    );
    return {
      ...evaluated,
      ...breakdown,
      wildAsLabel: evaluated.wildAssignments[0]
        ? formatWildAssignment(evaluated.wildAssignments[0])
        : null,
    };
  }, [me, snapshot.myPrivateHand, selectedCardIds, includeBankedJoker, snapshot.room.activeBossId]);

  const handleAddBot = useCallback((difficulty: BotDifficulty) => {
    setBusy(true);
    setError(null);
    void runSerialized(async () => {
      try {
        const res = await addBotPlayer(snapshotRef.current, difficulty);
        if (res.error) setError(res.error);
        if (res.snapshot) setSnapshot(res.snapshot);
      } finally {
        setBusy(false);
      }
    });
  }, [runSerialized]);

  const handleRemoveBot = useCallback((botPlayerId: string) => {
    setBusy(true);
    setError(null);
    void runSerialized(async () => {
      try {
        const res = await removeBotPlayer(snapshotRef.current, botPlayerId);
        if (res.error) setError(res.error);
        if (res.snapshot) setSnapshot(res.snapshot);
      } finally {
        setBusy(false);
      }
    });
  }, [runSerialized]);

  const handleToggleStartingRound = useCallback((startingRound: 1 | 3) => {
    void runSerialized(async () => {
      const next = await updateStartingRoundSetting(snapshotRef.current, startingRound);
      setSnapshot(next);
    });
  }, [runSerialized]);

  const handleToggleMaxRounds = useCallback((maxRounds: number | null) => {
    void runSerialized(async () => {
      const next = await updateMaxRoundsSetting(snapshotRef.current, maxRounds);
      setSnapshot(next);
    });
  }, [runSerialized]);

  const handleStartMatch = useCallback(() => {
    setBusy(true);
    setError(null);
    void runSerialized(async () => {
      try {
        const res = await startShowdownMatch(snapshotRef.current, sortModeRef.current);
        if (res.error) setError(res.error);
        if (res.snapshot) {
          sound.select(true);
          setSnapshot(res.snapshot);
        }
      } finally {
        setBusy(false);
      }
    });
  }, [runSerialized]);

  const handleSelectBoss = useCallback((bossId: BossModifierId) => {
    setBusy(true);
    void runSerialized(async () => {
      try {
        const next = await selectBossModifier(snapshotRef.current, bossId, sortModeRef.current);
        sound.roundClear();
        setSnapshot(next);
      } finally {
        setBusy(false);
      }
    });
  }, [runSerialized]);

  const handleToggleCard = useCallback((cardId: string) => {
    if (!me || me.roundDone || me.status !== 'active') return;
    setSelectedCardIds((prev) => {
      if (prev.includes(cardId)) {
        sound.select(false);
        return prev.filter((id) => id !== cardId);
      }
      const total = prev.length + (includeBankedJoker && me.bankedJoker ? 1 : 0);
      if (total >= MAX_SELECTED_CARDS) return prev;
      sound.select(true);
      return [...prev, cardId];
    });
  }, [me, includeBankedJoker]);

  const handleToggleJoker = useCallback(() => {
    if (!me || !me.bankedJoker || me.roundDone) return;
    setIncludeBankedJoker((prev) => {
      if (!prev && selectedCardIds.length >= MAX_SELECTED_CARDS) return prev;
      sound.select(!prev);
      return !prev;
    });
  }, [me, selectedCardIds.length]);

  const handlePlayHand = useCallback(() => {
    if (!me || busy || me.roundDone || me.playsLeft <= 0) return;
    const total = selectedCardIds.length + (includeBankedJoker && me.bankedJoker ? 1 : 0);
    if (total === 0) return;

    const chosenIds = [...selectedCardIds];
    const useJoker = includeBankedJoker;
    const previewStrength = livePreview?.strength ?? 1;

    setBusy(true);
    void runSerialized(async () => {
      try {
        const res = await performPlayerPlayHand(
          snapshotRef.current,
          me.id,
          chosenIds,
          useJoker,
          sortModeRef.current
        );
        if (!res) return;

        setSelectedCardIds([]);
        setIncludeBankedJoker(false);
        sound.playHand(previewStrength);

        batchCounterRef.current += 1;
        const batchId = batchCounterRef.current;
        setPlayBatch({
          id: batchId,
          cards: res.playedHand.cards,
          label: res.playedHand.label,
          points: res.playedHand.points,
          doubled: res.playedHand.doubled,
          wildAsLabel: res.playedHand.wildAsLabel,
        });
        scheduleTimer(() => {
          setPlayBatch((curr) => (curr?.id === batchId ? null : curr));
        }, 1150);

        if (res.jokerEvents.length > 0) {
          triggerJokerEvents(res.jokerEvents);
        }
        if (res.roundEnded) {
          const updatedMe = res.snapshot.players.find((p) => p.id === me.id);
          if (updatedMe?.status === 'eliminated') sound.gameOver();
          else if (updatedMe?.shieldSavedThisRound) {
            sound.shieldSave();
            showToast('Shield Saved You!', 'Your Shield broke to keep you in the match.', 'shield_saved', 3200);
          } else {
            sound.roundClear();
          }
        }
        setSnapshot(res.snapshot);
      } finally {
        setBusy(false);
      }
    });
  }, [me, busy, selectedCardIds, includeBankedJoker, livePreview?.strength, runSerialized, scheduleTimer, triggerJokerEvents, showToast]);

  const handleDiscard = useCallback(() => {
    if (!me || busy || me.roundDone || me.discardsLeft <= 0 || selectedCardIds.length === 0) return;
    const chosenIds = [...selectedCardIds];
    setBusy(true);
    void runSerialized(async () => {
      try {
        const res = await performPlayerDiscard(
          snapshotRef.current,
          me.id,
          chosenIds,
          sortModeRef.current
        );
        if (!res) return;

        setSelectedCardIds([]);
        setIncludeBankedJoker(false);
        sound.discard();
        if (res.jokerEvents.length > 0) {
          triggerJokerEvents(res.jokerEvents);
        }
        setSnapshot(res.snapshot);
      } finally {
        setBusy(false);
      }
    });
  }, [me, busy, selectedCardIds, runSerialized, triggerJokerEvents]);

  const handleActivateBonus = useCallback((itemId: ShopItemId) => {
    if (!me || busy || me.roundDone) return;
    setBusy(true);
    void runSerialized(async () => {
      try {
        const res = await performPlayerActivateBonus(
          snapshotRef.current,
          me.id,
          itemId,
          sortModeRef.current
        );
        if (!res) return;
        sound.shopBuy();
        if (res.jokerEvents.length > 0) {
          triggerJokerEvents(res.jokerEvents);
        } else {
          showToast(res.toast.title, res.toast.detail, res.toast.kind, 2400);
        }
        setSnapshot(res.snapshot);
      } finally {
        setBusy(false);
      }
    });
  }, [me, busy, runSerialized, triggerJokerEvents, showToast]);

  const handleFinishEarly = useCallback(() => {
    if (!me || busy || me.roundDone) return;
    setBusy(true);
    void runSerialized(async () => {
      try {
        const next = await performPlayerFinishRoundEarly(snapshotRef.current, me.id);
        sound.roundClear();
        setSnapshot(next);
      } finally {
        setBusy(false);
      }
    });
  }, [me, busy, runSerialized]);

  const handleDraftSabotage = useCallback(
    (tokenId: SabotagePickToken, targetPlayerId: string | null) => {
      if (!me || busy) return;
      setBusy(true);
      setError(null);
      void runSerialized(async () => {
        try {
          const res = await submitSabotageDraftPick(
            snapshotRef.current,
            me.id,
            tokenId,
            targetPlayerId
          );
          if (res.error) setError(res.error);
          else if (tokenId !== 'skip') {
            const def = SABOTAGE_TOKEN_MAP[tokenId];
            const target = res.snapshot.players.find((p) => p.id === targetPlayerId);
            triggerSabotageNotice(
              me.displayName,
              def.name,
              def.effectLabel,
              `Hit ${target?.displayName ?? 'opponent'} with ${def.name} for next round.`,
              false
            );
          } else {
            sound.select(false);
          }
          setSnapshot(res.snapshot);
        } finally {
          setBusy(false);
        }
      });
    },
    [me, busy, runSerialized, triggerSabotageNotice]
  );

  const handleShopPurchase = useCallback((itemId: ShopItemId) => {
    if (!me || busy) return;
    setBusy(true);
    void runSerialized(async () => {
      try {
        const next = await purchaseShowdownShopItem(snapshotRef.current, me.id, itemId);
        if (next !== snapshotRef.current) sound.shopBuy();
        setSnapshot(next);
      } finally {
        setBusy(false);
      }
    });
  }, [me, busy, runSerialized]);

  const handleToggleReady = useCallback(() => {
    if (!me || busy) return;
    setBusy(true);
    void runSerialized(async () => {
      try {
        const next = await markShopReady(snapshotRef.current, me.id, !me.shopReady);
        sound.select(!me.shopReady);
        setSnapshot(next);
      } finally {
        setBusy(false);
      }
    });
  }, [me, busy, runSerialized]);

  const handleRematch = useCallback(() => {
    setBusy(true);
    void runSerialized(async () => {
      try {
        const next = await rematchShowdownRoom(snapshotRef.current);
        setSabotageToast(null);
        setToast(null);
        setBotTicker(null);
        setSnapshot(next);
      } finally {
        setBusy(false);
      }
    });
  }, [runSerialized]);

  // Keyboard shortcuts during PLAYING: Enter plays selected hand, Escape clears selection
  useEffect(() => {
    if (snapshot.room.phase !== 'PLAYING' || !me || me.roundDone) return;
    const count = selectedCardIds.length + (includeBankedJoker && me.bankedJoker ? 1 : 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && count > 0) {
        setSelectedCardIds([]);
        setIncludeBankedJoker(false);
      } else if (e.key === 'Enter' && count > 0 && me.playsLeft > 0 && !busy) {
        e.preventDefault();
        handlePlayHand();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snapshot.room.phase, me, selectedCardIds.length, includeBankedJoker, busy, handlePlayHand]);

  // --- Phase Routing ---
  if (snapshot.room.phase === 'LOBBY') {
    return (
      <ShowdownLobby
        mode={snapshot.mode}
        room={snapshot.room}
        players={snapshot.players}
        myPlayerId={snapshot.myPlayerId}
        busy={busy}
        error={error}
        onAddBot={handleAddBot}
        onRemoveBot={handleRemoveBot}
        onToggleStartingRound={handleToggleStartingRound}
        onToggleMaxRounds={handleToggleMaxRounds}
        onStartMatch={handleStartMatch}
        onLeave={onLeave}
      />
    );
  }

  if (snapshot.room.phase === 'BOSS_SELECT') {
    return (
      <ShowdownBossSelect
        room={snapshot.room}
        players={snapshot.players}
        myPlayerId={snapshot.myPlayerId}
        busy={busy}
        onSelectBoss={handleSelectBoss}
      />
    );
  }

  if (snapshot.room.phase === 'SHOP') {
    return (
      <>
        <SabotageToast notice={sabotageToast} placement="bottom-right" onDismiss={() => setSabotageToast(null)} />
        <ShowdownShopView
          room={snapshot.room}
          players={snapshot.players}
          myPlayerId={snapshot.myPlayerId}
          busy={busy}
          error={error}
          onDraftSabotage={handleDraftSabotage}
          onPurchaseItem={handleShopPurchase}
          onToggleReady={handleToggleReady}
        />
      </>
    );
  }

  if (snapshot.room.phase === 'GAME_OVER') {
    return (
      <ShowdownGameOver
        room={snapshot.room}
        players={snapshot.players}
        myPlayerId={snapshot.myPlayerId}
        onRematch={handleRematch}
        onLeave={onLeave}
      />
    );
  }

  // --- PLAYING PHASE ---
  if (!me) return null;

  const myParams = getEffectiveRoundParams(
    snapshot.room.round,
    snapshot.room.activeBossId,
    me.activeEffects,
    me.extraCardActive,
    me.extraDiscardActive,
    me.extraHandActive
  );
  const myTargetMet = me.roundScore >= myParams.target;
  const myPct = Math.min(100, (me.roundScore / Math.max(1, myParams.target)) * 100);
  const selectedCount =
    selectedCardIds.length + (includeBankedJoker && me.bankedJoker ? 1 : 0);
  const selectionFull = selectedCount >= MAX_SELECTED_CARDS;
  const activeBoss = snapshot.room.activeBossId
    ? BOSS_MODIFIER_MAP[snapshot.room.activeBossId]
    : null;
  const scoringSet = new Set(livePreview?.scoringCardIds ?? []);
  const latestFeedLine =
    botTicker ??
    (snapshot.events[0] ? formatEventText(snapshot.events[0]) : null);

  return (
    <div className="min-h-screen w-full solatro-table-surface solatro-felt-grain flex flex-col justify-between overflow-x-hidden">
      <SabotageToast notice={sabotageToast} placement="bottom-right" onDismiss={() => setSabotageToast(null)} />

      {/* Compact Showdown Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3">
        <div
          className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-2.5 rounded-[14px] bg-[#152036] border ${
            sabotageShake ? 'border-[#E05A5A] animate-sabotage-shake' : 'border-[#24334F]'
          }`}
        >
          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono font-extrabold text-[13px] tracking-[0.18em] px-2.5 py-1 rounded-[7px] bg-[#0E1626] border border-[#E6B84C]/45 text-[#E6B84C]">
              {snapshot.room.code}
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[12px] text-[#8FA2C1]">Round</span>
              <span
                className="text-[20px] font-extrabold text-[#FBF8F1] tabular-nums"
                style={{ fontFamily: 'var(--font-display)' }}
                data-testid="showdown-round-num"
              >
                {snapshot.room.round}
              </span>
              {snapshot.room.settings.maxRounds ? (
                <span className="text-[12px] font-semibold text-[#6F82A3] tabular-nums">
                  /{snapshot.room.settings.maxRounds}
                </span>
              ) : null}
            </div>
            {activeBoss && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#361A1D] border border-[#C85A53]/55 text-[11px] font-semibold text-[#F5B7B1]">
                <Skull className="w-3 h-3" aria-hidden="true" />
                {activeBoss.name}: {activeBoss.effectLabel}
              </span>
            )}
          </div>

          <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 sm:max-w-sm flex flex-col gap-1">
            <div className="flex items-baseline justify-between text-[12px] tabular-nums">
              <span>
                <strong className={`text-[16px] ${myTargetMet ? 'text-[#E6B84C]' : 'text-[#FBF8F1]'}`}>
                  {me.roundScore}
                </strong>{' '}
                <span className="text-[#6F82A3]">/ {myParams.target}</span>
              </span>
              <span className="text-[#9FB0CB]">
                Total <strong className="font-mono text-[#DCE4F0]">{me.totalScore}</strong>
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#0C1425] overflow-hidden border border-[#22324D]">
              <div
                className={`h-full origin-left transition-transform duration-300 ${
                  myTargetMet ? 'bg-[#E6B84C]' : 'bg-[#6F93C9]'
                }`}
                style={{ transform: `scaleX(${myPct / 100})` }}
              />
            </div>
          </div>

          <div className="order-2 sm:order-3 flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenRules}
              aria-label="Rules"
              className="w-9 h-9 rounded-[8px] flex items-center justify-center bg-[#101829] border border-[#24334F] text-[#B7C6DD] hover:text-[#FBF8F1] cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="w-9 h-9 rounded-[8px] flex items-center justify-center bg-[#101829] border border-[#24334F] text-[#B7C6DD] hover:text-[#FBF8F1] cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onLeave}
              aria-label="Leave Showdown"
              title="Leave Room"
              className="w-9 h-9 rounded-[8px] flex items-center justify-center bg-[#101829] border border-[#24334F] text-[#B7C6DD] hover:text-[#F8D0CC] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Showdown Playfield */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-3 flex flex-col justify-between gap-3">
        {/* LIVE FACE-UP OPPONENTS (Played Hands & Banked Jokers) */}
        <OpponentStrip
          opponents={opponents}
          round={snapshot.room.round}
          bossId={snapshot.room.activeBossId}
        />

        {/* Incoming Sabotage Effects + Live Feed Line */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-[10px] bg-[#101829]/85 border border-[#22324D] text-[12px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {me.activeEffects.length > 0 ? (
              me.activeEffects.map((eff, idx) => {
                const def = SABOTAGE_TOKEN_MAP[eff.tokenId];
                return (
                  <span
                    key={`${eff.tokenId}-${idx}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#361D22] border border-[#C85A53]/55 text-[#F5B7B1] font-medium"
                  >
                    <Zap className="w-3 h-3" aria-hidden="true" />
                    {def.name} from {eff.fromName}: {def.effectLabel}
                  </span>
                );
              })
            ) : (
              <span className="text-[#7D90B0]">No active sabotages on you</span>
            )}
          </div>
          {latestFeedLine && (
            <span className="text-[#9FB0CB] truncate max-w-md" aria-live="polite">
              {latestFeedLine}
            </span>
          )}
        </div>

        {/* Center Stage: Your Joker Slot | Hand Preview | Deck */}
        <section className="grid grid-cols-2 md:grid-cols-[150px_1fr_150px] items-center gap-3 sm:gap-5">
          {/* Banked Joker */}
          <div className="flex flex-col items-center gap-1.5 order-1">
            <span className="text-[11px] font-semibold tracking-[0.1em] text-[#9FB0CB]">
              Your Joker
            </span>
            {me.bankedJoker ? (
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
                  card={me.bankedJoker}
                  selected={includeBankedJoker}
                  disabled={!includeBankedJoker && selectionFull}
                  onClick={handleToggleJoker}
                  wildAsLabel={includeBankedJoker ? livePreview?.wildAsLabel ?? null : null}
                  size="sm"
                />
              </div>
            ) : (
              <div
                className={`w-[56px] h-[80px] rounded-[7px] border border-dashed border-[#E6B84C]/35 bg-[#111A2E]/65 flex flex-col items-center justify-center text-[10px] text-[#7F92B2] ${
                  jokerAnim === 'destroyed' ? 'animate-joker-shatter' : ''
                }`}
              >
                <Sparkles className="w-4 h-4 text-[#E6B84C]/45 mb-0.5" aria-hidden="true" />
                Empty
              </div>
            )}
          </div>

          {/* Center Preview */}
          <div className="col-span-2 md:col-span-1 order-3 md:order-2 flex flex-col items-center justify-center text-center relative min-h-[112px] rounded-[14px] bg-[#101829]/65 border border-[#202E49] px-4 py-3">
            {/* Transient Toast for Joker Bank/Destroy, Bonus, or Shield */}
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
                      className="animate-card-play-showdown"
                    >
                      <PlayingCard
                        card={card}
                        size="sm"
                        wildAsLabel={card.isJoker ? playBatch.wildAsLabel : null}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-1.5 animate-played-banner flex items-baseline gap-2 px-3.5 py-1 rounded-[8px] bg-[#152036] border border-[#E6B84C]/70 shadow-xl">
                  <span
                    className="text-[14px] font-bold text-[#FBF8F1]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {playBatch.label}
                  </span>
                  <span className="font-mono font-bold text-[14px] text-[#E6B84C] tabular-nums">
                    +{playBatch.points}
                    {playBatch.doubled ? ' (2×)' : ''}
                  </span>
                </div>
              </div>
            )}

            {me.roundDone ? (
              <div className="flex flex-col items-center gap-1.5">
                {me.status === 'eliminated' ? (
                  <>
                    <span className="text-[12px] font-semibold tracking-[0.14em] text-[#E07A6B]">
                      ELIMINATED
                    </span>
                    <p className="text-[18px] font-bold text-[#FBF8F1]">
                      Missed target ({me.roundScore}/{myParams.target})
                    </p>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.12em] text-[#5FC489]">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      ROUND COMPLETE
                    </span>
                    <p className="text-[18px] font-bold text-[#FBF8F1]">
                      {me.roundScore} pts banked · Waiting for opponents…
                    </p>
                  </>
                )}
              </div>
            ) : livePreview ? (
              <>
                <span className="text-[10px] font-semibold tracking-[0.12em] text-[#8FA2C1]">
                  HAND PREVIEW · {selectedCount}/{MAX_SELECTED_CARDS}
                </span>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <span
                    className="text-[26px] font-extrabold text-[#FBF8F1] leading-none"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {livePreview.label}
                  </span>
                  <span className="font-mono font-bold text-[22px] text-[#E6B84C] tabular-nums">
                    +{livePreview.finalPoints}
                  </span>
                </div>
                {livePreview.modifiersApplied.length > 0 && (
                  <div className="mt-1 text-[11px] text-[#F2D27E]">
                    {livePreview.modifiersApplied.join(' · ')}
                  </div>
                )}
              </>
            ) : (
              <>
                <span className="text-[11px] tracking-[0.12em] text-[#7D90B0]">SIMULTANEOUS PLAY</span>
                <p className="text-[15px] font-semibold text-[#C6D2E4] mt-1">
                  Select 1–5 cards to play or discard
                </p>
              </>
            )}
          </div>

          {/* Draw Deck */}
          <div className="flex flex-col items-center gap-1.5 order-2 md:order-3">
            <span className="text-[11px] font-semibold tracking-[0.1em] text-[#9FB0CB]">Deck</span>
            <CardBack count={snapshot.myPrivateHand?.deck.length ?? 0} />
          </div>
        </section>

        {/* Bottom Tray: Bonuses, Hand & Actions */}
        <section className="rounded-[16px] bg-[#152036] border border-[#24334F] px-3 py-3.5 sm:px-5 sm:py-4 shadow-[0_14px_34px_-12px_rgba(0,0,0,0.75)]">
          {/* Compact Held Bonuses + Counters */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-4 text-[12px] text-[#9FB0CB] tabular-nums">
              <span>
                Plays <strong className="font-mono text-[#E6B84C]">{me.playsLeft}</strong>/{myParams.maxPlays}
              </span>
              <span>
                Discards <strong className="font-mono text-[#6F93C9]">{me.discardsLeft}</strong>/{myParams.maxDiscards}
              </span>
              {me.inventory.shield && (
                <span className="inline-flex items-center gap-1 text-[#F2D27E]">
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                  Shield
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SHOP_ITEMS.filter((it) => it.id !== 'shield' && me.inventory[it.id]).map((it) => {
                const armed = it.id === 'double_score' && me.doubleScoreArmed;
                return (
                  <button
                    key={it.id}
                    type="button"
                    disabled={busy || me.roundDone}
                    onClick={() => handleActivateBonus(it.id)}
                    className={`px-2.5 py-1 rounded-[7px] text-[11px] font-semibold border cursor-pointer ${
                      armed
                        ? 'bg-[#E6B84C] border-[#F0C764] text-[#0B1221]'
                        : 'bg-[#101829] border-[#384F78] text-[#F1EDE4] hover:border-[#E6B84C]'
                    }`}
                  >
                    {armed ? '2× Armed' : it.name}
                  </button>
                );
              })}

              <div className="flex items-center p-0.5 rounded-[7px] bg-[#0E1626] border border-[#22324D]">
                {(['rank', 'suit'] as SortMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSortMode(mode)}
                    className={`px-2 py-0.5 text-[11px] font-medium capitalize rounded-[5px] cursor-pointer ${
                      sortMode === mode ? 'bg-[#22324D] text-[#FBF8F1]' : 'text-[#8FA2C1]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Your Private Hand */}
          <div
            className="flex flex-wrap justify-center items-end gap-1.5 sm:gap-2.5 pt-2 pb-2 min-h-[112px] sm:min-h-[146px]"
            data-testid="showdown-player-hand"
          >
            {sortedHand.map((card) => {
              const selected = selectedCardIds.includes(card.id);
              return (
                <PlayingCard
                  key={card.id}
                  card={card}
                  selected={selected}
                  isScoring={scoringSet.has(card.id)}
                  disabled={me.roundDone || (!selected && selectionFull)}
                  onClick={() => handleToggleCard(card.id)}
                  size="md"
                />
              );
            })}
          </div>

          {/* Action Buttons */}
          <div className="mt-2 pt-3 border-t border-[#22324D] flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={busy || me.roundDone || me.discardsLeft <= 0 || selectedCardIds.length === 0}
              onClick={handleDiscard}
              data-testid="showdown-discard-btn"
              className="px-5 py-2.5 rounded-[10px] text-[14px] font-semibold bg-[#101829] border border-[#39507A] text-[#F1EDE4] hover:bg-[#192640] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              Discard{selectedCardIds.length > 0 ? ` (${selectedCardIds.length})` : ''}
            </button>

            <button
              type="button"
              disabled={busy || me.roundDone || me.playsLeft <= 0 || selectedCount === 0}
              onClick={handlePlayHand}
              data-testid="showdown-play-btn"
              className="px-7 py-2.5 rounded-[10px] text-[14px] font-bold bg-[#E6B84C] text-[#0B1221] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              Play Hand
            </button>

            {myTargetMet && !me.roundDone && (
              <button
                type="button"
                disabled={busy}
                onClick={handleFinishEarly}
                data-testid="showdown-finish-early-btn"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[10px] text-[13px] font-bold bg-[#1D3B2E] border border-[#5FC489]/60 text-[#8AE0AD] hover:bg-[#244939] cursor-pointer"
              >
                <span>Bank &amp; Finish</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
