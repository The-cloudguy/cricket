// The auction. State is always rebuilt from the setup plus the list of events,
// so undo is simply "drop the last events and rebuild".
import { RuleError, ROLES, ROLE_NAMES, basePrice, captainMoney, defaultLimits, roleOf, sum, teamSizes } from './rules.js';

/**
 * Freeze everything the auction needs. `teams` = [{id, name, captainId}],
 * `order` = ids of the players to auction, in the order they come up.
 */
export function createAuction({ players, teams, order, extraPct = 25, step = 20, limits = {} }) {
  const byId = Object.fromEntries(players.map((p) => [p.id, { id: p.id, name: p.name, price: basePrice(p), role: roleOf(p) }]));
  const captainPrices = teams.map((t) => byId[t.captainId].price);
  const sizes = teamSizes(players.length, captainPrices);
  const { total, share, money } = captainMoney({ prices: players.map(basePrice), captainPrices, sizes, extraPct });
  const auto = defaultLimits(players, teams.length);
  return {
    setup: {
      players: byId,
      teams: teams.map((t, i) => ({ id: t.id, name: t.name, captainId: t.captainId, size: sizes[i], money: money[i] })),
      order,
      step,
      total,
      share,
      limits: Object.fromEntries(ROLES.map((r) => [r, limits[r] ?? auto[r]])),
    },
    events: [],
  };
}

export function buildAuction({ setup, events }) {
  const s = {
    ...setup,
    teams: setup.teams.map((t) => ({
      ...t,
      startMoney: t.money,
      bought: [], // [{id, price}]
      roles: Object.fromEntries(ROLES.map((r) => [r, r === setup.players[t.captainId].role ? 1 : 0])),
    })),
    byPrice: [...setup.order].sort((a, b) => setup.players[a].price - setup.players[b].price),
    waiting: new Set(setup.order), // not yet in a team
    queue: [...setup.order],
    unsold: [],
    lastRound: false,
    lot: null, // {playerId, price, bids, teams, planned}
    sales: 0,
  };
  nextLot(s);
  for (const e of events) step(s, e);
  return s;
}

export const placesLeft = (t) => t.size - 1 - t.bought.length;
const teamById = (s, id) => {
  const t = s.teams.find((x) => x.id === id);
  if (!t) throw new RuleError('That team is not in this auction.');
  return t;
};

function nextLot(s) {
  s.lot = null;
  if (!s.lastRound) {
    if (s.queue.length) {
      const playerId = s.queue[0];
      s.lot = { playerId, price: s.players[playerId].price, bids: [], teams: s.teams.map((t) => t.id), planned: false };
    } else s.lastRound = true;
  }
}

/** Cheapest way to fill `count` places, keeping to role limits while that is possible. */
function cheapestFill(s, team, count, exceptId, addRole) {
  if (count <= 0) return 0;
  const roles = { ...team.roles };
  if (addRole) roles[addRole] += 1;
  let total = 0;
  let left = count;
  const skipped = [];
  for (const id of s.byPrice) {
    if (!left) break;
    if (id === exceptId || !s.waiting.has(id)) continue;
    const p = s.players[id];
    if (roles[p.role] < s.limits[p.role]) {
      roles[p.role] += 1;
      total += p.price;
      left -= 1;
    } else skipped.push(p.price);
  }
  return total + sum(skipped.slice(0, left));
}

/** Money left minus the cheapest total for the team's other empty places. */
export function highestBid(s, team, playerId) {
  if (placesLeft(team) <= 0) return 0;
  const role = s.players[playerId].role;
  return Math.max(0, team.money - cheapestFill(s, team, placesLeft(team) - 1, playerId, role));
}

/** Why a team cannot take a player at this price, or null when it can. */
export function blocked(s, team, playerId, price, { relaxed = false } = {}) {
  const role = s.players[playerId].role;
  if (placesLeft(team) <= 0) return { code: 'full', text: `${team.name} is full.` };
  if (!relaxed && team.roles[role] >= s.limits[role]) return { code: 'role', text: `${team.name} can't buy another ${ROLE_NAMES[role].one.toLowerCase()}.` };
  if (highestBid(s, team, playerId) < price) return { code: 'money', text: `${team.name} can't pay ${price.toLocaleString('en-IN')} and still fill its other places.` };
  return null;
}

/**
 * The last round. For every leftover player decide: one team takes him (give) or
 * several bid again (bid). A player who fits only one team reserves a place there
 * first, so the others are planned around him.
 */
