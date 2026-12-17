import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Replace these public client settings with the new project's URL and anon/publishable key.
// Never put a service-role key in this browser file.
const SUPABASE_URL = 'https://fdaueetqznounmrzchya.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_bvUwhhhvQyIeLYIXnSDBKg_FtHNjDx9';
const PAGE_SIZE = 12;
let supabase = null;
let reviews = [];
let visibleCount = PAGE_SIZE;
let activeStar = 'all';
let moderator = null;
let channel = null;

const $ = (selector) => document.querySelector(selector);
const els = {
  connection: $('#connectionStatus'), form: $('#reviewForm'), formMessage: $('#formMessage'), submit: $('#submitReview'),
  name: $('#reviewerName'), title: $('#reviewTitle'), body: $('#reviewBody'), charCount: $('#charCount'),
  list: $('#reviewList'), count: $('#reviewCount'), heroCount: $('#heroReviewCount'), score: $('#averageScore'), sideScore: $('#sideScore'),
  heroStars: $('#heroStars'), sideStars: $('#sideStars'), results: $('#resultsLine'), search: $('#searchInput'), sort: $('#sortSelect'),
  filters: $('#starFilters'), loadMore: $('#loadMore'), empty: $('#emptyState'), emptyTitle: $('#emptyTitle'), emptyText: $('#emptyText'),
  businessLink: $('#businessLink'), dialog: $('#moderatorDialog'),
  modMessage: $('#moderatorMessage'), modReviews: $('#moderatorReviews'), modReviewList: $('#moderatorReviewList'),
  modReviewForm: $('#moderatorReviewForm'), modReviewId: $('#moderatorReviewId'), modCustomerName: $('#moderatorCustomerName'),
  modRating: $('#moderatorRating'), modTitle: $('#moderatorReviewTitle'), modBody: $('#moderatorReviewBody'),
  modSaveReview: $('#saveModeratorReview'), modCancelEdit: $('#cancelModeratorEdit'), modEditMessage: $('#moderatorEditMessage'),
  sampleList: $('#fictionalReviewList'), sampleArchive: $('#fictionalReviewArchive'),
};

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function setMessage(element, text, isError = false) {
  element.textContent = text;
  element.classList.toggle('error', isError);
}
function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || '?';
}
function dateLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Just now';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}
function filledStars(rating) {
  const amount = Math.max(0, Math.min(5, Number(rating) || 0));
  return `${'★'.repeat(amount)}<span class="empty">${'★'.repeat(5 - amount)}</span>`;
}
function updateRatingStars() {
  const selected = Number(els.form.querySelector('input[name="rating"]:checked')?.value || 0);
  els.form.querySelectorAll('.rating-options label').forEach((label) => {
    const rating = Number(label.querySelector('input')?.value || 0);
    label.classList.toggle('selected', selected > 0 && rating <= selected);
  });
}
function liveScore() {
  const total = reviews.length;
  const average = total ? (reviews.reduce((sum, review) => sum + Number(review.rating), 0) / total).toFixed(1) : '—';
  els.score.textContent = average;
  els.sideScore.textContent = average;
  els.heroCount.textContent = String(total);
  els.count.textContent = String(total);
  const scoreStars = filledStars(total ? Math.round(Number(average)) : 0);
  els.heroStars.innerHTML = scoreStars;
  els.sideStars.innerHTML = scoreStars;
  [1, 2, 3, 4, 5].forEach((rating) => {
    const amount = reviews.filter((review) => Number(review.rating) === rating).length;
    const countNode = document.querySelector(`[data-count="${rating}"]`);
    const bar = document.querySelector(`[data-bar="${rating}"]`);
    if (countNode) countNode.textContent = String(amount);
    if (bar) bar.style.width = `${total ? amount / total * 100 : 0}%`;
  });
  els.filters.querySelectorAll('[data-filter]').forEach((button) => {
    const filter = button.dataset.filter;
    const amount = filter === 'all' ? total : reviews.filter((review) => Number(review.rating) === Number(filter)).length;
    const countNode = button.querySelector('span');
    if (countNode) countNode.textContent = String(amount);
  });
}
function filteredReviews() {
  const query = els.search.value.trim().toLocaleLowerCase();
  let result = reviews.filter((review) => {
    const ratingMatch = activeStar === 'all' || Number(review.rating) === Number(activeStar);
    const text = `${review.display_name} ${review.title} ${review.body}`.toLocaleLowerCase();
    return ratingMatch && (!query || text.includes(query));
  });
  const sort = els.sort.value;
  if (sort === 'lowest') result.sort((a, b) => Number(a.rating) - Number(b.rating) || new Date(b.created_at) - new Date(a.created_at));
  else if (sort === 'highest') result.sort((a, b) => Number(b.rating) - Number(a.rating) || new Date(b.created_at) - new Date(a.created_at));
  else result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return result;
}
function reviewCard(review, isModerator = false) {
  const card = document.createElement('article');
  card.className = 'review-card';
  const header = document.createElement('div');
  header.className = 'review-card-header';
  const reviewer = document.createElement('div');
  reviewer.className = 'reviewer-block';
  const avatar = document.createElement('span');
  avatar.className = 'avatar';
  avatar.textContent = initials(review.display_name);
  const identity = document.createElement('div');
  const name = document.createElement('div');
  name.className = 'reviewer-name';
  name.textContent = review.display_name;
  const note = document.createElement('div');
  note.className = 'reviewer-note';
  const isBusinessShared = review.submission_source === 'business';
  note.textContent = isBusinessShared ? 'Business-shared · customer-provided, unverified' : 'Visitor-submitted · not verified';
  identity.append(name, note);
  reviewer.append(avatar, identity);
  const date = document.createElement('time');
  date.className = 'review-date';
  date.dateTime = review.created_at;
  date.textContent = dateLabel(review.created_at);
  header.append(reviewer, date);
  const stars = document.createElement('div');
  stars.className = 'review-stars';
  stars.setAttribute('aria-label', `${review.rating} out of 5 stars`);
  stars.innerHTML = filledStars(review.rating);
  const title = document.createElement('h3');
  title.className = 'review-title';
  title.textContent = review.title;
  const body = document.createElement('p');
  body.className = 'review-body';
  body.textContent = review.body;
  const footer = document.createElement('div');
  footer.className = 'review-footer';
  const label = document.createElement('span');
  label.className = 'review-label';
  label.textContent = isBusinessShared ? 'Business-shared customer feedback · unverified' : 'Visitor-submitted · public';
  footer.append(label);
  if (isModerator) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'delete-review';
    remove.textContent = 'Delete review';
    remove.addEventListener('click', () => deleteReview(review));
    footer.append(remove);
  }
  card.append(header, stars, title, body, footer);
  return card;
}
function renderReviews() {
  const filtered = filteredReviews();
  const shown = filtered.slice(0, visibleCount);
  els.list.replaceChildren(...shown.map((review) => reviewCard(review)));
  liveScore();
  els.results.textContent = filtered.length === reviews.length
    ? `${reviews.length} customer ${reviews.length === 1 ? 'review' : 'reviews'}`
    : `${filtered.length} of ${reviews.length} customer reviews match`;
  const noMatch = reviews.length > 0 && filtered.length === 0;
  const noReviews = reviews.length === 0;
  els.empty.hidden = !(noMatch || noReviews);
  els.emptyTitle.textContent = noMatch ? 'No reviews match those filters.' : 'No customer reviews yet.';
  els.emptyText.textContent = noMatch ? 'Try another search or clear the rating filter.' : 'Be the first to share your experience.';
  els.loadMore.hidden = shown.length >= filtered.length || filtered.length === 0;
  els.loadMore.textContent = 'Load more reviews ↓';
  els.list.setAttribute('aria-busy', 'false');
}
function fictionalReviewCard(sample, businessName) {
  const card = document.createElement('article');
  card.className = 'sample-card';
  const header = document.createElement('div');
  header.className = 'sample-top';
  const label = document.createElement('span');
  label.textContent = `FICTIONAL EXAMPLE · ${sample.display_name} · ${businessName}`;
  const stars = document.createElement('span');
  stars.className = 'sample-stars';
  stars.setAttribute('aria-label', `${sample.rating} of 5 fictional stars`);
  stars.textContent = `${'★'.repeat(Number(sample.rating))}${'☆'.repeat(5 - Number(sample.rating))}`;
  header.append(label, stars);
  const title = document.createElement('h3');
  title.textContent = sample.title;
  const body = document.createElement('p');
  body.textContent = sample.body;
  const stamp = document.createElement('small');
  stamp.className = 'sample-card-stamp';
  stamp.textContent = 'FICTIONAL · NOT A CUSTOMER REVIEW';
  card.append(header, title, body, stamp);
  return card;
}
async function loadFictionalExamples() {
  if (!els.sampleList || !els.sampleArchive) return;
  try {
    const response = await fetch('./fictional-review-examples.json');
    if (!response.ok) throw new Error('Fictional examples could not be loaded.');
    const data = await response.json();
    if (data.fictional !== true || !Array.isArray(data.reviews) || data.reviews.length !== 50) throw new Error('The fictional gallery must contain exactly 50 labeled examples.');
    const heading = els.sampleArchive.querySelector('summary strong');
    if (heading) heading.textContent = `${data.reviews.length} fictional review examples`;
    els.sampleList.replaceChildren(...data.reviews.map((review) => fictionalReviewCard(review, data.business_name)));
  } catch (error) {
    els.sampleList.textContent = `${error.message} The genuine review count and rating are unaffected.`;
  }
}
async function refreshReviews() {
  if (!supabase) return;
  const { data, error } = await supabase.from('reviews').select('id,display_name,rating,title,body,created_at,submission_source').order('created_at', { ascending: false }).limit(1000);
  if (error) {
    els.connection.textContent = 'Review service unavailable';
    setMessage(els.formMessage, 'Could not load reviews. Please refresh and try again.', true);
    return;
  }
  reviews = data || [];
  renderReviews();
  if (moderator) renderModeratorReviews();
}
function setConnected() {
  els.connection.textContent = 'Customer review updates active';
  els.submit.disabled = false;
  els.submit.textContent = 'Post review ↗';
}
function startRealtime() {
  channel = supabase.channel('public-reviews')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reviews' }, refreshReviews)
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        setConnected();
        refreshReviews();
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        els.connection.textContent = 'Live updates unavailable · refresh for newest reviews';
        console.warn('Review realtime subscription:', status);
      }
    });
}
async function submitReview(event) {
  event.preventDefault();
  const form = new FormData(els.form);
  const rating = Number(form.get('rating'));
  const entry = {
    display_name: String(form.get('reviewerName') || '').trim(),
    rating,
    title: String(form.get('title') || '').trim(),
    body: String(form.get('body') || '').trim(),
  };
  if (!supabase) return setMessage(els.formMessage, 'The shared review service is not configured yet.', true);
  if (!entry.display_name || !entry.title || !entry.body || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return setMessage(els.formMessage, 'Please complete each field and select a 1–5 star rating.', true);
  }
  const lastPost = Number(localStorage.getItem('restaurantReviewLastPost') || 0);
  if (Date.now() - lastPost < 30_000) return setMessage(els.formMessage, 'Please wait 30 seconds before posting another review.', true);
  els.submit.disabled = true;
  setMessage(els.formMessage, 'Posting your review…');
  const { error } = await supabase.from('reviews').insert(entry);
  els.submit.disabled = false;
  if (error) {
    setMessage(els.formMessage, error.message.includes('row-level security') ? 'Review posting is not available right now.' : `Could not post your review: ${error.message}`, true);
    return;
  }
  localStorage.setItem('restaurantReviewLastPost', String(Date.now()));
  els.form.reset();
  els.charCount.textContent = '0';
  updateRatingStars();
  setMessage(els.formMessage, 'Review posted. It will appear for everyone shortly.');
  await refreshReviews();
}
function showModeratorDialog() {
  if (els.dialog.open) return;
  moderator = true;
  els.dialog.showModal();
  els.modReviews.hidden = false;
  setMessage(els.modMessage, 'Public editor active. Changes are logged as “public access”; no editor identity is recorded.');
  renderModeratorReviews();
}
function clearModeratorEditor() {
  els.modReviewForm.reset();
  els.modReviewId.value = '';
  els.modSaveReview.textContent = 'Add review';
  els.modCancelEdit.hidden = true;
  setMessage(els.modEditMessage, '');
}
function editModeratedReview(review) {
  if (!moderator) return;
  els.modReviewId.value = review.id;
  els.modCustomerName.value = review.display_name;
  els.modRating.value = String(review.rating);
  els.modTitle.value = review.title;
  els.modBody.value = review.body;
  els.modSaveReview.textContent = 'Save changes';
  els.modCancelEdit.hidden = false;
  setMessage(els.modEditMessage, `Editing “${review.title}”.`);
  els.modTitle.focus();
}
async function saveModeratorReview(event) {
  event.preventDefault();
  if (!moderator || !supabase) return setMessage(els.modEditMessage, 'Moderator access is required.', true);
  const reviewId = els.modReviewId.value;
  const entry = {
    display_name: els.modCustomerName.value.trim(),
    rating: Number(els.modRating.value),
    title: els.modTitle.value.trim(),
    body: els.modBody.value.trim(),
    submission_source: 'business',
  };
  if (entry.display_name.length < 2 || entry.display_name.length > 48 || !Number.isInteger(entry.rating) || entry.rating < 1 || entry.rating > 5 || entry.title.length < 3 || entry.title.length > 90 || entry.body.length < 10 || entry.body.length > 1000) {
    return setMessage(els.modEditMessage, 'Check the name, 1–5 star rating, title, and review text.', true);
  }
  const isEdit = Boolean(reviewId);
  els.modSaveReview.disabled = true;
  setMessage(els.modEditMessage, isEdit ? 'Saving changes…' : 'Adding customer review…');
  const request = isEdit
    ? supabase.from('reviews').update(entry).eq('id', reviewId).select('id').maybeSingle()
    : supabase.from('reviews').insert(entry).select('id').maybeSingle();
  const { data, error } = await request;
  els.modSaveReview.disabled = false;
  if (error) return setMessage(els.modEditMessage, error.code === '42501' ? 'The public review editor permission is unavailable.' : `Could not save review: ${error.message}`, true);
  if (!data) return setMessage(els.modEditMessage, 'No review was changed. Refresh and try again.', true);
  clearModeratorEditor();
  await refreshReviews();
  const message = isEdit ? 'Review updated for everyone.' : 'Customer-provided review added for everyone.';
  setMessage(els.modEditMessage, message);
  setMessage(els.modMessage, `${message} The change was recorded in the audit log.`);
}
function renderModeratorReviews() {
  if (!moderator) return;
  els.modReviews.hidden = false;
  const nodes = reviews.map((review) => {
    const row = document.createElement('div');
    row.className = 'moderator-review-row';
    const text = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = review.title;
    const small = document.createElement('small');
    const source = review.submission_source === 'business' ? 'business-shared' : 'visitor-submitted';
    small.textContent = `${review.display_name} · ${review.rating} star${review.rating === 1 ? '' : 's'} · ${source}`;
    text.append(strong, small);
    const actions = document.createElement('div');
    actions.className = 'moderator-review-actions';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'reset-button';
    edit.textContent = 'Edit';
    edit.addEventListener('click', () => editModeratedReview(review));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'delete-review';
    remove.textContent = 'Delete';
    remove.addEventListener('click', () => deleteReview(review));
    actions.append(edit, remove);
    row.append(text, actions);
    return row;
  });
  els.modReviewList.replaceChildren(...nodes);
  if (!reviews.length) els.modReviewList.textContent = 'There are no reviews to moderate.';
}
async function deleteReview(review) {
  if (!moderator || !confirm(`Permanently delete “${review.title}” by ${review.display_name}?`)) return;
  if (els.modReviewId.value === review.id) clearModeratorEditor();
  const { error } = await supabase.from('reviews').delete().eq('id', review.id);
  if (error) return setMessage(els.modMessage, `Delete failed: ${error.message}`, true);
  setMessage(els.modMessage, 'Review deleted for everyone.');
  await refreshReviews();
}
function initializeSupabase() {
  if (SUPABASE_URL.startsWith('REPLACE_') || SUPABASE_ANON_KEY.startsWith('REPLACE_')) {
    els.connection.textContent = 'Review database setup pending';
    els.submit.disabled = true;
    els.submit.title = 'The Supabase project settings will be connected before launch.';
    setMessage(els.formMessage, 'The shared review database is being set up.', true);
    return;
  }
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { params: { eventsPerSecond: 10 } },
  });
  refreshReviews().then(startRealtime);
}

