import * as L from './logic.js';
import { rpc, getToken, setToken, clearToken, ApiError } from './api.js';
import { VAPID_PUBLIC_KEY } from './config.js';

const $app = document.getElementById('app');
const $toast = document.getElementById('toast');

const state = {
  loginText: '',
  openStory: null,
  snap: null, token: '', view: 'home', sort: 'pct', profileId: null,
  day: null, draft: null, week: null, bf: null,
  admin: null, modal: null, error: '', busy: false,
  push: { on: false, busy: false },
};

// ------------------------------------------------------------ hulpjes
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initial = (name) => esc((name || '?').trim().charAt(0).toUpperCase());
const me = () => state.snap.me;
const isAdmin = () => me().role === 'admin';
const today = () => state.snap.today;
const S = () => state.snap.settings;
const goalsOf = (id) => state.snap.goals.filter((g) => g.member_id === id);
const memberById = (id) => state.snap.members.find((m) => m.id === id);

let toastTimer;
function toast(msg, err = false) {
  $toast.textContent = msg;
  $toast.className = 'show' + (err ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $toast.className = ''; }, err ? 5000 : 2200);
}

function setPath(path, value) {
  const keys = path.split('.');
  let o = state;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
  o[keys[keys.length - 1]] = value;
}

function siteLink(token) {
  return location.origin + location.pathname + '#t=' + token;
}

// ------------------------------------------------------------ meldingen
const PUSH_OK = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const IS_IOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const IS_APP = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

function keyBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function pushRegistration() {
  const existing = await navigator.serviceWorker.getRegistration();
  return existing || navigator.serviceWorker.register('sw.js');
}

// Kijk of dit apparaat al meldingen heeft, en geef dat door aan de server (voor als het daar kwijt is).
async function pushCheck() {
  if (!PUSH_OK) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    state.push.on = !!sub && Notification.permission === 'granted';
    if (state.push.on) {
      const j = sub.toJSON();
      rpc('xm_push_subscribe', { p_token: state.token, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }).catch(() => {});
    }
    if (state.view === 'profile') render();
  } catch { /* geen meldingen */ }
}

// ------------------------------------------------------------ laden
async function load() {
  try {
    state.snap = await rpc('xm_snapshot', { p_token: state.token });
    state.error = '';
    pushCheck();
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403 || /niet geldig/.test(e.message))) {
      clearToken();
      state.token = '';
      state.snap = null;
      state.error = 'Deze link werkt niet (meer). Vraag de beheerder om een nieuwe link.';
    } else {
      state.error = e.message;
    }
  }
  render();
}

async function call(fn, args, okMsg) {
  if (state.busy) return null;
  state.busy = true;
  try {
    const r = await rpc(fn, { p_token: state.token, ...args });
    if (okMsg) toast(okMsg);
    return r;
  } catch (e) {
    toast(e.message, true);
    return null;
  } finally {
    state.busy = false;
  }
}

async function refresh() {
  try { state.snap = await rpc('xm_snapshot', { p_token: state.token }); } catch (e) { toast(e.message, true); }
  render();
}

// ------------------------------------------------------------ pagina's
// ------------------------------------------------------------ iconen
const ICON = {
  home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  group: '<path d="M4 20V11M10 20V4M16 20v-7M22 20H2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  story: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
};
const ic = (name, size = 24, sw = 2, fill = 'none') => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;

function ago(iso, dayISO) {
  if (dayISO && dayISO !== today()) return L.fmtShort(dayISO);
  const ms = Date.now() - new Date(iso).getTime();
  if (!(ms >= 0)) return '';
  const m = Math.floor(ms / 60000);
  if (m < 2) return 'zojuist';
  if (m < 60) return m + ' min geleden';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' uur geleden';
  const d = Math.floor(h / 24);
  return d === 1 ? 'gisteren' : d + ' dagen geleden';
}
const msShort = (i) => (i === 3 ? 'einddoel' : 'wk ' + (i + 1) * 10);

// ------------------------------------------------------------ pagina's
function tabbar() {
  const v = state.view;
  const own = (state.profileId || me().id) === me().id;
  const active = v === 'home' ? 'home' : v === 'group' ? 'group' : v === 'stories' ? 'stories'
    : v === 'profile' ? (own ? 'me' : 'group') : '';
  const tab = (key, icon, label, view) => `<button class="tab ${active === key ? 'on' : ''}" data-act="nav" data-v="${view}" ${active === key ? 'aria-current="page"' : ''}>${ic(icon, 24, active === key ? 2.2 : 1.9)}<span>${label}</span></button>`;
  return `<nav class="tabbar" aria-label="Hoofdmenu">
    ${tab('home', 'home', 'Home', 'home')}${tab('group', 'group', 'Groep', 'group')}
    <button class="tab-plus" data-act="nav" data-v="checkin" aria-label="Inchecken">${ic('plus', 30, 2.6)}</button>
    ${tab('stories', 'story', 'Verhalen', 'stories')}${tab('me', 'user', 'Ik', 'profile')}
  </nav>`;
}

function layout(content) {
  const focus = state.view === 'checkin' || state.view === 'backfill' || (state.view === 'admin' && !!(state.admin && state.admin.editing));
  const w = L.weekNumber(S(), today());
  const top = focus ? '' : `<header class="top"><div class="top-in"><div class="wm" aria-label="X-man challenge">X<i>-</i>MAN</div>
    <div class="top-r">${isAdmin() ? `<button class="pill-sm" data-act="nav" data-v="admin">Beheer</button>` : ''}${w > 0 ? `<span class="wk">Week ${w}<em>/ ${L.totalWeeks(S())}</em></span>` : ''}</div></div></header>`;
  return `${top}<main class="page ${focus ? 'focus' : ''}">${content}</main>${focus ? '' : tabbar()}${state.modal ? renderModal() : ''}`;
}

