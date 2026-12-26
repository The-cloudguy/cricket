// The whole app as one saved object plus the actions that change it.
// Buttons, typed text and speech all end up here, so the rules live in one place.
import { RuleError, ROLES, SKILLS, basePrice, defaultLimits, priceParts, roleOf, shuffle, skillPrice, skillRole, sum } from './rules.js';
import * as A from './auction.js';
import * as S from './scoring.js';
import * as T from './tournament.js';
import { matchRanking, matchResult } from './stats.js';

export const LIMITS = { teams: [2, 10], totalPlayers: [4, 200], overs: [1, 50], maxOvers: [1, 50], extraPct: [0, 500], step: [1, 10000] };

export function newState() {
  return {
    version: 1,
    // How teams are made: 'auction', or 'direct' when the names are typed straight into teams.
    // Until one is chosen the start page is shown.
    mode: null,
    phase: 'setup', // auction: setup | players | ready | auction. direct: squads | teams. Both: match
    settings: { teams: 2, totalPlayers: 16, overs: 8, maxOvers: 2, extraPct: 25, step: 20, limits: {} },
    teams: makeTeams(2),
    players: [],
    nextId: 1,
    auction: null,
    matches: [],
    matchId: null,
    tournament: null,
  };
}

function makeTeams(n, old = []) {
  return Array.from({ length: n }, (_, i) => old[i] ?? { id: `t${i + 1}`, name: `Team ${i + 1}`, named: false, captainId: null });
}
/** Player ids typed into a team, for teams made without an auction. */
const squadOf = (t) => t.squad ?? [];
const isDirect = (s) => s.mode === 'direct';
/** Who takes part in the auction. The list can hold more people than play today. */
const playing = (s) => s.players.filter((p) => !p.out);
const roomFor = (s) => { s.settings.totalPlayers = Math.max(s.settings.totalPlayers, s.settings.teams * 2, playing(s).length); };

const whole = (v, [lo, hi], label) => {
  if (!Number.isInteger(v) || v < lo || v > hi) throw new RuleError(`${label} must be a whole number from ${lo} to ${hi}.`);
  return v;
};
const cleanName = (v, label) => {
  const name = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (!name) throw new RuleError(`${label} is missing.`);
  if (name.length > 24) throw new RuleError(`${label} is too long. Use up to 24 letters.`);
  return name;
};
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const playerOf = (s, id) => {
  const p = s.players.find((x) => x.id === id);
  if (!p) throw new RuleError('That player is not in the list.');
  return p;
};
const teamOf = (s, id) => {
  const t = s.teams.find((x) => x.id === id);
  if (!t) throw new RuleError('That team is not in the list.');
  return t;
};
const beforeAuction = (s) => {
  if (s.auction) throw new RuleError('The auction has started. Start it again to change teams or players.');
};
const inAuction = (s) => {
  if (s.phase !== 'auction') throw new RuleError('The auction is not open now.');
};
const nowMatch = (s) => {
  const m = s.phase === 'match' && s.matches.find((x) => x.id === s.matchId);
  if (!m) throw new RuleError('Start a match first.');
  return m;
};
const matchOf = (s, id) => {
  const m = s.matches.find((x) => x.id === id);
  if (!m) throw new RuleError('That match is not saved.');
  return m;
};
/** The match itself, or the match its Super Over belongs to. */
const mainMatch = (s, m) => (m.superOf ? matchOf(s, m.superOf) : m);
const fixtureOf = (s, id) => s.tournament?.fixtures.find((f) => f.id === id);
/** A result can't change once a later match in the tournament depends on it. */
function changeable(s, fixtureId) {
  if (!fixtureOf(s, fixtureId)) return;
  const later = T.blockedBy(T.buildTournament(s), fixtureId);
  if (later) throw new RuleError(`${later.label} already depends on this result. Delete ${later.label} first.`);
}
/** The finished teams, however they were made: [{id, name, captainId, players: [{id, name}]}]. */
function readyTeams(s) {
  if (isDirect(s)) {
    const small = s.teams.filter((t) => squadOf(t).length < 2);
    if (small.length) throw new RuleError(`Add at least 2 players to ${A.listNames(small.map((t) => t.name))}.`);
    return s.teams.map((t) => ({ id: t.id, name: t.name, captainId: t.captainId, players: squadOf(t).map((id) => ({ id, name: playerOf(s, id).name })) }));
  }
  const auction = s.auction && A.buildAuction(s.auction);
  if (!auction || !A.isDone(auction)) throw new RuleError('Finish the auction first.');
  return auction.teams.map((t) => ({ id: t.id, name: t.name, captainId: t.captainId, players: [t.captainId, ...t.bought.map((x) => x.id)].map((id) => ({ id, name: auction.players[id].name })) }));
}
/** Where the teams, matches and tournament are shown. */
const hub = (s) => (isDirect(s) ? 'teams' : 'auction');
const directOnly = (s) => { if (!isDirect(s)) throw new RuleError('These teams come from the auction.'); };
/** Take a player out of every team, then put them in one, or in none. */
function place(s, id, teamId) {
  for (const t of s.teams) if (squadOf(t).includes(id) && t.id !== teamId) {
    t.squad = t.squad.filter((x) => x !== id);
    if (t.captainId === id) t.captainId = null;
  }
  const team = teamId && teamOf(s, teamId);
  if (team && !squadOf(team).includes(id)) team.squad = [...squadOf(team), id];
}
const GENDERS = ['man', 'woman'];
export const LOOKS = 12;