els.form.addEventListener('submit', submitReview);
els.form.addEventListener('change', (event) => { if (event.target.matches('input[name="rating"]')) updateRatingStars(); });
els.body.addEventListener('input', () => { els.charCount.textContent = String(els.body.value.length); });
els.search.addEventListener('input', () => { visibleCount = PAGE_SIZE; renderReviews(); });
els.sort.addEventListener('change', () => { visibleCount = PAGE_SIZE; renderReviews(); });
els.filters.addEventListener('click', (event) => {
  const button = event.target.closest('[data-filter]');
  if (!button) return;
  activeStar = button.dataset.filter;
  els.filters.querySelectorAll('[data-filter]').forEach((item) => {
    item.classList.toggle('active', item === button);
    item.setAttribute('aria-pressed', item === button ? 'true' : 'false');
  });
  visibleCount = PAGE_SIZE;
  renderReviews();
});
els.loadMore.addEventListener('click', () => { visibleCount += PAGE_SIZE; renderReviews(); });

let businessClicks = 0;
let businessTimer;
els.businessLink.addEventListener('click', (event) => {
  event.preventDefault();
  businessClicks += 1;
  clearTimeout(businessTimer);
  businessTimer = setTimeout(() => { businessClicks = 0; }, 8000);
  if (businessClicks >= 10) {
    businessClicks = 0;
    showModeratorDialog();
  }
});
$('#closeModerator').addEventListener('click', () => els.dialog.close());
els.dialog.addEventListener('click', (event) => { if (event.target === els.dialog) els.dialog.close(); });
els.modReviewForm.addEventListener('submit', saveModeratorReview);
els.modCancelEdit.addEventListener('click', clearModeratorEditor);
$('#resetButton').addEventListener('click', () => { activeStar = 'all'; els.search.value = ''; els.filters.querySelector('[data-filter="all"]').click(); });
document.addEventListener('keydown', (event) => {
  if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    event.preventDefault();
    els.search.focus();
  }
});

loadFictionalExamples();
initializeSupabase();