function renderLogin() {
  $app.innerHTML = `<div class="login card">
    <div class="wm" style="margin-bottom:20px">X<i>-</i>MAN</div>
    <h2>Welkom</h2>
    <p>Open je persoonlijke link van de beheerder op deze telefoon. Daarna onthoudt de site je.</p>
    ${state.error ? `<p style="color:var(--bad);font-weight:600">${esc(state.error)}</p>` : ''}
    <div class="field"><label for="lg">Zit je in de app op je beginscherm? Plak hier je link of code</label>
      <input id="lg" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://…#t=… of alleen de code" data-bind="loginText" value="${esc(state.loginText || '')}">
      <button class="btn pri" data-act="login" style="margin-top:6px">Inloggen</button></div>
    <p class="muted small">Link kwijt? Vraag de beheerder om een nieuwe.</p></div>`;
}

// ---- home
function viewHome() {
  const s = S(), t = today();
  const cur = L.currentMilestone(s, t);
  const rows = L.buildBoard(state.snap, t);
  const mine = rows.find((r) => r.member.id === me().id);
  // Wie het laatst heeft ingecheckt staat vooraan; daarna wie nog moet inchecken (jij eerst).
  const order = rows.slice().sort((a, b) => {
    if (!!a.today !== !!b.today) return a.today ? -1 : 1;
    if (a.today) return a.today.updated_at < b.today.updated_at ? 1 : a.today.updated_at > b.today.updated_at ? -1 : 0;
    const am = a.member.id === me().id, bm = b.member.id === me().id;
    if (am !== bm) return am ? -1 : 1;
    return a.member.name.localeCompare(b.member.name, 'nl');
  });
  const trained = rows.filter((r) => r.today && r.today.status === 'done').length;

  const stories = order.map((r) => {
    const mineRow = r.member.id === me().id;
    const st = r.today ? r.today.status : '';
    const badge = st === 'done' ? `<span class="badge">${ic('check', 12, 3.4)}</span>` : st === 'rest' ? `<span class="badge rest">${ic('moon', 12, 2.6)}</span>` : '';
    const act = mineRow && !r.today ? 'data-act="nav" data-v="checkin"' : `data-act="profile" data-id="${r.member.id}"`;
    return `<button class="st ${st}" ${act}><span class="av"><span class="avatar">${initial(r.member.name)}</span>${badge}</span><span>${mineRow ? 'Jij' : esc(r.member.name)}</span></button>`;
  }).join('');

  const hero = mine ? `<section class="card hero" aria-label="Jouw stand">
    <div class="ring" style="--p:${mine.pct || 0}"><div><b>${mine.pct === null ? '–' : mine.pct + '%'}</b><span>naar ${msShort(cur)}</span></div></div>
    <div class="hstats">
      <div><div class="num">${mine.reg === null ? '–' : mine.reg}</div><small>Regelmaat</small></div>
      <div class="flame">${ic('flame', 26, 2, 'currentColor')}<div><span class="num">${mine.streak}</span> <small style="display:inline">${mine.streak === 1 ? 'dag' : 'dagen'} op rij</small></div></div>
    </div></section>` : '';

  const my = mine && mine.today;
  const strip = my
    ? `<button class="today" data-act="edit" data-v="${t}"><span class="ic">${ic(my.status === 'done' ? 'check' : 'moon', 20, 3)}</span><span class="grow"><b>${my.status === 'done' ? 'Vandaag getraind' : 'Vandaag rustdag'}</b></span><span class="go">Wijzig</span></button>`
    : `<button class="today todo" data-act="nav" data-v="checkin"><span class="ic no">${ic('plus', 20, 2.6)}</span><span class="grow"><b>Nog niet ingecheckt</b></span><span class="go">Check in</span></button>`;

  const acts = L.recentActivity(state.snap, 8).map((a) => ({ kind: 'act', t: a.updated_at, ...a }));
  const sts = L.recentStories(state.snap, 4).map((a) => ({ kind: 'story', t: a.created_at, ...a }));
  const feed = acts.concat(sts).sort((a, b) => (a.t < b.t ? 1 : -1)).slice(0, 6).map((f) => {
    if (f.kind === 'story') {
      return `<button class="post" data-act="openStoryFromHome" data-k="${esc(storyKey(f))}"><div class="post-h"><span class="avatar">${initial(f.name)}</span><div class="grow"><b>${esc(f.name)}</b><small>${ago(f.t, f.day)}</small></div><span class="chip">Strijdverhaal</span></div>
        <h3>${esc(f.title)}</h3><div class="pre">${esc(String(f.body).split(/\n+/)[0])}</div></button>`;
    }
    return `<div class="post"><div class="post-h"><span class="avatar">${initial(f.name)}</span><div class="grow"><b>${esc(f.name)}</b><small>${ago(f.t, f.day)}</small></div></div><p>${esc(f.text)}</p></div>`;
  }).join('');

  return `
  <div class="stories" aria-label="Wie heeft vandaag getraind">${stories}</div>
  <div class="count"><b>${trained} van ${rows.length}</b> hebben vandaag getraind</div>
  ${hero}${strip}
  <h2 class="sec">Activiteit</h2>
  ${feed || '<p class="empty">Nog niets ingevuld.</p>'}`;
}

// ---- groep
function viewGroup() {
  const t = today();
  const cur = L.currentMilestone(S(), t);
  const reg = state.sort === 'reg';
  const rows = L.sortBoard(L.buildBoard(state.snap, t), state.sort);
  return `
  <h1 class="h1">GROEP</h1>
  <div class="seg2"><button data-act="sort" data-v="pct" class="${reg ? '' : 'on'}" aria-pressed="${!reg}">Voortgang</button><button data-act="sort" data-v="reg" class="${reg ? 'on' : ''}" aria-pressed="${reg}">Regelmaat</button></div>
  <div class="grow-list">${rows.map((r, i) => {
    const v = reg ? r.reg : r.pct;
    return `<button class="brow ${r.member.id === me().id ? 'me' : ''}" data-act="profile" data-id="${r.member.id}">
      <span class="rank">${i + 1}</span><span class="avatar sm">${initial(r.member.name)}</span>
      <span class="bname"><b>${r.member.id === me().id ? 'Jij' : esc(r.member.name)}</b><span class="bar-track" style="display:block"><span class="bar-fill" style="display:block;width:${v || 0}%"></span></span></span>
      <span class="bval">${v === null ? '–' : v + (reg ? '' : '%')}</span></button>`;
  }).join('') || '<p class="empty">Nog geen deelnemers.</p>'}</div>
  <p class="small muted" style="margin:6px 0 0">Voortgang naar ${msShort(cur)}. Regelmaat is je trainingen ten opzichte van je plan.</p>`;
}

