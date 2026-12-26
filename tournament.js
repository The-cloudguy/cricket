// The tournament: the draw, the points table and the playoffs. Only the draw is stored;
// the table and who meets in the playoffs always come from the results.
import { RuleError, shuffle } from './rules.js';
import * as S from './scoring.js';
import { addStats, awards, matchResult, matchStats } from './stats.js';

export const PLAYOFFS = {
  ipl: { name: 'IPL playoffs', about: 'Qualifier 1, Eliminator, Qualifier 2, final', teams: 4, through: 4 },
  semis: { name: 'Semi-finals', about: 'Two semi-finals and a final', teams: 4, through: 4 },
  final: { name: 'Final only', about: 'The top two teams meet', teams: 2, through: 2 },
  none: { name: 'No final', about: 'The top of the table wins', teams: 2, through: 1 },
  knockout: { name: 'Knockouts', about: 'Lose once and you are out', teams: 3, through: 0 },
};
export const LEGS = [1, 7];

// Who meets in each playoff match: a place in the table, or the winner or loser of an earlier match.
const KNOCKOUT = {
  ipl: [
    { stage: 'q1', label: 'Qualifier 1', from: [['place', 1], ['place', 2]] },
    { stage: 'el', label: 'Eliminator', from: [['place', 3], ['place', 4]] },
    { stage: 'q2', label: 'Qualifier 2', from: [['loser', 'q1'], ['winner', 'el']] },
    { stage: 'final', label: 'Final', from: [['winner', 'q1'], ['winner', 'q2']] },
  ],
  semis: [
    { stage: 'sf1', label: 'Semi-final 1', from: [['place', 1], ['place', 4]] },
    { stage: 'sf2', label: 'Semi-final 2', from: [['place', 2], ['place', 3]] },
    { stage: 'final', label: 'Final', from: [['winner', 'sf1'], ['winner', 'sf2']] },
  ],
  final: [{ stage: 'final', label: 'Final', from: [['place', 1], ['place', 2]] }],
  none: [],
};

export const defaultPlayoffs = (teams) => (teams >= 4 ? 'ipl' : teams === 3 ? 'final' : 'none');

/** Everyone meets everyone `legs` times, in a random order that gives teams as much rest as possible. */
export function drawLeague(teamIds, legs, random) {
  const ring = shuffle(teamIds, random);
  if (ring.length % 2) ring.push(null); // the team drawn against nobody rests in that round
  const rounds = [];
  for (let r = 0; r < ring.length - 1; r++) {
    const pairs = [];
    for (let i = 0; i < ring.length / 2; i++) {
      const pair = [ring[i], ring[ring.length - 1 - i]];
      if (pair.every(Boolean)) pairs.push(r % 2 ? pair.reverse() : pair);
    }
    rounds.push(pairs);
    ring.splice(1, 0, ring.pop());
  }
  const list = [];
  const played = Object.fromEntries(teamIds.map((id) => [id, -99]));
  const rest = ([a, b]) => list.length - Math.max(played[a], played[b]);
  for (let leg = 0; leg < legs; leg++) for (const round of rounds) {
    const left = round.map(([a, b]) => (leg % 2 ? [b, a] : [a, b]));
    while (left.length) {
      const next = left.reduce((best, p) => (rest(p) > rest(best) ? p : best));
      left.splice(left.indexOf(next), 1);
      for (const id of next) played[id] = list.length;
      list.push(next);
    }
  }
  return list;
}

/**
 * A straight knockout: lose once and you are out. When the teams don't fill the first round, some
 * are drawn straight into the next one, shared out over both halves of the bracket.
 */
