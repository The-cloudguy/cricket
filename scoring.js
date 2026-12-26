// Ball-by-ball scoring. The match is a setup plus a list of events; the score is
// always rebuilt from that list, so undo can never leave a wrong total behind.
import { RuleError } from './rules.js';

export const WICKETS = {
  bowled: 'Bowled', caught: 'Caught', lbw: 'LBW', runout: 'Run out', stumped: 'Stumped', hitwicket: 'Hit wicket',
};
const BALL_KINDS = ['bat', 'wide', 'noball', 'bye', 'legbye'];

/**
 * `teams` = two of {id, name, players: [{id, name}]}. A Super Over also sets `batFirst`
 * (no toss) and `wickets` (how many end the innings).
 */
export function createMatch({ teams, overs, maxOvers, batFirst, wickets }) {
  for (const t of teams) {
    if (t.players.length < 2) throw new RuleError(`${t.name} needs at least 2 players.`);
    if (!canCover(t.players.map(() => maxOvers), -1, overs)) {
      throw new RuleError(`${t.name} can't bowl ${overs} overs with at most ${maxOvers} each. Raise "Most overs per bowler" or play fewer overs.`);
    }
  }
  // Matches saved before free hits were added have no `freeHit`, so their scores never change.
  return { setup: { teams, overs, maxOvers, freeHit: true, ...(batFirst ? { batFirst } : {}), ...(wickets ? { wickets } : {}) }, events: [] };
}

/**
 * Can these bowlers cover `overs` more overs with nobody bowling two in a row?
 * `left` = overs each may still bowl, `last` = index of whoever bowled the over before.
 */
export function canCover(left, last, overs) {
  if (overs <= 0) return true;
  const most = (i) => (i === last ? Math.floor(overs / 2) : Math.ceil(overs / 2));
  return left.reduce((n, l, i) => n + Math.min(Math.max(l, 0), most(i)), 0) >= overs;
}

export const oversText = (balls) => (balls % 6 ? `${Math.floor(balls / 6)}.${balls % 6}` : `${balls / 6}`);

function newInnings(batting, bowling, target) {
  return {
    batting, bowling, target,
    runs: 0, wickets: 0, balls: 0,
    striker: null, nonStriker: null, bowler: null, lastBowler: null,
    batters: [], // in batting order
    bowlers: {}, // id -> {balls, runs, wickets, dots, wides, noballs}
    extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
    overs: [], // {bowler, runs, balls: [label]}
    partnerships: [], // {batters: [id, id], runs, balls, open}
    freeHit: false, // the next ball is a free hit
    need: 'openers', // openers | bowler | ball | batter | over
    gap: null, // which end the new batter takes
    endReason: null,
  };
}

export function buildMatch({ setup, events }) {
  const m = {
    ...setup,
    names: Object.fromEntries(setup.teams.flatMap((t) => t.players.map((p) => [p.id, p.name]))),
    toss: null,
    innings: [],
    phase: 'toss', // toss | play | break | done
    result: null,
  };
  if (m.batFirst) {
    m.innings.push(newInnings(m.batFirst, m.teams.find((t) => t.id !== m.batFirst).id, null));
    m.phase = 'play';
  }
  for (const e of events) step(m, e);
  return m;
}

export const current = (m) => m.innings.at(-1);
export const teamOf = (m, id) => m.teams.find((t) => t.id === id);
const maxWickets = (m, inn) => Math.min(teamOf(m, inn.batting).players.length - 1, m.wickets ?? Infinity);

export function oversLeft(m, inn, playerId) {
  return m.maxOvers - Math.ceil((inn.bowlers[playerId]?.balls ?? 0) / 6);
}

/** Every fielder with whether he may bowl the next over, and why not. */
export function bowlerChoices(m) {
  const inn = current(m);
  const players = teamOf(m, inn.bowling).players;
  const after = m.overs - Math.floor(inn.balls / 6) - 1;
  return players.map((p, i) => {
    const left = oversLeft(m, inn, p.id);
    const reason = left <= 0 ? 'limit' : inn.lastBowler === p.id ? 'last' : null;
    const rest = players.map((q) => oversLeft(m, inn, q.id) - (q.id === p.id ? 1 : 0));
    return { id: p.id, name: p.name, left, ok: !reason, reason, risky: !reason && !canCover(rest, i, after) };
  });
}

export function waitingBatters(m) {
  const inn = current(m);
  return teamOf(m, inn.batting).players.filter((p) => !inn.batters.some((b) => b.id === p.id));
}