const ask = (a, text) => { if (!a.confirm) throw new RuleError(text, { confirm: true }); };

const SETTING_NAMES = { teams: 'Teams', totalPlayers: 'Total players', overs: 'Overs per side', maxOvers: 'Most overs per bowler', extraPct: 'Extra bidding money', step: 'Bid step' };

// Starting something new never throws away what was played: it is put aside under Past tournaments.
const hasBall = (m) => m.events.some((e) => e.type === 'ball');
function played(s, onlyCup) {
  const inCup = new Set(s.tournament?.fixtures.map((f) => f.id));
  const ofCup = (m) => inCup.has(mainMatch(s, m).fixtureId);
  const cup = s.matches.filter(ofCup);
  const other = s.matches.filter((m) => !ofCup(m));
  return { cup, other, keepCup: !!s.tournament && (cup.some(hasBall) || s.tournament.fixtures.some((f) => f.noResult)), keepOther: !onlyCup && other.some(hasBall) };
}
function asideText(s, onlyCup) {
  const { keepCup, keepOther } = played(s, onlyCup);
  if (!keepCup && !keepOther) return '';
  const what = keepCup ? `The ${s.tournament.teams.length === 2 ? 'series' : 'tournament'} with its matches` : 'What you have played';
  const open = keepCup && !T.buildTournament(s).champion;
  return `${what} moves to Past tournaments${open ? ', where you can continue it later' : ''}. `;
}
function putAside(s, { now, kept }, onlyCup) {
  const { cup, other, keepCup, keepOther } = played(s, onlyCup);
  const keep = (tournament, matches) => {
    const used = new Set([...s.teams.flatMap((t) => [t.captainId, ...squadOf(t)]), ...Object.keys(s.auction?.setup.players ?? {}), ...matches.flatMap((m) => m.setup.teams.flatMap((t) => t.players.map((p) => p.id)))]);
    const since = Date.parse(matches[0]?.startedAt ?? tournament.drawnAt).toString(36);
    kept.push({ id: `${tournament?.id ?? matches[0].id}-${since}`, savedAt: now.toISOString(), state: structuredClone({ ...s, players: s.players.filter((p) => used.has(p.id)), tournament, matches, matchId: null, phase: s.auction ? 'auction' : 'teams' }) });
  };
  if (keepOther) keep(null, other);
  if (keepCup) keep(s.tournament, cup);
  Object.assign(s, { matches: onlyCup ? other : [], tournament: null });
  if (!s.matches.some((m) => m.id === s.matchId)) {
    s.matchId = null;
    if (s.phase === 'match') s.phase = hub(s);
  }
}

