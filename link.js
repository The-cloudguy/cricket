// The phone version: the whole app runs inside this page, and everything is kept on the phone.
// It answers the same requests as server.js, with the same rules.
import { applyActions, newState, repairNames, view } from './state.js';
import { UnclearError, preview, quick, resolve } from './understand.js';
import { backupName, makeBackup, readBackup } from './backup.js';
import { digest, openPast, pastView } from './past.js';
import { buildScorecard, buildTournamentBook, scorecardName, tournamentName } from './scorecard.js';

const SAVE = 'cricket.save';
const BEFORE = 'cricket.save.before'; // the step before, in case the last one can't be read
const REPLACED = 'cricket.replaced'; // what a backup file replaced
const store = window.localStorage;

function read(key) {
  try {
    const d = JSON.parse(store.getItem(key));
    if (d?.state?.version !== 1 || !Number.isInteger(d.rev)) return null;
    view(d.state);
    return d;
  } catch { return null; }
}
function open() {
  const saved = read(SAVE);
  if (saved) return saved;
  if (store.getItem(SAVE)) store.setItem(`cricket.unreadable.${Date.now()}`, store.getItem(SAVE));
  return read(BEFORE) ?? { rev: 1, state: newState() };
}
let { rev, state } = open();
repairNames(state);

// Past tournaments, one entry each.
const PAST = 'cricket.past.';
function readPast() {
  const list = [];
  for (const key of Object.keys(store).filter((k) => k.startsWith(PAST))) try { const one = JSON.parse(store.getItem(key)); digest(one.state); list.push(one); } catch { /* left where it is */ }
  return openPast({ list, write: (one) => store.setItem(PAST + one.id, JSON.stringify(one)), remove: (id) => store.removeItem(PAST + id) });
}
let past = readPast();

let tell = () => {};
const reply = () => ({ app: 'phone', rev, past: past.size, view: view(state), excel: {} });
const NO_ROOM = 'The phone has no room left to save. Nothing was changed. Save a backup, then delete a few past tournaments.';
const fail = (message, more) => Object.assign(new Error(message), more);

function save(next) {
  const old = store.getItem(SAVE);
  try {
    if (old) store.setItem(BEFORE, old);
    store.setItem(SAVE, JSON.stringify({ rev: rev + 1, state: next }));
  } catch { throw fail(NO_ROOM); }
  state = next;
  rev += 1;
}

const onHomeScreen = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
let offlineReady = false;
let newVersion = false;

const answers = {
  '/api/me': () => ({ organiser: true, phone: true, installed: onHomeScreen(), offlineReady, newVersion }),
  '/api/actions'({ rev: seen, actions }) {
    if (seen !== rev) throw fail('The match changed just now. Check the screen and try again.', { status: 409 });
    const kept = [];
    const dropped = [];
    const next = applyActions(state, actions, { past, kept, dropped });
    const had = new Set(past.entries().map((p) => p.id));
    try {
      try { past.keep(kept); } catch { throw fail(NO_ROOM); }
      save(next);
    } catch (err) { past.drop(kept.map((p) => p.id).filter((id) => !had.has(id))); throw err; }
    past.drop(dropped);
    return reply();
  },
  '/api/understand'({ text }) {
    const said = String(text ?? '').trim();
    const command = said && said.length <= 1000 && quick(said, state);
    if (!command) throw new UnclearError('I didn\'t understand that. This phone knows short phrases, like "two runs", "Amit bids 500" or "Add Rahul to Team 1". Or use the buttons.');
    return { ...preview(state, [resolve(command, state)]), by: 'phrase', rev };
  },
  '/api/past': () => past.page(state),
  '/api/past-one'(body, ask) {
    const one = past.get(ask.get('id'));
    const found = one && pastView(one.state, ask.get('match') ?? undefined);
    if (!found) throw fail('That tournament is not in the list any more.');
    return { id: one.id, view: found };
  },
  '/api/restore'({ text }) {
    const next = readBackup(text);
    const old = past.entries();
    store.removeItem(REPLACED);
    const before = JSON.stringify({ app: 'cricket', savedAt: new Date().toISOString(), rev, state, past: old });
    past.drop(old.map((p) => p.id));
    try {
      try { past.keep(next.past); } catch { throw fail('That backup does not fit on this phone. Nothing was changed.'); }
      save(next.state);
    } catch (err) {
      past.drop(next.past.map((p) => p.id));
      past.keep(old);
      throw err;
    }
    // Kept if there is room; the page has already asked before replacing anything.
    try { store.setItem(REPLACED, before); } catch { store.removeItem(REPLACED); }
    return reply();
  },
};

export async function call(path, body) {
  // Copies go in and out, so a screen can never change the saved match by accident.
  const url = new URL(path, 'http://phone');
  return structuredClone(answers[url.pathname](body, url.searchParams));
}

export function connect({ onState, onUp }) {
  tell = () => onState(structuredClone(reply()));
  tell();
  // The app may be open twice on one phone. Both show the last step.
  window.addEventListener('storage', (e) => {
    if (e.key !== SAVE) return;
    ({ rev, state } = open());
    past = readPast();
    tell();
  });
  window.navigator.storage?.persist?.().catch(() => {});
  const worker = window.navigator.serviceWorker;
  if (!worker) return;
  // A new version shows at once if nobody has touched the page yet. Otherwise the first page offers it.
  let touched = false;
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => { touched = true; }, { capture: true, once: true });
  let running = !!worker.controller;
  worker.addEventListener('controllerchange', () => {
    if (running && !touched) return window.location.reload();
    newVersion = running;
    running = true;
    onUp();
  });
  // An app left open on the phone looks again when somebody comes back to it.
  window.document.addEventListener('visibilitychange', () => {
    if (!window.document.hidden) worker.getRegistration().then((r) => r?.update()).catch(() => {});
  });
  worker.register('./sw.js').then(() => worker.ready).then(() => { offlineReady = true; onUp(); }).catch(() => {});
}

/** Make the file on the phone, and hand it to the phone's share screen or its downloads. */
export async function giveFile(href) {
  const url = new URL(href);
  let name = backupName();
  let type = 'application/json';
  let content;
  if (url.pathname.endsWith('/api/backup')) content = makeBackup(state, past.entries());
  else {
    const id = url.searchParams.get('id');
    const from = url.searchParams.has('past') ? past.get(url.searchParams.get('past'))?.state : state;
    const m = from?.matches.find((x) => x.id === id && !x.superOf);
    if (!m && (!id || from?.tournament?.id !== id)) throw fail('That match is not saved.');
    content = m ? buildScorecard(m, from) : buildTournamentBook(from);
    name = m ? scorecardName(m) : tournamentName(from.tournament);
    type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  const file = new File([content], name, { type });
  if (window.navigator.canShare?.({ files: [file] })) {
    try { await window.navigator.share({ files: [file], title: name }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