const addBatter = (inn, id) => inn.batters.push({ id, runs: 0, balls: 0, fours: 0, sixes: 0, out: null });
const batter = (inn, id) => inn.batters.find((b) => b.id === id);
const startStand = (inn) => inn.partnerships.push({ batters: [inn.striker, inn.nonStriker], runs: 0, balls: 0, open: true });
const wantPhase = (m, phase, text) => { if (m.phase !== phase) throw new RuleError(m.phase === 'done' ? 'The match is finished.' : text); };
const wantNeed = (inn, need) => {
  if (inn.need === need) return;
  throw new RuleError({
    openers: 'Choose the opening batters first.',
    bowler: 'Choose who bowls this over first.',
    batter: 'Choose the next batter first.',
    ball: 'Record the next ball. That choice is already made.',
    over: 'This innings has ended.',
  }[inn.need]);
};

function step(m, e) {
  switch (e.type) {
    case 'toss': {
      wantPhase(m, 'toss', 'The toss is already done.');
      if (!teamOf(m, e.winner)) throw new RuleError('Choose which team won the toss.');
      if (!['bat', 'bowl'].includes(e.choice)) throw new RuleError('Choose to bat or to bowl.');
      const other = m.teams.find((t) => t.id !== e.winner).id;
      const batting = e.choice === 'bat' ? e.winner : other;
      m.toss = { winner: e.winner, choice: e.choice };
      m.innings.push(newInnings(batting, batting === e.winner ? other : e.winner, null));
      m.phase = 'play';
      return;
    }
    case 'openers': {
      wantPhase(m, 'play', 'Record the toss first.');
      const inn = current(m);
      wantNeed(inn, 'openers');
      const ids = teamOf(m, inn.batting).players.map((p) => p.id);
      if (!ids.includes(e.striker) || !ids.includes(e.nonStriker)) throw new RuleError('Choose two batters from the batting team.');
      if (e.striker === e.nonStriker) throw new RuleError('Choose two different batters.');
      inn.striker = e.striker;
      inn.nonStriker = e.nonStriker;
      addBatter(inn, e.striker);
      addBatter(inn, e.nonStriker);
      startStand(inn);
      inn.need = 'bowler';
      return;
    }
    case 'bowler': {
      wantPhase(m, 'play', 'Record the toss first.');
      const inn = current(m);
      wantNeed(inn, 'bowler');
      const c = bowlerChoices(m).find((x) => x.id === e.playerId);
      if (!c) throw new RuleError('Choose a bowler from the bowling team.');
      if (c.reason === 'limit') throw new RuleError(`${c.name} has already bowled ${m.maxOvers} ${m.maxOvers === 1 ? 'over' : 'overs'}.`);
      if (c.reason === 'last') throw new RuleError(`${c.name} bowled the last over, so someone else must bowl this one.`);
      inn.bowler = e.playerId;
      inn.bowlers[e.playerId] ??= { id: e.playerId, balls: 0, runs: 0, wickets: 0, dots: 0, wides: 0, noballs: 0 };
      inn.overs.push({ bowler: e.playerId, runs: 0, balls: [] });
      inn.need = 'ball';
      return;
    }
    case 'batter': {
      wantPhase(m, 'play', 'Record the toss first.');
      const inn = current(m);
      wantNeed(inn, 'batter');
      const p = waitingBatters(m).find((x) => x.id === e.playerId);
      if (!p) throw new RuleError('Choose a batter who has not batted yet.');
      addBatter(inn, p.id);
      inn[inn.gap] = p.id;
      inn.gap = null;
      startStand(inn);
      inn.need = inn.bowler ? 'ball' : 'bowler';
      return;
    }
    case 'ball':
      wantPhase(m, 'play', 'Record the toss first.');
      return ball(m, current(m), e);
    case 'limit': {
      wantPhase(m, 'play', 'Record the toss first.');
      if (!Number.isInteger(e.value) || e.value <= m.maxOvers || e.value > 50) throw new RuleError(`The new limit must be more than ${m.maxOvers}.`);
      m.maxOvers = e.value;
      return;
    }
    case 'secondInnings': {
      wantPhase(m, 'break', 'The first innings is still going.');
      const first = m.innings[0];
      m.innings.push(newInnings(first.bowling, first.batting, first.runs + 1));
      m.phase = 'play';
      return;
    }
    default:
      throw new RuleError('That is not a scoring action.');
  }
}

