-- Harden Solatro Showdown RLS, track dealt round on private hands, and support clean host rematch cleanup.

-- 1. Fix unqualified room_id reference in sabotage drafts INSERT policy
drop policy if exists "Members can insert sabotage drafts via room" on public.showdown_sabotage_drafts;
create policy "Members can insert sabotage drafts via room"
  on public.showdown_sabotage_drafts for insert
  to authenticated
  with check (
    private.is_room_member(room_id)
    and exists (
      select 1
      from public.showdown_players p
      where p.id = attacker_player_id
        and p.room_id = showdown_sabotage_drafts.room_id
        and (
          p.user_id = (select auth.uid())
          or (p.is_bot = true and private.is_room_host(showdown_sabotage_drafts.room_id))
        )
    )
  );

-- 2. Track which round a private hand row belongs to so guests/bots never keep stale cards across rounds
alter table public.showdown_private_hands
  add column if not exists round integer not null default 0 check (round >= 0);

-- 3. Allow host to clear sabotage drafts and private hands during LOBBY or GAME_OVER for clean rematches
drop policy if exists "Host can delete sabotage drafts during rematch" on public.showdown_sabotage_drafts;
create policy "Host can delete sabotage drafts during rematch"
  on public.showdown_sabotage_drafts for delete
  to authenticated
  using (
    private.is_room_host(room_id)
    and exists (
      select 1
      from public.showdown_rooms r
      where r.id = showdown_sabotage_drafts.room_id
        and r.phase in ('LOBBY', 'GAME_OVER')
    )
  );

drop policy if exists "Owner or host deletes private hand" on public.showdown_private_hands;
create policy "Owner or host deletes private hand"
  on public.showdown_private_hands for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    or (user_id is null and private.is_room_host(room_id))
    or (
      private.is_room_host(room_id)
      and exists (
        select 1
        from public.showdown_rooms r
        where r.id = showdown_private_hands.room_id
          and r.phase in ('LOBBY', 'GAME_OVER')
      )
    )
  );

-- 4. Grant delete on showdown_sabotage_drafts to authenticated (guarded by host+phase RLS above)
grant delete on public.showdown_sabotage_drafts to authenticated;
