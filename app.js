// Shows the screens and turns taps into requests. link.js carries them out.
import { skillPrice, skillRole } from './rules.js';
import * as screens from './screens.js';
import { call, connect, giveFile } from './link.js';
import { LOOK_COUNT, install, lookOf } from './avatar.js';

const $ = (id) => document.getElementById(id);
const newPlayer = () => ({ name: '', bat: 0, bowl: 0, keep: 0, field: 0, look: Math.floor(Math.random() * LOOK_COUNT) });
const toDraft = (p) => {
  const d = newPlayer();
  for (const k of ['id', 'name', 'bat', 'bowl', 'keep', 'field', 'roleOverride', 'priceOverride', 'gender']) if (p[k] !== undefined) d[k] = p[k];
  if (p.id) d.look = lookOf(p);
  return d;
};
// Changes made in the list of players leave that page open.
const STAY = ['avatar', 'savePlayer', 'removePlayer', 'clearPlayers', 'deletePast'];
const newWicket = () => ({ how: '', out: '', end: '', runs: 0, kind: 'bat', fielder: '' });

let live = null; // {rev, view} from the laptop
let me = null; // who this is, from /api/me
let busy = false;
const ui = { overlay: null, under: [], landing: sessionStorage.getItem('cricket.page') !== 'in', draft: newPlayer(), said: '', card: null, confirm: null, runsAs: 'bat', join: {}, picks: {}, typing: localStorage.getItem('cricket.typing') === 'on', names: '', forTeam: null, chosen: [] };

const ICONS = {
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
};

// ---------------------------------------------------------------- drawing

function content() {
  const v = live.view;
  if (ui.confirm) return screens.confirmBox(ui);
  if (ui.overlay === 'players' && ui.editing && me.organiser && !v.auction) return screens.playerForm(v, ui);
  const side = ui.overlay && screens.overlay(v, ui, me);
  if (side) return side;
  Object.assign(ui, { overlay: null, under: [] }); // that page has nothing to show any more
  if (ui.card) return screens.understood(ui);
  if (atLanding()) return screens.landing(v, ui, me);
  if (v.screen === 'squads') return ui.editing && me.organiser ? screens.playerForm(v, ui) : screens.squadEditor(v, ui, me);
  if (v.screen === 'setup') return screens.setup(v, ui, me);
  if (v.screen === 'players') return me.organiser ? screens.playerForm(v, ui) : screens.playersWait(v);
  if (v.screen === 'ready') return ui.editing && me.organiser ? screens.playerForm(v, ui) : screens.ready(v, ui, me);
  if (v.screen === 'auction') return screens.auction(v, ui, me);
  if (v.screen === 'teams') return screens.teams(v, ui, me);
  return screens.match(v, ui, me);
}

/** The first page: chosen with Back, when the app is opened, or because nothing has started. */
const atLanding = () => ui.landing || live.view.screen === 'home';
function setLanding(on) {
  if (ui.landing !== on) window.scrollTo(0, 0);
  ui.landing = on;
  // After a reload you are still where you were. Opening the app again starts at the first page.
  if (on) sessionStorage.removeItem('cricket.page'); else sessionStorage.setItem('cricket.page', 'in');
}

function render() {
  if (!live || !me) return;
  const at = document.activeElement;
  const keep = at?.id && $('screen').contains(at) ? { id: at.id, value: at.value, from: at.selectionStart, to: at.selectionEnd } : null;
  // Animations are told how long they have been running, so drawing again never restarts them.
  $('screen').style.setProperty('--beat', `${-((performance.now() / 1000) % 240).toFixed(3)}s`);
  $('screen').style.setProperty('--in', `${-((performance.now() - placeAt) / 1000).toFixed(3)}s`);
  const page = content();
  $('screen').innerHTML = (trail().length ? screens.backBar : '') + page;
  // The Back bar takes the colour of the page under it, for example of the team that won.
  const top = document.querySelector('#screen > .backbar');
  const header = top && document.querySelector('#screen > .head');
  if (header) { const c = getComputedStyle(header); Object.assign(top.style, { background: c.backgroundColor, color: c.color }); }
  if (keep && $(keep.id)) {
    const el = $(keep.id);
    el.focus({ preventScroll: true });
    if (keep.from != null) try { el.setSelectionRange(keep.from, keep.to); } catch { /* number boxes have no selection */ }
  }
  const canType = ui.typing && me.organiser && !ui.overlay && !ui.confirm && !ui.card && !atLanding() && live.view.screen !== 'teams' && live.view.match?.phase !== 'done';
  $('bar').hidden = !canType;
  $('send').innerHTML = ICONS.send;
  $('send').disabled = busy;
  keepHistory();
}
/** The box for typed commands is off until somebody wants it: every action has a button. */
function setTyping(on) { ui.typing = on; localStorage.setItem('cricket.typing', on ? 'on' : 'off'); }