/** Fill in defaults and reject balls that cannot happen in cricket. */
export function checkBall(e) {
  const kind = e.kind ?? 'bat';
  const runs = e.runs ?? 0;
  const runsAs = kind === 'noball' ? e.runsAs ?? 'bat' : null;
  if (!BALL_KINDS.includes(kind)) throw new RuleError('Choose what kind of ball it was.');
  if (!Number.isInteger(runs) || runs < 0 || runs > 7) throw new RuleError('Runs must be a whole number from 0 to 7.');
  if (runsAs && !['bat', 'bye', 'legbye'].includes(runsAs)) throw new RuleError('Runs on a no-ball are off the bat, byes or leg byes.');
  const w = e.wicket;
  if ((kind === 'bye' || kind === 'legbye') && runs === 0 && !w) throw new RuleError('How many byes did they run?');
  if (w) {
    if (!Object.hasOwn(WICKETS, w.how)) throw new RuleError('Choose how the batter was out.');
    const allowed = {
      bat: Object.keys(WICKETS), wide: ['runout', 'stumped', 'hitwicket'], noball: ['runout'], bye: ['runout'], legbye: ['runout'],
    }[kind];
    if (!allowed.includes(w.how)) throw new RuleError(`A batter can't be ${WICKETS[w.how].toLowerCase()} on a ${{ wide: 'wide', noball: 'no-ball', bye: 'bye', legbye: 'leg bye' }[kind]}.`);
    if (w.how !== 'runout' && runs > 0) throw new RuleError('Runs count with a wicket only when it is a run out.');
  }
  return { kind, runs, runsAs, wicket: w ?? null };
}