const actions = {
  settings(s, a) {
    const patch = a.patch ?? {};
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'limits') continue;
      if (!Object.hasOwn(SETTING_NAMES, key)) throw new RuleError('That setting does not exist.');
      if (!['overs', 'maxOvers'].includes(key)) beforeAuction(s);
      s.settings[key] = whole(value, LIMITS[key], SETTING_NAMES[key]);
    }
    if (patch.limits) {
      beforeAuction(s);
      for (const [role, value] of Object.entries(patch.limits)) {
        if (!ROLES.includes(role)) throw new RuleError('That role does not exist.');
        if (value === null) delete s.settings.limits[role];
        else s.settings.limits[role] = whole(value, [0, 50], 'A role limit');
      }
    }
    if (patch.teams && s.tournament) throw new RuleError('Remove the draw before changing how many teams there are.');
    if (patch.teams) s.teams = makeTeams(patch.teams, s.teams).slice(0, patch.teams);
    // Every team needs a captain and at least one more player.
    roomFor(s);
  },
  /** The start page: hold an auction, or type the teams and go straight to the scoring. */
  choose(s, a) {
    if (!['auction', 'direct'].includes(a.mode)) throw new RuleError('Choose an auction or a match.');
    beforeAuction(s);
    if (s.matches.length) throw new RuleError('Matches have been played with these teams. Start again from More first.');
    s.mode = a.mode;
    s.phase = 'squads';
    if (isDirect(s)) {
      for (const t of s.teams) if (t.captainId) place(s, t.captainId, t.id);
      return;
    }
    for (const t of s.teams) if (t.captainId) delete playerOf(s, t.captainId).out;
    // Plan for the players in the list, if there are enough of them for an auction.
    const enough = playing(s).length >= s.teams.length * 2;
    if (enough) s.settings.totalPlayers = playing(s).length;
    s.phase = enough && s.teams.every((t) => t.captainId) ? 'ready' : 'setup';
  },
  go(s, a) {
    if (a.to === 'home') {
      beforeAuction(s);
      if (s.matches.length || s.tournament) throw new RuleError('Matches have been played with these teams. Start again from More first.');
      s.mode = null;
      s.phase = 'setup';
      return;
    }
    if (['squads', 'teams'].includes(a.to)) {
      directOnly(s);
      if (a.to === 'teams') readyTeams(s);
      s.phase = a.to;
      return;
    }
    if (isDirect(s)) throw new RuleError('That screen is for auctions.');
    beforeAuction(s);
    if (!['setup', 'players', 'ready'].includes(a.to)) throw new RuleError('That screen does not exist.');
    s.phase = a.to;
  },
  savePlayer(s, a) {
    beforeAuction(s);
    const p = a.player ?? {};
    const name = cleanName(p.name, "The player's name");
    if (s.players.some((x) => x.id !== p.id && same(x.name, name))) throw new RuleError(`There is already a player called ${name}. Add a surname or number.`);
    const next = { id: p.id, name };
    for (const k of SKILLS) next[k] = whole(p[k] ?? 0, [0, 5], 'A rating');
    if (p.roleOverride && ROLES.includes(p.roleOverride) && p.roleOverride !== skillRole(next)) next.roleOverride = p.roleOverride;
    if (p.priceOverride != null) next.priceOverride = whole(p.priceOverride, [1, 1000000], 'A price');
    const old = p.id ? playerOf(s, p.id) : null;
    const gender = p.gender === undefined ? old?.gender : p.gender; // left out means no change
    if (GENDERS.includes(gender)) next.gender = gender;
    const look = p.look === undefined ? old?.look : p.look;
    if (look !== undefined) next.look = whole(look, [0, LOOKS - 1], 'The look');
    if (old) {
      if (old.out) next.out = true;
      s.players[s.players.indexOf(old)] = next;
    } else {
      if (s.players.length >= LIMITS.totalPlayers[1]) throw new RuleError('That is the most players the app can hold.');
      next.id = `p${s.nextId++}`;
      s.players.push(next);
    }
    roomFor(s);
    if (isDirect(s)) {
      if (a.teamId !== undefined) place(s, next.id, a.teamId);
      // A corrected name is corrected in the scorecards too.
      for (const m of s.matches) for (const t of m.setup.teams) for (const x of t.players) if (x.id === next.id) x.name = name;
    }
    renameTeams(s);
  },
  /** Type names straight into a team. New names become players; ratings can be added later or never. */
  addToTeam(s, a) {
    directOnly(s);
    const team = teamOf(s, a.teamId);
    if (!Array.isArray(a.names) || !a.names.length || a.names.length > 50) throw new RuleError('Type at least one name.');
    for (const raw of a.names) {
      const name = cleanName(raw, "The player's name");
      let p = s.players.find((x) => same(x.name, name));
      const now = p && s.teams.find((t) => squadOf(t).includes(p.id));
      if (now) throw new RuleError(`${p.name} is already in ${now.name}. Add a surname or number if this is someone else.`);
      if (!p) {
        if (s.players.length >= LIMITS.totalPlayers[1]) throw new RuleError('That is the most players the app can hold.');
        p = { id: `p${s.nextId++}`, name, bat: 0, bowl: 0, keep: 0, field: 0 };
        s.players.push(p);
      }
      place(s, p.id, team.id);
    }
    roomFor(s);
  },
  /** Leave someone out of this auction, or bring them back. They stay in the list. */
  playing(s, a) {
    beforeAuction(s);
    const p = playerOf(s, a.playerId);
    const planned = s.settings.totalPlayers === playing(s).length;
    if (a.value) delete p.out; else p.out = true;
    if (p.out) for (const t of s.teams) if (t.captainId === p.id) t.captainId = null;
    if (planned) s.settings.totalPlayers = playing(s).length;
    roomFor(s);
    renameTeams(s);
  },
  clearPlayers(s, a) {
    beforeAuction(s);
    if (s.matches.length || s.tournament) throw new RuleError('These players are in a match or a draw. Start again from More first.');
    ask(a, `This deletes all ${s.players.length} players from your list, with their skills and avatars. It can't be undone.`);
    s.players = [];
    for (const t of s.teams) { t.captainId = null; delete t.squad; }
    renameTeams(s);
  },
  // How the player is drawn and named in awards. Never touches prices or teams, so it works at any time.
  avatar(s, a) {
    const p = playerOf(s, a.playerId);
    if (a.gender !== undefined) {
      if (a.gender !== null && !GENDERS.includes(a.gender)) throw new RuleError('Choose man, woman or not set.');
      if (a.gender) p.gender = a.gender; else delete p.gender;
    }
    if (a.look !== undefined) p.look = whole(a.look, [0, LOOKS - 1], 'The look');
  },
  removePlayer(s, a) {
    beforeAuction(s);
    const p = playerOf(s, a.playerId);
    if (s.matches.some((m) => m.setup.teams.some((t) => t.players.some((x) => x.id === p.id)))) throw new RuleError(`${p.name} has played a match. Choose "No team" instead, so the scorecards stay right.`);
    place(s, p.id, null);
    s.players = s.players.filter((x) => x !== p);
    for (const t of s.teams) if (t.captainId === p.id) t.captainId = null;
    renameTeams(s);
  },
  captain(s, a) {
    beforeAuction(s);
    const team = teamOf(s, a.teamId);
    if (a.playerId !== null) {
      delete playerOf(s, a.playerId).out;
      roomFor(s);
      for (const t of s.teams) if (t.captainId === a.playerId) t.captainId = null;
      if (isDirect(s)) place(s, a.playerId, team.id);
    }
    team.captainId = a.playerId;
    renameTeams(s);
  },
  renameTeam(s, a) {
    beforeAuction(s);
    const team = teamOf(s, a.teamId);
    const name = cleanName(a.name, 'The team name');
    if (s.teams.some((t) => t !== team && same(t.name, name))) throw new RuleError(`There is already a ${name}.`);
    team.name = name;
    team.named = true;
    renameTeams(s);
  },
  startAuction(s, a, { random }) {
    beforeAuction(s);
    if (isDirect(s)) throw new RuleError('These teams were made without an auction.');
    const missing = s.teams.filter((t) => !t.captainId);
    if (missing.length) throw new RuleError(`Choose a captain for ${A.listNames(missing.map((t) => t.name))}.`);
    if (playing(s).length < s.teams.length * 2) throw new RuleError(`Add at least ${s.teams.length * 2} players for ${s.teams.length} teams.`);
    const caps = new Set(s.teams.map((t) => t.captainId));
    const order = shuffle(playing(s).filter((p) => !caps.has(p.id)).map((p) => p.id), random);
    const { extraPct, step, limits } = s.settings;
    s.auction = A.createAuction({ players: playing(s), teams: s.teams, order, extraPct, step, limits });
    s.phase = 'auction';
  },
  bid(s, a) { inAuction(s); s.auction = A.addAuctionEvent(s.auction, { type: 'bid', teamId: a.teamId, amount: a.amount }); },
  sold(s) { inAuction(s); s.auction = A.addAuctionEvent(s.auction, { type: 'sold' }); },
  unsold(s) { inAuction(s); s.auction = A.addAuctionEvent(s.auction, { type: 'unsold' }); },
  give(s, a) { inAuction(s); s.auction = A.addAuctionEvent(s.auction, { type: 'give', playerId: a.playerId, teamId: a.teamId }); },
  reopen(s, a) { inAuction(s); s.auction = A.addAuctionEvent(s.auction, { type: 'reopen', playerId: a.playerId }); },
  undoBid(s) { inAuction(s); s.auction = A.undoBid(s.auction); },
  undoSale(s, a) {
    inAuction(s);
    if (s.matches.length) throw new RuleError('A match has been played with these teams, so the sales are final.');
    s.auction = A.undoSale(s.auction);
  },
  restartAuction(s, a, ctx) {
    if (!s.auction) throw new RuleError('The auction has not started.');
    ask(a, `This clears every sale. ${asideText(s)}Players, ratings and saved Excel files stay.`);
    putAside(s, ctx);
    Object.assign(s, { auction: null, matches: [], matchId: null, tournament: null, phase: 'ready' });
  },
  /** Back to the start page, with the same teams or with new ones. The list of players always stays. */
  newGame(s, a, ctx) {
    ask(a, `${a.keepTeams ? 'This starts again with the same teams.' : `This clears the teams${s.auction ? ' and the auction' : ''}.`} ${asideText(s)}Your players and saved Excel files stay.`);
    putAside(s, ctx);
    const fresh = newState();
    Object.assign(fresh, { players: s.players, nextId: s.nextId });
    if (a.keepTeams) {
      // Teams that were bought in an auction can be used again without one.
      const auction = s.auction && A.buildAuction(s.auction);
      if (auction && A.isDone(auction)) for (const t of s.teams) t.squad = readyTeams({ ...s, mode: 'auction' }).find((x) => x.id === t.id).players.map((p) => p.id);
      Object.assign(fresh, { settings: s.settings, teams: s.teams });
    } else for (const p of fresh.players) delete p.out;
    roomFor(fresh);
    for (const k of Object.keys(s)) delete s[k];
    Object.assign(s, fresh);
  },
  startMatch(s, a, { now }) {
    const ready = readyTeams(s);
    let ids = [a.a, a.b];
    const f = a.fixtureId === undefined ? null : T.buildTournament(s)?.fixtures.find((x) => x.id === a.fixtureId);
    if (a.fixtureId !== undefined) {
      if (!f) throw new RuleError('That match is not in the draw.');
      if (f.status === 'waiting') throw new RuleError('The teams for this match are not known yet.');
      if (f.status !== 'todo') throw new RuleError('That match has already started.');
      ids = [f.a, f.b];
    }
    if (ids[0] === ids[1]) throw new RuleError('Choose two different teams.');
    const id = `m${s.nextId++}`;
    s.matches.push({ id, startedAt: now.toISOString(), ...(f ? { fixtureId: f.id, label: f.label } : {}), ...S.createMatch({ teams: ids.map((x) => ready.find((t) => t.id === x)).map((t) => { if (!t) throw new RuleError('Choose two teams.'); return { id: t.id, name: t.name, players: t.players }; }), overs: s.settings.overs, maxOvers: s.settings.maxOvers }) });
    s.matchId = id;
    s.phase = 'match';
  },
  /** One more over each after a tie. Whoever batted second bats first; two wickets end it. */
  superOver(s, a, { now }) {
    const main = mainMatch(s, nowMatch(s));
    const r = matchResult(s, main);
    if (!r?.tied || r.winner) throw new RuleError('A Super Over is only for a tied match.');
    const f = fixtureOf(s, main.fixtureId);
    if (f?.noResult) throw new RuleError('This tie has been accepted. Take that back first.');
    const last = s.matches.filter((m) => m.superOf === main.id).at(-1) ?? main;
    const built = S.buildMatch(last);
    if (!built.result) throw new RuleError('A Super Over is already being played.');
    const id = `m${s.nextId++}`;
    s.matches.push({ id, startedAt: now.toISOString(), superOf: main.id, label: 'Super Over', ...S.createMatch({ teams: main.setup.teams, overs: 1, maxOvers: 1, batFirst: built.innings[1].batting, wickets: 2 }) });
    s.matchId = id;
  },
  /** The organiser's own choice for player of the match. null goes back to the app's choice. */
  award(s, a) {
    const m = mainMatch(s, matchOf(s, a.matchId));
    if (!matchResult(s, m)) throw new RuleError('Finish the match first.');
    if (a.playerId === null) { delete m.award; return; }
    if (!m.setup.teams.some((t) => t.players.some((p) => p.id === a.playerId))) throw new RuleError('Choose someone who was in this match.');
    m.award = a.playerId;
  },
  draw(s, a, ctx) {
    const { random, now } = ctx;
    const ready = readyTeams(s);
    if (s.phase === 'match') throw new RuleError('Go back to the teams first.');
    if (s.tournament && T.buildTournament(s).started) {
      ask(a, `This makes a new draw with an empty table. ${asideText(s, true)}Saved Excel files stay.`);
      putAside(s, ctx, true);
    }
    s.tournament = T.createTournament({ id: `c${s.nextId++}`, teams: ready, legs: a.legs, playoffs: a.playoffs, random, now });
  },
  removeDraw(s, a, ctx) {
    if (!s.tournament) throw new RuleError('There is no tournament.');
    if (T.buildTournament(s).started) {
      ask(a, `This removes the draw. ${asideText(s, true)}Saved Excel files stay.`);
      putAside(s, ctx, true);
    }
    s.tournament = null;
  },
  /** Go on with a tournament that was put aside. What is on now is put aside in its place. */
  bringBack(s, a, ctx) {
    const kept = ctx.past?.get(a.id);
    if (!kept) throw new RuleError('That tournament is not in the list any more.');
    const old = structuredClone(kept.state);
    if (old.tournament ? T.buildTournament(old).champion : !old.matches.some((m) => !m.superOf && !matchResult(old, m))) throw new RuleError('That one is finished, so there is nothing left to play.');
    if (s.auction || s.matches.length || s.tournament) ask(a, `This opens the one you chose. ${asideText(s) || (s.auction ? 'The auction you have now is cleared. ' : 'The draw you have now is cleared. ')}Your players stay.`);
    putAside(s, ctx);
    // Today's list of players stays as it is. Anyone deleted since then comes back.
    const players = [...s.players];
    for (const p of old.players) {
      if (players.some((x) => x.id === p.id)) continue;
      let n = 1;
      const next = () => (n === 1 ? p.name : `${p.name.slice(0, 20)} ${n}`);
      while (players.some((x) => same(x.name, next()))) n += 1;
      players.push({ ...p, name: next() });
    }
    if (players.length > LIMITS.totalPlayers[1]) throw new RuleError(`Your list would have more than ${LIMITS.totalPlayers[1]} players. Delete a few first.`);
    const nextId = Math.max(s.nextId, old.nextId);
    for (const k of Object.keys(s)) delete s[k];
    Object.assign(s, old, { players, nextId, matchId: null, phase: old.auction ? 'auction' : 'teams' });
    ctx.dropped.push(a.id);
  },
  deletePast(s, a, ctx) {
    if (!ctx.past?.get(a.id)) throw new RuleError('That tournament is not in the list any more.');
    ask(a, "This deletes it with all its scorecards, and takes it out of the career numbers. It can't be undone. Saved Excel files stay.");
    ctx.dropped.push(a.id);
  },
  /** No play possible, or a tie that stands: a point each, or the higher team goes through in the playoffs.
   * A knockout has no table, so there the organiser says who goes `through`. */
  noResult(s, a) {
    const f = fixtureOf(s, a.fixtureId) && T.buildTournament(s).fixtures.find((x) => x.id === a.fixtureId);
    if (!f) throw new RuleError('That match is not in the draw.');
    if (f.status === 'waiting') throw new RuleError('The teams for this match are not known yet.');
    if (f.status === 'done') throw new RuleError('That match already has a result.');
    const tie = f.status === 'tied';
    if (s.tournament.playoffs === 'knockout') {
      if (![f.a, f.b].includes(a.through)) throw new RuleError('Choose which team goes through.');
      fixtureOf(s, a.fixtureId).through = a.through;
    } else ask(a, f.stage === 'league' ? `${tie ? 'The tie stands' : 'The match ends with no result'}, and each team gets 1 point.` : `${tie ? 'There is no Super Over' : 'The match ends with no result'}, so the team that finished higher in the table goes through.`);
    fixtureOf(s, a.fixtureId).noResult = true;
    if (s.phase === 'match') s.phase = hub(s);
  },
  resume(s, a) {
    const f = fixtureOf(s, a.fixtureId);
    if (!f?.noResult) throw new RuleError('There is nothing to take back.');
    changeable(s, f.id);
    delete f.noResult;
    delete f.through;
  },
  openMatch(s, a) {
    s.matchId = matchOf(s, a.matchId).id;
    s.phase = 'match';
  },
  showTeams(s) {
    if (!s.auction && !isDirect(s)) throw new RuleError('Finish the auction first.');
    s.phase = hub(s);
  },
  removeMatch(s, a) {
    const m = matchOf(s, a.matchId);
    const main = mainMatch(s, m);
    if (main.fixtureId) changeable(s, main.fixtureId);
    ask(a, m.superOf ? 'This deletes the Super Over, so the match is tied again.' : 'This deletes the match and its score. If it was saved to Excel, that file stays.');
    s.matches = s.matches.filter((x) => x !== m && x.superOf !== m.id);
    if (m.superOf) delete main.award;
    else if (fixtureOf(s, m.fixtureId)) for (const k of ['noResult', 'through']) delete fixtureOf(s, m.fixtureId)[k];
    if (!s.matches.some((x) => x.id === s.matchId)) {
      s.matchId = m.superOf ? main.id : null;
      if (!m.superOf) s.phase = hub(s);
    }
  },
  undoMatch(s, a) {
    const m = nowMatch(s);
    if (s.matches.some((x) => x.superOf === m.id)) throw new RuleError('This match has a Super Over. Delete the Super Over first.');
    const main = mainMatch(s, m);
    if (matchResult(s, main)) {
      if (main.fixtureId) changeable(s, main.fixtureId);
      delete main.award;
    }
    notEnded(s, main);
    const balls = a.balls ? whole(a.balls, [1, 999], 'The number of balls') : 0;
    Object.assign(m, S.undoMatch(m, balls));
  },
};
function notEnded(s, main) {
  if (fixtureOf(s, main.fixtureId)?.noResult) throw new RuleError('This match was ended without a winner. Take that back on the matches screen first.');
}
// Scoring events pass straight through; only the fields each one uses are kept.
const SCORING = {
  toss: (a) => ({ winner: a.winner, choice: a.choice }),
  openers: (a) => ({ striker: a.striker, nonStriker: a.nonStriker }),
  bowler: (a) => ({ playerId: a.playerId }),
  batter: (a) => ({ playerId: a.playerId }),
  limit: (a) => ({ value: a.value }),
  secondInnings: () => ({}),
  ball: (a) => {
    const e = S.checkBall(a);
    const out = { kind: e.kind, runs: e.runs };
    if (e.runsAs && e.runsAs !== 'bat') out.runsAs = e.runsAs;
    if (e.wicket) {
      out.wicket = { how: e.wicket.how };
      for (const k of ['out', 'end', 'fielder']) if (e.wicket[k]) out.wicket[k] = e.wicket[k];
    }
    return out;
  },
};
for (const [type, pickFields] of Object.entries(SCORING)) {
  actions[type] = (s, a) => {
    const m = nowMatch(s);
    notEnded(s, mainMatch(s, m));
    Object.assign(m, S.addMatchEvent(m, { type, ...pickFields(a) }, { confirm: a.confirm }));
  };
}