// ---------------------------------------------------------------- going back

/**
 * Every step between the first page and what is on the screen now, as what undoes it. Back takes
 * the last one, so it always goes up one page and never changes a score.
 */
function trail() {
  const v = live.view;
  const steps = [];
  const go = (to) => () => act([{ type: 'go', to }]);
  if (!atLanding()) {
    steps.push(() => setLanding(true));
    if (me.organiser) {
      if (['players', 'ready'].includes(v.screen)) steps.push(go('setup'));
      if (v.screen === 'squads' && (ui.fromTeams || v.matches.length || v.tournament) && v.squads.every((t) => t.squad.length >= 2)) steps.push(go('teams'));
      if (v.screen === 'match') steps.push(() => act([{ type: 'showTeams' }]));
      if (ui.newDraw) steps.push(() => { ui.newDraw = false; });
      if (ui.extra) steps.push(() => { ui.extra = null; });
      if (ui.wicket) steps.push(() => { ui.wicket = null; });
      if (ui.editing && !ui.overlay) steps.push(closePlayer);
    }
  }
  if (ui.card) steps.push(() => (ui.card.answer ? handlers.dropCard() : handlers.fixCard()));
  if (ui.overlay) {
    for (const _ of [...ui.under, ui.overlay]) steps.push(closeOverlay);
    if (ui.editing) steps.push(closePlayer);
    if (ui.restore) steps.push(handlers.notNow);
  }
  if (ui.confirm) steps.push(handlers.no);
  return steps;
}
function openOverlay(name) {
  if (ui.overlay) ui.under.push(ui.overlay);
  Object.assign(ui, { overlay: name, editing: false, restore: null });
  window.scrollTo(0, 0);
}
function closeOverlay() { Object.assign(ui, { overlay: ui.under.pop() ?? null, editing: false }); window.scrollTo(0, 0); }
function closePlayer() { resetDraft(); ui.editing = false; backToList(); }

// The phone's own Back button does the same. For that the browser's history gets one entry for
// each step of the trail; `depth` is where we are in it.
let depth = history.state?.depth ?? 0;
let travelling = false; // history moves a moment after it is asked to
function keepHistory() {
  if (busy || travelling || !live || !me) return;
  const want = trail().length;
  while (depth < want) history.pushState({ depth: ++depth }, '');
  if (depth > want) { travelling = true; history.go(want - depth); }
}
window.addEventListener('popstate', (e) => {
  const now = e.state?.depth ?? 0;
  const back = now < depth && !travelling;
  travelling = false;
  depth = now;
  if (back && live && me) handlers.back();
  render();
});

let toastTimer;
function toast(text, good = false) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').classList.toggle('good', good);
  $('toast').hidden = !text;
  if (text) toastTimer = setTimeout(() => toast(''), good ? 3000 : 8000);
}