// ---- check-in
function draftFor(day, memberId) {
  const e = state.snap.entries.find((x) => x.member_id === memberId && x.day === day);
  const values = {};
  for (const g of goalsOf(memberId)) {
    if (g.kind === 'frequentie') continue;
    const k = state.snap.measurements.find((x) => x.goal_id === g.id && x.day === day);
    values[g.id] = k ? L.formatValue(g.kind, k.value) : '';
  }
  const st = L.findStory(state.snap, memberId, day);
  return { status: e ? e.status : null, feel: e ? e.feel : null, values, story: { title: st ? st.title : '', body: st ? st.body : '', open: !!st } };
}

function fillableDays() {
  const s = S();
  const last = L.lastFillableDay(s, today());
  const out = [];
  for (let i = 0; i < 7; i++) {
    const d = L.addDays(last, -i);
    if (d >= s.start_date) out.push(d);
  }
  return out.reverse();
}

function viewCheckin() {
  const id = me().id;
  if (!state.day) state.day = L.lastFillableDay(S(), today());
  if (!state.draft) state.draft = draftFor(state.day, id);
  const d = state.draft;
  const days = fillableDays();
  const has = (day) => state.snap.entries.some((e) => e.member_id === id && e.day === day);
  const goals = goalsOf(id).filter((g) => g.kind !== 'frequentie');
  return `
  <div class="fhead"><h1>CHECK-IN</h1><button class="x" data-act="nav" data-v="home" aria-label="Sluiten">${ic('close', 24, 2.2)}</button></div>
  <div class="days" style="grid-template-columns:repeat(${days.length},1fr)">${days.map((x) => `<button class="dayb ${x === state.day ? 'on' : ''} ${has(x) ? 'has' : ''}" data-act="day" data-v="${x}"><span>${L.weekdayShort(x)}</span><b>${L.dayNumber(x)}</b></button>`).join('')}</div>
  <div class="dayline">${L.fmtLong(state.day)}${state.day === today() ? ' · vandaag' : ''}</div>
  <div class="tiles">
    <button class="tile ${d.status === 'done' ? 'on' : ''}" data-act="status" data-v="done" aria-pressed="${d.status === 'done'}">${ic('bolt', 32, 2.2)}Getraind</button>
    <button class="tile ${d.status === 'rest' ? 'on' : ''}" data-act="status" data-v="rest" aria-pressed="${d.status === 'rest'}">${ic('moon', 32, 2.2)}Rustdag</button>
  </div>
  ${goals.map((g) => `<label class="bigin"><span>${esc(g.name)}${(g.kind === 'gewicht' || g.kind === 'aantal') && g.unit ? ' (' + esc(g.unit) + ')' : ''}</span>
    <input type="text" inputmode="${g.kind === 'tijd' ? 'text' : 'decimal'}" autocomplete="off" placeholder="${L.KINDS[g.kind].placeholder}" value="${esc(d.values[g.id] ?? '')}" data-bind="draft.values.${g.id}"></label>`).join('')}
  <div><div class="feel-h"><span>Hoe voelde het?</span><span>1 zwaar · 5 top</span></div>
    <div class="feel">${[1, 2, 3, 4, 5].map((n) => `<button data-act="feel" data-v="${n}" class="${d.feel === n ? 'on' : ''}" aria-pressed="${d.feel === n}">${n}</button>`).join('')}</div></div>
  <div>${storyBox(d.story)}</div>
  <div>${has(state.day) ? `<button class="linkbtn" data-act="clearDay">Deze dag leegmaken</button><br>` : ''}<button class="linkbtn" data-act="nav" data-v="backfill">Een eerdere week invullen</button></div>
  <div class="savebar"><button class="btn pri big" data-act="saveDay">OPSLAAN</button></div>`;
}

function storyBox(st) {
  const chev = `<span style="display:flex;transition:transform .2s;transform:rotate(${st.open ? 180 : 0}deg)">${ic('chev', 20, 2.2)}</span>`;
  return `<button class="story-toggle" data-act="toggleStory" aria-expanded="${st.open}">${ic('pen', 22, 2)}<span class="grow">Schrijf een strijdverhaal<small>Niet verplicht. Iedereen kan het lezen.</small></span>${chev}</button>
  ${st.open ? `<div class="story-form">
    <label for="stitle">Titel</label><input id="stitle" type="text" maxlength="${L.STORY_MAX_TITLE}" placeholder="Mijn eerste 5 km onder de 27" data-bind="draft.story.title" value="${esc(st.title)}">
    <label for="sbody">Jouw verhaal</label><textarea id="sbody" rows="6" maxlength="${L.STORY_MAX_BODY}" placeholder="Hoe ging het?" data-bind="draft.story.body">${esc(st.body)}</textarea>
    <div class="row small muted"><span>Zichtbaar voor iedereen</span><span id="scount">${st.body.length} / ${L.STORY_MAX_BODY}</span></div>
    <span class="small muted">Titel en tekst allebei leeg laten en opslaan verwijdert je strijdverhaal van deze dag.</span>
  </div>` : ''}`;
}

