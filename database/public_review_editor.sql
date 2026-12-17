-- This public editor intentionally has no sign-in check, per the site owner's request.
-- Anyone who can reach the Supabase REST API can add, edit, or delete review rows.
-- Audit entries identify the action as public access but cannot identify the person.

-- Grant only the columns needed by the public editor; IDs and timestamps remain protected.
grant update (display_name, rating, title, body, submission_source) on table public.reviews to anon;
grant delete on table public.reviews to anon;

-- Any anonymous editor-created review is labeled business-shared so readers can see
-- that it was added/edited by the business interface, not as a visitor submission.
drop policy if exists "public may add business-shared reviews" on public.reviews;
create policy "public may add business-shared reviews" on public.reviews
  for insert to anon with check (
    submission_source = 'business'
    and char_length(trim(display_name)) between 2 and 48
    and rating between 1 and 5
    and char_length(trim(title)) between 3 and 90
    and char_length(trim(body)) between 10 and 1000
  );

drop policy if exists "public may update reviews" on public.reviews;
create policy "public may update reviews" on public.reviews
  for update to anon
  using (true)
  with check (
    submission_source = 'business'
    and char_length(trim(display_name)) between 2 and 48
    and rating between 1 and 5
    and char_length(trim(title)) between 3 and 90
    and char_length(trim(body)) between 10 and 1000
  );

drop policy if exists "public may delete reviews" on public.reviews;
create policy "public may delete reviews" on public.reviews
  for delete to anon using (true);

-- Log anonymous insert/edit actions. Authenticated allowlisted moderators continue
-- to be logged under their JWT email by the existing function path.
create or replace function public.log_review_management_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.submission_source = 'business' then
    insert into public.review_management_audit (
      review_id, action, moderator_email, old_review, new_review
    ) values (
      new.id,
      case when tg_op = 'INSERT' then 'add' else 'edit' end,
      coalesce(auth.jwt() ->> 'email', 'public access (no sign-in)'),
      case when tg_op = 'UPDATE' then to_jsonb(old) else null end,
      to_jsonb(new)
    );
  end if;
  return new;
end;
$$;
revoke all on function public.log_review_management_change() from public, anon, authenticated;

-- Keep the existing full review snapshot audit for deletions, but distinguish
-- anonymous public access from an unknown authenticated moderator.
create or replace function public.log_review_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.review_moderation_log (review_id, moderator_email, review_snapshot)
  values (
    old.id,
    coalesce(auth.jwt() ->> 'email', 'public access (no sign-in)'),
    jsonb_build_object(
      'display_name', old.display_name,
      'rating', old.rating,
      'title', old.title,
      'body', old.body,
      'created_at', old.created_at,
      'submission_source', old.submission_source
    )
  );
  return old;
end;
$$;
revoke all on function public.log_review_deletion() from public, anon, authenticated;
