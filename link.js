// The phone version: the whole app runs inside this page, and everything is kept on the phone.
// It answers the same requests as server.js, with the same rules.
import { applyActions, newState, repairNames, view } from './state.js';
import { UnclearError, preview, quick, resolve } from './understand.js';
import { backupName, makeBackup, readBackup } from './backup.js';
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

let tell = () => {};
const reply = () => ({ app: 'phone', rev, view: view(state), excel: {} });
const fail = (message, more) => Object.assign(new Error(message), more);

function save(next) {
  const old = store.getItem(SAVE);
  try {
    if (old) store.setItem(BEFORE, old);
    store.setItem(SAVE, JSON.stringify({ rev: rev + 1, state: next }));
  } catch { throw fail('The phone has no room left to save. Nothing was changed. Save a backup, then start again with new teams.'); }
  state = next;
  rev += 1;
}

const onHomeScreen = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
let offlineReady = false;

const answers = {
  '/api/me': () => ({ organiser: true, phone: true, installed: onHomeScreen(), offlineReady }),
  '/api/actions'({ rev: seen, actions }) {
    if (seen !== rev) throw fail('The match changed just now. Check the screen and try again.', { status: 409 });
    save(applyActions(state, actions));
    return reply();
  },
  '/api/understand'({ text }) {
    const said = String(text ?? '').trim();
    const command = said && said.length <= 1000 && quick(said, state);
    if (!command) throw new UnclearError('I didn\'t understand that. This phone knows short phrases, like "two runs", "Amit bids 500" or "Add Rahul to Team 1". Or use the buttons.');
    return { ...preview(state, [resolve(command, state)]), by: 'phrase', rev };
  },
  '/api/restore'({ text }) {
    const next = readBackup(text);
    const old = store.getItem(SAVE);
    // Kept if there is room; the page has already asked before replacing anything.
    if (old) try { store.setItem(REPLACED, old); } catch { store.removeItem(REPLACED); }
    save(next);
    return reply();
  },
};

export async function call(path, body) {
  // Copies go in and out, so a screen can never change the saved match by accident.
  return structuredClone(answers[path](body));
}

export function connect({ onState, onUp }) {
  tell = () => onState(structuredClone(reply()));
  tell();
  // The app may be open twice on one phone. Both show the last step.
  window.addEventListener('storage', (e) => {
    if (e.key !== SAVE) return;
    ({ rev, state } = open());
    tell();
  });
  window.navigator.storage?.persist?.().catch(() => {});
  if (!('serviceWorker' in window.navigator)) return;
  window.navigator.serviceWorker.register('./sw.js').then(() => window.navigator.serviceWorker.ready).then(() => { offlineReady = true; onUp(); }).catch(() => {});
}

/** Make the file on the phone, and hand it to the phone's share screen or its downloads. */
export async function giveFile(href) {
  const url = new URL(href);
  let name = backupName();
  let type = 'application/json';
  let content;
  if (url.pathname.endsWith('/api/backup')) content = makeBackup(state);
  else {
    const id = url.searchParams.get('id');
    const m = state.matches.find((x) => x.id === id && !x.superOf);
    if (!m && state.tournament?.id !== id) throw fail('That match is not saved.');
    content = m ? buildScorecard(m, state) : buildTournamentBook(state);
    name = m ? scorecardName(m) : tournamentName(state.tournament);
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