/** Teams nobody has named are called after their captain, or numbered. No two teams ever share a name. */
function renameTeams(s) {
  const used = s.teams.filter((t) => t.named).map((t) => t.name);
  const free = (name) => !used.some((x) => same(x, name));
  s.teams.forEach((t, i) => {
    if (t.named) return;
    const base = t.captainId && `Team ${playerOf(s, t.captainId).name}`;
    let n = base ? 1 : i + 1;
    const next = () => (!base ? `Team ${n}` : n === 1 ? base : `${base} ${n}`);
    while (!free(next())) n += base ? 1 : s.teams.length;
    t.name = next();
    used.push(t.name);
  });
  if (isDirect(s)) for (const t of s.tournament?.teams ?? []) t.name = s.teams.find((x) => x.id === t.id)?.name ?? t.name;
}

/** Older versions could save two teams with the same name. Called when the app starts. */
export function repairNames(s) {
  const names = s.teams.map((t) => t.name.toLowerCase());
  if (!s.auction && new Set(names).size < names.length) renameTeams(s);
  return s;
}

/**
 * Apply actions in order. All of them succeed or the state is left as it was. `past` finds the
 * tournaments that were put aside; new ones are added to `kept`, and `dropped` lists the ones to remove.
 */
export function applyActions(state, list, { random = Math.random, now = new Date(), past = null, kept = [], dropped = [] } = {}) {
  if (!Array.isArray(list) || !list.length || list.length > 60) throw new RuleError('Nothing to do.');
  const next = structuredClone(state);
  for (const a of list) {
    if (!a || !Object.hasOwn(actions, a.type)) throw new RuleError('The app does not know that action.');
    actions[a.type](next, a, { random, now, past, kept, dropped });
  }
  return next;
}

