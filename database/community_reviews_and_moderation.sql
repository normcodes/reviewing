create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(trim(display_name)) between 2 and 48),
  rating smallint not null check (rating between 1 and 5),
  title text not null check (char_length(trim(title)) between 3 and 90),
  body text not null check (char_length(trim(body)) between 10 and 1000),
  created_at timestamptz not null default now()
);
create index reviews_created_at_desc_idx on public.reviews (created_at desc);
create index reviews_rating_created_at_idx on public.reviews (rating, created_at desc);

create table public.review_moderators (
  moderator_email text primary key check (char_length(trim(moderator_email)) between 5 and 254)
);
create table public.review_moderation_log (
  id bigint generated always as identity primary key,
  review_id uuid not null,
  moderator_email text not null,
  review_snapshot jsonb not null,
  deleted_at timestamptz not null default now()
);

alter table public.reviews enable row level security;
alter table public.review_moderators enable row level security;
alter table public.review_moderation_log enable row level security;

revoke all on table public.reviews from anon, authenticated;
grant select, insert on table public.reviews to anon, authenticated;
grant delete on table public.reviews to authenticated;
revoke all on table public.review_moderators from anon, authenticated;
revoke all on table public.review_moderation_log from anon, authenticated;
grant usage on schema public to anon, authenticated;

create policy "reviews are publicly readable" on public.reviews
  for select to anon, authenticated using (true);
create policy "visitors may submit valid reviews" on public.reviews
  for insert to anon, authenticated with check (
    char_length(trim(display_name)) between 2 and 48
    and rating between 1 and 5
    and char_length(trim(title)) between 3 and 90
    and char_length(trim(body)) between 10 and 1000
  );

create or replace function public.is_review_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.review_moderators m
    where lower(m.moderator_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.is_review_moderator() from public, anon;
grant execute on function public.is_review_moderator() to authenticated;

create policy "listed moderators may delete reviews" on public.reviews
  for delete to authenticated using ((select public.is_review_moderator()));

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
    coalesce(auth.jwt() ->> 'email', 'unknown moderator'),
    jsonb_build_object(
      'display_name', old.display_name,
      'rating', old.rating,
      'title', old.title,
      'body', old.body,
      'created_at', old.created_at
    )
  );
  return old;
end;
$$;
revoke all on function public.log_review_deletion() from public, anon, authenticated;
create trigger log_review_deletion_after_delete
after delete on public.reviews
for each row execute function public.log_review_deletion();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.reviews;
    exception when duplicate_object then
      null;
    end;
  end if;
end;
$$;
