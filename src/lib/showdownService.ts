import { createEmptyInventory, getRoundTarget } from '../game/engine';
import {
  chooseBotAction,
  chooseBotBossOption,
  chooseBotSabotagePick,
  chooseBotShopPurchases,
} from '../game/showdownBot';
import {
  applyShowdownActivateBonus,
  applyShowdownDiscard,
  applyShowdownPlayHand,
  dealFreshShowdownHand,
} from '../game/showdownHandOps';
import {
  advanceFromShopPhase,
  allActivePlayersDone,
  allActivePlayersShopReady,
  applySabotagePickState,
  getEffectiveRoundParams,
  isBossRound,
  pickBossOptions,
  pickBossSelector,
  resolveAfterPlayingPhase,
  resolveShowdownPlayerEndOfRound,
} from '../game/showdownRules';
import {
  BOT_ROSTER,
  BotDifficulty,
  BossModifierId,
  formatShopItemShort,
  generateRoomCode,
  MAX_SHOWDOWN_PLAYERS,
  MIN_SHOWDOWN_PLAYERS,
  normalizeRoomCode,
  SABOTAGE_TOKEN_MAP,
  SabotagePickToken,
  ShowdownBackendMode,
  ShowdownEvent,
  ShowdownPlayedHand,
  ShowdownPlayer,
  ShowdownPrivateHand,
  ShowdownRoom,
  ShowdownSabotageDraft,
} from '../game/showdownTypes';
import { Card, Inventory, JokerCard, SHOP_ITEMS, ShopItemId, SortMode } from '../game/types';
import { getSupabaseClient } from './supabase';

// ---------- Row Mappers (snake_case DB <-> camelCase TS) ----------

