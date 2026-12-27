-- Solatro Showdown multiplayer schema, RLS policies, Realtime publication, and atomic draft RPCs.

-- 1. Non-exposed schema for RLS membership helpers
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- 2. Rooms table
create table public.showdown_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z]{4}$'),
  host_user_id uuid not null,
  phase text not null default 'LOBBY'
    check (phase in ('LOBBY', 'BOSS_SELECT', 'PLAYING', 'SHOP', 'GAME_OVER')),
  round integer not null default 1 check (round >= 1),
  round_target integer not null default 25 check (round_target >= 0),
  active_boss_id text null,
  boss_options jsonb not null default '[]'::jsonb,
  boss_selector_player_id uuid null,
  shop_draft_order jsonb not null default '[]'::jsonb,
  shop_draft_index integer not null default 0 check (shop_draft_index >= 0),
  shop_draft_complete boolean not null default false,
  winner_player_id uuid null,
  settings jsonb not null default '{"maxPlayers":4,"startingRound":1,"botSpeedMs":850}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index showdown_rooms_code_idx on public.showdown_rooms (code);
create index showdown_rooms_host_user_id_idx on public.showdown_rooms (host_user_id);

-- 3. Public player state (live scores, banked Joker, face-up played hands, sabotages)
create table public.showdown_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.showdown_rooms(id) on delete cascade,
  user_id uuid null,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 24),
  is_bot boolean not null default false,
  bot_difficulty text not null default 'balanced'
    check (bot_difficulty in ('relaxed', 'balanced', 'sharp')),
  seat_index integer not null check (seat_index between 0 and 3),
  is_host boolean not null default false,
  status text not null default 'active'
    check (status in ('active', 'eliminated', 'left')),
  round_score integer not null default 0,
  total_score integer not null default 0,
  excess_points integer not null default 0,
  plays_left integer not null default 3,
  discards_left integer not null default 3,
  hand_count integer not null default 0,
  banked_joker jsonb null,
  last_played_hand jsonb null,
  played_hands_this_round jsonb not null default '[]'::jsonb,
  inventory jsonb not null default '{"extra_card":false,"extra_discard":false,"pocket_points":false,"extra_hand":false,"double_score":false,"shield":false}'::jsonb,
  active_effects jsonb not null default '[]'::jsonb,
  pending_sabotages jsonb not null default '[]'::jsonb,
  sabotage_targeted_count_this_shop integer not null default 0 check (sabotage_targeted_count_this_shop >= 0),
  sabotage_targeted_by_name text null,
  sabotage_picked_this_shop boolean not null default false,
  sabotages_sent_total integer not null default 0,
  sabotages_received_total integer not null default 0,
  shop_ready boolean not null default false,
  round_done boolean not null default false,
  shield_saved_this_round boolean not null default false,
  extra_card_active boolean not null default false,
  extra_discard_active boolean not null default false,
  extra_hand_active boolean not null default false,
  double_score_armed boolean not null default false,
  eliminated_round integer null,
  best_hand_label text null,
  best_hand_points integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, seat_index)
);

create unique index showdown_players_room_user_uniq
  on public.showdown_players (room_id, user_id)
  where user_id is not null;

create index showdown_players_room_id_idx on public.showdown_players (room_id);
create index showdown_players_user_id_idx on public.showdown_players (user_id) where user_id is not null;