// ---------------------------------------------------------------------------
// What the screens show. Everything here is worked out from the saved state.

export function view(s) {
  const players = s.players.map((p) => ({
    ...p, price: basePrice(p), skillPrice: skillPrice(p), role: roleOf(p), parts: priceParts(p),
    captainOf: s.teams.find((t) => t.captainId === p.id)?.id ?? null,
  }));
  const v = { mode: s.mode ?? 'auction', phase: s.phase, screen: s.phase === 'setup' && !s.mode ? 'home' : s.phase, settings: s.settings, teams: s.teams, players, playing: playing(s).length, limits: LIMITS };
  if (s.auction) {
    v.auction = auctionView(s.auction);
    if (v.auction.done && s.phase === 'auction') v.screen = 'teams';
    v.squads = v.auction.teams;
  } else if (isDirect(s)) {
    v.squads = s.teams.map((t) => ({
      id: t.id, name: t.name, captainId: t.captainId, size: squadOf(t).length,
      // The captain comes first, everyone else in the order they were added.
      squad: [...squadOf(t)].sort((x, y) => (y === t.captainId) - (x === t.captainId)).map((id) => { const p = players.find((x) => x.id === id); return { id, name: p.name, role: p.role, rated: SKILLS.some((k) => p[k] > 0) || !!p.roleOverride, captain: id === t.captainId }; }),
    }));
  } else v.money = moneyView(s);
  v.matches = s.matches.filter((m) => !m.superOf).map((m) => {
    const supers = s.matches.filter((x) => x.superOf === m.id).map((x) => x.id);
    return { id: m.id, teams: m.setup.teams.map((t) => t.name), result: matchResult(s, m)?.text ?? null, fixtureId: m.fixtureId ?? null, supers };
  });
  const t = T.buildTournament(s);
  if (t) {
    const { players: all, ...rest } = t;
    v.tournament = { ...rest, table: t.table.map(({ id, name, played, won, lost, shared, points, rate }) => ({ id, name, played, won, lost, shared, points, rate })) };
  }
  if (s.phase === 'match') {
    const m = s.matches.find((x) => x.id === s.matchId);
    v.match = { ...matchView(m), ...aroundMatch(s, m, t) };
  }
  return v;
}