// ---- strijdverhalen lezen
function viewStories() {
  const list = L.recentStories(state.snap);
  if (state.openStory === null && list.length) state.openStory = storyKey(list[0]);
  return `
  <h1 class="h1">STRIJDVERHALEN</h1>
  ${list.length === 0 ? '<section class="card"><p class="empty">Nog geen strijdverhalen. Schrijf de eerste bij je check-in.</p></section>' : ''}
  ${list.map((st) => {
    const key = storyKey(st), open = state.openStory === key, own = st.member_id === me().id;
    const paras = String(st.body).split(/\n+/).map((x) => x.trim()).filter(Boolean);
    return `<article class="card story">
      <div class="post-h"><span class="avatar">${initial(st.name)}</span><div class="grow"><b>${esc(st.name)}</b><small class="muted" style="display:block;font-size:12px">${L.fmtShort(st.day)} · week ${L.weekNumber(S(), st.day)}</small></div></div>
      <h3>${esc(st.title)}</h3>
      ${open ? `<div class="story-body">${paras.map((x) => `<p>${esc(x)}</p>`).join('')}</div>` : `<p class="story-preview">${esc(paras[0] || '')}</p>`}
      <div class="row" style="justify-content:flex-start;gap:4px;margin-top:6px">
        <button class="linkbtn" aria-expanded="${open}" data-act="openStory" data-k="${esc(key)}">${open ? 'Inklappen' : 'Lees verder'}</button>
        ${own ? `<button class="linkbtn" style="margin-left:16px;color:var(--mut)" data-act="edit" data-v="${st.day}">Wijzig</button>` : ''}
      </div></article>`;
  }).join('')}`;
}

function storyKey(st) { return st.member_id + '|' + st.day; }

// ---- eerdere weken
function weekDays(w) {
  const s = S();
  const last = L.lastFillableDay(s, today());
  const start = L.addDays(s.start_date, (w - 1) * 7);
  const out = [];
  for (let i = 0; i < 7; i++) {
    const d = L.addDays(start, i);
    if (d >= s.start_date && d <= last) out.push(d);
  }
  return out;
}

function initBackfill(w) {
  state.week = w;
  state.bf = {};
  for (const d of weekDays(w)) state.bf[d] = draftFor(d, me().id);
}

function viewBackfill() {
  const id = me().id;
  const curWeek = L.weekNumber(S(), L.lastFillableDay(S(), today()));
  if (!state.bf) initBackfill(Math.min(state.week || curWeek, curWeek));
  const goals = goalsOf(id).filter((g) => g.kind !== 'frequentie');
  const tabs = Array.from({ length: curWeek }, (_, i) => i + 1);
  return `
  <div class="fhead"><h1>EERDERE WEKEN</h1><button class="x" data-act="nav" data-v="checkin" aria-label="Terug naar check-in">${ic('close', 24, 2.2)}</button></div>
  <div class="tabs">${tabs.map((w) => `<button class="pill ${w === state.week ? 'on' : ''}" data-act="week" data-v="${w}">Week ${w}</button>`).join('')}</div>
  <section class="card" style="padding:6px 16px">${Object.keys(state.bf).map((d) => {
    const x = state.bf[d];
    return `<div class="wrow"><div class="dl">${L.fmtShort(d)}</div>
      <div class="seg"><button data-act="bfstatus" data-d="${d}" data-v="done" class="${x.status === 'done' ? 'on' : ''}">Getraind</button><button data-act="bfstatus" data-d="${d}" data-v="rest" class="${x.status === 'rest' ? 'on' : ''}">Rust</button><button data-act="bfstatus" data-d="${d}" data-v="" class="${!x.status ? 'on' : ''}">Leeg</button></div>
      ${goals.length ? `<div class="vals">${goals.map((g) => `<label>${esc(g.name)}<input type="text" placeholder="${L.KINDS[g.kind].placeholder}" value="${esc(x.values[g.id] ?? '')}" data-bind="bf.${d}.values.${g.id}"></label>`).join('')}</div>` : ''}
    </div>`;
  }).join('')}</section>
  <button class="linkbtn" data-act="bfrest">Lege dagen op rustdag zetten</button>
  <div class="savebar"><button class="btn pri big" data-act="bfsave">WEEK OPSLAAN</button></div>`;
}

// ---- profiel
function notifRow() {
  const row = (on, title, sub, btn) => `<div class="notif ${on ? 'on' : ''}"><span class="ic">${ic('bell', 20, 2)}</span><div class="grow"><b>${title}</b><small>${sub}</small></div>${btn}</div>`;
  if (!PUSH_OK) {
    if (IS_IOS && !IS_APP) return row(false, 'Meldingen', 'Zet de site eerst op je beginscherm', '');
    return row(false, 'Meldingen', 'Dit apparaat ondersteunt ze niet', '');
  }
  if (Notification.permission === 'denied') return row(false, 'Meldingen', 'Geblokkeerd in de instellingen van je telefoon', '');
  return state.push.on
    ? row(true, 'Meldingen aan', 'Bij een check-in en als iemand stil is', `<button class="pill" data-act="pushOff">Uit</button>`)
    : row(false, 'Meldingen', 'Weet wanneer anderen trainen', `<button class="pill on" data-act="pushOn">Zet aan</button>`);
}

