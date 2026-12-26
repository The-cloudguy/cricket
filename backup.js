// One file with everything in the app, to keep safe or to move between a laptop and a phone.
import { RuleError, ROLES, SKILLS } from './rules.js';
import { LIMITS, LOOKS, repairNames, view } from './state.js';

const two = (n) => String(n).padStart(2, '0');
export const backupName = (d = new Date()) => `Cricket backup ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.json`;
export const makeBackup = (state, now = new Date()) => JSON.stringify({ app: 'cricket', savedAt: now.toISOString(), state });

const inside = (n, [lo, hi]) => Number.isInteger(n) && n >= lo && n <= hi;
const id = (x) => typeof x === 'string' && /^[a-z][\w-]{0,40}$/i.test(x);
const name = (x) => typeof x === 'string' && x.length > 0 && x.length <= 60;

/** The saved state in a backup file. The file may come from anywhere, so nothing in it is trusted. */
export function readBackup(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new RuleError('That is not a backup file from this app.'); }
  const s = file?.state;
  if (file?.app !== 'cricket' || !s || typeof s !== 'object') throw new RuleError('That is not a backup file from this app.');
  if (s.version !== 1) throw new RuleError('That backup was made by a newer version of the app. Update this one first.');
  let ok = false;
  try {
    ok = Array.isArray(s.players) && s.players.length <= LIMITS.totalPlayers[1] && Array.isArray(s.teams) && inside(s.teams.length, LIMITS.teams) && Array.isArray(s.matches)
      && [null, 'auction', 'direct', undefined].includes(s.mode) && ['setup', 'players', 'ready', 'auction', 'squads', 'teams', 'match'].includes(s.phase)
      && inside(s.nextId, [1, 1e9]) && Object.keys(LIMITS).every((k) => inside(s.settings[k], LIMITS[k])) && Object.values(s.settings.limits).every((n) => inside(n, [0, 50]))
      && s.players.every((p) => id(p.id) && name(p.name) && SKILLS.every((k) => inside(p[k], [0, 5])) && (p.look === undefined || inside(p.look, [0, LOOKS - 1]))
        && [undefined, 'man', 'woman'].includes(p.gender) && (p.roleOverride === undefined || ROLES.includes(p.roleOverride)) && (p.priceOverride === undefined || inside(p.priceOverride, [1, 1e6])))
      && s.teams.every((t) => id(t.id) && name(t.name))
      && s.matches.every((m) => id(m.id) && !Number.isNaN(Date.parse(m.startedAt)) && m.setup.teams.every((t) => id(t.id) && name(t.name) && t.players.every((p) => id(p.id) && name(p.name))))
      && (!s.tournament || (id(s.tournament.id) && s.tournament.fixtures.every((f) => id(f.id)) && s.tournament.teams.every((t) => id(t.id) && name(t.name))));
    // Replays every bid and every ball: anything that doesn't add up stops here.
    if (ok) view(repairNames(s));
  } catch { ok = false; }
  if (!ok) throw new RuleError('That backup file is damaged, so nothing was changed.');
  return s;
}
