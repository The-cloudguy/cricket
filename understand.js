// Turns words into actions. A command here uses names ("Priya", "Vikram"); this file
// matches the names, checks the rules and describes the result. It never stores anything.
import { RuleError, basePrice, roleOf } from './rules.js';
import * as A from './auction.js';
import * as S from './scoring.js';
import { applyActions } from './state.js';

/** The words were understood but do not fit. `fix` tells the user what to do next. */
export class UnclearError extends Error {}

const NUMBERS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, single: 1, double: 2, a: 1 };
const num = (t) => (t === undefined ? undefined : /^\d[\d,]*$/.test(t) ? Number(t.replaceAll(',', '')) : NUMBERS[t.toLowerCase()]);
const N = '(\\d[\\d,]*|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';

export function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** Find one name in a list: exact, then first name, then a small spelling slip. */
export function matchName(text, list) {
  const clean = (t) => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
  const want = clean(text ?? '');
  if (!want) return null;
  const items = list.map((x) => ({ x, name: clean(x.name) }));
  const slip = want.length >= 7 ? 2 : want.length >= 4 ? 1 : 0;
  for (const test of [
    (n) => n === want,
    (n) => n.split(' ').includes(want),
    (n) => want.length >= 3 && n.startsWith(want),
    (n) => slip > 0 && n.split(' ').concat(n).some((part) => distance(part, want) <= slip),
  ]) {
    const hits = items.filter((i) => test(i.name));
    if (hits.length === 1) return hits[0].x;
    if (hits.length > 1) throw new UnclearError(`Which ${text}? ${A.listNames(hits.map((h) => h.x.name))} all match.`);
  }
  return null;
}

const find = (text, list, what) => {
  const hit = matchName(text, list);
  if (!hit) throw new UnclearError(text ? `I don't know ${what} called ${text}.` : `Say which ${what.replace(/^an? /, '')}.`);
  return hit;
};
const findTeam = (text, teams, players) => {
  const named = teams.map((t) => ({ id: t.id, team: t, name: t.name.replace(/^team /i, '') }));
  const plain = (text ?? '').replace(/^team\s+/i, '');
  const hit = matchName(plain, named)?.team;
  if (hit) return hit;
  const captain = matchName(plain, teams.filter((t) => t.captainId).map((t) => ({ name: players.find((p) => p.id === t.captainId)?.name ?? '', team: t })));
  if (captain) return captain.team;
  throw new UnclearError(text ? `I don't know a team called ${text}.` : 'Say which team.');
};

/** Which commands make sense on each screen. Also used to build the model's schema. */
export function allowedCommands(state) {
  if (state.phase === 'match') return ['ball', 'bowler', 'batter', 'openers', 'toss', 'undo'];
  if (state.phase === 'auction') return ['bid', 'sold', 'unsold', 'give', 'undo'];
  if (state.mode === 'direct') return state.phase === 'squads' ? ['add_to_team', 'settings', 'add_player', 'remove_player', 'captain'] : ['settings'];
  return ['settings', 'add_player', 'remove_player', 'set_price', 'captain'];
}

// ---------------------------------------------------------------------------
// Exact phrases, understood without a model. The whole sentence must fit.

