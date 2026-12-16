import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Replace these public client settings with the new project's URL and anon/publishable key.
// Never put a service-role key in this browser file.
const SUPABASE_URL = 'https://fdaueetqznounmrzchya.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_bvUwhhhvQyIeLYIXnSDBKg_FtHNjDx9';
const PAGE_SIZE = 12;
const SAMPLE_PAGE_SIZE = 12;
const sampleReviews = [];
let supabase = null;
let reviews = [];
let visibleCount = PAGE_SIZE;
let visibleSampleCount = SAMPLE_PAGE_SIZE;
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
  sampleList: $('#sampleList'), loadSamples: $('#loadSamples'), businessLink: $('#businessLink'), dialog: $('#moderatorDialog'),
  modForm: $('#moderatorForm'), modEmail: $('#moderatorEmail'), modMessage: $('#moderatorMessage'), modSession: $('#moderatorSession'),
  modIdentity: $('#moderatorIdentity'), modReviews: $('#moderatorReviews'), modReviewList: $('#moderatorReviewList'),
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
function liveScore() {
  const total = reviews.length;
  const average = total ? (reviews.reduce((sum, review) => sum + Number(review.rating), 0) / total).toFixed(1) : '—';
  els.score.textContent = average;
  els.sideScore.textContent = average;
  els.heroCount.textContent = String(total);
  els.count.textContent = String(total);
  els.heroStars.textContent = total ? '★★★★★' : '☆☆☆☆☆';
  els.sideStars.textContent = total ? '★★★★★' : '☆☆☆☆☆';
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
  note.textContent = 'Community review · not verified';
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
  label.textContent = 'Visitor-submitted · public';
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
    ? `${reviews.length} community ${reviews.length === 1 ? 'review' : 'reviews'} · live updates on`
    : `${filtered.length} of ${reviews.length} community reviews match`;
  const noMatch = reviews.length > 0 && filtered.length === 0;
  const noReviews = reviews.length === 0;
  els.empty.hidden = !(noMatch || noReviews);
  els.emptyTitle.textContent = noMatch ? 'No reviews match those filters.' : 'No community reviews yet.';
  els.emptyText.textContent = noMatch ? 'Try another search or clear the rating filter.' : 'Be the first to leave a review—or explore the 200 fictional examples below.';
  els.loadMore.hidden = shown.length >= filtered.length || filtered.length === 0;
  els.loadMore.textContent = 'Load more reviews ↓';
  els.list.setAttribute('aria-busy', 'false');
}
async function refreshReviews() {
  if (!supabase) return;
  const { data, error } = await supabase.from('reviews').select('id,display_name,rating,title,body,created_at').order('created_at', { ascending: false }).limit(1000);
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
  els.connection.textContent = 'Live community sync active';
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
  const lastPost = Number(localStorage.getItem('untrustablePilotLastPost') || 0);
  if (Date.now() - lastPost < 30_000) return setMessage(els.formMessage, 'Please wait 30 seconds before posting another review.', true);
  els.submit.disabled = true;
  setMessage(els.formMessage, 'Posting your review…');
  const { error } = await supabase.from('reviews').insert(entry);
  els.submit.disabled = false;
  if (error) {
    setMessage(els.formMessage, error.message.includes('row-level security') ? 'Review posting is not available right now.' : `Could not post your review: ${error.message}`, true);
    return;
  }
  localStorage.setItem('untrustablePilotLastPost', String(Date.now()));
  els.form.reset();
  els.charCount.textContent = '0';
  setMessage(els.formMessage, 'Review posted. It will appear for everyone shortly.');
  await refreshReviews();
}
async function loadSamples() {
  try {
    const response = await fetch('./reviews.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('Sample file unavailable');
    const result = await response.json();
    sampleReviews.push(...result);
    renderSamples();
  } catch (error) {
    console.error(error);
    $('#samples').querySelector('summary small').textContent = 'Fictional examples could not be loaded right now.';
    els.loadSamples.hidden = true;
  }
}
function renderSamples() {
  const visible = sampleReviews.slice(0, visibleSampleCount);
  const nodes = visible.map((sample) => {
    const card = document.createElement('article');
    card.className = 'sample-card';
    const top = document.createElement('div');
    top.className = 'sample-top';
    const label = document.createElement('span');
    label.textContent = `Mock example #${String(sample.id).padStart(3, '0')} · fictional`;
    const stars = document.createElement('span');
    stars.className = 'sample-stars';
    stars.textContent = '★'.repeat(sample.rating) + '☆'.repeat(5 - sample.rating);
    top.append(label, stars);
    const title = document.createElement('h3');
    title.textContent = sample.title;
    const body = document.createElement('p');
    body.textContent = sample.body;
    card.append(top, title, body);
    return card;
  });
  els.sampleList.replaceChildren(...nodes);
  const remaining = sampleReviews.length - visible.length;
  els.loadSamples.hidden = remaining <= 0;
  els.loadSamples.textContent = remaining > 0 ? `Load ${Math.min(SAMPLE_PAGE_SIZE, remaining)} more examples ↓` : 'All 200 examples loaded';
  $('#samples').querySelector('summary strong').textContent = `Browse ${sampleReviews.length} fictional review examples`;
}
function showModeratorDialog() {
  if (els.dialog.open) return;
  els.dialog.showModal();
}
async function signInModerator(event) {
  event.preventDefault();
  if (!supabase) return setMessage(els.modMessage, 'The review service is not configured yet.', true);
  const email = els.modEmail.value.trim();
  setMessage(els.modMessage, 'Sending a sign-in link…');
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` },
  });
  setMessage(els.modMessage, error ? `Could not send sign-in link: ${error.message}` : 'If this email is authorized, a secure sign-in link is on its way.');
}
async function checkModerator(session) {
  moderator = null;
  els.modSession.hidden = true;
  els.modReviews.hidden = true;
  if (!session?.user || !supabase) return;
  const { data, error } = await supabase.rpc('is_review_moderator');
  if (error || data !== true) {
    setMessage(els.modMessage, 'This signed-in account is not authorized to moderate this site.', true);
    await supabase.auth.signOut();
    return;
  }
  moderator = session.user;
  els.modSession.hidden = false;
  els.modIdentity.textContent = `Signed in as ${session.user.email}`;
  setMessage(els.modMessage, 'Moderator access confirmed. Deletion actions are logged in the database.');
  renderModeratorReviews();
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
    small.textContent = `${review.display_name} · ${review.rating} star${review.rating === 1 ? '' : 's'}`;
    text.append(strong, small);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'delete-review';
    button.textContent = 'Delete';
    button.addEventListener('click', () => deleteReview(review));
    row.append(text, button);
    return row;
  });
  els.modReviewList.replaceChildren(...nodes);
  if (!reviews.length) els.modReviewList.textContent = 'There are no reviews to moderate.';
}
async function deleteReview(review) {
  if (!moderator || !confirm(`Permanently delete “${review.title}” by ${review.display_name}?`)) return;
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
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    realtime: { params: { eventsPerSecond: 10 } },
  });
  supabase.auth.getSession().then(({ data }) => checkModerator(data.session));
  supabase.auth.onAuthStateChange((_event, session) => checkModerator(session));
  refreshReviews().then(startRealtime);
}

els.form.addEventListener('submit', submitReview);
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
els.loadSamples.addEventListener('click', () => { visibleSampleCount += SAMPLE_PAGE_SIZE; renderSamples(); });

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
els.modForm.addEventListener('submit', signInModerator);
$('#signOutModerator').addEventListener('click', async () => { await supabase?.auth.signOut(); moderator = null; els.modSession.hidden = true; els.modReviews.hidden = true; setMessage(els.modMessage, 'Signed out.'); });
$('#resetButton').addEventListener('click', () => { activeStar = 'all'; els.search.value = ''; els.filters.querySelector('[data-filter="all"]').click(); });
document.addEventListener('keydown', (event) => {
  if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    event.preventDefault();
    els.search.focus();
  }
});

loadSamples();
initializeSupabase();