export function planLeftovers(s) {
  const teams = s.teams.map((t) => ({ ...t, bought: [...t.bought], roles: { ...t.roles } }));
  const sim = { ...s, teams, waiting: new Set(s.unsold) };
  const plans = {};
  const open = new Set(s.unsold);
  const can = (id, price, relaxed) => teams.filter((t) => !blocked(sim, t, id, price, { relaxed }));
  const reserve = (id, plan) => {
    plans[id] = plan;
    open.delete(id);
    sim.waiting.delete(id);
    if (plan.kind === 'give') {
      const t = teams.find((x) => x.id === plan.teams[0]);
      t.bought.push({ id, price: plan.price });
      t.money -= plan.price;
      t.roles[s.players[id].role] += 1;
    }
  };

  while (open.size) {
    let moved = false;
    for (const id of [...open]) {
      const fits = can(id, s.players[id].price, false);
      if (fits.length !== 1) continue;
      const others = teams.filter((t) => t !== fits[0]).map((t) => blocked(sim, t, id, s.players[id].price));
      reserve(id, { kind: 'give', teams: [fits[0].id], price: s.players[id].price, why: others.every((o) => o.code === 'full') ? 'last-places' : 'only-fit' });
      moved = true;
      break;
    }
    if (moved) continue;
    const stuck = [...open].find((id) => can(id, s.players[id].price, false).length === 0);
    if (stuck === undefined) break; // everyone left suits two or more teams
    reserve(stuck, relax(sim, teams, stuck, can));
  }
  for (const id of open) plans[id] = { kind: 'bid', teams: can(id, s.players[id].price, false).map((t) => t.id), price: s.players[id].price };
  return plans;
}

/** Nobody can take this player: drop the role limit, then drop the price. */
function relax(sim, teams, id, can) {
  const base = sim.players[id].price;
  let fits = can(id, base, true);
  if (fits.length) return { kind: fits.length === 1 ? 'give' : 'bid', teams: fits.map((t) => t.id), price: base, relaxed: true, why: 'role-limit' };
  const open = teams.filter((t) => placesLeft(t) > 0);
  const canPay = open.map((t) => Math.max(highestBid(sim, t, id), Math.floor(t.money / placesLeft(t) / 10) * 10));
  const price = Math.min(base, Math.max(...canPay));
  fits = open.filter((_, i) => canPay[i] >= price);
  return { kind: fits.length === 1 ? 'give' : 'bid', teams: fits.map((t) => t.id), price, relaxed: true, lowered: true, why: 'price' };
}

/** What a team may do about the player being auctioned. */
export function bidOptions(s, team) {
  const { playerId, price, bids, planned } = s.lot;
  const top = bids.at(-1);
  if (!s.lot.teams.includes(team.id)) return { can: false, reason: blocked(s, team, playerId, price)?.code ?? 'round', max: 0 };
  // In the last round the plan has already checked that these teams can take him at this price.
  const stop = planned ? null : blocked(s, team, playerId, price);
  if (stop) return { can: false, reason: stop.code, text: stop.text, max: 0 };
  const max = planned ? Math.max(price, highestBid(s, team, playerId)) : highestBid(s, team, playerId);
  if (top?.teamId === team.id) return { can: false, reason: 'leading', max };
  const least = top ? top.amount + 1 : price;
  if (max < least) return { can: false, reason: 'money', max };
  return { can: true, max, least, next: Math.min(max, top ? top.amount + s.step : price) };
}

function sell(s, teamId, playerId, price) {
  const team = teamById(s, teamId);
  if (placesLeft(team) <= 0) throw new RuleError(`${team.name} is full.`);
  if (price > team.money) throw new RuleError(`${team.name} has only ${team.money} left.`);
  team.bought.push({ id: playerId, price });
  team.money -= price;
  team.roles[s.players[playerId].role] += 1;
  s.waiting.delete(playerId);
  s.queue = s.queue.filter((id) => id !== playerId);
  s.unsold = s.unsold.filter((id) => id !== playerId);
  s.sales += 1;
  nextLot(s);
}

/** With no bids in the last round, the team with most places, then most money, takes him. */
export function noBidTeam(s) {
  return s.teams
    .filter((t) => s.lot.teams.includes(t.id))
    .sort((a, b) => placesLeft(b) - placesLeft(a) || b.money - a.money)[0];
}