/** "Man of the match", "Woman of the match", or "Player of the match" when that is not set. */
export const awardTitle = (s, playerId) => `${{ man: 'Man', woman: 'Woman' }[s.players.find((p) => p.id === playerId)?.gender] ?? 'Player'} of the match`;

/** Player of the match: the organiser's choice, or whoever has the most points. */
export function matchAward(s, match) {
  const built = S.buildMatch(match);
  const result = matchResult(s, match, built);
  if (!result) return null;
  const ranking = matchRanking(built, result.winner);
  const best = ranking.find((p) => p.id === match.award) ?? ranking[0];
  return { ...best, title: awardTitle(s, best.id), chosen: best.id === match.award, ranking };
}

/** What a match needs to know beyond its own balls: its place in the draw, a Super Over, the award. */
function aroundMatch(s, m, t) {
  const main = mainMatch(s, m);
  const result = matchResult(s, main);
  const f = t?.fixtures.find((x) => x.id === main.fixtureId);
  const out = { label: m.superOf ? `Super Over${main.label && f ? `, ${main.label}` : ''}` : (f && main.label) || null, mainId: main.id, isSuper: !!m.superOf, final: result, fixtureId: f?.id ?? null, stage: f?.stage ?? null, accepted: !!f?.noResult };
  out.supers = s.matches.filter((x) => x.superOf === main.id).map((x) => ({ id: x.id, result: S.buildMatch(x).result?.text ?? null }));
  out.canSuper = !!result?.tied && !result.winner && !out.accepted && out.supers.every((x) => x.result);
  if (result && S.buildMatch(m).result) out.award = matchAward(s, main);
  return out;
}

