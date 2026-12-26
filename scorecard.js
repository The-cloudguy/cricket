// Lays out one match as an Excel workbook: Scorecard, Overs, Ball by ball and Teams.
import { buildXlsx } from './xlsx.js';
import { ROLE_NAMES } from './rules.js';
import * as A from './auction.js';
import * as S from './scoring.js';
import { economy, mvpPoints, matchResult, strikeRate } from './stats.js';
import { buildTournament } from './tournament.js';
import { matchAward } from './state.js';

const RED = 'A8132A';
const INK = '1A1712';
const SOFT = 'F3EFEE';
const LINE = 'DCD8D6';
const QUIET = '67605C';
// The same team colours as on the screens.
const TEAM = [['1D4ED8', 'FFFFFF'], ['FFB81C', INK], ['15803D', 'FFFFFF'], ['7E22CE', 'FFFFFF'], ['0E7490', 'FFFFFF'], ['C2410C', 'FFFFFF'], ['BE185D', 'FFFFFF'], ['4D7C0F', 'FFFFFF'], ['475569', 'FFFFFF'], ['92400E', 'FFFFFF']];

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const nth = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
const overs = (balls) => `${S.oversText(balls)} ${balls === 6 ? 'over' : 'overs'}`;
const oversNumber = (balls) => Number(S.oversText(balls));
const round2 = (n) => Math.round(n * 100) / 100;

/** A small helper that adds rows and remembers merged cells. */
function sheet(name, widths, extra = {}) {
  const rows = [];
  const merges = [];
  const last = widths.length - 1;
  const api = {
    out: { name, widths, rows, merges, ...extra },
    get next() { return rows.length + 1; },
    row(cells, style = {}, height) { rows.push({ height, cells: cells.map((c) => (c === null ? null : typeof c === 'object' ? { ...c, s: { ...style, ...c.s } } : { v: c, s: style })) }); return rows.length; },
    band(text, style, height) { api.row([text, ...Array(last).fill('')], style, height); merges.push(`A${rows.length}:${String.fromCharCode(65 + last)}${rows.length}`); },
    gap(height = 10) { rows.push({ height, cells: [] }); },
  };
  return api;
}
const num = (v, s) => ({ v, s: { align: 'center', ...s } });

export function matchDate(match) {
  return match.startedAt ? new Date(match.startedAt) : null;
}
const two = (n) => String(n).padStart(2, '0');