function ball(m, inn, e) {
  wantNeed(inn, 'ball');
  const { kind, runs, runsAs, wicket } = checkBall(e);
  const legal = kind !== 'wide' && kind !== 'noball';
  const offBat = kind === 'bat' || runsAs === 'bat' ? runs : 0;
  const extra = kind === 'wide' || kind === 'noball' ? 1 : 0;
  const total = runs + extra;
  const facing = batter(inn, inn.striker);
  const bowler = inn.bowlers[inn.bowler];
  const over = inn.overs.at(-1);
  const stand = inn.partnerships.at(-1);
  const outId = wicket ? (wicket.how === 'runout' ? wicket.out ?? inn.striker : inn.striker) : null;
  if (wicket) {
    if (inn.freeHit && wicket.how !== 'runout') throw new RuleError('This ball is a free hit, so a batter can only be run out.');
    if (outId !== inn.striker && outId !== inn.nonStriker) throw new RuleError('Only a batter who is in can be out.');
    if (wicket.how === 'runout' && !['striker', 'nonStriker'].includes(wicket.end ?? 'striker')) throw new RuleError('Choose which end the run out was at.');
    if (wicket.fielder && !teamOf(m, inn.bowling).players.some((p) => p.id === wicket.fielder)) throw new RuleError('The fielder must be in the bowling team.');
  }

  // Runs
  inn.runs += total;
  over.runs += total;
  stand.runs += total;
  facing.runs += offBat;
  if (offBat === 4) facing.fours += 1;
  if (offBat === 6) facing.sixes += 1;
  if (kind === 'wide') { inn.extras.wide += total; bowler.wides += total; }
  if (kind === 'noball') { inn.extras.noball += 1; bowler.noballs += 1; }
  if (runsAs === 'bye' || runsAs === 'legbye') inn.extras[runsAs] += runs;
  if (kind === 'bye' || kind === 'legbye') inn.extras[kind] += runs;
  bowler.runs += kind === 'wide' ? total : extra + offBat;

  // Balls: a no-ball is faced by the batter but is not one of the six
  if (kind !== 'wide') { facing.balls += 1; stand.balls += 1; }
  if (legal) { inn.balls += 1; bowler.balls += 1; }
  if (legal && !total) bowler.dots += 1;
  over.balls.push(ballLabel({ kind, runs, runsAs, wicket }));

  // A no-ball gives a free hit. If that ball is a wide, the next one is a free hit as well.
  inn.freeHit = !!m.freeHit && (kind === 'noball' || (inn.freeHit && kind === 'wide'));

  if (runs % 2) [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];

  if (wicket) {
    const credited = wicket.how !== 'runout';
    batter(inn, outId).out = { how: wicket.how, bowler: credited ? inn.bowler : null, fielder: wicket.fielder ?? null };
    inn.wickets += 1;
    if (credited) bowler.wickets += 1;
    stand.open = false;
    // The new batter comes in at the end where the wicket fell; the one still in has the other end.
    const stayed = outId === inn.striker ? inn.nonStriker : inn.striker;
    inn.gap = wicket.how === 'runout' ? wicket.end ?? 'striker' : 'striker';
    inn[inn.gap] = null;
    inn[inn.gap === 'striker' ? 'nonStriker' : 'striker'] = stayed;
  }

  const overDone = legal && inn.balls % 6 === 0;
  if (overDone) {
    [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
    if (inn.gap) inn.gap = inn.gap === 'striker' ? 'nonStriker' : 'striker';
    inn.lastBowler = inn.bowler;
    inn.bowler = null;
  }

  const end = inn.target && inn.runs >= inn.target ? 'target' : inn.wickets >= maxWickets(m, inn) ? 'allout' : inn.balls >= m.overs * 6 ? 'overs' : null;
  if (end) return finish(m, inn, end);
  inn.need = inn.gap ? 'batter' : overDone ? 'bowler' : 'ball';
}

function finish(m, inn, reason) {
  inn.need = 'over';
  inn.endReason = reason;
  if (m.innings.length === 1) { m.phase = 'break'; return; }
  m.phase = 'done';
  const [first, second] = m.innings;
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  if (second.runs >= second.target) {
    m.result = { winner: second.batting, text: `${teamOf(m, second.batting).name} won by ${count(maxWickets(m, second) - second.wickets, 'wicket', 'wickets')}` };
  } else if (second.runs === first.runs) m.result = { winner: null, text: 'Match tied' };
  else m.result = { winner: first.batting, text: `${teamOf(m, first.batting).name} won by ${count(first.runs - second.runs, 'run', 'runs')}` };
}

export function ballLabel({ kind, runs, runsAs, wicket }) {
  const base = {
    bat: () => `${runs}`,
    wide: () => (runs ? `${runs + 1}wd` : 'wd'),
    noball: () => (runs ? `nb+${runs}${{ bye: 'b', legbye: 'lb' }[runsAs] ?? ''}` : 'nb'),
    bye: () => `${runs}b`,
    legbye: () => `${runs}lb`,
  }[kind]();
  if (!wicket) return base;
  return kind === 'bat' && !runs ? 'W' : `W+${base}`;
}

/** "c Rahul b Joseph", "run out (Dev)", "not out". */
export function outText(m, b) {
  if (!b.out) return 'not out';
  const bowler = b.out.bowler && m.names[b.out.bowler];
  const fielder = b.out.fielder && m.names[b.out.fielder];
  switch (b.out.how) {
    case 'bowled': return `b ${bowler}`;
    case 'lbw': return `lbw b ${bowler}`;
    case 'caught': return b.out.fielder === b.out.bowler ? `c & b ${bowler}` : `c ${fielder ? `${fielder} ` : ''}b ${bowler}`;
    case 'stumped': return `st ${fielder ? `${fielder} ` : ''}b ${bowler}`;
    case 'hitwicket': return `hit wicket b ${bowler}`;
    default: return fielder ? `run out (${fielder})` : 'run out';
  }
}

export function addMatchEvent(match, event, { confirm = false } = {}) {
  if (event.type === 'bowler' && !confirm) {
    const m = buildMatch(match);
    if (m.phase === 'play' && current(m).need === 'bowler') {
      const c = bowlerChoices(m).find((x) => x.id === event.playerId);
      const safer = bowlerChoices(m).some((x) => x.ok && !x.risky);
      if (c?.risky && safer) throw new RuleError(`If ${c.name} bowls now, a later over will have nobody allowed to bowl it.`, { confirm: true });
    }
  }
  const next = { setup: match.setup, events: [...match.events, event] };
  buildMatch(next);
  return next;
}

/** Undo the last step, or the last `balls` balls with everything after them. */
export function undoMatch(match, balls = 0) {
  if (!match.events.length) throw new RuleError('There is nothing to undo.');
  let cut = match.events.length - 1;
  if (balls) {
    const at = match.events.flatMap((e, i) => (e.type === 'ball' ? [i] : []));
    if (balls > at.length) throw new RuleError(at.length ? `Only ${at.length} ${at.length === 1 ? 'ball has' : 'balls have'} been bowled.` : 'No ball has been bowled yet.');
    cut = at[at.length - balls];
  }
  return { setup: match.setup, events: match.events.slice(0, cut) };
}
