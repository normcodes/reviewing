-- Allow authenticated, allowlisted moderators to maintain customer-submitted reviews.
-- This migration does not add or alter any review rows.

alter table public.reviews
  add column submission_source text not null default 'visitor'
  check (submission_source in ('visitor', 'business'));

create table if not exists public.review_management_audit (
  id bigint generated always as identity primary key,
  review_id uuid not null,
  action text not null check (action in ('add', 'edit')),
  moderator_email text not null,
  old_review jsonb,
  new_review jsonb not null,
  acted_at timestamptz not null default now()
);

alter table public.review_management_audit enable row level security;
revoke all on table public.review_management_audit from anon, authenticated;

-- The column-level grant intentionally excludes IDs, timestamps, and provenance.
grant update (display_name, rating, title, body) on table public.reviews to authenticated;

drop policy if exists "visitors may submit valid reviews" on public.reviews;
create policy "visitors may submit valid reviews" on public.reviews
  for insert to anon, authenticated with check (
    submission_source = 'visitor'
    and char_length(trim(display_name)) between 2 and 48
    and rating between 1 and 5
    and char_length(trim(title)) between 3 and 90
    and char_length(trim(body)) between 10 and 1000
  );

create policy "listed moderators may add business-shared reviews" on public.reviews
  for insert to authenticated with check (
    (select public.is_review_moderator())
    and submission_source = 'business'
    and char_length(trim(display_name)) between 2 and 48
    and rating between 1 and 5
    and char_length(trim(title)) between 3 and 90
    and char_length(trim(body)) between 10 and 1000
  );

drop policy if exists "listed moderators may update reviews" on public.reviews;
create policy "listed moderators may update reviews" on public.reviews
  for update to authenticated
  using ((select public.is_review_moderator()))
  with check ((select public.is_review_moderator()));

create or replace function public.log_review_management_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Visitor submissions are not moderator actions. Only allowlisted accounts are logged here.
  if public.is_review_moderator() then
    insert into public.review_management_audit (
      review_id, action, moderator_email, old_review, new_review
    ) values (
      new.id,
      case when tg_op = 'INSERT' then 'add' else 'edit' end,
      coalesce(auth.jwt() ->> 'email', 'unknown moderator'),
      case when tg_op = 'UPDATE' then to_jsonb(old) else null end,
      to_jsonb(new)
    );
  end if;
  return new;
end;
$$;
revoke all on function public.log_review_management_change() from public, anon, authenticated;

drop trigger if exists log_review_management_after_add_or_edit on public.reviews;
create trigger log_review_management_after_add_or_edit
after insert or update on public.reviews
for each row execute function public.log_review_management_change();
