-- Allow host to immediately read their newly created room on INSERT ... RETURNING
drop policy if exists "Members can view their rooms" on public.showdown_rooms;
create policy "Members can view their rooms"
  on public.showdown_rooms for select
  to authenticated
  using (
    host_user_id = (select auth.uid())
    or private.is_room_member(id)
  );

-- Drop redundant index (code already has a unique constraint btree index)
drop index if exists public.showdown_rooms_code_idx;