export function drawKnockout(teamIds, random) {
  const ring = shuffle(teamIds, random);
  const places = 2 ** (Math.ceil(Math.log2(ring.length)) - 1); // first-round matches in a full bracket
  const full = ring.length - places;
  let order = [0]; // which places get a match first: far apart, so 0, 2, 1, 3 for four places
  while (order.length < places) order = [...order.map((x) => x * 2), ...order.map((x) => x * 2 + 1)];
  let entries = Array.from({ length: places }, (_, i) => (order.indexOf(i) < full ? [['team', ring.pop()], ['team', ring.pop()]] : [['team', ring.pop()]]));
  const list = [];
  for (let size = places; ; size /= 2) {
    const matches = entries.filter((e) => e.length === 2).length;
    let n = 0;
    const next = entries.map((from) => {
      if (from.length === 1) return from[0];
      n += 1;
      const stage = size === 1 ? 'final' : `r${size}-${n}`;
      const name = { 1: 'Final', 2: 'Semi-final', 4: 'Quarter-final' }[size] ?? 'Round 1, match';
      list.push({ stage, label: matches === 1 ? name : `${name} ${n}`, from });
      return ['winner', stage];
    });
    if (size === 1) return list;
    entries = Array.from({ length: size / 2 }, (_, i) => [next[i * 2], next[i * 2 + 1]]);
  }
}

export function createTournament({ id, teams, legs, playoffs, random, now }) {
  if (playoffs === 'knockout') legs = 1;
  if (!Number.isInteger(legs) || legs < LEGS[0] || legs > LEGS[1]) throw new RuleError(`Teams can meet ${LEGS[0]} to ${LEGS[1]} times.`);
  if (!Object.hasOwn(PLAYOFFS, playoffs)) throw new RuleError('Choose how the tournament ends.');
  if (teams.length < PLAYOFFS[playoffs].teams) throw new RuleError(`${PLAYOFFS[playoffs].name} need at least ${PLAYOFFS[playoffs].teams} teams.`);
  const about = { id, drawnAt: now.toISOString(), legs, playoffs, teams: teams.map((t) => ({ id: t.id, name: t.name })) };
  if (playoffs === 'knockout') return { ...about, fixtures: drawKnockout(teams.map((t) => t.id), random).map((k) => ({ id: `${id}-${k.stage}`, ...k })) };
  const league = drawLeague(teams.map((t) => t.id), legs, random).map(([a, b], i) => ({ id: `${id}-${i + 1}`, stage: 'league', a, b }));
  const later = KNOCKOUT[playoffs].map((k) => ({ id: `${id}-${k.stage}`, stage: k.stage }));
  return { ...about, fixtures: [...league, ...later] };
}

const newRow = (t) => ({ id: t.id, name: t.name, played: 0, won: 0, lost: 0, shared: 0, points: 0, runsFor: 0, ballsFor: 0, runsAgainst: 0, ballsAgainst: 0 });

/** Net run rate = runs an over scored minus runs an over given away. All out counts as the full overs. */
export const netRunRate = (r) => (r.ballsFor ? (r.runsFor / r.ballsFor) * 6 : 0) - (r.ballsAgainst ? (r.runsAgainst / r.ballsAgainst) * 6 : 0);

function addResult(rows, m, result) {
  for (const i of m.innings) {
    const balls = i.endReason === 'allout' ? m.overs * 6 : i.balls;
    rows[i.batting].runsFor += i.runs; rows[i.batting].ballsFor += balls;
    rows[i.bowling].runsAgainst += i.runs; rows[i.bowling].ballsAgainst += balls;
  }
}

