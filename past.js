// Tournaments and matches that are over or were put aside, and what every player did in all of them.
// Each one is kept as a small saved state of its own: {id, savedAt, state}.
import * as S from './scoring.js';
import * as T from './tournament.js';
import { addStats, economy, matchResult, matchStats, strikeRate } from './stats.js';
import { matchAward, view } from './state.js';

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const hasBall = (m) => m.events.some((e) => e.type === 'ball');

/** Can it be continued? A tournament without a winner can, and so can matches that were stopped halfway. */
export const isOpen = (s) => (s.tournament ? !T.buildTournament(s).champion : s.matches.some((m) => !m.superOf && !matchResult(s, m)));

/** One saved state, worked out once: the line for the list, and every match for the career numbers. */
export function digest(s) {
  const main = s.matches.filter((m) => !m.superOf);
  const t = T.buildTournament(s);
  const matches = main.filter(hasBall).map((m) => ({ key: `${m.id}@${m.startedAt}`, stats: matchStats(S.buildMatch(m)), best: matchAward(s, m)?.id ?? null }));
  const winners = new Set(t?.champion ? main.flatMap((m) => m.setup.teams.filter((x) => x.id === t.champion).flatMap((x) => x.players.map((p) => p.id))) : []);
  const caps = t?.champion ? t.awards.flatMap((a) => a.winners.map((w) => ({ id: w.id, title: a.title }))) : [];
  const days = main.map((m) => m.startedAt).sort();
  const kind = !t ? 'Matches' : t.teams.length === 2 ? 'Series' : t.playoffs === 'knockout' ? 'Knockout' : 'Tournament';
  const names = (m) => m.setup.teams.map((x) => x.name).join(' v ');
  const title = t ? t.championText ?? `Not finished, ${many(t.fixtures.filter((f) => f.status !== 'done').length, 'match', 'matches')} to play`
    : main.length === 1 ? matchResult(s, main[0])?.text ?? `${names(main[0])}, not finished` : many(main.length, 'match', 'matches');
  return {
    matches, winners, caps,
    line: { kind, title, text: t ? `${many(t.teams.length, 'team')}, ${many(main.length, 'match', 'matches')} played` : [...new Set(main.map(names))].slice(0, 3).join(', '), from: days[0] ?? t?.drawnAt ?? null, to: days.at(-1) ?? t?.drawnAt ?? null, open: isOpen(s) },
  };
}

/** A kept tournament as the screens show it, or one of its matches. Null when that match isn't there. */
export function pastView(s, matchId) {
  if (matchId === undefined) return view(s);
  return s.matches.some((m) => m.id === matchId && !m.superOf) ? view({ ...s, phase: 'match', matchId }) : null;
}

/**
 * Career numbers from `digests`, oldest first. The last one may be what is being played now.
 * A renamed player keeps everything, and so does somebody who was deleted and added again.
 */
export function career(digests, players) {
  const nameNow = new Map(players.map((p) => [p.id, p.name]));
  const idNow = new Map(players.map((p) => [p.name.toLowerCase(), p.id]));
  const called = new Map(); // the latest name anybody had
  for (const d of digests) for (const m of d.matches) for (const p of Object.values(m.stats)) called.set(p.id, p.name);
  const name = (id) => nameNow.get(id) ?? called.get(id);
  const key = (id) => name(id).toLowerCase();
  const seen = new Map(); // a match counts once, even if it was saved in two places
  for (const d of digests) for (const m of d.matches) seen.set(m.key, m);
  const total = addStats([...seen.values()].map((m) => Object.fromEntries(Object.values(m.stats).map((p) => [key(p.id), { ...p, id: key(p.id), name: name(p.id) }]))));
  const honours = {};
  const add = (id, what) => { if (name(id)) { const h = (honours[key(id)] ??= new Map()); h.set(what, (h.get(what) ?? 0) + 1); } };
  for (const d of digests) for (const id of d.winners) add(id, 'Champion');
  for (const m of seen.values()) if (m.best) add(m.best, 'Best player of a match');
  for (const d of digests) for (const c of d.caps) add(c.id, c.title);
  return total.map((p) => {
    const outs = p.innings - p.notOuts;
    const won = honours[p.id] ?? new Map();
    return {
      id: idNow.get(p.id) ?? null, name: p.name, matches: p.matches, runs: p.runs, wickets: p.wickets, titles: won.get('Champion') ?? 0,
      batting: p.innings ? [['Innings', p.innings], ['Best score', `${p.high}${p.highOut ? '' : ' not out'}`], ['Average', outs ? (p.runs / outs).toFixed(1) : 'Never out'], ['Strike rate', p.balls ? strikeRate(p).toFixed(1) : '0'], ['Fours', p.fours], ['Sixes', p.sixes]] : [],
      bowling: p.bowled || p.conceded ? [['Overs', S.oversText(p.bowled)], ['Best bowling', p.best ? `${p.best.wickets}/${p.best.runs}` : '0'], ['Runs an over', p.bowled ? economy(p).toFixed(2) : 'None'], ['Dot balls', p.dots]] : [],
      fielding: [['Catches', p.catches], ['Stumpings', p.stumpings], ['Run outs', p.runOuts]].filter(([, n]) => n),
      honours: [...won],
    };
  }).sort((a, b) => b.runs - a.runs || b.wickets - a.wickets || a.name.localeCompare(b.name));
}

/** Keeps every past tournament in memory, worked out once. laptop: files, phone: the phone's own storage. */
export function openPast({ list, write, remove }) {
  const all = new Map();
  const take = (entry) => all.set(entry.id, { entry, digest: digest(entry.state) });
  for (const entry of list) take(entry);
  const ordered = () => [...all.values()].sort((a, b) => ((a.digest.line.to ?? '') < (b.digest.line.to ?? '') ? -1 : 1));
  return {
    get size() { return all.size; },
    get: (id) => all.get(id)?.entry ?? null,
    entries: () => ordered().map((x) => x.entry),
    /** Written before the match is saved without it, so it is never in neither place. */
    keep(entries) { for (const e of entries) { write(e); take(e); } },
    drop(ids) { for (const id of ids) if (all.delete(id)) remove(id); },
    page: (state) => ({
      list: ordered().reverse().map((x) => ({ id: x.entry.id, ...x.digest.line })),
      career: career([...ordered().map((x) => x.digest), digest(state)], state.players),
    }),
  };
}