function moneyView(s) {
  const autoLimits = defaultLimits(playing(s), s.teams.length);
  const base = { total: sum(playing(s).map(basePrice)), autoLimits };
  if (s.teams.some((t) => !t.captainId) || playing(s).length < s.teams.length * 2) return base;
  const caps = new Set(s.teams.map((t) => t.captainId));
  const { setup } = A.createAuction({ ...s, players: playing(s), order: playing(s).filter((p) => !caps.has(p.id)).map((p) => p.id), extraPct: s.settings.extraPct, step: s.settings.step, limits: s.settings.limits });
  return { ...base, share: setup.share, teams: setup.teams.map((t) => ({ id: t.id, money: t.money, size: t.size, captainPrice: setup.players[t.captainId].price })) };
}

function auctionView(auction) {
  const s = A.buildAuction(auction);
  const last = auction.events.at(-1)?.type;
  const teams = s.teams.map((t) => ({
    id: t.id, name: t.name, captainId: t.captainId, size: t.size, startMoney: t.startMoney, money: t.money, places: A.placesLeft(t), roles: t.roles,
    squad: [{ ...s.players[t.captainId], captain: true }, ...t.bought.map((b) => ({ ...s.players[b.id], paid: b.price }))],
    strength: s.players[t.captainId].price + sum(t.bought.map((b) => s.players[b.id].price)),
    bid: s.lot ? A.bidOptions(s, t) : null,
  }));
  const v = {
    done: A.isDone(s), lastRound: s.lastRound, limits: s.limits, step: s.step, of: s.order.length, teams,
    number: Math.min(s.order.length, s.order.length - s.queue.length + 1), sold: s.sales,
    canUndoBid: last === 'bid' || last === 'reopen', canUndoSale: auction.events.some((e) => ['sold', 'unsold', 'give'].includes(e.type)),
  };
  if (s.lot) {
    const noBids = !s.lot.bids.length;
    v.lot = { ...s.players[s.lot.playerId], price: s.lot.price, bids: s.lot.bids, noBidTeam: s.lastRound && noBids ? A.noBidTeam(s).id : null };
  } else if (!v.done) {
    const plans = A.planLeftovers(s);
    v.leftovers = s.unsold.map((id) => ({ ...s.players[id], basePrice: s.players[id].price, ...plans[id] }));
  }
  return v;
}