/** The whole tournament as it stands. */
export function buildTournament(s) {
  const t = s.tournament;
  if (!t) return null;
  const rows = Object.fromEntries(t.teams.map((x) => [x.id, newRow(x)]));
  const nameOf = (id) => rows[id].name;
  const stats = [];

  const look = (f, a, b) => {
    const match = s.matches.find((m) => m.fixtureId === f.id);
    const out = { id: f.id, stage: f.stage, a, b, matchId: match?.id ?? null, winner: null, loser: null, text: null, scores: null, status: a && b ? 'todo' : 'waiting' };
    const built = match && S.buildMatch(match);
    const result = match && matchResult(s, match, built);
    if (match) {
      stats.push(matchStats(built));
      out.status = !result ? 'live' : result.winner ? 'done' : 'tied';
      out.text = result?.text ?? null;
      out.winner = result?.winner ?? null;
      out.scores = Object.fromEntries(built.innings.map((i) => [i.batting, `${i.runs}/${i.wickets} (${S.oversText(i.balls)})`]));
    }
    if (f.noResult && !out.winner) {
      out.status = 'done';
      out.noResult = true;
      out.text = result ? 'Match tied' : 'No result';
    }
    if (out.winner) out.loser = out.winner === a ? b : a;
    return { out, built, result };
  };

  const league = t.fixtures.filter((f) => f.stage === 'league').map((f, i) => {
    const { out, built, result } = look(f, f.a, f.b);
    out.label = `Match ${i + 1}`;
    if (out.status === 'done') {
      for (const id of [f.a, f.b]) {
        const r = rows[id];
        r.played += 1;
        if (!out.winner) { r.shared += 1; r.points += 1; } else if (out.winner === id) { r.won += 1; r.points += 2; } else r.lost += 1;
      }
      if (out.noResult) out.text += '. 1 point each';
      if (result) addResult(rows, built, result);
    }
    return out;
  });
  const order = t.teams.map((x) => x.id);
  const table = Object.values(rows).map((r) => ({ ...r, rate: netRunRate(r) }))
    .sort((x, y) => y.points - x.points || y.rate - x.rate || y.won - x.won || order.indexOf(x.id) - order.indexOf(y.id));
  const leagueDone = league.every((f) => f.status === 'done');

  const byStage = {};
  const straight = t.playoffs === 'knockout'; // no league and no table; who meets was stored by the draw
  const words = { team: () => null, place: (n) => `${n}${['st', 'nd', 'rd', 'th'][n - 1]} in the table`, winner: (x) => `Winner of ${byStage[x].label}`, loser: (x) => `Loser of ${byStage[x].label}` };
  const knockout = (straight ? t.fixtures : KNOCKOUT[t.playoffs]).map((k) => {
    const f = t.fixtures.find((x) => x.stage === k.stage);
    const [a, b] = k.from.map(([how, x]) => (how === 'team' ? x : how === 'place' ? (leagueDone ? table[x - 1].id : null) : byStage[x][how]));
    const { out } = look(f, a, b);
    out.label = k.label;
    out.from = k.from;
    [out.aText, out.bText] = k.from.map(([how, x]) => words[how](x));
    if (out.noResult && straight) {
      out.winner = f.through;
      out.loser = out.winner === a ? b : a;
      out.text += `. ${nameOf(out.winner)} goes through`;
    } else if (out.noResult) {
      // The IPL's own rule when a playoff can't be decided: the team that finished higher goes through.
      out.winner = table.find((r) => r.id === a || r.id === b).id;
      out.loser = out.winner === a ? b : a;
      out.text += `. ${nameOf(out.winner)} finished higher in the table`;
    }
    byStage[k.stage] = out;
    return out;
  });

  const fixtures = [...league, ...knockout];
  const champion = t.playoffs === 'none' ? (leagueDone ? table[0].id : null) : byStage.final.winner;
  const players = addStats(stats);
  return {
    id: t.id, drawnAt: t.drawnAt, legs: t.legs, playoffs: t.playoffs, teams: t.teams, through: PLAYOFFS[t.playoffs].through, started: fixtures.some((f) => f.matchId || f.noResult),
    fixtures, next: fixtures.find((f) => ['live', 'tied'].includes(f.status))?.id ?? fixtures.find((f) => f.status === 'todo')?.id ?? null,
    table, leagueDone, champion, championText: champion ? `${nameOf(champion)} won the ${t.teams.length === 2 ? 'series' : 'tournament'}` : null,
    players, awards: awards(players),
  };
}

/** A later match that already uses this one's result, so it can't change any more. */
export function blockedBy(t, fixtureId) {
  const f = t.fixtures.find((x) => x.id === fixtureId);
  const later = t.playoffs === 'knockout' ? t.fixtures.filter((x) => x.from.some(([how, stage]) => how === 'winner' && stage === f.stage))
    : f.stage === 'league' ? t.fixtures.filter((x) => x.stage !== 'league')
    : t.fixtures.slice(t.fixtures.findIndex((x) => x.id === fixtureId) + 1).filter((x) => x.stage === 'q2' || x.stage === 'final');
  return later.find((x) => x.matchId || x.noResult) ?? null;
}