function mapRoomRow(row: Record<string, unknown>): ShowdownRoom {
  const settingsRaw = (row.settings as Record<string, unknown>) ?? {};
  return {
    id: String(row.id),
    code: String(row.code),
    hostUserId: String(row.host_user_id),
    phase: row.phase as ShowdownRoom['phase'],
    round: Number(row.round),
    roundTarget: Number(row.round_target),
    activeBossId: (row.active_boss_id as BossModifierId | null) ?? null,
    bossOptions: Array.isArray(row.boss_options)
      ? (row.boss_options as BossModifierId[])
      : [],
    bossSelectorPlayerId: (row.boss_selector_player_id as string | null) ?? null,
    shopDraftOrder: Array.isArray(row.shop_draft_order)
      ? (row.shop_draft_order as string[])
      : [],
    shopDraftIndex: Number(row.shop_draft_index ?? 0),
    shopDraftComplete: Boolean(row.shop_draft_complete),
    winnerPlayerId: (row.winner_player_id as string | null) ?? null,
    settings: {
      maxPlayers: Number(settingsRaw.maxPlayers ?? MAX_SHOWDOWN_PLAYERS),
      startingRound: Number(settingsRaw.startingRound ?? 1),
      botSpeedMs: Number(settingsRaw.botSpeedMs ?? 850),
      maxRounds:
        settingsRaw.maxRounds === null || settingsRaw.maxRounds === undefined
          ? null
          : Number(settingsRaw.maxRounds),
    },
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapPlayerRow(row: Record<string, unknown>): ShowdownPlayer {
  const invRaw = (row.inventory as Partial<Inventory>) ?? {};
  const inventory: Inventory = {
    ...createEmptyInventory(),
    ...invRaw,
  };
  return {
    id: String(row.id),
    roomId: String(row.room_id),
    userId: (row.user_id as string | null) ?? null,
    displayName: String(row.display_name),
    isBot: Boolean(row.is_bot),
    botDifficulty: (row.bot_difficulty as BotDifficulty) ?? 'balanced',
    seatIndex: Number(row.seat_index),
    isHost: Boolean(row.is_host),
    status: (row.status as ShowdownPlayer['status']) ?? 'active',
    roundScore: Number(row.round_score ?? 0),
    totalScore: Number(row.total_score ?? 0),
    excessPoints: Number(row.excess_points ?? 0),
    playsLeft: Number(row.plays_left ?? 3),
    discardsLeft: Number(row.discards_left ?? 3),
    handCount: Number(row.hand_count ?? 0),
    bankedJoker: (row.banked_joker as JokerCard | null) ?? null,
    lastPlayedHand: (row.last_played_hand as ShowdownPlayedHand | null) ?? null,
    playedHandsThisRound: Array.isArray(row.played_hands_this_round)
      ? (row.played_hands_this_round as ShowdownPlayedHand[])
      : [],
    inventory,
    activeEffects: Array.isArray(row.active_effects) ? (row.active_effects as ShowdownPlayer['activeEffects']) : [],
    pendingSabotages: Array.isArray(row.pending_sabotages)
      ? (row.pending_sabotages as ShowdownPlayer['pendingSabotages'])
      : [],
    sabotageTargetedCountThisShop: Number(row.sabotage_targeted_count_this_shop ?? 0),
    sabotageTargetedByName: (row.sabotage_targeted_by_name as string | null) ?? null,
    sabotagePickedThisShop: Boolean(row.sabotage_picked_this_shop),
    sabotagesSentTotal: Number(row.sabotages_sent_total ?? 0),
    sabotagesReceivedTotal: Number(row.sabotages_received_total ?? 0),
    shopReady: Boolean(row.shop_ready),
    roundDone: Boolean(row.round_done),
    shieldSavedThisRound: Boolean(row.shield_saved_this_round),
    extraCardActive: Boolean(row.extra_card_active),
    extraDiscardActive: Boolean(row.extra_discard_active),
    extraHandActive: Boolean(row.extra_hand_active),
    doubleScoreArmed: Boolean(row.double_score_armed),
    eliminatedRound: row.eliminated_round === null || row.eliminated_round === undefined ? null : Number(row.eliminated_round),
    bestHandLabel: (row.best_hand_label as string | null) ?? null,
    bestHandPoints: Number(row.best_hand_points ?? 0),
  };
}

function mapPrivateHandRow(row: Record<string, unknown>): ShowdownPrivateHand {
  return {
    playerId: String(row.player_id),
    roomId: String(row.room_id),
    userId: (row.user_id as string | null) ?? null,
    round: Number(row.round ?? 0),
    deck: Array.isArray(row.deck) ? (row.deck as Card[]) : [],
    hand: Array.isArray(row.hand) ? (row.hand as Card[]) : [],
    discardPile: Array.isArray(row.discard_pile) ? (row.discard_pile as Card[]) : [],
  };
}

function mapDraftRow(row: Record<string, unknown>): ShowdownSabotageDraft {
  return {
    id: String(row.id),
    roomId: String(row.room_id),
    round: Number(row.round),
    attackerPlayerId: String(row.attacker_player_id),
    targetPlayerId: (row.target_player_id as string | null) ?? null,
    tokenId: row.token_id as SabotagePickToken,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapEventRow(row: Record<string, unknown>): ShowdownEvent {
  return {
    id: Number(row.id),
    roomId: String(row.room_id),
    round: Number(row.round ?? 1),
    eventType: String(row.event_type),
    actorPlayerId: (row.actor_player_id as string | null) ?? null,
    payload: (row.payload as Record<string, unknown>) ?? {},
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function playerToDbPatch(p: ShowdownPlayer): Record<string, unknown> {
  return {
    round_score: p.roundScore,
    total_score: p.totalScore,
    excess_points: p.excessPoints,
    plays_left: p.playsLeft,
    discards_left: p.discardsLeft,
    hand_count: p.handCount,
    banked_joker: p.bankedJoker,
    last_played_hand: p.lastPlayedHand,
    played_hands_this_round: p.playedHandsThisRound,
    inventory: p.inventory,
    active_effects: p.activeEffects,
    pending_sabotages: p.pendingSabotages,
    sabotage_targeted_count_this_shop: p.sabotageTargetedCountThisShop,
    sabotage_targeted_by_name: p.sabotageTargetedByName,
    sabotage_picked_this_shop: p.sabotagePickedThisShop,
    sabotages_sent_total: p.sabotagesSentTotal,
    sabotages_received_total: p.sabotagesReceivedTotal,
    shop_ready: p.shopReady,
    round_done: p.roundDone,
    shield_saved_this_round: p.shieldSavedThisRound,
    extra_card_active: p.extraCardActive,
    extra_discard_active: p.extraDiscardActive,
    extra_hand_active: p.extraHandActive,
    double_score_armed: p.doubleScoreArmed,
    status: p.status,
    eliminated_round: p.eliminatedRound,
    best_hand_label: p.bestHandLabel,
    best_hand_points: p.bestHandPoints,
  };
}

// ---------- Snapshot & Session ----------

export interface ShowdownSnapshot {
  mode: ShowdownBackendMode;
  room: ShowdownRoom;
  players: ShowdownPlayer[];
  myPlayerId: string;
  myPrivateHand: ShowdownPrivateHand | null;
  botPrivateHands: Record<string, ShowdownPrivateHand>;
  drafts: ShowdownSabotageDraft[];
  events: ShowdownEvent[];
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function nextBotIdentity(existingPlayers: ShowdownPlayer[], preferredDifficulty?: BotDifficulty) {
  const usedNames = new Set(existingPlayers.map((p) => p.displayName));
  const available =
    BOT_ROSTER.find((b) => !usedNames.has(b.name)) ??
    { name: `CPU ${existingPlayers.length + 1}`, defaultDifficulty: 'balanced' as BotDifficulty };
  return {
    name: available.name,
    difficulty: preferredDifficulty ?? available.defaultDifficulty,
  };
}

function nextOpenSeat(players: ShowdownPlayer[]): number | null {
  const taken = new Set(players.map((p) => p.seatIndex));
  for (let i = 0; i < MAX_SHOWDOWN_PLAYERS; i += 1) {
    if (!taken.has(i)) return i;
  }
  return null;
}

function createFreshPlayer(
  roomId: string,
  userId: string | null,
  displayName: string,
  seatIndex: number,
  isHost: boolean,
  isBot: boolean,
  botDifficulty: BotDifficulty = 'balanced'
): ShowdownPlayer {
  return {
    id: makeUuid(),
    roomId,
    userId,
    displayName: displayName.trim().slice(0, 24),
    isBot,
    botDifficulty,
    seatIndex,
    isHost,
    status: 'active',
    roundScore: 0,
    totalScore: 0,
    excessPoints: 0,
    playsLeft: 3,
    discardsLeft: 3,
    handCount: 0,
    bankedJoker: null,
    lastPlayedHand: null,
    playedHandsThisRound: [],
    inventory: createEmptyInventory(),
    activeEffects: [],
    pendingSabotages: [],
    sabotageTargetedCountThisShop: 0,
    sabotageTargetedByName: null,
    sabotagePickedThisShop: false,
    sabotagesSentTotal: 0,
    sabotagesReceivedTotal: 0,
    shopReady: false,
    roundDone: false,
    shieldSavedThisRound: false,
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
    doubleScoreArmed: false,
    eliminatedRound: null,
    bestHandLabel: null,
    bestHandPoints: 0,
  };
}

function makeLocalEvent(
  snapshot: ShowdownSnapshot,
  eventType: string,
  actorPlayerId: string | null,
  payload: Record<string, unknown> = {}
): ShowdownEvent {
  const maxId = snapshot.events.reduce((m, e) => Math.max(m, e.id), 0);
  return {
    id: maxId + 1,
    roomId: snapshot.room.id,
    round: snapshot.room.round,
    eventType,
    actorPlayerId,
    payload,
    createdAt: new Date().toISOString(),
  };
}

// ---------- Create & Join Rooms ----------

export function createLocalShowdownRoom(
  displayName: string,
  botCount = 0,
  startingRound = 1,
  botDifficulty: BotDifficulty = 'balanced'
): ShowdownSnapshot {
  const now = new Date().toISOString();
  const roomId = makeUuid();
  const userId = makeUuid();
  const code = generateRoomCode();
  const hostPlayer = createFreshPlayer(roomId, userId, displayName || 'Player 1', 0, true, false);

  const players: ShowdownPlayer[] = [hostPlayer];
  const events: ShowdownEvent[] = [
    {
      id: 1,
      roomId,
      round: startingRound,
      eventType: 'player_joined',
      actorPlayerId: hostPlayer.id,
      payload: { display_name: hostPlayer.displayName, seat_index: 0 },
      createdAt: now,
    },
  ];

  const clampedBots = Math.max(0, Math.min(MAX_SHOWDOWN_PLAYERS - 1, botCount));
  for (let i = 0; i < clampedBots; i += 1) {
    const seat = nextOpenSeat(players);
    if (seat === null) break;
    const identity = nextBotIdentity(players, i === 0 ? botDifficulty : undefined);
    const bot = createFreshPlayer(
      roomId,
      null,
      identity.name,
      seat,
      false,
      true,
      identity.difficulty
    );
    players.push(bot);
    events.unshift({
      id: events.length + 1,
      roomId,
      round: startingRound,
      eventType: 'bot_added',
      actorPlayerId: bot.id,
      payload: { display_name: bot.displayName, difficulty: bot.botDifficulty },
      createdAt: now,
    });
  }

  const room: ShowdownRoom = {
    id: roomId,
    code,
    hostUserId: userId,
    phase: 'LOBBY',
    round: startingRound,
    roundTarget: getRoundTarget(startingRound),
    activeBossId: null,
    bossOptions: [],
    bossSelectorPlayerId: null,
    shopDraftOrder: [],
    shopDraftIndex: 0,
    shopDraftComplete: false,
    winnerPlayerId: null,
    settings: {
      maxPlayers: MAX_SHOWDOWN_PLAYERS,
      startingRound,
      botSpeedMs: 850,
      maxRounds: null,
    },
    createdAt: now,
    updatedAt: now,
  };

  return {
    mode: 'local',
    room,
    players,
    myPlayerId: hostPlayer.id,
    myPrivateHand: null,
    botPrivateHands: {},
    drafts: [],
    events,
  };
}

export async function createSupabaseShowdownRoom(
  userId: string,
  displayName: string,
  startingRound = 1,
  initialBots = 0,
  botDifficulty: BotDifficulty = 'balanced'
): Promise<{ snapshot: ShowdownSnapshot | null; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { snapshot: null, error: 'Supabase is not configured.' };

  let createdRoomRow: Record<string, unknown> | null = null;
  let lastError: string | null = null;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateRoomCode();
    const { data, error } = await supabase
      .from('showdown_rooms')
      .insert({
        code,
        host_user_id: userId,
        phase: 'LOBBY',
        round: startingRound,
        round_target: getRoundTarget(startingRound),
        settings: {
          maxPlayers: MAX_SHOWDOWN_PLAYERS,
          startingRound,
          botSpeedMs: 850,
          maxRounds: null,
        },
      })
      .select()
      .single();

    if (!error && data) {
      createdRoomRow = data as Record<string, unknown>;
      break;
    }
    lastError = error?.message ?? 'Failed to create room.';
    if (!lastError.toLowerCase().includes('unique')) break;
  }

  if (!createdRoomRow) {
    return { snapshot: null, error: lastError ?? 'Could not allocate a unique room code.' };
  }

  const room = mapRoomRow(createdRoomRow);
  const trimmedName = displayName.trim().slice(0, 24) || 'Player 1';

  const { data: hostRow, error: hostErr } = await supabase
    .from('showdown_players')
    .insert({
      room_id: room.id,
      user_id: userId,
      display_name: trimmedName,
      is_bot: false,
      seat_index: 0,
      is_host: true,
      status: 'active',
    })
    .select()
    .single();

  if (hostErr || !hostRow) {
    return { snapshot: null, error: hostErr?.message ?? 'Failed to seat host player.' };
  }

  const hostPlayer = mapPlayerRow(hostRow as Record<string, unknown>);
  await supabase.from('showdown_events').insert({
    room_id: room.id,
    round: room.round,
    event_type: 'player_joined',
    actor_player_id: hostPlayer.id,
    payload: { display_name: trimmedName, seat_index: 0 },
  });

  let snapshot: ShowdownSnapshot = {
    mode: 'supabase',
    room,
    players: [hostPlayer],
    myPlayerId: hostPlayer.id,
    myPrivateHand: null,
    botPrivateHands: {},
    drafts: [],
    events: [],
  };

  const clampedBots = Math.max(0, Math.min(MAX_SHOWDOWN_PLAYERS - 1, initialBots));
  for (let i = 0; i < clampedBots; i += 1) {
    const res = await addBotPlayer(snapshot, i === 0 ? botDifficulty : undefined);
    if (res.snapshot) snapshot = res.snapshot;
  }

  const refreshed = await fetchSupabaseRoomSnapshot(room.id, userId, hostPlayer.id);
  return { snapshot: refreshed.snapshot ?? snapshot, error: null };
}

export async function joinSupabaseShowdownRoom(
  userId: string,
  rawCode: string,
  displayName: string
): Promise<{ snapshot: ShowdownSnapshot | null; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { snapshot: null, error: 'Supabase is not configured.' };

  const code = normalizeRoomCode(rawCode);
  const { data, error } = await supabase.rpc('join_showdown_room', {
    p_code: code,
    p_display_name: displayName.trim().slice(0, 24),
  });

  if (error || !data) {
    return { snapshot: null, error: error?.message ?? `Could not join room ${code}.` };
  }

  const payload = data as { room: Record<string, unknown>; player: Record<string, unknown> };
  const room = mapRoomRow(payload.room);
  const myPlayer = mapPlayerRow(payload.player);
  const fetched = await fetchSupabaseRoomSnapshot(room.id, userId, myPlayer.id);
  if (fetched.error || !fetched.snapshot) {
    return { snapshot: null, error: fetched.error ?? 'Joined room but failed to load state.' };
  }
  return { snapshot: fetched.snapshot, error: null };
}

export async function fetchSupabaseRoomSnapshot(
  roomId: string,
  userId: string,
  knownMyPlayerId?: string
): Promise<{ snapshot: ShowdownSnapshot | null; error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { snapshot: null, error: 'Supabase is not configured.' };

  const [roomRes, playersRes, draftsRes, eventsRes, handsRes] = await Promise.all([
    supabase.from('showdown_rooms').select('*').eq('id', roomId).single(),
    supabase.from('showdown_players').select('*').eq('room_id', roomId).order('seat_index', { ascending: true }),
    supabase.from('showdown_sabotage_drafts').select('*').eq('room_id', roomId).order('created_at', { ascending: true }),
    supabase.from('showdown_events').select('*').eq('room_id', roomId).order('id', { ascending: false }).limit(40),
    supabase.from('showdown_private_hands').select('*').eq('room_id', roomId),
  ]);

  if (roomRes.error || !roomRes.data) {
    return { snapshot: null, error: roomRes.error?.message ?? 'Room not found.' };
  }
  if (playersRes.error) {
    return { snapshot: null, error: playersRes.error.message };
  }

  const room = mapRoomRow(roomRes.data as Record<string, unknown>);
  const players = (playersRes.data ?? []).map((r) => mapPlayerRow(r as Record<string, unknown>));
  const myPlayer =
    (knownMyPlayerId ? players.find((p) => p.id === knownMyPlayerId) : undefined) ??
    players.find((p) => p.userId === userId);

  if (!myPlayer) {
    return { snapshot: null, error: 'You are no longer seated in this room.' };
  }

  const mappedHands = (handsRes.data ?? []).map((r) => mapPrivateHandRow(r as Record<string, unknown>));
  const myPrivateHand = mappedHands.find((h) => h.playerId === myPlayer.id) ?? null;
  const botPrivateHands: Record<string, ShowdownPrivateHand> = {};
  for (const h of mappedHands) {
    if (h.userId === null) {
      botPrivateHands[h.playerId] = h;
    }
  }

  return {
    snapshot: {
      mode: 'supabase',
      room,
      players,
      myPlayerId: myPlayer.id,
      myPrivateHand,
      botPrivateHands,
      drafts: (draftsRes.data ?? []).map((r) => mapDraftRow(r as Record<string, unknown>)),
      events: (eventsRes.data ?? []).map((r) => mapEventRow(r as Record<string, unknown>)),
    },
    error: null,
  };
}

export function subscribeToShowdownRoom(
  roomId: string,
  onChange: () => void
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`showdown:${roomId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'showdown_rooms', filter: `id=eq.${roomId}` },
      onChange
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'showdown_players', filter: `room_id=eq.${roomId}` },
      onChange
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'showdown_sabotage_drafts', filter: `room_id=eq.${roomId}` },
      onChange
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'showdown_events', filter: `room_id=eq.${roomId}` },
      onChange
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ---------- Lobby Actions ----------

export async function addBotPlayer(
  snapshot: ShowdownSnapshot,
  difficulty?: BotDifficulty
): Promise<{ snapshot: ShowdownSnapshot | null; error: string | null }> {
  if (snapshot.room.phase !== 'LOBBY') {
    return { snapshot: null, error: 'Bots can only be added in the lobby.' };
  }
  const seat = nextOpenSeat(snapshot.players);
  if (seat === null) {
    return { snapshot: null, error: 'Room is already full (4/4 players).' };
  }
  const identity = nextBotIdentity(snapshot.players, difficulty);

  if (snapshot.mode === 'local') {
    const bot = createFreshPlayer(
      snapshot.room.id,
      null,
      identity.name,
      seat,
      false,
      true,
      identity.difficulty
    );
    const ev = makeLocalEvent(snapshot, 'bot_added', bot.id, {
      display_name: bot.displayName,
      difficulty: bot.botDifficulty,
    });
    return {
      snapshot: {
        ...snapshot,
        players: [...snapshot.players, bot].sort((a, b) => a.seatIndex - b.seatIndex),
        events: [ev, ...snapshot.events].slice(0, 40),
      },
      error: null,
    };
  }

  const supabase = getSupabaseClient()!;
  const { data, error } = await supabase
    .from('showdown_players')
    .insert({
      room_id: snapshot.room.id,
      user_id: null,
      display_name: identity.name,
      is_bot: true,
      bot_difficulty: identity.difficulty,
      seat_index: seat,
      is_host: false,
      status: 'active',
    })
    .select()
    .single();

  if (error || !data) {
    return { snapshot: null, error: error?.message ?? 'Failed to add bot.' };
  }
  const bot = mapPlayerRow(data as Record<string, unknown>);
  await supabase.from('showdown_events').insert({
    room_id: snapshot.room.id,
    round: snapshot.room.round,
    event_type: 'bot_added',
    actor_player_id: bot.id,
    payload: { display_name: bot.displayName, difficulty: bot.botDifficulty },
  });

  return {
    snapshot: {
      ...snapshot,
      players: [...snapshot.players, bot].sort((a, b) => a.seatIndex - b.seatIndex),
    },
    error: null,
  };
}

export async function removeBotPlayer(
  snapshot: ShowdownSnapshot,
  botPlayerId: string
): Promise<{ snapshot: ShowdownSnapshot | null; error: string | null }> {
  const bot = snapshot.players.find((p) => p.id === botPlayerId && p.isBot);
  if (!bot) return { snapshot: null, error: 'Bot not found.' };

  if (snapshot.mode === 'local') {
    return {
      snapshot: {
        ...snapshot,
        players: snapshot.players.filter((p) => p.id !== botPlayerId),
      },
      error: null,
    };
  }

  const supabase = getSupabaseClient()!;
  const { error } = await supabase
    .from('showdown_players')
    .delete()
    .eq('id', botPlayerId)
    .eq('is_bot', true);

  if (error) return { snapshot: null, error: error.message };
  return {
    snapshot: {
      ...snapshot,
      players: snapshot.players.filter((p) => p.id !== botPlayerId),
    },
    error: null,
  };
}

export async function updateStartingRoundSetting(
  snapshot: ShowdownSnapshot,
  startingRound: 1 | 3
): Promise<ShowdownSnapshot> {
  const updatedRoom: ShowdownRoom = {
    ...snapshot.room,
    round: startingRound,
    roundTarget: getRoundTarget(startingRound),
    settings: { ...snapshot.room.settings, startingRound },
  };
  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    await supabase
      .from('showdown_rooms')
      .update({
        round: startingRound,
        round_target: updatedRoom.roundTarget,
        settings: updatedRoom.settings,
      })
      .eq('id', snapshot.room.id);
  }
  return { ...snapshot, room: updatedRoom };
}

export async function updateMaxRoundsSetting(
  snapshot: ShowdownSnapshot,
  maxRounds: number | null
): Promise<ShowdownSnapshot> {
  const updatedRoom: ShowdownRoom = {
    ...snapshot.room,
    settings: { ...snapshot.room.settings, maxRounds },
  };
  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    const { error } = await supabase
      .from('showdown_rooms')
      .update({ settings: updatedRoom.settings })
      .eq('id', snapshot.room.id);
    if (error) return snapshot;
  }
  return { ...snapshot, room: updatedRoom };
}

// ---------- Match Flow Transitions ----------

async function persistRoomAndPlayers(
  snapshot: ShowdownSnapshot,
  room: ShowdownRoom,
  players: ShowdownPlayer[],
  handsToUpsert: ShowdownPrivateHand[]
): Promise<void> {
  if (snapshot.mode !== 'supabase') return;
  const supabase = getSupabaseClient()!;

  const { error: roomErr } = await supabase
    .from('showdown_rooms')
    .update({
      phase: room.phase,
      round: room.round,
      round_target: room.roundTarget,
      active_boss_id: room.activeBossId,
      boss_options: room.bossOptions,
      boss_selector_player_id: room.bossSelectorPlayerId,
      shop_draft_order: room.shopDraftOrder,
      shop_draft_index: room.shopDraftIndex,
      shop_draft_complete: room.shopDraftComplete,
      winner_player_id: room.winnerPlayerId,
    })
    .eq('id', room.id);
  if (roomErr) {
    throw new Error(roomErr.message);
  }

  await Promise.all(
    players.map((p) =>
      supabase.from('showdown_players').update(playerToDbPatch(p)).eq('id', p.id)
    )
  );

  if (handsToUpsert.length > 0) {
    const { error: handErr } = await supabase.from('showdown_private_hands').upsert(
      handsToUpsert.map((h) => ({
        player_id: h.playerId,
        room_id: h.roomId,
        user_id: h.userId,
        round: h.round,
        deck: h.deck,
        hand: h.hand,
        discard_pile: h.discardPile,
      })),
      { onConflict: 'player_id' }
    );
    if (handErr) {
      throw new Error(handErr.message);
    }
  }
}

async function logEvent(
  snapshot: ShowdownSnapshot,
  eventType: string,
  actorPlayerId: string | null,
  payload: Record<string, unknown> = {}
): Promise<ShowdownEvent[]> {
  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    await supabase.from('showdown_events').insert({
      room_id: snapshot.room.id,
      round: snapshot.room.round,
      event_type: eventType,
      actor_player_id: actorPlayerId,
      payload,
    });
    return snapshot.events;
  }
  const ev = makeLocalEvent(snapshot, eventType, actorPlayerId, payload);
  return [ev, ...snapshot.events].slice(0, 40);
}

/**
 * Starts the Showdown match from LOBBY (2–4 players required).
 * Enters BOSS_SELECT immediately if startingRound is 3, else deals fresh hands into PLAYING.
 */
export async function startShowdownMatch(
  snapshot: ShowdownSnapshot,
  sortMode: SortMode = 'rank'
): Promise<{ snapshot: ShowdownSnapshot | null; error: string | null }> {
  if (snapshot.players.length < MIN_SHOWDOWN_PLAYERS) {
    return { snapshot: null, error: 'Add at least 1 more player or CPU bot to start.' };
  }

  const startRound = snapshot.room.settings.startingRound || 1;
  const resetPlayers = snapshot.players.map((p) => ({
    ...p,
    status: 'active' as const,
    roundScore: 0,
    totalScore: 0,
    excessPoints: 0,
    bankedJoker: null,
    lastPlayedHand: null,
    playedHandsThisRound: [],
    inventory: createEmptyInventory(),
    activeEffects: [],
    pendingSabotages: [],
    sabotageTargetedCountThisShop: 0,
    sabotageTargetedByName: null,
    sabotagePickedThisShop: false,
    sabotagesSentTotal: 0,
    sabotagesReceivedTotal: 0,
    shopReady: false,
    roundDone: false,
    shieldSavedThisRound: false,
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
    doubleScoreArmed: false,
    eliminatedRound: null,
    bestHandLabel: null,
    bestHandPoints: 0,
  }));

  if (isBossRound(startRound)) {
    const selector = pickBossSelector(resetPlayers);
    const options = pickBossOptions();
    const room: ShowdownRoom = {
      ...snapshot.room,
      phase: 'BOSS_SELECT',
      round: startRound,
      roundTarget: getRoundTarget(startRound),
      activeBossId: null,
      bossOptions: options,
      bossSelectorPlayerId: selector?.id ?? null,
      shopDraftOrder: [],
      shopDraftIndex: 0,
      shopDraftComplete: false,
      winnerPlayerId: null,
    };
    await persistRoomAndPlayers(snapshot, room, resetPlayers, []);
    const events = await logEvent(snapshot, 'game_started', snapshot.myPlayerId, {
      round: startRound,
      boss_round: true,
    });
    return {
      snapshot: {
        ...snapshot,
        room,
        players: resetPlayers,
        myPrivateHand: null,
        botPrivateHands: {},
        drafts: [],
        events,
      },
      error: null,
    };
  }

  // Deal fresh hands for Round 1 -> PLAYING
  const dealtPlayers: ShowdownPlayer[] = [];
  const newBotHands: Record<string, ShowdownPrivateHand> = {};
  let myPrivateHand: ShowdownPrivateHand | null = null;
  const handsToUpsert: ShowdownPrivateHand[] = [];

  for (const p of resetPlayers) {
    const drawRes = dealFreshShowdownHand(p, startRound, null, sortMode);
    dealtPlayers.push(drawRes.player);
    handsToUpsert.push(drawRes.privateHand);
    if (p.id === snapshot.myPlayerId) myPrivateHand = drawRes.privateHand;
    if (p.isBot) newBotHands[p.id] = drawRes.privateHand;
  }

  const room: ShowdownRoom = {
    ...snapshot.room,
    phase: 'PLAYING',
    round: startRound,
    roundTarget: getRoundTarget(startRound),
    activeBossId: null,
    bossOptions: [],
    bossSelectorPlayerId: null,
    shopDraftOrder: [],
    shopDraftIndex: 0,
    shopDraftComplete: false,
    winnerPlayerId: null,
  };

  await persistRoomAndPlayers(snapshot, room, dealtPlayers, handsToUpsert);
  const events = await logEvent(snapshot, 'game_started', snapshot.myPlayerId, {
    round: startRound,
    boss_round: false,
  });

  return {
    snapshot: {
      ...snapshot,
      room,
      players: dealtPlayers,
      myPrivateHand,
      botPrivateHands: newBotHands,
      drafts: [],
      events,
    },
    error: null,
  };
}

/**
 * Selects a Boss modifier during BOSS_SELECT and deals everyone into PLAYING.
 */
export async function selectBossModifier(
  snapshot: ShowdownSnapshot,
  bossId: BossModifierId,
  sortMode: SortMode = 'rank'
): Promise<ShowdownSnapshot> {
  const { room: curRoom, players } = snapshot;
  const dealtPlayers: ShowdownPlayer[] = [];
  const newBotHands: Record<string, ShowdownPrivateHand> = { ...snapshot.botPrivateHands };
  let myPrivateHand = snapshot.myPrivateHand;
  const handsToUpsert: ShowdownPrivateHand[] = [];

  for (const p of players) {
    if (p.status !== 'active') {
      dealtPlayers.push(p);
      continue;
    }
    const deal = dealFreshShowdownHand(p, curRoom.round, bossId, sortMode);
    dealtPlayers.push(deal.player);
    // In Supabase mode, human deals their own hand lazily if not host, OR host deals bots + self
    const canWriteHand =
      snapshot.mode === 'local' || p.id === snapshot.myPlayerId || p.isBot;
    if (canWriteHand) {
      handsToUpsert.push(deal.privateHand);
      if (p.id === snapshot.myPlayerId) myPrivateHand = deal.privateHand;
      if (p.isBot) newBotHands[p.id] = deal.privateHand;
    }
  }

  const nextRoom: ShowdownRoom = {
    ...curRoom,
    phase: 'PLAYING',
    activeBossId: bossId,
    roundTarget: getEffectiveRoundParams(curRoom.round, bossId, []).target,
  };

  // Update only hands this client owns + room state
  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    await supabase
      .from('showdown_rooms')
      .update({
        phase: 'PLAYING',
        active_boss_id: bossId,
        round_target: nextRoom.roundTarget,
      })
      .eq('id', nextRoom.id);

    const ownedPlayers = dealtPlayers.filter(
      (p) => p.status === 'active' && (p.id === snapshot.myPlayerId || (p.isBot && snapshot.players.find((x) => x.id === snapshot.myPlayerId)?.isHost))
    );
    await Promise.all(
      ownedPlayers.map((p) =>
        supabase.from('showdown_players').update(playerToDbPatch(p)).eq('id', p.id)
      )
    );
    if (handsToUpsert.length > 0) {
      await supabase.from('showdown_private_hands').upsert(
        handsToUpsert.map((h) => ({
          player_id: h.playerId,
          room_id: h.roomId,
          user_id: h.userId,
          round: h.round,
          deck: h.deck,
          hand: h.hand,
          discard_pile: h.discardPile,
        })),
        { onConflict: 'player_id' }
      );
    }
  }

  const events = await logEvent(snapshot, 'boss_selected', curRoom.bossSelectorPlayerId, {
    boss_id: bossId,
    round: curRoom.round,
  });

  return {
    ...snapshot,
    room: nextRoom,
    players: dealtPlayers,
    myPrivateHand,
    botPrivateHands: newBotHands,
    events,
  };
}

/**
 * Ensures a human Supabase guest has a freshly dealt hand for the current PLAYING round.
 * Compares privateHand.round against room.round so stale leftover cards are never reused.
 */
export async function ensureOwnHandForCurrentRound(
  snapshot: ShowdownSnapshot,
  sortMode: SortMode = 'rank'
): Promise<ShowdownSnapshot> {
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  if (!me || me.status !== 'active' || me.roundDone) return snapshot;
  if (snapshot.room.phase !== 'PLAYING') return snapshot;

  const myHand = snapshot.myPrivateHand;
  const wrongRound = !myHand || myHand.round !== snapshot.room.round;
  const emptyStart =
    myHand !== null &&
    myHand.hand.length === 0 &&
    me.playedHandsThisRound.length === 0 &&
    me.roundScore === 0;

  if (!wrongRound && !emptyStart) return snapshot;

  const deal = dealFreshShowdownHand(
    me,
    snapshot.room.round,
    snapshot.room.activeBossId,
    sortMode
  );
  const nextPlayers = snapshot.players.map((p) => (p.id === me.id ? deal.player : p));

  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    await supabase.from('showdown_players').update(playerToDbPatch(deal.player)).eq('id', me.id);
    await supabase.from('showdown_private_hands').upsert(
      {
        player_id: deal.privateHand.playerId,
        room_id: deal.privateHand.roomId,
        user_id: deal.privateHand.userId,
        round: deal.privateHand.round,
        deck: deal.privateHand.deck,
        hand: deal.privateHand.hand,
        discard_pile: deal.privateHand.discardPile,
      },
      { onConflict: 'player_id' }
    );
  }

  return {
    ...snapshot,
    players: nextPlayers,
    myPrivateHand: deal.privateHand,
  };
}

/**
 * Ensures host-controlled bots have freshly dealt hands for the current PLAYING round
 * (important when a non-host human picked the Boss modifier).
 */
export async function ensureBotHandsForCurrentRound(
  snapshot: ShowdownSnapshot,
  sortMode: SortMode = 'rank'
): Promise<ShowdownSnapshot> {
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  if (snapshot.mode === 'supabase' && !me?.isHost) return snapshot;
  if (snapshot.room.phase !== 'PLAYING') return snapshot;

  const botsToDeal = snapshot.players.filter((p) => {
    if (!p.isBot || p.status !== 'active' || p.roundDone) return false;
    const priv = snapshot.botPrivateHands[p.id];
    const wrongRound = !priv || priv.round !== snapshot.room.round;
    const emptyStart =
      priv !== undefined &&
      priv.hand.length === 0 &&
      p.playedHandsThisRound.length === 0 &&
      p.roundScore === 0;
    return wrongRound || emptyStart;
  });

  if (botsToDeal.length === 0) return snapshot;

  const dealMap = new Map<string, { player: ShowdownPlayer; privateHand: ShowdownPrivateHand }>();
  const newBotHands = { ...snapshot.botPrivateHands };
  const handsToUpsert: ShowdownPrivateHand[] = [];
  const updatedBots: ShowdownPlayer[] = [];

  for (const bot of botsToDeal) {
    const deal = dealFreshShowdownHand(
      bot,
      snapshot.room.round,
      snapshot.room.activeBossId,
      sortMode
    );
    dealMap.set(bot.id, deal);
    newBotHands[bot.id] = deal.privateHand;
    handsToUpsert.push(deal.privateHand);
    updatedBots.push(deal.player);
  }

  const nextPlayers = snapshot.players.map((p) => dealMap.get(p.id)?.player ?? p);

  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    await Promise.all(
      updatedBots.map((p) =>
        supabase.from('showdown_players').update(playerToDbPatch(p)).eq('id', p.id)
      )
    );
    await supabase.from('showdown_private_hands').upsert(
      handsToUpsert.map((h) => ({
        player_id: h.playerId,
        room_id: h.roomId,
        user_id: h.userId,
        round: h.round,
        deck: h.deck,
        hand: h.hand,
        discard_pile: h.discardPile,
      })),
      { onConflict: 'player_id' }
    );
  }

  return {
    ...snapshot,
    players: nextPlayers,
    botPrivateHands: newBotHands,
  };
}

// ---------- In-Round Player & Bot Actions ----------

/**
 * Host-authoritative transition out of PLAYING once every active player has finished.
 */
export async function maybeAdvanceAfterPlaying(
  snapshot: ShowdownSnapshot
): Promise<ShowdownSnapshot> {
  if (snapshot.room.phase !== 'PLAYING') return snapshot;
  if (!allActivePlayersDone(snapshot.players)) return snapshot;

  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  const canAdvance = snapshot.mode === 'local' || Boolean(me?.isHost);
  if (!canAdvance) return snapshot;

  const transition = resolveAfterPlayingPhase(snapshot.room, snapshot.players);
  const nextRoom = transition.room;
  const finalPlayers = transition.players;
  let events = snapshot.events;

  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    const { error: roomErr } = await supabase
      .from('showdown_rooms')
      .update({
        phase: nextRoom.phase,
        shop_draft_order: nextRoom.shopDraftOrder,
        shop_draft_index: nextRoom.shopDraftIndex,
        shop_draft_complete: nextRoom.shopDraftComplete,
        winner_player_id: nextRoom.winnerPlayerId,
      })
      .eq('id', nextRoom.id);
    if (roomErr) return snapshot;

    if (nextRoom.phase === 'SHOP') {
      await Promise.all(
        finalPlayers.map((p) =>
          supabase
            .from('showdown_players')
            .update({
              sabotage_targeted_count_this_shop: 0,
              sabotage_targeted_by_name: null,
              sabotage_picked_this_shop: false,
              shop_ready: p.status !== 'active',
            })
            .eq('id', p.id)
        )
      );
    }
  }

  if (nextRoom.phase === 'GAME_OVER') {
    const winner = finalPlayers.find((p) => p.id === nextRoom.winnerPlayerId);
    events = await logEvent(
      { ...snapshot, room: nextRoom, players: finalPlayers, events },
      'game_over',
      winner?.id ?? null,
      { winner_name: winner?.displayName ?? 'Draw' }
    );
  }

  return {
    ...snapshot,
    room: nextRoom,
    players: finalPlayers,
    events,
  };
}

async function persistPlayerActionAndMaybeAdvance(
  snapshot: ShowdownSnapshot,
  updatedPlayer: ShowdownPlayer,
  updatedHand: ShowdownPrivateHand,
  eventType?: string,
  eventPayload?: Record<string, unknown>
): Promise<ShowdownSnapshot> {
  const nextPlayers = snapshot.players.map((p) =>
    p.id === updatedPlayer.id ? updatedPlayer : p
  );
  const nextMyHand =
    updatedPlayer.id === snapshot.myPlayerId ? updatedHand : snapshot.myPrivateHand;
  const nextBotHands = updatedPlayer.isBot
    ? { ...snapshot.botPrivateHands, [updatedPlayer.id]: updatedHand }
    : snapshot.botPrivateHands;

  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    await Promise.all([
      supabase.from('showdown_players').update(playerToDbPatch(updatedPlayer)).eq('id', updatedPlayer.id),
      supabase.from('showdown_private_hands').upsert(
        {
          player_id: updatedHand.playerId,
          room_id: updatedHand.roomId,
          user_id: updatedHand.userId,
          round: updatedHand.round,
          deck: updatedHand.deck,
          hand: updatedHand.hand,
          discard_pile: updatedHand.discardPile,
        },
        { onConflict: 'player_id' }
      ),
    ]);
  }

  let events = snapshot.events;
  if (eventType) {
    events = await logEvent(snapshot, eventType, updatedPlayer.id, eventPayload ?? {});
  }

  return maybeAdvanceAfterPlaying({
    ...snapshot,
    players: nextPlayers,
    myPrivateHand: nextMyHand,
    botPrivateHands: nextBotHands,
    events,
  });
}

export async function performPlayerPlayHand(
  snapshot: ShowdownSnapshot,
  playerId: string,
  selectedCardIds: string[],
  includeBankedJoker: boolean,
  sortMode: SortMode = 'rank'
) {
  const player = snapshot.players.find((p) => p.id === playerId);
  const priv =
    playerId === snapshot.myPlayerId
      ? snapshot.myPrivateHand
      : snapshot.botPrivateHands[playerId];
  if (!player || !priv) return null;

  const result = applyShowdownPlayHand(
    player,
    priv,
    selectedCardIds,
    includeBankedJoker,
    snapshot.room.round,
    snapshot.room.activeBossId,
    sortMode
  );
  if (!result) return null;

  const nextSnapshot = await persistPlayerActionAndMaybeAdvance(
    snapshot,
    result.player,
    result.privateHand,
    'hand_played',
    {
      name: player.displayName,
      label: result.playedHand.label,
      points: result.playedHand.points,
      doubled: result.playedHand.doubled,
      joker: result.playedHand.usedJoker,
      eliminated: result.player.status === 'eliminated',
      shield_saved: result.player.shieldSavedThisRound,
    }
  );

  return {
    snapshot: nextSnapshot,
    playedHand: result.playedHand,
    drawnCardIds: result.drawnCardIds,
    jokerEvents: result.jokerEvents,
    roundEnded: result.roundEnded,
  };
}

export async function performPlayerDiscard(
  snapshot: ShowdownSnapshot,
  playerId: string,
  selectedCardIds: string[],
  sortMode: SortMode = 'rank'
) {
  const player = snapshot.players.find((p) => p.id === playerId);
  const priv =
    playerId === snapshot.myPlayerId
      ? snapshot.myPrivateHand
      : snapshot.botPrivateHands[playerId];
  if (!player || !priv) return null;

  const result = applyShowdownDiscard(
    player,
    priv,
    selectedCardIds,
    snapshot.room.round,
    snapshot.room.activeBossId,
    sortMode
  );
  if (!result) return null;

  const nextSnapshot = await persistPlayerActionAndMaybeAdvance(
    snapshot,
    result.player,
    result.privateHand,
    'cards_discarded',
    { name: player.displayName, count: selectedCardIds.length }
  );

  return {
    snapshot: nextSnapshot,
    drawnCardIds: result.drawnCardIds,
    jokerEvents: result.jokerEvents,
  };
}

export async function performPlayerActivateBonus(
  snapshot: ShowdownSnapshot,
  playerId: string,
  itemId: ShopItemId,
  sortMode: SortMode = 'rank'
) {
  const player = snapshot.players.find((p) => p.id === playerId);
  const priv =
    playerId === snapshot.myPlayerId
      ? snapshot.myPrivateHand
      : snapshot.botPrivateHands[playerId];
  if (!player || !priv) return null;

  const result = applyShowdownActivateBonus(
    player,
    priv,
    itemId,
    snapshot.room.round,
    snapshot.room.activeBossId,
    sortMode
  );
  if (!result) return null;

  const nextSnapshot = await persistPlayerActionAndMaybeAdvance(
    snapshot,
    result.player,
    result.privateHand
  );

  return {
    snapshot: nextSnapshot,
    drawnCardIds: result.drawnCardIds,
    jokerEvents: result.jokerEvents,
    toast: result.toast,
  };
}

export async function performPlayerFinishRoundEarly(
  snapshot: ShowdownSnapshot,
  playerId: string
): Promise<ShowdownSnapshot> {
  const player = snapshot.players.find((p) => p.id === playerId);
  const priv =
    playerId === snapshot.myPlayerId
      ? snapshot.myPrivateHand
      : snapshot.botPrivateHands[playerId];
  if (!player || !priv || player.roundDone) return snapshot;

  const params = getEffectiveRoundParams(
    snapshot.room.round,
    snapshot.room.activeBossId,
    player.activeEffects
  );
  if (player.roundScore < params.target) return snapshot;

  const resolved = resolveShowdownPlayerEndOfRound(
    player,
    snapshot.room.round,
    snapshot.room.activeBossId
  );
  return persistPlayerActionAndMaybeAdvance(snapshot, resolved, priv, 'round_banked', {
    name: player.displayName,
    score: resolved.roundScore,
    excess: resolved.excessPoints,
  });
}

// ---------- Shop & Sabotage Draft Actions ----------

export async function purchaseShowdownShopItem(
  snapshot: ShowdownSnapshot,
  playerId: string,
  itemId: ShopItemId
): Promise<ShowdownSnapshot> {
  const player = snapshot.players.find((p) => p.id === playerId);
  const item = SHOP_ITEMS.find((i) => i.id === itemId);
  if (!player || !item || snapshot.room.phase !== 'SHOP') return snapshot;
  if (player.inventory[itemId] || player.excessPoints < item.cost) return snapshot;

  const updatedPlayer: ShowdownPlayer = {
    ...player,
    excessPoints: player.excessPoints - item.cost,
    inventory: { ...player.inventory, [itemId]: true },
  };

  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    const { error } = await supabase
      .from('showdown_players')
      .update({
        excess_points: updatedPlayer.excessPoints,
        inventory: updatedPlayer.inventory,
      })
      .eq('id', playerId);
    if (error) return snapshot;
  }

  const events = await logEvent(snapshot, 'shop_bought', playerId, {
    name: player.displayName,
    item_id: itemId,
  });

  return {
    ...snapshot,
    players: snapshot.players.map((p) => (p.id === playerId ? updatedPlayer : p)),
    events,
  };
}

export async function submitSabotageDraftPick(
  snapshot: ShowdownSnapshot,
  attackerPlayerId: string,
  tokenId: SabotagePickToken,
  targetPlayerId: string | null
): Promise<{ snapshot: ShowdownSnapshot; error: string | null }> {
  if (snapshot.mode === 'local') {
    const res = applySabotagePickState(
      snapshot.room,
      snapshot.players,
      attackerPlayerId,
      tokenId,
      targetPlayerId
    );
    if (res.error) return { snapshot, error: res.error };

    const attacker = snapshot.players.find((p) => p.id === attackerPlayerId);
    const target = targetPlayerId
      ? snapshot.players.find((p) => p.id === targetPlayerId)
      : undefined;

    const draft: ShowdownSabotageDraft = {
      id: makeUuid(),
      roomId: snapshot.room.id,
      round: snapshot.room.round,
      attackerPlayerId,
      targetPlayerId,
      tokenId,
      createdAt: new Date().toISOString(),
    };
    const events = await logEvent(
      { ...snapshot, room: res.room, players: res.players },
      tokenId === 'skip' ? 'sabotage_skipped' : 'sabotage_drafted',
      attackerPlayerId,
      {
        attacker_name: attacker?.displayName ?? 'Player',
        target_name: target?.displayName ?? null,
        token_id: tokenId,
      }
    );

    const updatedSnap: ShowdownSnapshot = {
      ...snapshot,
      room: res.room,
      players: res.players,
      drafts: [...snapshot.drafts, draft],
      events,
    };

    return { snapshot: await maybeAdvanceFromShop(updatedSnap), error: null };
  }

  // Supabase mode: atomic Postgres RPC enforces draft order + anti-dogpile lock!
  const supabase = getSupabaseClient()!;
  const { error } = await supabase.rpc('submit_sabotage_pick', {
    p_room_id: snapshot.room.id,
    p_attacker_player_id: attackerPlayerId,
    p_token_id: tokenId,
    p_target_player_id: tokenId === 'skip' ? null : targetPlayerId,
  });

  if (error) return { snapshot, error: error.message };

  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  const refreshed = await fetchSupabaseRoomSnapshot(
    snapshot.room.id,
    me?.userId ?? '',
    snapshot.myPlayerId
  );
  if (!refreshed.snapshot) return { snapshot, error: null };
  return { snapshot: await maybeAdvanceFromShop(refreshed.snapshot), error: null };
}

export async function markShopReady(
  snapshot: ShowdownSnapshot,
  playerId: string,
  ready = true
): Promise<ShowdownSnapshot> {
  const nextPlayers = snapshot.players.map((p) =>
    p.id === playerId ? { ...p, shopReady: ready } : p
  );
  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    const { error } = await supabase
      .from('showdown_players')
      .update({ shop_ready: ready })
      .eq('id', playerId);
    if (error) return snapshot;
  }
  return maybeAdvanceFromShop({ ...snapshot, players: nextPlayers });
}

export async function maybeAdvanceFromShop(
  snapshot: ShowdownSnapshot,
  sortMode: SortMode = 'rank'
): Promise<ShowdownSnapshot> {
  if (snapshot.room.phase !== 'SHOP') return snapshot;
  if (!allActivePlayersShopReady(snapshot.room, snapshot.players)) return snapshot;

  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  if (snapshot.mode === 'supabase' && !me?.isHost) return snapshot;

  const transition = advanceFromShopPhase(snapshot.room, snapshot.players);
  let nextPlayers = transition.players;
  let myPrivateHand = snapshot.myPrivateHand;
  const botHands = { ...snapshot.botPrivateHands };
  const handsToUpsert: ShowdownPrivateHand[] = [];

  if (transition.nextPhase === 'PLAYING') {
    nextPlayers = transition.players.map((p) => {
      if (p.status !== 'active') return p;
      const deal = dealFreshShowdownHand(p, transition.room.round, null, sortMode);
      if (snapshot.mode === 'local' || p.id === snapshot.myPlayerId || p.isBot) {
        handsToUpsert.push(deal.privateHand);
        if (p.id === snapshot.myPlayerId) myPrivateHand = deal.privateHand;
        if (p.isBot) botHands[p.id] = deal.privateHand;
      }
      return deal.player;
    });
  } else {
    myPrivateHand = null;
  }

  await persistRoomAndPlayers(snapshot, transition.room, nextPlayers, handsToUpsert);
  const events = await logEvent(
    { ...snapshot, room: transition.room, players: nextPlayers },
    'round_advanced',
    snapshot.myPlayerId,
    { round: transition.room.round, phase: transition.nextPhase }
  );

  return {
    ...snapshot,
    room: transition.room,
    players: nextPlayers,
    myPrivateHand,
    botPrivateHands: botHands,
    events,
  };
}

// ---------- Host-Driven CPU Bot Step ----------

/**
 * Advances exactly ONE visible bot step so solo testers can watch 2–4 player matches live!
 * Returns null if no bot currently has an action to take.
 */
export async function executeOneBotStep(
  snapshot: ShowdownSnapshot
): Promise<{ snapshot: ShowdownSnapshot; description: string } | null> {
  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId);
  if (snapshot.mode === 'supabase' && !me?.isHost) return null;

  const { room, players } = snapshot;

  // 1. BOSS_SELECT: if selector is a bot, pick a Boss modifier
  if (room.phase === 'BOSS_SELECT') {
    const selector = players.find((p) => p.id === room.bossSelectorPlayerId);
    if (selector && selector.isBot) {
      const picked = chooseBotBossOption(room.bossOptions, selector.botDifficulty);
      const next = await selectBossModifier(snapshot, picked);
      return {
        snapshot: next,
        description: `${selector.displayName} selected Boss rule`,
      };
    }
    return null;
  }

  // 2. PLAYING: pick the first active non-done bot and take 1 action
  if (room.phase === 'PLAYING') {
    const bot = players.find((p) => p.isBot && p.status === 'active' && !p.roundDone);
    if (!bot) return null;
    let workingSnapshot = snapshot;
    let activeBot = bot;
    let priv = workingSnapshot.botPrivateHands[bot.id];
    if (!priv || priv.round !== room.round) {
      workingSnapshot = await ensureBotHandsForCurrentRound(workingSnapshot);
      activeBot = workingSnapshot.players.find((p) => p.id === bot.id) ?? bot;
      priv = workingSnapshot.botPrivateHands[bot.id];
    }
    if (!priv) return null;

    const decision = chooseBotAction(
      activeBot,
      priv,
      room.round,
      room.activeBossId,
      activeBot.botDifficulty
    );

    if (decision.type === 'activate_bonus') {
      const res = await performPlayerActivateBonus(workingSnapshot, activeBot.id, decision.itemId);
      if (res) {
        return {
          snapshot: res.snapshot,
          description: `${activeBot.displayName} activated ${formatShopItemShort(decision.itemId)}`,
        };
      }
    }

    if (decision.type === 'discard') {
      const res = await performPlayerDiscard(workingSnapshot, activeBot.id, decision.cardIds);
      if (res) {
        return {
          snapshot: res.snapshot,
          description: `${activeBot.displayName} discarded ${decision.cardIds.length}`,
        };
      }
    }

    if (decision.type === 'play') {
      let working = workingSnapshot;
      if (decision.armDouble && activeBot.inventory.double_score && !activeBot.doubleScoreArmed) {
        const armed = await performPlayerActivateBonus(working, activeBot.id, 'double_score');
        if (armed) working = armed.snapshot;
      }
      const res = await performPlayerPlayHand(
        working,
        activeBot.id,
        decision.cardIds,
        decision.includeJoker
      );
      if (res) {
        return {
          snapshot: res.snapshot,
          description: `${activeBot.displayName} played ${res.playedHand.label} (+${res.playedHand.points})`,
        };
      }
    }

    // Fallback: finish early if target met
    const fallback = await performPlayerFinishRoundEarly(workingSnapshot, activeBot.id);
    if (fallback !== workingSnapshot) {
      return {
        snapshot: fallback,
        description: `${activeBot.displayName} banked round score`,
      };
    }
    return null;
  }

  // 3. SHOP: handle bot sabotage draft turn OR bot purchases & ready
  if (room.phase === 'SHOP') {
    if (!room.shopDraftComplete) {
      const turnPlayerId = room.shopDraftOrder[room.shopDraftIndex];
      const turnPlayer = players.find((p) => p.id === turnPlayerId);
      if (turnPlayer && turnPlayer.isBot) {
        const pick = chooseBotSabotagePick(
          players,
          turnPlayer.id,
          turnPlayer.botDifficulty
        );
        const res = await submitSabotageDraftPick(
          snapshot,
          turnPlayer.id,
          pick.tokenId,
          pick.targetPlayerId
        );
        const tokLabel =
          pick.tokenId === 'skip'
            ? null
            : SABOTAGE_TOKEN_MAP[pick.tokenId]?.name ?? pick.tokenId;
        return {
          snapshot: res.snapshot,
          description:
            pick.tokenId === 'skip'
              ? `${turnPlayer.displayName} passed sabotage draft`
              : `${turnPlayer.displayName} drafted ${tokLabel}`,
        };
      }
      return null;
    }

    const unreadyBot = players.find((p) => p.isBot && p.status === 'active' && !p.shopReady);
    if (unreadyBot) {
      let working = snapshot;
      const toBuy = chooseBotShopPurchases(
        unreadyBot.excessPoints,
        unreadyBot.inventory,
        unreadyBot.botDifficulty
      );
      for (const itemId of toBuy) {
        working = await purchaseShowdownShopItem(working, unreadyBot.id, itemId);
      }
      working = await markShopReady(working, unreadyBot.id, true);
      return {
        snapshot: working,
        description: `${unreadyBot.displayName} readied up`,
      };
    }
  }

  return null;
}

/**
 * Resets a completed Showdown match back to LOBBY keeping all current players & bots.
 */
export async function rematchShowdownRoom(
  snapshot: ShowdownSnapshot
): Promise<ShowdownSnapshot> {
  const startRound = snapshot.room.settings.startingRound || 1;
  const resetPlayers = snapshot.players.map((p) => ({
    ...p,
    status: 'active' as const,
    roundScore: 0,
    totalScore: 0,
    excessPoints: 0,
    playsLeft: 3,
    discardsLeft: 3,
    handCount: 0,
    bankedJoker: null,
    lastPlayedHand: null,
    playedHandsThisRound: [],
    inventory: createEmptyInventory(),
    activeEffects: [],
    pendingSabotages: [],
    sabotageTargetedCountThisShop: 0,
    sabotageTargetedByName: null,
    sabotagePickedThisShop: false,
    sabotagesSentTotal: 0,
    sabotagesReceivedTotal: 0,
    shopReady: false,
    roundDone: false,
    shieldSavedThisRound: false,
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
    doubleScoreArmed: false,
    eliminatedRound: null,
    bestHandLabel: null,
    bestHandPoints: 0,
  }));

  const room: ShowdownRoom = {
    ...snapshot.room,
    phase: 'LOBBY',
    round: startRound,
    roundTarget: getRoundTarget(startRound),
    activeBossId: null,
    bossOptions: [],
    bossSelectorPlayerId: null,
    shopDraftOrder: [],
    shopDraftIndex: 0,
    shopDraftComplete: false,
    winnerPlayerId: null,
  };

  if (snapshot.mode === 'supabase') {
    const supabase = getSupabaseClient()!;
    await Promise.all([
      supabase.from('showdown_sabotage_drafts').delete().eq('room_id', room.id),
      supabase.from('showdown_private_hands').delete().eq('room_id', room.id),
    ]);
  }

  await persistRoomAndPlayers(snapshot, room, resetPlayers, []);
  const events = await logEvent(snapshot, 'rematch_lobby', snapshot.myPlayerId, {});

  return {
    ...snapshot,
    room,
    players: resetPlayers,
    myPrivateHand: null,
    botPrivateHands: {},
    drafts: [],
    events,
  };
}