export function matchView(match) {
  const m = S.buildMatch(match);
  const v = {
    id: match.id, phase: m.phase, overs: m.overs, maxOvers: m.maxOvers, toss: m.toss, result: m.result, names: m.names,
    teams: m.teams, canUndo: match.events.length > 0,
    innings: m.innings.map((i) => inningsView(m, i)),
  };
  const inn = S.current(m);
  if (m.phase === 'play') {
    if (inn.need === 'bowler') v.bowlers = S.bowlerChoices(m);
    if (inn.need === 'batter' || inn.need === 'openers') v.waiting = S.waitingBatters(m);
    if (inn.target) v.chase = { runs: inn.target - inn.runs, balls: m.overs * 6 - inn.balls };
  }
  return v;
}

function inningsView(m, i) {
  const out = new Set(i.batters.map((b) => b.id));
  return {
    batting: i.batting, bowling: i.bowling, target: i.target, runs: i.runs, wickets: i.wickets, balls: i.balls, oversText: S.oversText(i.balls),
    need: i.need, gap: i.gap, freeHit: i.freeHit && !i.endReason, endReason: i.endReason, striker: i.striker, nonStriker: i.nonStriker, bowler: i.bowler,
    batters: i.batters.map((b) => ({ ...b, name: m.names[b.id], outText: S.outText(m, b) })),
    yetToBat: S.teamOf(m, i.batting).players.filter((p) => !out.has(p.id)).map((p) => p.name),
    bowlers: Object.values(i.bowlers).map((b) => ({ ...b, name: m.names[b.id], overs: S.oversText(b.balls) })),
    extras: { ...i.extras, total: sum(Object.values(i.extras)) },
    overs: i.overs.map((o) => ({ ...o, name: m.names[o.bowler] })),
    partnerships: i.partnerships.map((p) => ({ names: p.batters.map((id) => m.names[id]), runs: p.runs, balls: p.balls, open: p.open })),
  };
}