/** "2026-12-25 18.30 Team Amit v Team Priya.xlsx", safe for Windows. */
export function scorecardName(match) {
  const d = matchDate(match);
  const when = d ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())} ` : '';
  const teams = match.setup.teams.map((t) => t.name).join(' v ');
  return `${when}${safeName(match.label ? `${match.label}, ${teams}` : teams)}.xlsx`;
}
const safeName = (text) => text.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim();

export function buildScorecard(match, state) {
  const { teams, auction } = state;
  const m = S.buildMatch(match);
  const color = (id) => TEAM[Math.max(0, teams.findIndex((t) => t.id === id)) % TEAM.length];
  const name = (id) => S.teamOf(m, id).name;
  const title = m.teams.map((t) => t.name).join(' v ');
  const award = matchAward(state, match);
  const top = [match.label ? `${match.label}: ${title}` : title, matchResult(state, match, m)?.text ?? 'Not finished', award && `${award.title}: ${award.name}, ${award.text}`];
  const sheets = [mainSheet(m, match, top, color, name), oversSheet(m, title, color, name), ballSheet(m, match, title, name)];
  state.matches.filter((x) => x.superOf === match.id).forEach((x, i, all) => {
    const over = S.buildMatch(x);
    const label = all.length > 1 ? `Super Over ${i + 1}` : 'Super Over';
    sheets.push(mainSheet(over, x, [`${label}: ${title}`, over.result?.text ?? 'Not finished'], color, name, label));
  });
  sheets.push(auction ? teamSheet(m, A.buildAuction(auction), title, color) : plainTeamSheet(m, state, title, color));
  return buildXlsx(sheets, { title });
}

const titleBand = (s, text) => s.band(text, { bold: true, size: 20, color: 'FFFFFF', fill: RED, align: 'left', indent: 1 }, 36);
const HEAD = { bold: true, fill: SOFT, line: INK };
const BODY = { line: LINE };

function mainSheet(m, match, [title, result, award], color, name, sheetName = 'Scorecard') {
  const s = sheet(sheetName, [25, 33, 9, 9, 9, 9, 13]);
  titleBand(s, title);
  s.band(result, { bold: true, size: 14, color: 'FFFFFF', fill: INK, align: 'left', indent: 1 }, 26);
  if (award) s.band(award, { bold: true, size: 12, fill: 'FFF3D1', align: 'left', indent: 1 }, 24);
  const d = matchDate(match);
  const facts = [
    d && d.toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
    `${plural(m.overs, 'over')} each side`,
    m.toss && `${name(m.toss.winner)} won the toss and chose to ${m.toss.choice}`,
  ];
  s.band(facts.filter(Boolean).join('   |   '), { color: QUIET, align: 'left', indent: 1 }, 22);

  m.innings.forEach((i, n) => {
    const [fill, on] = color(i.batting);
    s.gap(12);
    s.band(`${name(i.batting)}   ${i.runs}/${i.wickets}   (${overs(i.balls)})${n ? `   Target ${i.target}` : ''}`, { bold: true, size: 14, color: on, fill, align: 'left', indent: 1 }, 26);
    s.row(['Batting', 'How out', num('Runs'), num('Balls'), num('4s'), num('6s'), num('Strike rate')], HEAD, 20);
    const first = s.next;
    for (const b of i.batters) {
      const r = s.next;
      s.row([{ v: m.names[b.id], s: { bold: true } }, { v: S.outText(m, b), s: { color: QUIET } }, num(b.runs, { bold: true }), num(b.balls), num(b.fours), num(b.sixes),
        { f: `IF(D${r}=0,0,C${r}/D${r}*100)`, v: b.balls ? round2(b.runs / b.balls * 100) : 0, s: { align: 'center', format: '0.0' } }], BODY, 18);
    }
    const lastBat = s.next - 1;
    const extras = [['wide', 'wide'], ['noball', 'no ball'], ['bye', 'bye'], ['legbye', 'leg bye']].filter(([k]) => i.extras[k]).map(([k, l]) => `${i.extras[k]} ${l}`).join(', ');
    const extraRuns = Object.values(i.extras).reduce((a, b) => a + b, 0);
    s.row(['Extras', { v: extras, s: { color: QUIET } }, num(extraRuns), '', '', '', ''], BODY, 18);
    const sum = lastBat >= first ? `SUM(C${first}:C${lastBat})+C${lastBat + 1}` : `C${lastBat + 1}`;
    s.row(['Total', `${plural(i.wickets, 'wicket')}, ${overs(i.balls)}, ${i.balls ? (i.runs / i.balls * 6).toFixed(2) : '0.00'} runs an over`, { f: sum, v: i.runs, s: { align: 'center' } }, '', '', '', ''], { bold: true, fill: SOFT, line: INK }, 20);
    const waiting = S.teamOf(m, i.batting).players.filter((p) => !i.batters.some((b) => b.id === p.id)).map((p) => p.name);
    if (waiting.length) {
      const text = `${i.endReason ? 'Did not bat' : 'Yet to bat'}: ${waiting.join(', ')}`;
      s.band(text, { color: QUIET, italic: true, align: 'left', wrap: true }, 18 * Math.ceil(text.length / 95));
    }
    s.gap(8);
    s.row(['Bowling', num('Overs'), num('Runs'), num('Wickets'), num('Wides'), num('No balls'), num('Runs an over')], HEAD, 20);
    for (const b of Object.values(i.bowlers)) {
      const r = s.next;
      s.row([{ v: m.names[b.id], s: { bold: true } }, num(oversNumber(b.balls)), num(b.runs), num(b.wickets, { bold: true }), num(b.wides), num(b.noballs),
        // 1.4 overs is 1 over and 4 balls, so it is turned into balls first.
        { f: `IF(B${r}=0,0,C${r}/(INT(B${r})*6+ROUND(MOD(B${r},1)*10,0))*6)`, v: b.balls ? round2(b.runs / b.balls * 6) : 0, s: { align: 'center', format: '0.00' } }], BODY, 18);
    }
    if (i.partnerships.length) {
      s.gap(8);
      s.row(['Partnerships', 'Batters', num('Runs'), num('Balls'), '', '', ''], HEAD, 20);
      i.partnerships.forEach((p, k) => s.row([`${nth(k + 1)} wicket`, `${p.batters.map((id) => m.names[id]).join(' and ')}${p.open ? ' (not out)' : ''}`, num(p.runs, { bold: true }), num(p.balls), '', '', ''], BODY, 18));
    }
  });
  return s.out;
}

function oversSheet(m, title, color, name) {
  const s = sheet('Overs', [8, 24, 9, 10, 11, 3, 24, 9, 10, 11]);
  titleBand(s, `${title}: runs in each over`);
  s.gap(8);
  const [a, b] = m.innings;
  const teamHead = (i) => { if (!i) return Array(4).fill(null); const [fill, color2] = color(i.batting); const st = { bold: true, size: 12, fill, color: color2 }; return [{ v: `${name(i.batting)} batting`, s: st }, ...Array(3).fill({ v: '', s: st })]; };
  const r = s.row([null, ...teamHead(a), null, ...teamHead(b)], {}, 22);
  if (a) s.out.merges.push(`B${r}:E${r}`);
  if (b) s.out.merges.push(`G${r}:J${r}`);
  const labels = ['Bowler', num('Runs'), num('Wickets'), num('Score')].map((c) => (typeof c === 'string' ? { v: c, s: HEAD } : { ...c, s: { ...HEAD, ...c.s } }));
  s.row([{ v: 'Over', s: { ...HEAD, align: 'center' } }, ...(a ? labels : []), ...(b ? [null, ...labels] : [])], {}, 20);
  const totals = [[0, 0], [0, 0]];
  const cells = (i, k, at) => {
    const o = i?.overs[k];
    if (!i) return [];
    if (!o) return Array(4).fill(null);
    const wickets = o.balls.filter((x) => x.startsWith('W')).length;
    totals[at][0] += o.runs;
    totals[at][1] += wickets;
    return [{ v: m.names[o.bowler], s: BODY }, num(o.runs, { ...BODY, bold: true }), num(wickets, BODY), num(`${totals[at][0]}/${totals[at][1]}`, BODY)];
  };
  for (let k = 0; k < Math.max(a?.overs.length ?? 0, b?.overs.length ?? 0); k++) s.row([num(k + 1, BODY), ...cells(a, k, 0), ...(b ? [null, ...cells(b, k, 1)] : [])], {}, 18);
  return s.out;
}

const ballText = (e) => {
  const run = e.runs ? plural(e.runs, 'run') : 'no run';
  return {
    bat: { 0: 'No run', 4: 'Four', 6: 'Six' }[e.runs] ?? plural(e.runs, 'run'),
    wide: e.runs ? `Wide and ${run}` : 'Wide',
    noball: e.runs ? `No ball and ${{ bye: plural(e.runs, 'bye'), legbye: plural(e.runs, 'leg bye') }[e.runsAs] ?? run}` : 'No ball',
    bye: plural(e.runs, 'bye'), legbye: plural(e.runs, 'leg bye'),
  }[e.kind];
};

function ballSheet(m, match, title, name) {
  const s = sheet('Ball by ball', [20, 8, 20, 20, 24, 8, 34, 10], { landscape: true, freeze: 2 });
  titleBand(s, `${title}: every ball`);
  s.row(['Batting team', num('Ball'), 'Bowler', 'Batter', 'What happened', num('Runs'), 'Wicket', num('Score')], HEAD, 20);
  match.events.forEach((e, k) => {
    if (e.type !== 'ball') return;
    const before = S.current(S.buildMatch({ setup: match.setup, events: match.events.slice(0, k) }));
    const after = S.buildMatch({ setup: match.setup, events: match.events.slice(0, k + 1) });
    const inn = S.current(after);
    const outId = e.wicket && (e.wicket.out ?? before.striker);
    const out = outId ? `${m.names[outId]} ${S.outText(after, inn.batters.find((b) => b.id === outId))}` : '';
    const total = inn.runs - before.runs;
    const look = e.wicket ? { ...BODY, fill: 'FBE3E6' } : e.kind === 'bat' && (e.runs === 4 || e.runs === 6) ? { ...BODY, fill: 'FFF3D1' } : BODY;
    s.row([name(before.batting), num(`${Math.floor(before.balls / 6)}.${(before.balls % 6) + 1}`), m.names[before.bowler], m.names[before.striker], `${before.freeHit ? 'Free hit: ' : ''}${ballText(e)}`, num(total, { bold: true }), out, num(`${inn.runs}/${inn.wickets}`)], look, 18);
  });
  if (s.next > 3) s.out.filter = `A2:H${s.next - 1}`;
  return s.out;
}

/** Teams made without an auction: who played, with no prices. */
function plainTeamSheet(m, state, title, color) {
  const s = sheet('Teams', [8, 32, 18, 12]);
  titleBand(s, title);
  for (const t of m.teams) {
    const [fill, on] = color(t.id);
    const captainId = state.teams.find((x) => x.id === t.id)?.captainId;
    s.gap(12);
    s.band(t.name, { bold: true, size: 14, color: on, fill, align: 'left', indent: 1 }, 26);
    s.row([num('No.'), 'Player', '', ''], HEAD, 20);
    t.players.forEach((p, i) => s.row([num(i + 1), { v: `${p.name}${p.id === captainId ? ' (captain)' : ''}`, s: { bold: true } }, '', ''], BODY, 18));
  }
  return s.out;
}

function teamSheet(m, auction, title, color) {
  const s = sheet('Teams', [28, 16, 14, 14]);
  titleBand(s, title);
  for (const t of auction.teams.filter((x) => m.teams.some((y) => y.id === x.id))) {
    const [fill, on] = color(t.id);
    s.gap(12);
    s.band(t.name, { bold: true, size: 14, color: on, fill, align: 'left', indent: 1 }, 26);
    s.row(['Player', 'Role', num('Base price'), num('Sold for')], HEAD, 20);
    const first = s.next;
    const squad = [{ id: t.captainId, captain: true }, ...t.bought];
    for (const b of squad) {
      const p = auction.players[b.id];
      s.row([{ v: `${p.name}${b.captain ? ' (captain)' : ''}`, s: { bold: true } }, ROLE_NAMES[p.role].one, num(p.price, { format: '#,##0' }), b.captain ? num('') : num(b.price, { format: '#,##0' })], BODY, 18);
    }
    const last = s.next - 1;
    const total = (f) => squad.reduce((n, b) => n + f(b), 0);
    s.row(['Total', '', { f: `SUM(C${first}:C${last})`, v: total((b) => auction.players[b.id].price), s: { align: 'center', format: '#,##0' } }, { f: `SUM(D${first}:D${last})`, v: total((b) => b.price ?? 0), s: { align: 'center', format: '#,##0' } }], { bold: true, fill: SOFT, line: INK }, 20);
    s.row([{ v: 'Money left', s: { color: QUIET } }, '', '', num(t.money, { format: '#,##0', color: QUIET })], {}, 18);
  }
  return s.out;
}

/** "2026-12-25 16.30 Tournament.xlsx", named after the time of the draw. */
export function tournamentName(t) {
  const d = new Date(t.drawnAt);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())} ${t.teams.length === 2 ? 'Series' : 'Tournament'}.xlsx`;
}