/** A new screen starts at the top, and half-made choices from the old one are dropped. */
let lastPlace = '';
let placeAt = 0;
function moved() {
  const v = live.view;
  const m = v.match;
  const place = [v.screen, v.auction?.lot?.id, m?.id, m?.phase, m?.innings.at(-1)?.need, m?.innings.at(-1)?.overs.length, m?.innings.length, v.tournament?.id].join('|');
  if (place === lastPlace) return;
  if (lastPlace.startsWith('home|')) setLanding(false); // it has started, here or on another device
  // Changing teams that were ready is a step from that page, not the first step.
  ui.fromTeams = v.screen === 'squads' && (ui.fromTeams || lastPlace.startsWith('teams|'));
  // A draw made while this screen is open is dealt out one match at a time.
  const drawId = v.tournament?.id ?? null;
  ui.dealt = lastPlace && drawId !== ui.drawId ? drawId : null;
  lastPlace = place;
  placeAt = performance.now();
  Object.assign(ui, { drawId, editing: false, join: {}, picks: {}, play: null, tab: null, newDraw: false, legs: null, playoffs: null, format: null, openList: null, pickAward: false, extra: null, wicket: null, bidFor: null, ownBid: '', bowler: null, batter: null, striker: null, nonStriker: null, tossWinner: null, tossChoice: null, runsAs: 'bat' });
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- keeping in step

async function run(work) {
  if (busy) return false;
  busy = true;
  $('send').disabled = busy;
  try { await work(); return true; } catch (err) { toast(err.message); return false; } finally { busy = false; $('send').disabled = busy; keepHistory(); }
}

/** Send actions. When a rule asks "are you sure?", show the question first. */
const act = (actions, after, rev = live.rev) => run(async () => {
  try {
    show(await call('/api/actions', { rev, actions }));
  } catch (err) {
    if (!err.confirm) throw err;
    ui.confirm = { text: err.message, actions: actions.map((a) => ({ ...a, confirm: true })), after };
    return render();
  }
  toast('');
  if (actions[0].type === 'deletePast') { ui.past = await call('/api/past'); closeOverlay(); }
  Object.assign(ui, { extra: null, wicket: null, bidFor: null, ownBid: '' });
  if (!actions.every((a) => STAY.includes(a.type))) {
    Object.assign(ui, { overlay: null, under: [] });
    setLanding(actions.at(-1).type === 'newGame');
  }
  after?.();
  render();
});

/** Take in a newer state. After a reconnect the laptop's copy always wins. */
function show(next, always = false) {
  if (live && next.app !== live.app) return location.reload();
  if (live && !always && next.rev <= live.rev) return;
  live = next;
  ui.excel = next.excel;
  ui.pastCount = next.past;
  moved();
  render();
}

async function loadMe() {
  const first = !me;
  try { me = await call('/api/me'); } catch (err) { me ??= { organiser: false }; render(); throw err; }
  if (first && !me.organiser) setLanding(false); // whoever watches wants to see the match
  render();
}

// ---------------------------------------------------------------- taps

function setPath(path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((o, k) => o[k], ui)[last] = value;
}

const handlers = {
  back() { trail().at(-1)?.(); },
  reload() { window.location.reload(); },
  enter() { setLanding(false); },
  open(name) {
    openOverlay(name);
    if (name === 'model') { ui.model = structuredClone(me.model); ui.model.key = ''; ui.modelCheck = null; }
    if (name === 'phones') loadMe().catch((e) => toast(e.message));
  },
  pick([path, value]) {
    setPath(path, value);
    if (path === 'wicket.how') Object.assign(ui.wicket, { kind: 'bat', fielder: '' });
  },
  avatarOf(id) { ui.avatarId = id; openOverlay('avatar'); },
  openHistory() { run(async () => { ui.past = await call('/api/past'); Object.assign(ui, { pastTab: null, careerOpen: null }); openOverlay('past'); render(); }); },
  openPast(id) { run(async () => { ui.pastOne = await call(`/api/past-one?id=${encodeURIComponent(id)}`); Object.assign(ui, { tab: null, openList: null }); openOverlay('pastOne'); render(); }); },
  pastMatch(id) { run(async () => { ui.pastMatch = (await call(`/api/past-one?id=${encodeURIComponent(ui.pastOne.id)}&match=${encodeURIComponent(id)}`)).view; openOverlay('pastMatch'); render(); }); },
  careerOpen(name) { ui.careerOpen = ui.careerOpen === name ? null : name; },
  openList(key) { ui.openList = ui.openList === key ? null : key; },
  opener(id) {
    if (ui.striker === id) { ui.striker = ui.nonStriker; ui.nonStriker = null; }
    else if (ui.nonStriker === id) ui.nonStriker = null;
    else if (!ui.striker) ui.striker = id;
    else ui.nonStriker = id;
  },
  extra(kind) { ui.extra = kind; ui.runsAs = 'bat'; },
  wicket() { ui.wicket = ui.wicket ? null : newWicket(); },
  otherBid(id) { ui.bidFor = id; ui.ownBid = ''; setTimeout(() => $('own-bid')?.focus()); },
  rate([skill, n]) { ui.draft[skill] = ui.draft[skill] === n ? n - 1 : n; },
  ownPrice() { ui.editPrice = true; setTimeout(() => $('p-own')?.focus()); },
  autoPrice() { ui.editPrice = false; delete ui.draft.priceOverride; },
  goThrough(fixtureId) { ui.through = fixtureId; openOverlay('through'); },
  look(step) { ui.draft.look = (ui.draft.look + step + LOOK_COUNT) % LOOK_COUNT; },
  typing() { setTyping(!ui.typing); closeOverlay(); toast(ui.typing ? 'The box is at the bottom of the auction, teams and scoring pages.' : 'The box is hidden.', true); },
  /** Ticks or unticks a name under a team's add box. What was typed to find it is done with. */
  tickName([teamId, who]) {
    toast('');
    const same = (x) => (who.id ? x.id === who.id : !x.id && x.name === who.name);
    const now = ui.picks[teamId] ?? [];
    const { typed, names } = screens.offer(live.view, ui, teamId);
    ui.picks[teamId] = now.some(same) ? now.filter((x) => !same(x)) : [...now, who];
    if (typed && !now.some(same)) ui.join[teamId] = names.slice(0, -1).map((n) => `${n}, `).join('');
  },
  choosePlayers(teamId) { Object.assign(ui, { forTeam: teamId, chosen: (ui.picks[teamId] ?? []).flatMap((x) => x.id ?? []) }); openOverlay('choose'); },
  tickPlayer(id) { ui.chosen = ui.chosen.includes(id) ? ui.chosen.filter((x) => x !== id) : [...ui.chosen, id]; },
  addChosen() { act([{ type: 'addToTeam', teamId: ui.forTeam, names: live.view.players.filter((p) => ui.chosen.includes(p.id)).map((p) => p.name) }]); },
  addPlayer() { resetDraft(); ui.listAt = window.scrollY; ui.editing = true; window.scrollTo(0, 0); },
  editPlayer(id) {
    const p = live.view.players.find((x) => x.id === id);
    resetDraft();
    ui.draft = toDraft(p);
    ui.listAt = window.scrollY;
    ui.draft.teamId = live.view.squads?.find((t) => t.squad.some((x) => x.id === id))?.id ?? '';
    ui.editing = true;
    window.scrollTo(0, 0);
  },
  savePlayer(another) {
    const { teamId, ...player } = ui.draft;
    const { playing, settings, screen, mode } = live.view;
    const inList = !!ui.overlay;
    const actions = [{ type: 'savePlayer', player, ...(mode === 'direct' ? { teamId: teamId || null } : {}) }];
    if (!inList && screen === 'players' && playing + 1 >= settings.totalPlayers) actions.push({ type: 'go', to: 'ready' });
    const wasNew = !player.id;
    act(actions, () => {
      resetDraft();
      ui.editing = !!another;
      toast(`${player.name.trim()} saved.`, true);
      if (wasNew && actions.length === 1) setTimeout(() => $('p-name')?.focus({ preventScroll: true }));
      if (inList && !another) backToList(); else window.scrollTo(0, 0);
    });
  },
  removePlayer(playerId) { act([{ type: 'removePlayer', playerId }], () => { resetDraft(); ui.editing = false; if (ui.overlay) backToList(); }); },
  dropCard() { ui.card = null; ui.said = ''; },
  fixCard() { $('said').value = ui.said; ui.card = null; ui.said = ''; setTimeout(() => $('said').focus()); },
  saveCard() { const { actions, rev } = ui.card; act(actions, () => { ui.card = null; ui.said = ''; }, rev).then((ok) => { if (!ok) { handlers.fixCard(); render(); } }); },
  no() { ui.confirm = null; },
  yes() { const { actions, after } = ui.confirm; ui.confirm = null; act(actions, after); },
  newCode() { run(async () => { await call('/api/new-code', {}); await loadMe(); toast('New code made.', true); }); },
  restore() {
    run(async () => {
      const next = await call('/api/restore', { text: ui.restore.text });
      Object.assign(ui, { restore: null, overlay: null, under: [], editing: false });
      show(next, true);
      setLanding(true);
      render();
      toast('The backup is open.', true);
    });
  },
  notNow() { ui.restore = null; },
  removeKey() { ui.model.removeKey = true; saveModel(); },
};
/** Back where the list was, not at its top. */
const backToList = () => setTimeout(() => window.scrollTo(0, ui.listAt ?? 0));
/** Look inside a chosen backup file, so the page can say what it holds before anything is replaced. */
const readFile = (input) => run(async () => {
  const [file] = input.files;
  if (!file) return;
  if (file.size > 20_000_000) throw new Error('That file is too big to be a backup.');
  const text = await file.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* checked below */ }
  if (data?.app !== 'cricket' || !Array.isArray(data.state?.players) || !Array.isArray(data.state?.matches)) throw new Error('That is not a backup file from this app.');
  ui.restore = { text, savedAt: data.savedAt, players: data.state.players.length, matches: data.state.matches.filter((m) => !m.superOf).length, past: Array.isArray(data.past) ? data.past.length : 0 };
  render();
});
function resetDraft() { ui.draft = newPlayer(); ui.said = ''; ui.editPrice = false; }