function viewProfile() {
  const id = state.profileId || me().id;
  const m = memberById(id) || me();
  const own = m.id === me().id;
  const s = S(), t = today();
  const cur = L.currentMilestone(s, t);
  const prog = L.memberProgress(m, state.snap, t, cur);
  const reg = L.regularity(m, state.snap, t);
  const weeks = L.weeklyCounts(state.snap.entries, m.id, s, t);
  const plan = L.plannedPerWeek(m, state.snap, cur);
  const goals = goalsOf(m.id);
  const ms = L.milestoneDates(s);
  const log = state.snap.entries.filter((e) => e.member_id === m.id).sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 14);
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const w = L.weekNumber(s, t);

  return `
  ${own ? '' : `<button class="linkbtn" data-act="nav" data-v="group" style="display:flex;align-items:center;gap:4px">${ic('back', 20, 2.2)}Groep</button>`}
  <div class="li" style="gap:16px;margin-top:4px"><span class="avatar lg">${initial(m.name)}</span><div><h1 class="h1" style="margin:0;line-height:1">${esc(m.name.toUpperCase())}</h1><div class="small muted" style="margin-top:4px">${w > 0 ? `Week ${w} van ${L.totalWeeks(s)}` : 'Nog niet begonnen'}</div></div></div>
  <div class="tiles3" style="margin-top:6px">
    <div class="tile-s"><div class="num">${prog.pct === null ? '–' : prog.pct + '%'}</div><small>Voortgang</small></div>
    <div class="tile-s"><div class="num">${reg.score === null ? '–' : reg.score}</div><small>Regelmaat</small></div>
    <div class="tile-s"><div class="num">${L.streak(state.snap.entries, m.id, t)}<span style="color:var(--acc);display:flex">${ic('flame', 22, 2, 'currentColor')}</span></div><small>Dagen op rij</small></div>
  </div>
  ${own ? notifRow() : ''}
  <h2 class="sec">Doelen</h2>
  ${goals.length === 0 ? '<section class="card"><p class="empty">De beheerder heeft nog geen doelen ingesteld.</p></section>' : goals.map((g) => {
    const pg = prog.perGoal.find((x) => x.goal.id === g.id);
    const now = L.goalCurrent(g, state.snap, t);
    const pct = pg && Number.isFinite(pg.pct) ? pg.pct : 0;
    return `<section class="goal"><div class="goal-top"><b>${esc(g.name)}</b><span class="num">${pct}%</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      <div class="goal-sub"><span>${L.MILESTONE_LABELS[cur]}</span><span>Nu <b>${now === null ? '–' : L.fmt(g, now)}</b> · doel <b>${pg ? L.fmt(g, pg.target) : '–'}</b></span></div>
      <details><summary>Alle tussenstappen</summary><div class="tablewrap"><table><tr><th>Start</th>${L.MILESTONE_LABELS.map((l, i) => `<th class="${i === cur ? 'cur' : ''}">${l}<br><span style="text-transform:none;letter-spacing:0">${L.fmtShort(ms[i]).replace(/^\w+ /, '')}</span></th>`).join('')}</tr>
      <tr><td>${L.fmt(g, g.start)}</td>${[0, 1, 2, 3].map((i) => `<td class="${i === cur ? 'cur' : ''}">${L.fmt(g, g.targets[i])}</td>`).join('')}</tr></table></div></details></section>`;
  }).join('')}
  <h2 class="sec">Trainingen per week</h2>
  <section class="card"><div class="grid" style="margin-top:0">${weeks.map((n, i) => {
    const p = L.plannedPerWeek(m, state.snap, L.milestoneOfWeek(i + 1));
    const cls = n === null ? 'future' : n === 0 ? '' : n < p ? 'l1' : n === p ? 'l2' : 'l3';
    return `<div class="cell ${cls}" title="Week ${i + 1}">${n === null ? '' : n}</div>`;
  }).join('')}</div><p class="small muted" style="margin:10px 0 0">Elk vakje is een week. Plan nu: ${plan}× per week.</p></section>
  <h2 class="sec">Logboek</h2>
  <section class="card"><div class="list" style="margin-top:0">${log.map((e) => {
    const ks = state.snap.measurements.filter((k) => k.member_id === m.id && k.day === e.day).map((k) => { const g = goalById.get(k.goal_id); return g ? `${esc(g.name)} ${L.fmt(g, k.value)}` : ''; }).filter(Boolean);
    return `<div class="li"><div class="grow"><b>${L.fmtShort(e.day)}</b> · ${e.status === 'done' ? 'Getraind' : 'Rustdag'}${e.feel ? ` · gevoel ${e.feel}` : ''}${ks.length ? `<br><span class="small muted">${ks.join(' · ')}</span>` : ''}</div>
    ${own ? `<button class="linkbtn" data-act="edit" data-v="${e.day}">Wijzig</button>` : ''}</div>`;
  }).join('') || '<p class="empty">Nog niets ingevuld.</p>'}</div></section>`;
}

// ---- beheer
function viewAdmin() {
  if (state.admin && state.admin.editing) return viewGoalEditor();
  const s = S();
  const ms = state.snap.members;
  const adminCount = ms.filter((m) => m.role === 'admin').length;
  return `
  <h1 class="h1">BEHEER</h1>
  <section class="card"><div class="field" style="margin-top:0"><label for="nn">Deelnemer toevoegen</label>
    <div class="li"><input id="nn" type="text" placeholder="Voornaam" data-bind="admin.newName" value="${esc(state.admin.newName)}" maxlength="40"><button class="btn pri" data-act="addMember">Toevoegen</button></div></div></section>
  <h2 class="sec">Deelnemers <span class="muted">${ms.length}</span></h2>
  ${ms.map((m) => `<section class="member">
    <div class="li"><span class="avatar">${initial(m.name)}</span><div class="grow"><b>${esc(m.name)}</b> ${m.role === 'admin' ? '<span class="chip done">beheerder</span>' : ''}<small class="muted" style="display:block;font-size:12px">${goalsOf(m.id).length} doel(en)</small></div></div>
    <div class="mact"><button class="btn sm pri" data-act="goals" data-id="${m.id}">Doelen</button><button class="btn sm" data-act="resetLink" data-id="${m.id}">Nieuwe link</button><button class="btn sm" data-act="rename" data-id="${m.id}">Naam</button></div>
    <div class="mact" style="gap:18px;margin-top:2px">
      ${m.role === 'admin' ? (adminCount > 1 ? `<button class="linkbtn" data-act="role" data-id="${m.id}" data-v="member">Geen beheerder meer</button>` : '') : `<button class="linkbtn" data-act="role" data-id="${m.id}" data-v="admin">Maak beheerder</button>`}
      ${m.id !== me().id ? `<button class="linkbtn danger" data-act="delete" data-id="${m.id}">Verwijder</button>` : ''}
    </div></section>`).join('')}
  <p class="small muted" style="margin:4px 0 0">Een link zie je maar één keer, direct na het aanmaken. Kwijt? Maak een nieuwe; de oude werkt dan niet meer.</p>
  <h2 class="sec">Challenge</h2>
  <section class="card">
    <div class="g2">
      <div class="field" style="margin-top:0"><label for="d1">Eerste dag</label><input id="d1" type="text" inputmode="numeric" placeholder="dd-mm-jjjj" data-bind="admin.start" value="${esc(state.admin.start)}"></div>
      <div class="field" style="margin-top:0"><label for="d2">Laatste dag</label><input id="d2" type="text" inputmode="numeric" placeholder="dd-mm-jjjj" data-bind="admin.end" value="${esc(state.admin.end)}"></div>
    </div>
    <div class="field"><label for="sn">Naam van de site</label><input id="sn" type="text" data-bind="admin.siteName" value="${esc(state.admin.siteName)}"></div>
    <p class="small muted" style="margin:10px 0 12px">Nu: ${L.totalDays(s)} dagen, ${L.totalWeeks(s)} weken.</p>
    <button class="btn pri" data-act="saveSettings">Opslaan</button>
  </section>`;
}