// Fill and text colour, the same as on the screen.
const CAP_FILL = { orange: ['F47B20', 'FFFFFF'], purple: ['6B2FA0', 'FFFFFF'], mvp: ['E8B021', '1A1712'], striker: ['1D4ED8', 'FFFFFF'], sixes: ['BE185D', 'FFFFFF'], fours: ['0E7490', 'FFFFFF'], economy: ['15803D', 'FFFFFF'], dots: ['26211D', 'FFFFFF'], catches: ['C3C9D1', '1A1712'] };

/** The whole tournament: awards, points table, matches, and what every player did. */
export function buildTournamentBook(state) {
  const t = buildTournament(state);
  const color = (id) => TEAM[Math.max(0, t.teams.findIndex((x) => x.id === id)) % TEAM.length];
  const name = (id) => t.teams.find((x) => x.id === id)?.name ?? '';
  const title = t.teams.length === 2 ? `${t.teams.map((x) => x.name).join(' v ')} series` : 'Tournament';
  const result = t.championText ?? 'Not finished';

  const a = sheet('Awards', [26, 26, 26, 14, 44]);
  titleBand(a, title);
  const [fill, on] = t.champion ? color(t.champion) : [INK, 'FFFFFF'];
  a.band(result, { bold: true, size: 14, color: on, fill, align: 'left', indent: 1 }, 28);
  a.gap(8);
  a.row(['Award', 'Player', 'Team', num(''), 'Details'], HEAD, 20);
  for (const w of t.awards) {
    const look = { bold: true, fill: CAP_FILL[w.key][0], color: CAP_FILL[w.key][1] };
    if (!w.winners.length) a.row([{ v: w.title, s: look }, 'Nobody yet', '', '', { v: w.about, s: { color: QUIET } }], BODY, 20);
    for (const p of w.winners) a.row([{ v: w.title, s: look }, { v: p.name, s: { bold: true } }, name(p.teamId), num(/^[\d.]+$/.test(p.value) ? Number(p.value) : p.value, { bold: true, ...(/^\d+\.\d+$/.test(p.value) ? { format: p.value.split('.')[1].length === 1 ? '0.0' : '0.00' } : {}) }), { v: [w.about, p.more].filter(Boolean).join('. '), s: { color: QUIET, wrap: true } }], BODY, 32);
  }

  // A knockout has no points table.
  const p = t.playoffs === 'knockout' ? null : sheet('Points table', [10, 28, 10, 10, 10, 13, 13, 10]);
  if (p) {
    titleBand(p, `${title}: points table`);
    p.row([num('Place'), 'Team', num('Played'), num('Won'), num('Lost'), num('No result'), num('Net run rate'), num('Points')], HEAD, 20);
    t.table.forEach((r, i) => p.row([num(i + 1), { v: r.name, s: { bold: true } }, num(r.played), num(r.won), num(r.lost), num(r.shared), { v: Math.round(r.rate * 1000) / 1000, s: { align: 'center', format: '+0.000;-0.000;0.000' } }, { f: `D${p.next}*2+F${p.next}`, v: r.points, s: { align: 'center', bold: true } }], i < t.through && t.playoffs !== 'none' ? { ...BODY, fill: 'E3F1E4' } : BODY, 20));
    p.gap(8);
    p.band(`A win is 2 points. A tie that stands or a match with no result is 1 point each.${t.playoffs === 'none' ? '' : ' Green teams are in the playoff places.'}`, { color: QUIET, italic: true, align: 'left' }, 18);
  }

  const g = sheet('Matches', [16, 26, 16, 26, 16, 46], { landscape: true, freeze: 2 });
  titleBand(g, `${title}: matches`);
  g.row(['Match', 'First team', num('Score'), 'Second team', num('Score'), 'Result'], HEAD, 20);
  for (const f of t.fixtures) g.row([{ v: f.label, s: { bold: true } }, name(f.a) || f.aText, num(f.scores?.[f.a] ?? ''), name(f.b) || f.bText, num(f.scores?.[f.b] ?? ''), f.text ?? (f.status === 'live' ? 'Being played' : 'To play')], BODY, 20);

  const team = (id) => ({ v: name(id), s: { color: QUIET } });
  const per = { align: 'center', format: '0.00' };
  const b = sheet('Batting', [24, 24, 13, 13, 12, 10, 10, 9, 9, 13, 15], { landscape: true, freeze: 2 });
  titleBand(b, `${title}: batting`);
  b.row(['Player', 'Team', num('Matches'), num('Innings'), num('Not out'), num('Runs'), num('Balls'), num('4s'), num('6s'), num('Highest'), num('Strike rate')], HEAD, 20);
  for (const x of t.players.filter((y) => y.innings).sort((x, y) => y.runs - x.runs || strikeRate(y) - strikeRate(x))) {
    const r = b.next;
    b.row([{ v: x.name, s: { bold: true } }, team(x.teamId), num(x.matches), num(x.innings), num(x.notOuts), num(x.runs, { bold: true }), num(x.balls), num(x.fours), num(x.sixes), num(`${x.high}${x.highOut ? '' : '*'}`), { f: `IF(G${r}=0,0,F${r}/G${r}*100)`, v: round2(strikeRate(x)), s: { align: 'center', format: '0.0' } }], BODY, 18);
  }
  if (b.next > 3) b.out.filter = `A2:K${b.next - 1}`;

  const w = sheet('Bowling and fielding', [24, 24, 13, 10, 10, 13, 10, 17, 10, 13, 13, 15], { landscape: true, freeze: 2 });
  titleBand(w, `${title}: bowling and fielding`);
  w.row(['Player', 'Team', num('Matches'), num('Balls'), num('Runs'), num('Wickets'), num('Dots'), num('Runs an over'), num('Best'), num('Catches'), num('Run outs'), num('Stumpings')], HEAD, 20);
  for (const x of t.players.filter((y) => y.bowled || y.conceded || y.catches || y.runOuts || y.stumpings).sort((x, y) => y.wickets - x.wickets || economy(x) - economy(y))) {
    const r = w.next;
    w.row([{ v: x.name, s: { bold: true } }, team(x.teamId), num(x.matches), num(x.bowled), num(x.conceded), num(x.wickets, { bold: true }), num(x.dots), { f: `IF(D${r}=0,0,E${r}/D${r}*6)`, v: round2(economy(x)), s: per }, num(x.best ? `${x.best.wickets}/${x.best.runs}` : ''), num(x.catches), num(x.runOuts), num(x.stumpings)], BODY, 18);
  }
  if (w.next > 3) w.out.filter = `A2:L${w.next - 1}`;

  const v = sheet('Player points', [24, 24, 10, 10, 10, 10, 12, 12, 12]);
  titleBand(v, `${title}: player of the tournament points`);
  v.row(['Player', 'Team', num('4s'), num('6s'), num('Wickets'), num('Dots'), num('Catches'), num('Stumpings'), num('Points')], HEAD, 20);
  for (const x of [...t.players].sort((x, y) => mvpPoints(y) - mvpPoints(x))) {
    const r = v.next;
    v.row([{ v: x.name, s: { bold: true } }, team(x.teamId), num(x.fours), num(x.sixes), num(x.wickets), num(x.dots), num(x.catches), num(x.stumpings), { f: `C${r}*2.5+D${r}*3.5+E${r}*3.5+F${r}+(G${r}+H${r})*2.5`, v: mvpPoints(x), s: { align: 'center', bold: true, format: '0.0' } }], BODY, 18);
  }
  return buildXlsx([a.out, ...(p ? [p.out] : []), g.out, b.out, w.out, v.out], { title });
}