function step(s, e) {
  const needLot = () => {
    if (!s.lot) throw new RuleError(isDone(s) ? 'The auction is finished.' : 'No player is up for bidding now.');
    return s.lot;
  };
  switch (e.type) {
    case 'bid': {
      const lot = needLot();
      const team = teamById(s, e.teamId);
      if (!Number.isInteger(e.amount) || e.amount < 0) throw new RuleError('A bid must be a whole number.');
      const o = bidOptions(s, team);
      const name = s.players[lot.playerId].name;
      if (!o.can) {
        if (o.reason === 'leading') throw new RuleError(`${team.name} already has the highest bid.`);
        if (o.reason === 'role') {
          const role = s.players[lot.playerId].role;
          const has = [team.captainId, ...team.bought.map((b) => b.id)].filter((id) => s.players[id].role === role).map((id) => s.players[id].name);
          const names = has.length ? ` They already have ${listNames(has)}.` : '';
          throw new RuleError(`${team.name} can't buy another ${ROLE_NAMES[role].one.toLowerCase()}.${names}`);
        }
        if (o.reason === 'money') throw new RuleError(o.max ? `${team.name} can bid up to ${o.max} for ${name}.` : o.text ?? `${team.name} can't afford ${name}.`);
        if (o.reason === 'full') throw new RuleError(`${team.name} is full.`);
        throw new RuleError(`${team.name} can't bid for ${name} in this round.`);
      }
      if (e.amount < o.least) throw new RuleError(lot.bids.length ? `Bid more than ${lot.bids.at(-1).amount}.` : `Bidding for ${name} starts at ${lot.price}.`);
      if (e.amount > o.max) throw new RuleError(`${team.name} can bid up to ${o.max} for ${name}.`);
      lot.bids.push({ teamId: e.teamId, amount: e.amount });
      return;
    }
    case 'sold': {
      const lot = needLot();
      const top = lot.bids.at(-1);
      if (top) return sell(s, top.teamId, lot.playerId, top.amount);
      if (!s.lastRound) throw new RuleError('Nobody has bid yet. Choose Unsold instead.');
      return sell(s, noBidTeam(s).id, lot.playerId, lot.price);
    }
    case 'unsold': {
      const lot = needLot();
      if (s.lastRound) throw new RuleError('In the last round every player joins a team.');
      if (lot.bids.length) throw new RuleError('There is a bid. Choose Sold, or undo the bid first.');
      s.queue.shift();
      s.unsold.push(lot.playerId);
      nextLot(s);
      return;
    }
    // These two are planned once, in planEvent, and stored with the plan's answer.
    case 'give':
      return sell(s, e.teamId, e.playerId, e.price);
    case 'reopen':
      s.lot = { playerId: e.playerId, price: e.price, bids: [], teams: e.teams, planned: true };
      return;
    default:
      throw new RuleError('That is not an auction action.');
  }
}

/** Work out who can take a leftover player, and for how much, before storing the event. */
function planEvent(s, e) {
  if (!s.lastRound) throw new RuleError('Leftover players are placed after everyone has come up once.');
  if (s.lot) throw new RuleError(`Finish bidding for ${s.players[s.lot.playerId].name} first.`);
  if (!s.unsold.includes(e.playerId)) throw new RuleError('That player is not waiting for a team.');
  const plan = planLeftovers(s)[e.playerId];
  const name = s.players[e.playerId].name;
  const only = () => new RuleError(`${name} fits only in ${teamById(s, plan.teams[0]).name}.`);
  if (e.type === 'reopen') {
    if (plan.kind !== 'bid') throw only();
    return { type: 'reopen', playerId: e.playerId, price: plan.price, teams: plan.teams };
  }
  if (plan.kind !== 'give') throw new RuleError(`More than one team can take ${name}, so they bid again.`);
  if (e.teamId && e.teamId !== plan.teams[0]) throw only();
  return { type: 'give', playerId: e.playerId, price: plan.price, teamId: plan.teams[0] };
}

export const listNames = (n) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`);
export const isDone = (s) => !s.queue.length && !s.unsold.length;

/** Check an event against the rules and return the auction with it added. */
export function addAuctionEvent(auction, event) {
  const s = buildAuction(auction);
  const e = event.type === 'give' || event.type === 'reopen' ? planEvent(s, event) : event;
  step(s, e);
  return { setup: auction.setup, events: [...auction.events, e] };
}

export function undoBid(auction) {
  const last = auction.events.at(-1);
  if (last?.type !== 'bid' && last?.type !== 'reopen') throw new RuleError('There is no bid to undo.');
  return { setup: auction.setup, events: auction.events.slice(0, -1) };
}

/** Go back to just before the last player was sold, given or passed. His bids stay. */
export function undoSale(auction) {
  const i = auction.events.findLastIndex((e) => ['sold', 'unsold', 'give'].includes(e.type));
  if (i < 0) throw new RuleError('There is no sale to undo.');
  return { setup: auction.setup, events: auction.events.slice(0, i) };
}
