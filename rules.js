// Prices, roles, team sizes and captain money. Whole numbers only, no rounding drift.

/** A rule was broken. The message is shown to the organiser as it is. */
export class RuleError extends Error {
  constructor(message, { confirm = false } = {}) {
    super(message);
    this.name = 'RuleError';
    this.confirm = confirm; // true: allowed if the organiser says yes
  }
}

export const POINTS = [0, 10, 20, 35, 60, 100];
export const SKILLS = ['bat', 'bowl', 'keep', 'field'];
export const ROLES = ['batter', 'bowler', 'allrounder', 'keeper'];
export const ROLE_NAMES = {
  batter: { one: 'Batter', many: 'Batters', short: 'Batter' },
  bowler: { one: 'Bowler', many: 'Bowlers', short: 'Bowler' },
  allrounder: { one: 'All-rounder', many: 'All-rounders', short: 'All-round' },
  keeper: { one: 'Keeper', many: 'Keepers', short: 'Keeper' },
};

/** What each skill adds to the price: best skill in full, half the second, a fifth of fielding. */
export function priceParts(p) {
  const main = ['bat', 'bowl', 'keep']
    .map((skill) => ({ skill, points: POINTS[p[skill]] }))
    .sort((a, b) => b.points - a.points);
  const parts = { bat: 0, bowl: 0, keep: 0, field: POINTS[p.field] * 2 };
  parts[main[0].skill] = main[0].points * 10;
  parts[main[1].skill] = main[1].points * 5;
  return parts;
}

export function skillPrice(p) {
  const parts = priceParts(p);
  const total = parts.bat + parts.bowl + parts.keep + parts.field;
  return Math.max(100, Math.round(total / 10) * 10);
}

export const basePrice = (p) => p.priceOverride ?? skillPrice(p);

export function skillRole(p) {
  if (p.keep > 0 && p.keep >= Math.max(p.bat, p.bowl)) return 'keeper';
  if (p.bat >= 2 && p.bowl >= 2 && Math.abs(p.bat - p.bowl) <= 1) return 'allrounder';
  return p.bowl > p.bat ? 'bowler' : 'batter';
}

export const roleOf = (p) => p.roleOverride ?? skillRole(p);

export const sum = (list) => list.reduce((a, b) => a + b, 0);
const roundUp100 = (top, bottom) => Math.ceil(top / (bottom * 100)) * 100;

/**
 * Team sizes differ by at most one. When players do not divide evenly, the extra
 * places go to the teams with the cheapest captains, which helps the weaker sides.
 */
export function teamSizes(playerCount, captainPrices) {
  const teams = captainPrices.length;
  const small = Math.floor(playerCount / teams);
  const extra = playerCount % teams;
  const cheapestFirst = captainPrices.map((price, i) => ({ price, i })).sort((a, b) => a.price - b.price || a.i - b.i);
  const sizes = Array(teams).fill(small);
  for (const { i } of cheapestFirst.slice(0, extra)) sizes[i] += 1;
  return sizes;
}

/**
 * Full share = all base prices plus the extra, split between teams, rounded up to 100.
 * Bidding money = full share - the captain's own price, but never less than the
 * average price of the auction players times the places that team has to fill.
 */
export function captainMoney({ prices, captainPrices, sizes, extraPct }) {
  const total = sum(prices);
  const teams = captainPrices.length;
  const share = roundUp100(total * (100 + extraPct), teams * 100);
  const auctionTotal = total - sum(captainPrices);
  const auctionCount = prices.length - teams;
  const money = captainPrices.map((price, i) => {
    const least = auctionCount ? roundUp100(auctionTotal * (sizes[i] - 1), auctionCount) : 0;
    return Math.max(share - price, least);
  });
  return { total, share, money };
}

export function defaultLimits(players, teamCount) {
  return Object.fromEntries(
    ROLES.map((role) => [role, Math.ceil(players.filter((p) => roleOf(p) === role).length / teamCount)]),
  );
}

export function shuffle(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