export function quick(text, state) {
  const t = text.trim().replace(/[.!]+$/, '').replace(/\s+/g, ' ');
  const is = (re) => t.match(new RegExp(`^(?:${re})$`, 'i'));
  const can = allowedCommands(state);
  let m;
  if (can.includes('undo') && (m = is(`(?:undo|go back)(?: (?:the )?(?:last|that))?(?: (?:(${N}) )?(ball|balls|bid|sale))?`))) {
    return { command: 'undo', what: m[3]?.toLowerCase().replace('balls', 'ball') ?? '', count: num(m[1]) ?? 1 };
  }
  if (can.includes('bid')) {
    if ((m = is(`(?:team )?(.+?) bids? ${N}(?: (?:for|on) (.+))?`))) return { command: 'bid', team: m[1], amount: num(m[2]), player: m[3] ?? '' };
    if (is('sold')) return { command: 'sold' };
    if ((m = is('sold to (.+)'))) return { command: 'sold', team: m[1] };
    if (is('unsold|no bids?|nobody bids?|pass')) return { command: 'unsold' };
    if ((m = is('give (.+) to (.+)'))) return { command: 'give', player: m[1], team: m[2] };
  }
  if (can.includes('ball')) {
    if ((m = is('(.+?) won the toss(?:,? (?:and )?(?:(?:chose|choose|elected|decided) to |will )?(bat|bowl|field)(?: first)?)'))) return { command: 'toss', team: m[1], choice: /bat/i.test(m[2]) ? 'bat' : 'bowl' };
    if ((m = is(`${N}(?: runs?)?|(single|double)|(dot)(?: ball)?|(no) runs?`))) return { command: 'ball', kind: 'bat', runs: m[3] || m[4] ? 0 : num(m[1] ?? m[2]) };
    if ((m = is(`(?:a )?(wide|no[- ]?ball)(?: ball)?(?:,? ?(?:and|plus|\\+)? ?(?:they )?(?:ran |run )?${N}(?: runs?)?)?`))) return { command: 'ball', kind: /wide/i.test(m[1]) ? 'wide' : 'noball', runs: num(m[2]) ?? 0 };
    if ((m = is(`(?:${N} |a )?(leg[- ]?byes?|byes?)`))) return { command: 'ball', kind: /leg/i.test(m[2]) ? 'legbye' : 'bye', runs: num(m[1]) ?? 1 };
    if (is('(?:out,? )?(?:clean )?bowled(?: out)?')) return { command: 'ball', kind: 'bat', runs: 0, wicket: 'bowled' };
    if (is('(?:out,? )?lbw')) return { command: 'ball', kind: 'bat', runs: 0, wicket: 'lbw' };
    if ((m = is('(?:out,? )?(caught|stumped)(?: (?:out )?by (.+))?'))) return { command: 'ball', kind: 'bat', runs: 0, wicket: m[1].toLowerCase(), fielder: m[2] ?? '' };
    if ((m = is('(.+?) (?:will bowl|to bowl|is bowling|bowls)(?: (?:this|the next|next) over| next| now)?'))) return { command: 'bowler', player: m[1] };
    if ((m = is('(.+?) (?:(?:is|comes|will be) (?:in|in next|batting next|next)|(?:in )?next)|(.+?) (?:to|will) bat(?: next)?'))) return { command: 'batter', player: m[1] ?? m[2] };
    if ((m = is('(.+?) (?:and|&) (.+?) (?:to|will) open|(.+?) (?:and|&) (.+?) (?:are )?opening'))) return { command: 'openers', player: m[1] ?? m[3], player2: m[2] ?? m[4] };
  }
  if (can.includes('add_to_team') && (m = is('(?:add|put) (.+) (?:to|in|into) (.+)'))) {
    return { command: 'add_to_team', players: m[1].split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*/i).filter(Boolean), team: m[2] };
  }
  if (can.includes('settings')) {
    const got = {};
    const rest = t
      .replace(new RegExp(`${N} (?:players )(?:in each|per|a|each) team`, 'gi'), (_, n) => ((got.perTeam = num(n)), ''))
      .replace(new RegExp(`${N} overs? (?:per|for each|each) bowler|most overs (?:per bowler )?${N}`, 'gi'), (_, a, b) => ((got.maxOvers = num(a ?? b)), ''))
      .replace(new RegExp(`${N} teams?`, 'gi'), (_, n) => ((got.teams = num(n)), ''))
      .replace(new RegExp(`${N} overs?(?: (?:per|a|each) side| each)?`, 'gi'), (_, n) => ((got.overs = num(n)), ''))
      .replace(new RegExp(`${N} players?(?: in total| total)?`, 'gi'), (_, n) => ((got.totalPlayers = num(n)), ''))
      .replace(/\b(make it|make|set|change|to|we have|and|with|please|play)\b|[,&]/gi, '').trim();
    if (!rest && Object.keys(got).length) return { command: 'settings', ...got };
    if ((m = is('(?:remove|delete) (.+)'))) return { command: 'remove_player', player: m[1] };
    if ((m = is('(?:make )?(.+?) (?:is |as )?(?:the |a )?captain'))) return { command: 'captain', player: m[1] };
    if ((m = is(`(?:set )?(.+?)(?:'s)? (?:base )?price (?:is |to |at )?${N}`))) return { command: 'set_price', player: m[1], amount: num(m[2]) };
    // Ratings said as numbers: "Add Rahul, bat 4, bowl 2, field 3"
    if ((m = t.match(/^add ([^,\d]+?),? (?=(?:bat|bowl|keep|field))(.+)$/i))) {
      const c = { command: 'add_player', player: m[1], bat: 0, bowl: 0, keep: 0, field: 0 };
      const left = m[2].replace(/\b(bat|bowl|keep|field)(?:ting|ing)? ([0-5])\b/gi, (_, k, v) => ((c[k.toLowerCase()] = Number(v)), '')).replace(/\band\b|[,\s]/gi, '');
      if (!left) return c;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Names to ids. Throws UnclearError when something is missing or unknown.

export function resolve(c, state) {
  if (!allowedCommands(state).includes(c.command)) throw new UnclearError("That doesn't fit this screen.");
  const { players, teams } = state;
  const auction = state.auction ? A.buildAuction(state.auction) : null;
  const saved = state.phase === 'match' ? state.matches.find((m) => m.id === state.matchId) : null;
  const match = saved ? S.buildMatch(saved) : null;
  const inn = match && S.current(match);
  const side = (id) => S.teamOf(match, id).players;
  const int = (v) => (Number.isInteger(v) ? v : undefined);

  switch (c.command) {
    case 'settings': {
      const patch = {};
      for (const k of ['teams', 'overs', 'maxOvers', 'totalPlayers']) if (int(c[k]) !== undefined) patch[k] = c[k];
      if (int(c.perTeam) !== undefined) patch.totalPlayers = c.perTeam * (patch.teams ?? state.settings.teams);
      if (!Object.keys(patch).length) throw new UnclearError('Say what to change, for example "3 teams and 10 overs".');
      return { type: 'settings', patch };
    }
    case 'add_player': {
      const name = (c.player ?? '').trim();
      if (!name) throw new UnclearError("Say the player's name.");
      const rating = (v) => Math.min(5, Math.max(0, int(v) ?? 0));
      const old = players.find((p) => p.name.toLowerCase() === name.toLowerCase());
      return { type: 'savePlayer', player: { ...(old ? { id: old.id } : {}), name: name[0].toUpperCase() + name.slice(1), bat: rating(c.bat), bowl: rating(c.bowl), keep: rating(c.keep), field: rating(c.field) } };
    }
    case 'add_to_team': {
      const names = (Array.isArray(c.players) ? c.players : []).filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim()).map((n) => n[0].toUpperCase() + n.slice(1));
      if (!names.length) throw new UnclearError('Say who to add.');
      return { type: 'addToTeam', teamId: findTeam(c.team, teams, players).id, names };
    }
    case 'remove_player': return { type: 'removePlayer', playerId: find(c.player, players, 'a player').id };
    case 'set_price': {
      if (int(c.amount) === undefined) throw new UnclearError('Say the price as a number.');
      return { type: 'savePlayer', player: { ...find(c.player, players, 'a player'), priceOverride: c.amount } };
    }
    case 'captain': {
      const p = find(c.player, players, 'a player');
      const own = state.mode === 'direct' ? teams.find((t) => t.squad?.includes(p.id)) : teams.find((t) => !t.captainId);
      const team = c.team ? findTeam(c.team, teams, players) : own;
      if (!team && state.mode === 'direct') throw new UnclearError(`${p.name} is not in a team yet.`);
      if (!team) throw new UnclearError('Every team has a captain. Change one with the buttons.');
      return { type: 'captain', teamId: team.id, playerId: p.id };
    }
    case 'bid': {
      const team = findTeam(c.team, auction.teams, players);
      if (int(c.amount) === undefined) throw new UnclearError('Say how much the bid is.');
      if (!auction.lot) throw new UnclearError('No player is up for bidding now.');
      if (c.player && find(c.player, players, 'a player').id !== auction.lot.playerId) throw new UnclearError(`${auction.players[auction.lot.playerId].name} is up for bidding now.`);
      return { type: 'bid', teamId: team.id, amount: c.amount };
    }
    case 'sold': {
      const top = auction.lot?.bids.at(-1);
      if (c.team && top && findTeam(c.team, auction.teams, players).id !== top.teamId) throw new UnclearError(`${auction.teams.find((t) => t.id === top.teamId).name} has the highest bid.`);
      return { type: 'sold' };
    }
    case 'unsold': return { type: 'unsold' };
    case 'give': {
      const p = find(c.player, auction.unsold.map((id) => auction.players[id]), 'a leftover player');
      return { type: 'give', playerId: p.id, teamId: c.team ? findTeam(c.team, auction.teams, players).id : undefined };
    }
    case 'undo': {
      if (state.phase === 'match') return c.what === 'ball' ? { type: 'undoMatch', balls: Math.max(1, int(c.count) || 1) } : { type: 'undoMatch' };
      const last = state.auction.events.at(-1)?.type;
      return { type: c.what === 'sale' || !['bid', 'reopen'].includes(last) ? 'undoSale' : 'undoBid' };
    }
    case 'toss': {
      if (!['bat', 'bowl'].includes(c.choice)) throw new UnclearError('Say if they bat or bowl first.');
      return { type: 'toss', winner: findTeam(c.team, match.teams, players).id, choice: c.choice };
    }
    case 'bowler':
    case 'batter':
    case 'openers': {
      if (!inn) throw new UnclearError('Record the toss first.');
      const list = side(c.command === 'bowler' ? inn.bowling : inn.batting);
      const what = c.command === 'bowler' ? 'a bowler' : 'a batter';
      if (c.command !== 'openers') return { type: c.command, playerId: find(c.player, list, what).id };
      return { type: 'openers', striker: find(c.player, list, what).id, nonStriker: find(c.player2, list, what).id };
    }
    case 'ball': {
      if (!inn) throw new UnclearError('Record the toss first.');
      const e = { type: 'ball', kind: c.kind || 'bat', runs: int(c.runs) ?? 0 };
      if (e.kind === 'noball' && ['bye', 'legbye'].includes(c.runsAs)) e.runsAs = c.runsAs;
      if (c.wicket && c.wicket !== 'none') {
        if (!Object.hasOwn(S.WICKETS, c.wicket)) throw new UnclearError('Say how the batter was out.');
        e.wicket = { how: c.wicket };
        if (c.fielder) e.wicket.fielder = find(c.fielder, side(inn.bowling), 'a fielder').id;
        if (c.wicket === 'runout') {
          if (!c.player || !['striker', 'nonStriker'].includes(c.end)) throw new UnclearError('For a run out, use the Wicket button so you can choose who was out and at which end.');
          e.wicket.out = find(c.player, inn.batters.filter((b) => [inn.striker, inn.nonStriker].includes(b.id)).map((b) => ({ id: b.id, name: match.names[b.id] })), 'a batter who is in').id;
          e.wicket.end = c.end;
        }
      }
      return e;
    }
    default: throw new UnclearError("I didn't understand that.");
  }
}

// ---------------------------------------------------------------------------
// "I understood": try the actions on a copy and describe what would change.

const money = (n) => n.toLocaleString('en-IN');

export function preview(state, list) {
  let after = state;
  const actions = [];
  const cards = [];
  let warning = null;
  for (const a of list) {
    const before = after;
    let action = a;
    try {
      after = applyActions(before, [a]);
    } catch (err) {
      if (!(err instanceof RuleError) || !err.confirm) throw err;
      warning = err.message;
      action = { ...a, confirm: true };
      after = applyActions(before, [action]);
    }
    actions.push(action);
    cards.push(describe(before, after, action));
  }
  if (cards.length === 1) return { actions, warning, ...cards[0] };
  return { actions, warning, title: `${cards.length} changes`, rows: cards.map((c, i) => [`${i + 1}. ${c.title}`, c.short ?? '']) };
}

function describe(before, after, a) {
  const names = Object.fromEntries(after.players.concat(before.players).map((p) => [p.id, p.name]));
  if (a.type === 'addToTeam') return { title: `${after.teams.find((t) => t.id === a.teamId).name} gets ${a.names.length === 1 ? a.names[0] : `${a.names.length} players`}`, rows: a.names.length === 1 ? [] : a.names.map((n, i) => [`${i + 1}`, n]) };
  if (a.type === 'savePlayer') {
    const p = after.players.find((x) => x.name === a.player.name) ?? a.player;
    return { title: p.name, short: money(basePrice(p)), player: a.player, rows: [['Role', roleOf(p)], ['Base price', money(basePrice(p))]] };
  }
  if (a.type === 'settings') {
    const label = { teams: 'Teams', totalPlayers: 'Total players', overs: 'Overs per side', maxOvers: 'Most overs per bowler' };
    return { title: 'Change the match', rows: Object.keys(a.patch).map((k) => [label[k], `${before.settings[k]} → ${after.settings[k]}`]) };
  }
  if (a.type === 'removePlayer') return { title: `Remove ${names[a.playerId]}`, rows: [['Players left', `${after.players.length}`]] };
  if (a.type === 'captain') return { title: `${names[a.playerId]} is a captain`, rows: [['Team', after.teams.find((t) => t.id === a.teamId).name]] };
  if (['bid', 'sold', 'unsold', 'give', 'undoBid', 'undoSale'].includes(a.type)) {
    const [x, y] = [A.buildAuction(before.auction), A.buildAuction(after.auction)];
    const team = (s, id) => s.teams.find((t) => t.id === id);
    if (a.type === 'bid') return { title: `${team(y, a.teamId).name} bids ${money(a.amount)}`, rows: [['Player', names[y.lot.playerId]], ['Highest allowed bid', money(A.highestBid(x, team(x, a.teamId), y.lot.playerId))]] };
    if (a.type === 'unsold') return { title: `${names[x.lot.playerId]} is unsold`, rows: [['What happens', 'Comes back in the last round']] };
    if (a.type === 'undoBid') return { title: 'Undo the last bid', rows: [] };
    if (a.type === 'undoSale') return { title: 'Undo the last sale', rows: y.lot ? [['Back to', names[y.lot.playerId]]] : [] };
    const buyer = y.teams.find((t) => t.bought.length > team(x, t.id).bought.length);
    const got = buyer.bought.at(-1);
    return { title: `${names[got.id]} joins ${buyer.name}`, rows: [['Price', money(got.price)], ['Money left', money(buyer.money)]] };
  }
  if (before.phase !== 'match' || after.phase !== 'match') return { title: 'Save this', rows: [] };
  const build = (s) => S.buildMatch(s.matches.find((m) => m.id === s.matchId));
  const [x, y] = [build(before), build(after)];
  const inn = S.current(y);
  const score = inn && `${inn.runs}/${inn.wickets}`;
  const n = y.names;
  if (a.type === 'toss') return { title: `${S.teamOf(y, a.winner).name} won the toss`, rows: [['They', a.choice === 'bat' ? 'Bat first' : 'Bowl first']] };
  if (a.type === 'bowler') return { title: `${n[a.playerId]} to bowl`, rows: [['Over', `${inn.overs.length}`], ['Overs left after this', `${S.oversLeft(x, S.current(x), a.playerId) - 1}`]] };
  if (a.type === 'batter') return { title: `${n[a.playerId]} is in`, rows: [['On strike', n[inn.striker]]] };
  if (a.type === 'openers') return { title: `${n[a.striker]} and ${n[a.nonStriker]} open`, rows: [['On strike', n[a.striker]]] };
  if (a.type === 'undoMatch') return { title: a.balls > 1 ? `Undo ${a.balls} balls` : a.balls ? 'Undo the last ball' : 'Undo the last step', rows: [], ...(score ? { footer: ['New score', score] } : {}) };
  if (a.type === 'ball') {
    const extras = (i) => Object.values(i.extras).reduce((p, q) => p + q, 0);
    const was = S.current(x);
    const plural = (r) => `${r} ${r === 1 ? 'run' : 'runs'}`;
    let title = { bat: a.runs ? plural(a.runs) : 'No run', wide: 'Wide', noball: 'No ball', bye: `${a.runs} ${a.runs === 1 ? 'bye' : 'byes'}`, legbye: `${a.runs} ${a.runs === 1 ? 'leg bye' : 'leg byes'}` }[a.kind];
    if ((a.kind === 'wide' || a.kind === 'noball') && a.runs) title += ` + ${plural(a.runs)}`;
    const rows = [];
    if (a.wicket) {
      const outId = a.wicket.out ?? was.striker;
      title = `${S.WICKETS[a.wicket.how]}${a.runs || a.kind !== 'bat' ? `, ${title.toLowerCase()}` : ''}`;
      rows.push(['Out', `${n[outId]} (${S.outText(y, inn.batters.find((b) => b.id === outId))})`]);
    }
    if (extras(inn) > extras(was)) rows.push(['Extra runs', `${extras(inn) - extras(was)}`]);
    rows.push(['Ball counted?', a.kind === 'wide' || a.kind === 'noball' ? 'No, bowl it again' : 'Yes']);
    if (y.phase === 'play') rows.push(['On strike now', inn.striker ? n[inn.striker] : 'The new batter']);
    if (y.result) rows.push(['Result', y.result.text]);
    return { title, rows, footer: ['New score', score] };
  }
  return { title: 'Save this', rows: [] };
}