-- 4. Private hands & decks (hidden from opponents!)
create table public.showdown_private_hands (
  player_id uuid primary key references public.showdown_players(id) on delete cascade,
  room_id uuid not null references public.showdown_rooms(id) on delete cascade,
  user_id uuid null,
  deck jsonb not null default '[]'::jsonb,
  hand jsonb not null default '[]'::jsonb,
  discard_pile jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index showdown_private_hands_room_id_idx on public.showdown_private_hands (room_id);
create index showdown_private_hands_user_id_idx on public.showdown_private_hands (user_id) where user_id is not null;

-- 5. Sabotage draft ledger (with unique pick per player per round)
create table public.showdown_sabotage_drafts (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.showdown_rooms(id) on delete cascade,
  round integer not null check (round >= 1),
  attacker_player_id uuid not null references public.showdown_players(id) on delete cascade,
  target_player_id uuid null references public.showdown_players(id) on delete cascade,
  token_id text not null
    check (token_id in ('shrink_hand', 'freeze_discard', 'tax_target', 'joker_jam', 'skip')),
  created_at timestamptz not null default now(),
  unique (room_id, round, attacker_player_id)
);

create index showdown_sabotage_drafts_room_round_idx on public.showdown_sabotage_drafts (room_id, round);
create index showdown_sabotage_drafts_attacker_idx on public.showdown_sabotage_drafts (attacker_player_id);
create index showdown_sabotage_drafts_target_idx on public.showdown_sabotage_drafts (target_player_id) where target_player_id is not null;

-- 6. Event feed for live room activity
create table public.showdown_events (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.showdown_rooms(id) on delete cascade,
  round integer not null default 1,
  event_type text not null,
  actor_player_id uuid null references public.showdown_players(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index showdown_events_room_id_id_idx on public.showdown_events (room_id, id desc);
create index showdown_events_actor_idx on public.showdown_events (actor_player_id) where actor_player_id is not null;

-- 7. updated_at trigger helper
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger showdown_rooms_touch_updated_at
  before update on public.showdown_rooms
  for each row execute function private.touch_updated_at();

create trigger showdown_players_touch_updated_at
  before update on public.showdown_players
  for each row execute function private.touch_updated_at();

create trigger showdown_private_hands_touch_updated_at
  before update on public.showdown_private_hands
  for each row execute function private.touch_updated_at();

-- 8. Non-recursive RLS membership helpers in private schema (always check auth.uid())
create or replace function private.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.showdown_rooms r
    where r.id = p_room_id
      and (
        r.host_user_id = auth.uid()
        or exists (
          select 1
          from public.showdown_players p
          where p.room_id = p_room_id
            and p.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function private.is_room_host(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.showdown_rooms r
    where r.id = p_room_id
      and r.host_user_id = auth.uid()
  );
$$;

revoke all on function private.is_room_member(uuid) from public, anon;
revoke all on function private.is_room_host(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_room_member(uuid) to authenticated;
grant execute on function private.is_room_host(uuid) to authenticated;

-- 9. Explicit grants (authenticated only; anonymous sign-in users hold the authenticated role)
grant select, insert, update, delete on public.showdown_rooms to authenticated;
grant select, insert, update, delete on public.showdown_players to authenticated;
grant select, insert, update, delete on public.showdown_private_hands to authenticated;
grant select, insert on public.showdown_sabotage_drafts to authenticated;
grant select, insert on public.showdown_events to authenticated;

-- 10. Enable RLS on every table
alter table public.showdown_rooms enable row level security;
alter table public.showdown_players enable row level security;
alter table public.showdown_private_hands enable row level security;
alter table public.showdown_sabotage_drafts enable row level security;
alter table public.showdown_events enable row level security;

create policy "Members can view their rooms"
  on public.showdown_rooms for select
  to authenticated
  using (private.is_room_member(id));

create policy "Authenticated users can create rooms"
  on public.showdown_rooms for insert
  to authenticated
  with check (host_user_id = (select auth.uid()));

create policy "Room members can update room state"
  on public.showdown_rooms for update
  to authenticated
  using (private.is_room_member(id))
  with check (private.is_room_member(id));

create policy "Host can delete room"
  on public.showdown_rooms for delete
  to authenticated
  using (host_user_id = (select auth.uid()));

create policy "Members can view players in their room"
  on public.showdown_players for select
  to authenticated
  using (private.is_room_member(room_id));

create policy "Users can join room or host can add bots"
  on public.showdown_players for insert
  to authenticated
  with check (
    private.is_room_member(room_id)
    and (
      (is_bot = false and user_id = (select auth.uid()))
      or (is_bot = true and user_id is null and private.is_room_host(room_id))
    )
  );

create policy "Players can update self or host can update bots and round state"
  on public.showdown_players for update
  to authenticated
  using (
    private.is_room_member(room_id)
    and (
      user_id = (select auth.uid())
      or private.is_room_host(room_id)
    )
  )
  with check (
    private.is_room_member(room_id)
    and (
      (is_bot = false and user_id = (select auth.uid()))
      or (is_bot = true and user_id is null and private.is_room_host(room_id))
      or private.is_room_host(room_id)
    )
  );

create policy "Host can remove bots or player can leave"
  on public.showdown_players for delete
  to authenticated
  using (
    (is_bot = true and private.is_room_host(room_id))
    or user_id = (select auth.uid())
  );

create policy "Owner reads own hand or host reads bot hand"
  on public.showdown_private_hands for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (user_id is null and private.is_room_host(room_id))
  );

create policy "Owner inserts own hand or host inserts bot hand"
  on public.showdown_private_hands for insert
  to authenticated
  with check (
    private.is_room_member(room_id)
    and (
      user_id = (select auth.uid())
      or (user_id is null and private.is_room_host(room_id))
    )
  );

create policy "Owner updates own hand or host updates bot hand"
  on public.showdown_private_hands for update
  to authenticated
  using (
    user_id = (select auth.uid())
    or (user_id is null and private.is_room_host(room_id))
  )
  with check (
    private.is_room_member(room_id)
    and (
      user_id = (select auth.uid())
      or (user_id is null and private.is_room_host(room_id))
    )
  );

create policy "Owner or host deletes private hand"
  on public.showdown_private_hands for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    or (user_id is null and private.is_room_host(room_id))
  );

create policy "Members can view sabotage drafts in their room"
  on public.showdown_sabotage_drafts for select
  to authenticated
  using (private.is_room_member(room_id));

create policy "Members can insert sabotage drafts via room"
  on public.showdown_sabotage_drafts for insert
  to authenticated
  with check (
    private.is_room_member(room_id)
    and exists (
      select 1
      from public.showdown_players p
      where p.id = attacker_player_id
        and p.room_id = room_id
        and (
          p.user_id = (select auth.uid())
          or (p.is_bot = true and private.is_room_host(room_id))
        )
    )
  );

create policy "Members can view room events"
  on public.showdown_events for select
  to authenticated
  using (private.is_room_member(room_id));

create policy "Members can append room events"
  on public.showdown_events for insert
  to authenticated
  with check (private.is_room_member(room_id));

-- 11. Atomic RPC: Join a room by 4-letter uppercase code (zero friction guest join)
create or replace function public.join_showdown_room(
  p_code text,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_name text := btrim(coalesce(p_display_name, ''));
  v_room public.showdown_rooms%rowtype;
  v_existing public.showdown_players%rowtype;
  v_player public.showdown_players%rowtype;
  v_taken_seats integer[];
  v_seat integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_code !~ '^[A-Z]{4}$' then
    raise exception 'Room code must be exactly 4 uppercase letters';
  end if;

  if char_length(v_name) < 1 or char_length(v_name) > 24 then
    raise exception 'Display name must be between 1 and 24 characters';
  end if;

  select * into v_room
  from public.showdown_rooms
  where code = v_code
  for update;

  if not found then
    raise exception 'Room % not found', v_code;
  end if;

  select * into v_existing
  from public.showdown_players
  where room_id = v_room.id and user_id = v_uid;

  if found then
    update public.showdown_players
    set display_name = v_name
    where id = v_existing.id
    returning * into v_player;

    return jsonb_build_object(
      'room', to_jsonb(v_room),
      'player', to_jsonb(v_player)
    );
  end if;

  if v_room.phase <> 'LOBBY' then
    raise exception 'Room % has already started', v_code;
  end if;

  select array_agg(seat_index order by seat_index) into v_taken_seats
  from public.showdown_players
  where room_id = v_room.id;

  v_seat := null;
  for i in 0..3 loop
    if v_taken_seats is null or not (i = any(v_taken_seats)) then
      v_seat := i;
      exit;
    end if;
  end loop;

  if v_seat is null then
    raise exception 'Room % is full (4/4 players)', v_code;
  end if;

  insert into public.showdown_players (
    room_id,
    user_id,
    display_name,
    is_bot,
    seat_index,
    is_host,
    status
  ) values (
    v_room.id,
    v_uid,
    v_name,
    false,
    v_seat,
    (v_room.host_user_id = v_uid),
    'active'
  ) returning * into v_player;

  insert into public.showdown_events (room_id, round, event_type, actor_player_id, payload)
  values (
    v_room.id,
    v_room.round,
    'player_joined',
    v_player.id,
    jsonb_build_object('display_name', v_name, 'seat_index', v_seat)
  );

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'player', to_jsonb(v_player)
  );
end;
$$;

revoke all on function public.join_showdown_room(text, text) from public, anon;
grant execute on function public.join_showdown_room(text, text) to authenticated;

-- 12. Atomic RPC: Submit a Sabotage token pick in SHOP phase
create or replace function public.submit_sabotage_pick(
  p_room_id uuid,
  p_attacker_player_id uuid,
  p_token_id text,
  p_target_player_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.showdown_rooms%rowtype;
  v_attacker public.showdown_players%rowtype;
  v_target public.showdown_players%rowtype;
  v_expected_player_id uuid;
  v_next_index integer;
  v_order_len integer;
  v_draft_complete boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_token_id not in ('shrink_hand', 'freeze_discard', 'tax_target', 'joker_jam', 'skip') then
    raise exception 'Invalid sabotage token: %', p_token_id;
  end if;

  select * into v_room
  from public.showdown_rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'Room not found';
  end if;

  if v_room.phase <> 'SHOP' then
    raise exception 'Sabotage draft is only allowed during SHOP phase';
  end if;

  if v_room.shop_draft_complete then
    raise exception 'Sabotage draft is already complete for this round';
  end if;

  select * into v_attacker
  from public.showdown_players
  where id = p_attacker_player_id and room_id = p_room_id
  for update;

  if not found then
    raise exception 'Attacker player not found in room';
  end if;

  if not (
    v_attacker.user_id = v_uid
    or (v_attacker.is_bot = true and v_room.host_user_id = v_uid)
  ) then
    raise exception 'Not authorized to draft for this player';
  end if;

  v_order_len := jsonb_array_length(v_room.shop_draft_order);
  if v_room.shop_draft_index >= v_order_len then
    raise exception 'Draft order exhausted';
  end if;

  v_expected_player_id := (v_room.shop_draft_order ->> v_room.shop_draft_index)::uuid;
  if v_expected_player_id <> p_attacker_player_id then
    raise exception 'It is not this player''s turn to draft';
  end if;

  if v_attacker.sabotage_picked_this_shop then
    raise exception 'Player already drafted this shop';
  end if;

  if p_token_id = 'skip' then
    insert into public.showdown_sabotage_drafts (
      room_id, round, attacker_player_id, target_player_id, token_id
    ) values (
      p_room_id, v_room.round, p_attacker_player_id, null, 'skip'
    );

    insert into public.showdown_events (room_id, round, event_type, actor_player_id, payload)
    values (
      p_room_id, v_room.round, 'sabotage_skipped', p_attacker_player_id,
      jsonb_build_object('attacker_name', v_attacker.display_name)
    );
  else
    if p_target_player_id is null then
      raise exception 'Target player is required for sabotage token';
    end if;

    if p_target_player_id = p_attacker_player_id then
      raise exception 'Cannot sabotage yourself';
    end if;

    select * into v_target
    from public.showdown_players
    where id = p_target_player_id and room_id = p_room_id
    for update;

    if not found or v_target.status <> 'active' then
      raise exception 'Target player is not active in this room';
    end if;

    -- Anti-dogpile lock: strictly max 1 sabotage per player per shop round
    if v_target.sabotage_targeted_count_this_shop >= 1 then
      raise exception 'Anti-dogpile lock: % has already been targeted this shop', v_target.display_name;
    end if;

    insert into public.showdown_sabotage_drafts (
      room_id, round, attacker_player_id, target_player_id, token_id
    ) values (
      p_room_id, v_room.round, p_attacker_player_id, p_target_player_id, p_token_id
    );

    update public.showdown_players
    set
      pending_sabotages = pending_sabotages || jsonb_build_array(
        jsonb_build_object(
          'tokenId', p_token_id,
          'fromPlayerId', p_attacker_player_id,
          'fromName', v_attacker.display_name
        )
      ),
      sabotage_targeted_count_this_shop = sabotage_targeted_count_this_shop + 1,
      sabotage_targeted_by_name = v_attacker.display_name,
      sabotages_received_total = sabotages_received_total + 1
    where id = p_target_player_id;

    update public.showdown_players
    set sabotages_sent_total = sabotages_sent_total + 1
    where id = p_attacker_player_id;

    insert into public.showdown_events (room_id, round, event_type, actor_player_id, payload)
    values (
      p_room_id, v_room.round, 'sabotage_drafted', p_attacker_player_id,
      jsonb_build_object(
        'attacker_name', v_attacker.display_name,
        'target_player_id', p_target_player_id,
        'target_name', v_target.display_name,
        'token_id', p_token_id
      )
    );
  end if;

  update public.showdown_players
  set sabotage_picked_this_shop = true
  where id = p_attacker_player_id;

  v_next_index := v_room.shop_draft_index + 1;
  v_draft_complete := (v_next_index >= v_order_len);

  update public.showdown_rooms
  set
    shop_draft_index = v_next_index,
    shop_draft_complete = v_draft_complete
  where id = p_room_id
  returning * into v_room;

  return jsonb_build_object(
    'room', to_jsonb(v_room),
    'draft_complete', v_draft_complete
  );
end;
$$;

revoke all on function public.submit_sabotage_pick(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.submit_sabotage_pick(uuid, uuid, text, uuid) to authenticated;

-- 13. Enable Realtime publication & replica identity for live multiplayer sync
alter table public.showdown_rooms replica identity full;
alter table public.showdown_players replica identity full;

alter publication supabase_realtime add table public.showdown_rooms;
alter publication supabase_realtime add table public.showdown_players;
alter publication supabase_realtime add table public.showdown_sabotage_drafts;
alter publication supabase_realtime add table public.showdown_events;
