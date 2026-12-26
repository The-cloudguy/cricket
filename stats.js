// What each player did, worked out from the stored balls: player of the match, caps and other awards.
import * as S from './scoring.js';
import { sum } from './rules.js';

/** The result with any Super Over taken into account. Null while the match is going on. */
export function matchResult(s, match, built = S.buildMatch(match)) {
  const r = built.result;
  if (!r || r.winner || match.superOf) return r;
  const last = s.matches.filter((x) => x.superOf === match.id).at(-1);
  const extra = last && S.buildMatch(last).result;
  if (extra?.winner) return { winner: extra.winner, tied: true, text: `Match tied. ${S.teamOf(built, extra.winner).name} won the Super Over` };
  return { ...r, tied: true };
}

const blank = (id, name, teamId) => ({
  id, name, teamId, matches: 0, innings: 0, notOuts: 0, runs: 0, balls: 0, fours: 0, sixes: 0, high: 0, highOut: true,
  wickets: 0, bowled: 0, conceded: 0, dots: 0, best: null, catches: 0, stumpings: 0, runOuts: 0,
});

/** One match (already built) as {playerId: numbers}. Super Overs are never counted, as in the IPL. */
export function matchStats(m) {
  const all = Object.fromEntries(m.teams.flatMap((t) => t.players.map((p) => [p.id, { ...blank(p.id, p.name, t.id), matches: 1 }])));
  for (const i of m.innings) {
    for (const b of i.batters) {
      const p = all[b.id];
      Object.assign(p, { innings: 1, notOuts: b.out ? 0 : 1, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, high: b.runs, highOut: !!b.out });
      const helper = b.out?.fielder && all[b.out.fielder];
      if (helper) helper[{ caught: 'catches', stumped: 'stumpings', runout: 'runOuts' }[b.out.how]] += 1;
    }
    for (const b of Object.values(i.bowlers)) {
      Object.assign(all[b.id], { wickets: b.wickets, bowled: b.balls, conceded: b.runs, dots: b.dots });
      if (b.balls) all[b.id].best = { wickets: b.wickets, runs: b.runs };
    }
  }
  return all;
}

const betterBest = (a, b) => (!a ? b : !b ? a : b.wickets > a.wickets || (b.wickets === a.wickets && b.runs < a.runs) ? b : a);

export function addStats(list) {
  const out = {};
  for (const one of list) for (const p of Object.values(one)) {
    const t = (out[p.id] ??= blank(p.id, p.name, p.teamId));
    if (p.high > t.high || (p.high === t.high && t.highOut && p.innings)) { t.high = p.high; t.highOut = p.highOut; }
    t.best = betterBest(t.best, p.best);
    for (const k of ['matches', 'innings', 'notOuts', 'runs', 'balls', 'fours', 'sixes', 'wickets', 'bowled', 'conceded', 'dots', 'catches', 'stumpings', 'runOuts']) t[k] += p[k];
  }
  return Object.values(out);
}

export const strikeRate = (p) => (p.balls ? (p.runs / p.balls) * 100 : 0);
export const economy = (p) => (p.bowled ? (p.conceded / p.bowled) * 6 : 0);
/** The IPL's own points for its Most Valuable Player award. */
export const mvpPoints = (p) => p.fours * 2.5 + p.sixes * 3.5 + p.wickets * 3.5 + p.dots + (p.catches + p.stumpings) * 2.5;

/**
 * Points for player of the match. Runs and wickets count most; scoring faster or bowling
 * tighter than the match as a whole adds more, and so does being on the winning side.
 */
export function matchPoints(p, { pace, winner }) {
  const bat = p.runs + p.fours + p.sixes * 2 + (p.runs - p.balls * pace) / 2;
  const bowl = p.wickets * 20 + (p.bowled * pace - p.conceded);
  const field = p.catches * 8 + p.stumpings * 10 + p.runOuts * 8;
  return bat + bowl + field + (winner === p.teamId ? 10 : 0);
}

/** "45 off 20 balls, 2 wickets for 13, 1 catch" */
export function doneText(p) {
  const n = many;
  return [
    p.balls || p.runs ? `${p.runs}${p.notOuts ? ' not out' : ''} off ${n(p.balls, 'ball')}` : null,
    p.bowled || p.conceded ? `${n(p.wickets, 'wicket')} for ${p.conceded}` : null,
    p.catches ? n(p.catches, 'catch', 'catches') : null,
    p.stumpings ? n(p.stumpings, 'stumping') : null,
    p.runOuts ? n(p.runOuts, 'run out') : null,
  ].filter(Boolean).join(', ');
}