function blankGoal() {
  return { id: '', name: '', kind: 'tijd', better: 'lager', unit: '', start: '', targets: ['', '', '', ''] };
}

function openGoalEditor(memberId) {
  const goals = goalsOf(memberId).map((g) => ({
    id: g.id, name: g.name, kind: g.kind, better: g.better, unit: g.unit || '',
    start: L.formatValue(g.kind, g.start), targets: g.targets.map((x) => L.formatValue(g.kind, x)),
  }));
  state.admin.editing = { memberId, goals };
  render();
}

function viewGoalEditor() {
  const ed = state.admin.editing;
  const m = memberById(ed.memberId);
  const ms = L.milestoneDates(S());
  return `
  <div class="fhead"><h1>DOELEN</h1><button class="x" data-act="closeGoals" aria-label="Terug">${ic('close', 24, 2.2)}</button></div>
  <div class="li"><span class="avatar">${initial(m.name)}</span><b style="font-size:18px">${esc(m.name)}</b></div>
  ${ed.goals.map((g, i) => `<section class="card gcard">
    <div class="field" style="margin-top:0"><label>Naam van het doel</label><input type="text" data-bind="admin.editing.goals.${i}.name" value="${esc(g.name)}" placeholder="bijv. 5 km hardlopen" maxlength="80"></div>
    <div class="g2"><div class="field"><label>Soort</label><select data-bind="admin.editing.goals.${i}.kind" data-rerender="1">${Object.entries(L.KINDS).map(([k, v]) => `<option value="${k}" ${g.kind === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
      ${L.KINDS[g.kind].hasUnit ? `<div class="field"><label>Eenheid</label><input type="text" list="units" maxlength="12" data-bind="admin.editing.goals.${i}.unit" value="${esc(g.unit)}" placeholder="kg, %, cm, …"></div>` : '<div></div>'}</div>
    <div class="g2"><div class="field"><label>Wat is beter?</label><select data-bind="admin.editing.goals.${i}.better"><option value="lager" ${g.better === 'lager' ? 'selected' : ''}>Lager</option><option value="hoger" ${g.better === 'hoger' ? 'selected' : ''}>Hoger</option></select></div>
      <div class="field"><label>Startwaarde</label><input type="text" data-bind="admin.editing.goals.${i}.start" value="${esc(g.start)}" placeholder="${L.KINDS[g.kind].placeholder}"></div></div>
    <div class="field"><label>Doel per tussenstap</label><div class="g4">${[0, 1, 2, 3].map((j) => `<div><small>${L.MILESTONE_LABELS[j]}<br>${L.fmtShort(ms[j]).replace(/^\w+ /, '')}</small><input type="text" data-bind="admin.editing.goals.${i}.targets.${j}" value="${esc(g.targets[j])}" placeholder="${L.KINDS[g.kind].placeholder}"></div>`).join('')}</div>
      <small>${L.KINDS[g.kind].hint}</small></div>
    <button class="linkbtn danger" style="margin-top:6px" data-act="rmGoal" data-i="${i}">Doel verwijderen</button>
  </section>`).join('')}
  <datalist id="units">${['kg', '%', 'cm', 'km', 'm', 'minuten', 'herhalingen', 'kcal', 'stappen', 'liter'].map((u) => `<option value="${u}">`).join('')}</datalist>
  <button class="btn" data-act="addGoal">+ Doel toevoegen</button>
  <div class="savebar"><button class="btn pri big" data-act="saveGoals">DOELEN OPSLAAN</button></div>`;
}

function renderModal() {
  const m = state.modal;
  if (m.type === 'link') {
    return `<div class="modal-bg"><div class="modal"><h3>Link voor ${esc(m.name)}</h3>
      <p>Stuur deze link naar ${esc(m.name)} (bijvoorbeeld via WhatsApp). Je ziet hem maar één keer. Wie de link heeft, kan als deze persoon inloggen.</p>
      <div class="linkbox">${esc(siteLink(m.token))}</div>
      <div class="row"><button class="btn lime" data-act="copyLink">Kopieer link</button><button class="btn" data-act="closeModal">Klaar</button></div></div></div>`;
  }
  if (m.type === 'confirmDelete') {
    return `<div class="modal-bg"><div class="modal"><h3>${esc(m.name)} verwijderen?</h3>
      <p>Alle trainingen, metingen en doelen van ${esc(m.name)} worden definitief verwijderd. Dit kan niet ongedaan worden gemaakt.</p>
      <div class="row"><button class="btn danger" data-act="doDelete">Ja, verwijder</button><button class="btn" data-act="closeModal">Annuleren</button></div></div></div>`;
  }
  return '';
}

// ------------------------------------------------------------ renderen
function render() {
  if (!state.snap) { renderLogin(); return; }
  if (!state.admin) {
    state.admin = { start: L.isoToDMY(S().start_date), end: L.isoToDMY(S().end_date), siteName: S().site_name, newName: '', editing: null };
  }
  const views = { home: viewHome, group: viewGroup, stories: viewStories, checkin: viewCheckin, backfill: viewBackfill, profile: viewProfile, admin: viewAdmin };
  const v = state.view === 'admin' && !isAdmin() ? 'home' : state.view;
  const scroll = window.scrollY;
  $app.innerHTML = layout(views[v]());
  window.scrollTo(0, scroll);
  for (const sel of ['.days .on', '.tabs .on']) {
    const el = $app.querySelector(sel);
    const box = el && el.parentElement;
    if (box) box.scrollLeft += el.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - el.clientWidth) / 2;
  }
}

function go(view) {
  state.view = view;
  state.modal = null;
  if (view === 'checkin') { state.day = null; state.draft = null; }
  if (view === 'stories' && state.view !== 'stories') { /* behoud gekozen verhaal */ }
  if (view === 'backfill') { state.bf = null; }
  if (view === 'profile') state.profileId = state.profileId || me().id;
  if (view === 'admin') { state.admin = null; }
  render();
  window.scrollTo(0, 0);
}

// ------------------------------------------------------------ acties
const actions = {
  async pushOn() {
    if (state.push.busy) return;
    state.push.busy = true;
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast('Meldingen staan uit. Zet ze aan in de instellingen van je telefoon.', true); return; }
      const reg = await pushRegistration();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
      const j = sub.toJSON();
      const ok = await call('xm_push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }, 'Meldingen staan aan');
      state.push.on = !!ok;
    } catch (e) {
      toast('Meldingen aanzetten lukt niet: ' + (e && e.message ? e.message : 'onbekende fout'), true);
    } finally {
      state.push.busy = false;
      render();
    }
  },
  async pushOff() {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && await reg.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await call('xm_push_unsubscribe', { p_endpoint: endpoint });
      }
      state.push.on = false;
      toast('Meldingen staan uit');
    } catch (e) { toast(e.message, true); }
    render();
  },
  toggleStory() { state.draft.story.open = !state.draft.story.open; render(); },
  openStory(el) { state.openStory = state.openStory === el.dataset.k ? '' : el.dataset.k; render(); },
  openStoryFromHome(el) { state.openStory = el.dataset.k; go('stories'); },
  login() {
    const m = /(?:[#&]t=)?([0-9a-fA-F]{20,})\s*$/.exec((state.loginText || '').trim());
    if (!m) { state.error = 'Dat lijkt geen geldige link of code. Kopieer de hele link nog eens.'; return renderLogin(); }
    setToken(m[1]);
    state.token = m[1];
    state.error = '';
    state.loginText = '';
    load();
  },
  nav(el) { if (el.dataset.v === 'profile') state.profileId = me().id; go(el.dataset.v); },
  sort(el) { state.sort = el.dataset.v; render(); },
  profile(el) { state.profileId = el.dataset.id; state.view = 'profile'; render(); window.scrollTo(0, 0); },
  day(el) { state.day = el.dataset.v; state.draft = draftFor(state.day, me().id); render(); },
  status(el) { state.draft.status = state.draft.status === el.dataset.v ? null : el.dataset.v; render(); },
  feel(el) { const n = +el.dataset.v; state.draft.feel = state.draft.feel === n ? null : n; render(); },
  edit(el) { state.day = el.dataset.v; state.draft = draftFor(state.day, me().id); state.view = 'checkin'; render(); window.scrollTo(0, 0); },

  async saveDay() {
    const r = collectValues(goalsOf(me().id), state.draft.values);
    if (r.error) return toast(r.error, true);
    if (!state.draft.status && Object.values(r.values).some((v) => v !== null)) return toast('Kies eerst getraind of rustdag', true);
    const stDraft = state.draft.story;
    const had = !!L.findStory(state.snap, me().id, state.day);
    const wants = stDraft.title.trim() || stDraft.body.trim();
    if (wants && (!stDraft.title.trim() || !stDraft.body.trim())) return toast('Een strijdverhaal heeft een titel én een tekst nodig', true);
    const ok = await call('xm_save_day', { p_day: state.day, p_status: state.draft.status, p_feel: state.draft.feel, p_values: r.values }, wants || had ? null : 'Opgeslagen');
    if (ok && (wants || had)) {
      const ok2 = await call('xm_save_story', { p_day: state.day, p_title: stDraft.title, p_body: stDraft.body }, 'Opgeslagen');
      if (!ok2) { await refresh(); return; }
    }
    if (ok) { await refresh(); go('home'); }
  },
  async clearDay() {
    const clear = {};
    for (const g of goalsOf(me().id)) if (g.kind !== 'frequentie') clear[g.id] = null;
    const ok = await call('xm_save_day', { p_day: state.day, p_status: null, p_feel: null, p_values: clear }, 'Dag leeggemaakt');
    if (ok) { await refresh(); state.draft = draftFor(state.day, me().id); render(); }
  },

  week(el) { initBackfill(+el.dataset.v); render(); },
  bfstatus(el) { state.bf[el.dataset.d].status = el.dataset.v || null; render(); },
  bfrest() { for (const d of Object.keys(state.bf)) if (!state.bf[d].status) state.bf[d].status = 'rest'; render(); },
  async bfsave() {
    const goals = goalsOf(me().id);
    let saved = 0;
    for (const d of Object.keys(state.bf)) {
      const x = state.bf[d], orig = draftFor(d, me().id);
      if (JSON.stringify({ s: x.status, v: x.values }) === JSON.stringify({ s: orig.status, v: orig.values })) continue;
      const r = collectValues(goals, x.values);
      if (r.error) return toast(`${L.fmtShort(d)}: ${r.error}`, true);
      if (!x.status && Object.values(r.values).some((v) => v !== null)) return toast(`${L.fmtShort(d)}: kies getraind of rust`, true);
      const ok = await call('xm_save_day', { p_day: d, p_status: x.status, p_feel: orig.feel, p_values: r.values });
      if (!ok) return;
      saved++;
    }
    toast(saved ? `${saved} dag(en) opgeslagen` : 'Niets gewijzigd');
    const w = state.week;
    await refresh();
    initBackfill(w); render();
  },

  async saveSettings() {
    const a = state.admin;
    const start = L.dmyToISO(a.start), end = L.dmyToISO(a.end);
    if (!start || !end) return toast('Gebruik de vorm dd-mm-jjjj', true);
    if (await call('xm_admin_set_settings', { p_start: start, p_end: end, p_site_name: a.siteName }, 'Opgeslagen')) { state.admin = null; await refresh(); }
  },
  async addMember() {
    const name = state.admin.newName.trim();
    if (!name) return toast('Vul een naam in', true);
    const r = await call('xm_admin_add_member', { p_name: name });
    if (r) { state.admin.newName = ''; state.modal = { type: 'link', name: r.name, token: r.token }; await refresh(); }
  },
  async resetLink(el) {
    const m = memberById(el.dataset.id);
    if (!confirm(`Nieuwe link voor ${m.name} maken? De oude link werkt dan niet meer.`)) return;
    const r = await call('xm_admin_reset_token', { p_member_id: m.id });
    if (r) { state.modal = { type: 'link', name: m.name, token: r.token }; render(); }
  },
  async rename(el) {
    const m = memberById(el.dataset.id);
    const name = prompt('Nieuwe naam', m.name);
    if (!name || !name.trim()) return;
    if (await call('xm_admin_rename_member', { p_member_id: m.id, p_name: name }, 'Naam aangepast')) await refresh();
  },
  async role(el) {
    if (await call('xm_admin_set_role', { p_member_id: el.dataset.id, p_role: el.dataset.v }, 'Rol aangepast')) await refresh();
  },
  delete(el) { state.modal = { type: 'confirmDelete', id: el.dataset.id, name: memberById(el.dataset.id).name }; render(); },
  async doDelete() {
    const id = state.modal.id; state.modal = null;
    if (await call('xm_admin_delete_member', { p_member_id: id }, 'Verwijderd')) await refresh(); else render();
  },
  closeModal() { state.modal = null; render(); },
  async copyLink() {
    try { await navigator.clipboard.writeText(siteLink(state.modal.token)); toast('Link gekopieerd'); } catch { toast('Kopiëren lukt niet. Selecteer de tekst zelf.', true); }
  },
  goals(el) { openGoalEditor(el.dataset.id); },
  closeGoals() { state.admin.editing = null; render(); },
  addGoal() { state.admin.editing.goals.push(blankGoal()); render(); },
  rmGoal(el) { if (confirm('Dit doel verwijderen? Ingevulde metingen van dit doel gaan ook weg.')) { state.admin.editing.goals.splice(+el.dataset.i, 1); render(); } },
  async saveGoals() {
    const ed = state.admin.editing, out = [];
    for (const g of ed.goals) {
      const label = g.name.trim() || 'Naamloos doel';
      if (!g.name.trim()) return toast('Elk doel heeft een naam nodig', true);
      const start = L.parseValue(g.kind, g.start);
      const targets = g.targets.map((t) => L.parseValue(g.kind, t));
      if (start === null || Number.isNaN(start)) return toast(`${label}: startwaarde klopt niet`, true);
      if (targets.some((t) => t === null || Number.isNaN(t))) return toast(`${label}: vul alle vier de doelen in`, true);
      out.push({ id: g.id || null, name: g.name.trim(), kind: g.kind, better: g.better, unit: L.KINDS[g.kind].hasUnit ? g.unit.trim() : '', start, targets });
    }
    if (await call('xm_admin_save_goals', { p_member_id: ed.memberId, p_goals: out }, 'Doelen opgeslagen')) {
      state.admin.editing = null; await refresh();
    }
  },
};

function collectValues(goals, texts) {
  const values = {};
  for (const g of goals) {
    if (g.kind === 'frequentie') continue;
    const v = L.parseValue(g.kind, texts[g.id]);
    if (Number.isNaN(v)) return { error: `"${g.name}": dit getal klopt niet (${L.KINDS[g.kind].hint})` };
    values[g.id] = v;
  }
  return { values };
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  ev.preventDefault();
  const fn = actions[el.dataset.act];
  if (fn) fn(el);
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset && el.dataset.bind && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
    setPath(el.dataset.bind, el.value);
    if (el.id === 'sbody') { const c = document.getElementById('scount'); if (c) c.textContent = el.value.length + ' / ' + L.STORY_MAX_BODY; }
  }
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset && el.dataset.bind && el.tagName === 'SELECT') {
    setPath(el.dataset.bind, el.value);
    const km = /^(admin\.editing\.goals\.\d+)\.kind$/.exec(el.dataset.bind);
    if (km) {
      const g = state.admin.editing.goals[+km[1].split('.').pop()];
      if (g.kind === 'gewicht' && !g.unit) g.unit = 'kg';
      if (g.kind === 'tijd') g.better = 'lager';
    }
    if (el.dataset.rerender) render();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.snap && !state.admin?.editing && (state.view === 'home' || state.view === 'group')) refresh();
});

// ------------------------------------------------------------ start
(function boot() {
  const m = /[#&]t=([0-9a-fA-F]{20,})/.exec(location.hash);
  if (m) {
    setToken(m[1]);
    history.replaceState(null, '', location.pathname + location.search);
  }
  state.token = getToken();
  if (!state.token) { renderLogin(); return; }
  load();
})();