document.addEventListener('click', (e) => {
  const file = giveFile && e.target.closest('a[download]');
  if (file) { e.preventDefault(); return run(() => giveFile(file.href)); }
  const el = e.target.closest('[data-send],[data-do]');
  if (!el || el.disabled) return;
  if (el.dataset.send) return act(JSON.parse(el.dataset.send));
  handlers[el.dataset.do](el.dataset.arg === undefined ? undefined : JSON.parse(el.dataset.arg));
  render();
});

document.addEventListener('input', (e) => {
  const d = e.target.dataset;
  if (d.draft === 'name') {
    const letter = (x) => x.trim()[0]?.toUpperCase();
    const changed = letter(ui.draft.name) !== letter(e.target.value);
    ui.draft.name = e.target.value;
    if (changed) $('p-pic').innerHTML = screens.draftPicture(ui.draft); // the letter on the shirt
  }
  if (d.draft === 'priceOverride') {
    const n = Number(e.target.value);
    if (e.target.value && Number.isInteger(n) && n > 0) ui.draft.priceOverride = n; else delete ui.draft.priceOverride;
    $('p-price').textContent = screens.money(ui.draft.priceOverride ?? skillPrice(ui.draft));
  }
  if (d.ui && e.target.type !== 'checkbox' && e.target.tagName !== 'SELECT') setPath(d.ui, e.target.value);
  const team = d.ui?.startsWith('join.') && d.ui.slice(5);
  if (team) { const { html, button } = screens.nameChips(live.view, ui, team); $(`names-${team}`).innerHTML = html; $(`add-${team}`).textContent = button; }
});
// Tapping a name keeps the phone's keyboard open for the next one.
document.addEventListener('mousedown', (e) => { if (e.target.closest('.names button')) e.preventDefault(); });

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'backup-file') return readFile(el);
  const d = el.dataset;
  const number = () => (el.value.trim() === '' ? NaN : Number(el.value));
  const orRedraw = (p) => p.then((ok) => { if (!ok) render(); });
  if (d.setting) return orRedraw(act([{ type: 'settings', patch: { [d.setting]: number() } }]));
  if (d.limit) return orRedraw(act([{ type: 'settings', patch: { limits: { [d.limit]: el.value.trim() === '' ? null : number() } } }]));
  if (d.captain) return orRedraw(act([{ type: 'captain', teamId: d.captain, playerId: el.value || null }]));
  if (d.teamName) return orRedraw(act([{ type: 'renameTeam', teamId: d.teamName, name: el.value }]));
  if (d.draft === 'gender' || d.draft === 'teamId') { ui.draft[d.draft] = el.value; return render(); }
  if (d.playing) return orRedraw(act([{ type: 'playing', playerId: d.playing, value: el.checked }]));
  if (d.award) return orRedraw(act([{ type: 'award', matchId: d.award, playerId: el.value || null }], () => { ui.pickAward = false; }));
  if (d.draft === 'roleOverride') { if (el.value === skillRole(ui.draft)) delete ui.draft.roleOverride; else ui.draft.roleOverride = el.value; return render(); }
  if (d.ui && (el.tagName === 'SELECT' || el.type === 'checkbox')) { setPath(d.ui, el.type === 'checkbox' ? el.checked : el.value); render(); }
});

