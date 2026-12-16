-- When a moderator edits any review, label it business-shared so readers know the text was handled by the business.
grant update (submission_source) on table public.reviews to authenticated;

drop policy if exists "listed moderators may update reviews" on public.reviews;
create policy "listed moderators may update reviews" on public.reviews
  for update to authenticated
  using ((select public.is_review_moderator()))
  with check (
    (select public.is_review_moderator())
    and submission_source = 'business'
  );