/** Everyone in a finished match, best first. */
export function matchRanking(m, winner) {
  const pace = sum(m.innings.map((i) => i.runs)) / Math.max(1, sum(m.innings.map((i) => i.balls)));
  return Object.values(matchStats(m))
    .map((p) => ({ id: p.id, name: p.name, teamId: p.teamId, runs: p.runs, wickets: p.wickets, points: Math.round(matchPoints(p, { pace, winner }) * 10) / 10, text: doneText(p) || 'Did not bat or bowl' }))
    .sort((a, b) => b.points - a.points || b.runs - a.runs || b.wickets - a.wickets || a.name.localeCompare(b.name));
}

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const nums = (n, digits = 0) => n.toFixed(digits);
/** Every award with the players in the running, best first. `rank` lists what is compared, highest wins. */
export function awards(players) {
  const enough = (key, least) => Math.max(least, Math.ceil(Math.max(0, ...players.map((p) => p[key])) / 4));
  const minFaced = enough('balls', 10);
  const minBowled = enough('bowled', 12);
  const overs = S.oversText(minBowled);
  const defs = [
    { key: 'orange', title: 'Orange Cap', about: 'Most runs', rank: (p) => [p.runs, strikeRate(p)], show: (p) => many(p.runs, 'run'), more: (p) => `Strike rate ${nums(strikeRate(p), 1)}, best ${p.high}${p.highOut ? '' : ' not out'}` },
    { key: 'purple', title: 'Purple Cap', about: 'Most wickets', rank: (p) => [p.wickets, -economy(p)], show: (p) => many(p.wickets, 'wicket'), more: (p) => `${nums(economy(p), 2)} runs an over, best ${p.best?.wickets}/${p.best?.runs}` },
    { key: 'mvp', title: 'Gold Cap', about: 'Player of the tournament, by IPL points', rank: (p) => [mvpPoints(p), p.runs + p.wickets * 20], show: (p) => `${mvpPoints(p)} points`, more: (p) => [many(p.runs, 'run'), many(p.wickets, 'wicket'), many(p.catches + p.stumpings, 'catch or stumping', 'catches and stumpings')].join(', ') },
    { key: 'striker', title: 'Blue Cap', about: `Super Striker: best strike rate, from ${minFaced} balls or more`, only: (p) => p.balls >= minFaced, rank: (p) => [strikeRate(p), p.runs], show: (p) => nums(strikeRate(p), 1), more: (p) => `${p.runs} runs off ${p.balls} balls` },
    { key: 'sixes', title: 'Pink Cap', about: 'Most sixes', rank: (p) => [p.sixes, strikeRate(p)], show: (p) => `${p.sixes}`, more: () => '' },
    { key: 'fours', title: 'Teal Cap', about: 'Most fours', rank: (p) => [p.fours, strikeRate(p)], show: (p) => `${p.fours}`, more: () => '' },
    { key: 'economy', title: 'Green Cap', about: `Best economy: fewest runs an over, from ${overs} ${overs === '1' ? 'over' : 'overs'} or more`, only: (p) => p.bowled >= minBowled, zero: true, rank: (p) => [-economy(p), p.wickets], show: (p) => nums(economy(p), 2), more: (p) => `${p.conceded} runs in ${S.oversText(p.bowled)} overs` },
    { key: 'dots', title: 'Black Cap', about: 'Most dot balls', rank: (p) => [p.dots, p.wickets], show: (p) => `${p.dots}`, more: () => '' },
    { key: 'catches', title: 'Silver Cap', about: 'Most catches', rank: (p) => [p.catches, p.stumpings + p.runOuts], show: (p) => `${p.catches}`, more: () => '' },
  ];
  const compare = (x, y) => { for (let k = 0; k < x.length; k++) if (Math.abs(x[k] - y[k]) > 1e-9) return y[k] - x[k]; return 0; };
  return defs.map((d) => {
    const list = players.filter((p) => (d.only ? d.only(p) : true) && (d.zero || d.rank(p)[0] > 0))
      .map((p) => ({ p, r: d.rank(p) })).sort((a, b) => compare(a.r, b.r) || a.p.name.localeCompare(b.p.name));
    const line = ({ p }) => ({ id: p.id, name: p.name, teamId: p.teamId, value: d.show(p), more: d.more(p) });
    // Players who are level on everything share the award.
    return { key: d.key, title: d.title, about: d.about, winners: list.filter((x) => !compare(list[0].r, x.r)).map(line), top: list.slice(0, 10).map(line) };
  });
}