const saveModel = () => run(async () => {
  const r = await call('/api/model', ui.model);
  me.model = r.model;
  ui.model = { ...structuredClone(r.model), key: '' };
  ui.modelCheck = r.check;
  if (r.check?.ok) setTyping(true);
  render();
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  if (form.dataset.bid) return act([{ type: 'bid', teamId: form.dataset.bid, amount: ui.ownBid === '' ? NaN : Number(ui.ownBid) }]);
  if (form.dataset.join) {
    const id = form.dataset.join;
    const o = screens.offer(live.view, ui, id);
    // "Bh" is most likely the start of a name in the list, so nobody called "Bh" is made by accident.
    if (o.unsure && o.hits.length === 1) { handlers.tickName([id, { id: o.hits[0].id, name: o.hits[0].name }]); return render(); }
    if (o.unsure) return toast(`Tap the player you mean, or New player "${o.typed}".`);
    const names = [...o.picks.map((p) => p.name), ...o.names].filter((n, i, all) => all.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
    if (!names.length) return $(`join-${id}`).focus();
    // The box stays selected, so the next name can be typed straight away.
    return act([{ type: 'addToTeam', teamId: id, names }], () => { ui.join[id] = ''; ui.picks[id] = []; setTimeout(() => $(`join-${id}`)?.focus({ preventScroll: true })); });
  }
  if (form.dataset.form === 'names') {
    const names = screens.splitNames(ui.names);
    if (!names.length) return $('new-names').focus();
    return act(names.map((name) => ({ type: 'savePlayer', player: { name } })), () => { ui.names = ''; setTimeout(() => $('new-names')?.focus({ preventScroll: true })); });
  }
  if (form.dataset.form === 'model') return saveModel();
  if (form.dataset.form === 'join') return run(async () => { await call('/api/join', { code: ui.code ?? '' }); ui.code = ''; closeOverlay(); await loadMe(); toast('This phone can now control the match.', true); });
  if (form.id === 'bar') return say();
});

$('toast').addEventListener('click', () => toast(''));

async function say() {
  const text = $('said').value.trim();
  if (!text) return $('said').focus();
  await run(async () => {
    $('said').blur();
    $('said').disabled = true;
    try {
      const card = await call('/api/understand', { text });
      $('said').value = '';
      // A new player opens in the player form, so any rating can be changed with a tap.
      if (card.player && card.actions?.length === 1) {
        ui.draft = toDraft({ ...live.view.players.find((p) => p.id === card.player.id), ...card.player });
        ui.said = text;
        if (live.view.screen === 'setup') show(await call('/api/actions', { rev: live.rev, actions: [{ type: 'go', to: 'players' }] }));
        else ui.editing = true;
      } else { ui.card = card; ui.said = text; }
      toast('');
      window.scrollTo(0, 0);
      render();
    } finally { $('said').disabled = false; }
  });
}

install();
connect({
  onState(next) { $('offline').hidden = true; show(next, true); },
  onDown() { $('offline').hidden = false; },
  onUp() { loadMe().catch(() => {}); },
});
loadMe().catch((e) => toast(e.message));
