// Every screen as plain HTML text. No screen changes anything itself: buttons carry a
// data-do name (handled in app.js) or data-send with the actions for the server.
import { ROLES, ROLE_NAMES, priceParts, skillPrice, skillRole } from './rules.js';
import { LOOK_COUNT, dancer, lookOf } from './avatar.js';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const money = (n) => Number(n).toLocaleString('en-IN');
const COLORS = [['#1d4ed8', '#fff'], ['#ffb81c', '#1a1712'], ['#15803d', '#fff'], ['#7e22ce', '#fff'], ['#0e7490', '#fff'], ['#c2410c', '#fff'], ['#be185d', '#fff'], ['#4d7c0f', '#fff'], ['#475569', '#fff'], ['#92400e', '#fff']];
const colors = (v, id) => COLORS[Math.max(0, v.teams.findIndex((t) => t.id === id)) % COLORS.length];
const color = (v, id) => { const [c, on] = colors(v, id); return `--c:${c};--on:${on}`; };
/** The dancing cricketer for a player, in the colours of a team if one is given. */
const figure = (v, playerId, teamId, more = {}) => {
  const p = v.players.find((x) => x.id === playerId);
  if (!p) return '';
  const [shirt, ink] = teamId ? colors(v, teamId) : ['#26211d', '#ffb81c'];
  return dancer(p, { shirt, ink, ...more });
};
const CAPS = { orange: ['#f47b20', '#fff'], purple: ['#6b2fa0', '#fff'], mvp: ['#e8b021', '#1a1712'], striker: ['#1d4ed8', '#fff'], sixes: ['#be185d', '#fff'], fours: ['#0e7490', '#fff'], economy: ['#15803d', '#fff'], dots: ['#26211d', '#fff'], catches: ['#c3c9d1', '#1a1712'] };
const capIcon = (key) => `<svg class="cap" viewBox="0 0 48 32" aria-hidden="true"><path d="M6 22C6 9 14 3 24 3s18 6 18 19c-11-4-25-4-36 0z" fill="${CAPS[key][0]}"/><path d="M4 22c12-5 28-5 40 0 3 2 2 6-2 5-11-3-25-3-36 0-4 1-5-3-2-5z" fill="${CAPS[key][0]}"/><path d="M4 22c12-5 28-5 40 0 3 2 2 6-2 5-11-3-25-3-36 0-4 1-5-3-2-5z" fill="#000" opacity=".28"/><circle cx="24" cy="12" r="3.5" fill="#fff" opacity=".9"/></svg>`;
const json = (x) => esc(JSON.stringify(x));
const send = (...actions) => `data-send="${json(actions)}"`;
const act = (name, arg) => `data-do="${name}"${arg === undefined ? '' : ` data-arg="${json(arg)}"`}`;
/** Stays at the top of every page but the first. app.js decides where it leads. */
export const backBar = `<nav class="backbar"><button type="button" ${act('back')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Back</button></nav>`;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ball = '<svg class="ball" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="98" fill="#870f22"/><path d="M98 6c42 56 42 132 0 188M116 6c42 56 42 132 0 188" fill="none" stroke="#f3b7bf" stroke-width="4"/><path d="M107 6c42 56 42 132 0 188" fill="none" stroke="#f3b7bf" stroke-width="7" stroke-dasharray="4 10"/></svg>';

const head = (title, sub, { links = '', art = false } = {}) => `<header class="head">${art ? ball : ''}<h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}${links ? `<nav class="links">${links}</nav>` : ''}</header>`;
const link = (label, attrs, cls = '') => `<button type="button" class="link ${cls}" ${attrs}>${label}</button>`;
const mainLinks = (me) => (me.phone ? link('Backup', act('open', 'backup')) : me.organiser ? link('Language model', act('open', 'model')) + link('Phones', act('open', 'phones')) + link('Backup', act('open', 'backup')) : link('Control the match', act('open', 'join')));

function stepper(label, key, value, [lo, hi], can, step = 1) {
  if (!can) return `<div class="row line"><span>${label}</span><span class="num" style="font-size:23px">${value}</span></div>`;
  const to = (v) => send({ type: 'settings', patch: { [key]: v } });
  return `<div class="row line"><label for="set-${key}">${label}</label><div class="stepper">
    <button type="button" aria-label="Less: ${label}" ${value - step < lo ? 'disabled' : to(value - step)}>−</button>
    <input id="set-${key}" type="number" inputmode="numeric" min="${lo}" max="${hi}" value="${value}" data-setting="${key}">
    <button type="button" aria-label="More: ${label}" ${value + step > hi ? 'disabled' : to(value + step)}>+</button></div></div>`;
}

const sizesText = (total, teams) => {
  const small = Math.floor(total / teams);
  const extra = total % teams;
  return extra ? `${count(extra, 'team')} of ${small + 1} and ${count(teams - extra, 'team')} of ${small}` : `${small} players in each team`;
};

// ---------------------------------------------------------------- start page

/** On the phone version: is it ready for a ground without a network, and how to keep it. */
const phoneNote = (me) => (!me.offlineReady ? '<p class="note">Getting ready to work without internet. Keep this page open for a moment.</p>'
  : me.installed ? '<p class="quiet small">Works without internet. Everything stays on this phone.</p>'
  : '<div class="note stack"><b>Ready to work without internet. Now add it to your Home screen, before you add players.</b><span><b>Android (Chrome):</b> tap ⋮, then Add to Home screen or Install app.</span><span><b>iPhone (Safari):</b> tap Share, then Add to Home Screen.</span><span>Then always open it from that icon.</span></div>');

/** What is going on now, for the card that brings you back to it: [small title, title, text, button]. */
function underWay(v, can) {
  const names = (list) => list.map(esc).join(' v ');
  const open = v.matches.find((m) => !m.result);
  const t = v.tournament;
  const m = v.match;
  if (m && !m.final) {
    const i = m.innings.at(-1);
    return [m.label ? esc(m.label) : 'Match', names(m.teams.map((x) => x.name)), i ? `${teamName(m, i.batting)} ${i.runs}/${i.wickets} in ${i.oversText} ${i.oversText === '1' ? 'over' : 'overs'}` : 'About to start', can ? 'Continue the match' : 'Watch live'];
  }
  if (t?.champion) return [t.teams.length === 2 ? 'Series finished' : 'Tournament finished', esc(t.championText), 'See the caps and every match.', 'Open'];
  if (t) {
    const next = t.fixtures.find((f) => f.id === t.next);
    return [t.teams.length === 2 ? 'Series' : 'Tournament', `${count(t.fixtures.filter((f) => f.status !== 'done').length, 'match', 'matches')} to play`, next?.a && next.b ? `${next.status === 'todo' ? 'Next' : 'Not finished'}: ${tName(t, next.a)} v ${tName(t, next.b)}` : '', can ? 'Continue' : 'Watch live'];
  }
  if (m) return ['Last match', esc(m.final.text), '', can ? 'Open' : 'See the scorecard'];
  if (open) return ['Not finished', names(open.teams), '', can ? 'Continue' : 'Watch live'];
  if (v.screen === 'auction') return ['Auction', v.auction.lot ? `Player ${v.auction.number} of ${v.auction.of}` : `${count(v.auction.leftovers.length, 'player')} left`, v.auction.lot ? `${esc(v.auction.lot.name)} is up for bids.` : 'The last round.', can ? 'Continue the auction' : 'Watch live'];
  if (v.screen === 'teams') return ['Teams are ready', names(v.squads.map((x) => x.name)), v.matches.length ? `${count(v.matches.length, 'match', 'matches')} played` : 'Ready to play.', can ? 'Continue' : 'See the teams'];
  if (v.screen === 'squads') return ['Without an auction', 'Making the teams', v.squads.some((x) => x.squad.length) ? `${count(v.squads.reduce((n, x) => n + x.squad.length, 0), 'player')} in teams so far.` : 'Nobody is in a team yet.', can ? 'Continue' : 'Watch'];
  return ['New auction', 'Getting ready', v.playing ? `${count(v.playing, 'player')} so far.` : 'No players yet.', can ? 'Continue' : 'Watch'];
}

/** The first page. Whatever is going on stays as it is while you are here. */
export function landing(v, ui, me) {
  const can = me.organiser;
  const n = v.players.length;
  const begun = !!v.auction || v.matches.length > 0 || !!v.tournament;
  const now = v.screen === 'home' ? null : underWay(v, can);
  const pick = (mode, title, text, art) => `<button type="button" class="start" ${mode === 'players' ? act('open', mode) : send(...(begun ? [{ type: 'newGame' }] : []), { type: 'choose', mode })}><span><span class="wide">${title}</span><span>${text}</span></span>${art}</button>`;
  const figureOf = (id, role, look, shirt, ink, more = {}) => dancer({ id, name: id, role, look }, { shirt, ink, ...more });
  const faces = [...v.players].sort((x, y) => x.name.localeCompare(y.name)).slice(0, 3).map((p) => dancer(p, { still: true, shirt: '#a8132a', ink: '#fff' })).join('');
  return `<header class="head hero-page">${ball}<h1>Cricket</h1><p>${can || now ? 'Run the auction, score every ball, crown the champions.' : 'Waiting for the organiser to start.'}</p>
      <div class="party">${figureOf('Bowler', 'bowler', 0, '#1d4ed8', '#fff')}${figureOf('Champion', 'batter', 3, '#ffb81c', '#1a1712', { trophy: true, cls: 'lead-dancer' })}${figureOf('Keeper', 'keeper', 6, '#15803d', '#fff')}</div></header>
    <div class="body">
    ${me.newVersion ? `<section class="now"><h2>A new version is ready</h2><p>Your players and matches stay as they are.</p><button class="btn main" ${act('reload')}>Update now</button></section>` : ''}
    ${me.phone ? phoneNote(me) : ''}
    ${now ? `<section class="now"><p>${now[0]}</p><h2>${now[1]}</h2>${now[2] ? `<p>${now[2]}</p>` : ''}<button class="btn main" ${act('enter')}>${now[3]}</button></section>` : ''}
    ${can ? `${now ? '' : '<h2>What do you want to do?</h2>'}
    ${pick('players', 'Players', `${n ? `${n} in your list.` : 'Start here.'} Add players, set their skills and choose their avatars.`, faces ? `<span class="trio">${faces}</span>` : figureOf('Players', 'keeper', 6, '#a8132a', '#fff'))}
    ${now ? `<h2 class="gap">${begun ? 'Start something new' : 'Or choose again'}</h2>` : ''}
    ${pick('direct', 'Match without auction', 'Put players in teams and start scoring. One match, a series or a tournament.', figureOf('Match', 'batter', 3, '#1d4ed8', '#fff'))}
    ${pick('auction', 'Auction first', 'Captains bid for the players in your list. You can play matches with the teams afterwards.', figureOf('Auction', 'bowler', 0, '#ffb81c', '#1a1712'))}` : ''}
    <button type="button" class="start keepsake" ${act('openHistory')}><span><span class="wide">Past tournaments</span><span>${ui.pastCount ? `${ui.pastCount} kept. ` : ''}Every result and scorecard, and career runs and wickets for each player.</span></span>${CUP}</button>
    <nav class="links foot">${mainLinks(me)}</nav></div>`;
}

// ---------------------------------------------------------------- teams without an auction

const freePlayers = (v) => {
  const placed = new Set(v.squads.flatMap((t) => t.squad.map((p) => p.id)));
  return v.players.filter((p) => !placed.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
};

const SHOWN = 8; // names offered at once; typing narrows them down
export const splitNames = (text) => (text ?? '').split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean);
const alike = (a, b) => a.toLowerCase() === b.toLowerCase();

/** Who is ticked for a team but not added yet: players from the list, and new names. */
function ticked(v, ui, teamId) {
  const free = freePlayers(v);
  return (ui.picks[teamId] ?? []).map((x) => (x.id ? free.find((p) => p.id === x.id) : v.players.some((p) => alike(p.name, x.name)) ? null : x)).filter(Boolean);
}

/** What the add box of one team offers for the text in it. The last name is the one being typed. */
export function offer(v, ui, teamId) {
  const names = splitNames(ui.join[teamId]);
  const typed = /[,\n;]\s*$/.test(ui.join[teamId] ?? '') ? '' : names.at(-1) ?? '';
  const q = typed.toLowerCase();
  const picks = ticked(v, ui, teamId);
  const taken = new Set(v.squads.flatMap((t) => (t.id === teamId ? [] : ticked(v, ui, t.id).map((p) => p.id))));
  const pool = freePlayers(v).filter((p) => !taken.has(p.id));
  const fits = (p) => ` ${p.name.toLowerCase()}`.includes(` ${q}`); // the start of any word in the name
  const hits = pool.filter((p) => !picks.includes(p) && fits(p));
  const known = !q || v.players.some((p) => alike(p.name, typed)) || picks.some((p) => alike(p.name, typed));
  return { names, typed, picks, pool, hits, known, unsure: !known && hits.length > 0 };
}

/** The names to tap under the add box, and the words on its button. */
export function nameChips(v, ui, teamId) {
  const { names, typed, picks, pool, hits, known } = offer(v, ui, teamId);
  const chip = (p, on, label = esc(p.name)) => `<button type="button" aria-pressed="${on}" ${act('tickName', [teamId, p.id ? { id: p.id, name: p.name } : { name: p.name }])}>${label}</button>`;
  const shown = new Set([...picks, ...hits.slice(0, SHOWN)]);
  const chips = [...pool.filter((p) => shown.has(p)).map((p) => chip(p, picks.includes(p))), ...picks.filter((p) => !p.id).map((p) => chip(p, true))];
  if (!known && hits.length) chips.push(chip({ name: typed }, false, `+ New player "${esc(typed)}"`));
  const placed = typed ? v.squads.flatMap((t) => t.squad.filter((p) => ` ${p.name.toLowerCase()}`.includes(` ${typed.toLowerCase()}`)).map((p) => `${esc(p.name)} is in ${esc(t.name)}.`)).slice(0, 2) : [];
  const note = typed ? [...placed, !known && !hits.length ? `"${esc(typed)}" is new. Add puts the player in this team and in your list.` : ''].filter(Boolean).join(' ') : hits.length ? 'Tap players from your list, or type a name.' : '';
  const n = picks.length + names.length;
  return { html: `${note ? `<p class="quiet small">${note}</p>` : ''}${chips.join('')}`, button: n > 1 || picks.length ? `Add ${n}` : 'Add' };
}

export function squadEditor(v, ui, me) {
  if (!me.organiser) return head('Making the teams', 'The match has not started yet.', { links: mainLinks(me) }) + `<div class="body">${squads(v)}</div>`;
  const small = v.squads.filter((t) => t.squad.length < 2);
  const free = freePlayers(v).length;
  const sizes = v.squads.map((t) => t.squad.length);
  const uneven = !small.length && Math.min(...sizes) !== Math.max(...sizes);
  return head('Your teams', v.players.length ? 'Tap players from your list, or type new names.' : 'Type the names. Skills are not needed.', { links: link('More', act('open', 'more')) }) + `<div class="body">
    ${v.tournament ? '<p class="note">Changes count from the next match. Finished matches keep the players they had.</p>' : `<div>${stepper('Teams', 'teams', v.settings.teams, v.limits.teams, true)}</div>`}
    ${v.squads.map((t) => [t, nameChips(v, ui, t.id)]).map(([t, chips]) => `<section class="squad edit" style="${color(v, t.id)}"><div class="top"><label class="sr" for="team-${t.id}">Team name</label><input class="teamname" id="team-${t.id}" maxlength="24" value="${esc(t.name)}" data-team-name="${t.id}"><span>${count(t.squad.length, 'player')}</span></div>
      ${t.squad.map((p) => `<button type="button" class="row" ${act('editPlayer', p.id)}><b>${esc(p.name)}</b><span class="quiet small">${[p.captain ? 'Captain' : '', p.rated ? ROLE_NAMES[p.role].short : ''].filter(Boolean).join(', ') || 'Change'}</span></button>`).join('')}
      <form class="adder" data-join="${t.id}"><label class="sr" for="join-${t.id}">Add players to ${esc(t.name)}</label><input class="field" id="join-${t.id}" autocomplete="off" enterkeyhint="done" maxlength="800" placeholder="${free ? 'Type a name' : 'Amit, Priya, Dev'}" data-ui="join.${t.id}" value="${esc(ui.join[t.id])}"><button class="btn" id="add-${t.id}">${chips.button}</button></form>
      <div class="names" id="names-${t.id}">${chips.html}</div>
      ${free ? `<button type="button" class="link from" ${act('choosePlayers', t.id)}>See all ${free} with avatars</button>` : ''}
      ${t.squad.length ? `<label class="capt"><span>Captain</span><select class="chip" id="cap-${t.id}" data-captain="${t.id}"><option value="">Not chosen</option>${t.squad.map((p) => `<option value="${p.id}" ${p.captain ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}</section>`).join('')}
    ${free ? `<p class="quiet small">${count(free, 'player')} in your list ${free === 1 ? 'is' : 'are'} not in a team.</p>` : ''}
    ${uneven ? `<p class="quiet small">The teams are not the same size (${sizes.join(', ')}). You can still play.</p>` : ''}
    <button class="btn main push" ${small.length ? 'disabled' : send({ type: 'go', to: 'teams' })}>${small.length ? 'Add at least 2 players to each team' : 'Teams are ready'}</button></div>`;
}

// ---------------------------------------------------------------- setup

export function setup(v, ui, me) {
  const s = v.settings;
  const can = me.organiser;
  const auto = v.money?.autoLimits ?? {};
  return head('New auction', 'Change any number. Nothing is fixed.', { links: mainLinks(me) }) + `<div class="body">
    <div>
      ${stepper('Teams', 'teams', s.teams, v.limits.teams, can)}
      ${stepper('Total players', 'totalPlayers', s.totalPlayers, v.limits.totalPlayers, can)}
    </div>
    ${v.playing ? `<p class="note">${count(v.playing, 'player')} from your list. You can leave some out on the last screen before the auction.</p>` : ''}
    <p class="quiet">${sizesText(s.totalPlayers, s.teams)}, captains included.</p>
    <h3>Most of each role in a team</h3>
    <div class="tiles">${ROLES.map((r) => `<label class="tile"><input type="number" inputmode="numeric" min="0" max="50" data-limit="${r}" value="${s.limits[r] ?? ''}" placeholder="${v.playing ? auto[r] : 'Auto'}" ${can ? '' : 'disabled'} aria-label="Most ${ROLE_NAMES[r].many.toLowerCase()} in a team">${ROLE_NAMES[r].short}</label>`).join('')}</div>
    <p class="quiet small">Leave a role empty and the app shares those players out evenly.</p>
    ${can ? `<button class="btn main push" ${send({ type: 'go', to: v.playing >= s.totalPlayers ? 'ready' : 'players' })}>${v.playing >= s.totalPlayers ? 'Next: players and money' : `Next: add ${count(s.totalPlayers - v.playing, 'player')}`}</button>` : ''}</div>`;
}

// ---------------------------------------------------------------- players

const SKILL_NAMES = { bat: 'Batting', bowl: 'Bowling', field: 'Fielding', keep: 'Keeping' };

/** The player being typed, dancing in the look chosen so far. */
export const draftPicture = (d) => dancer({ ...d, id: d.id ?? 'new', role: d.roleOverride ?? skillRole(d) }, { shirt: '#26211d', ink: '#ffb81c' });

export function playerForm(v, ui) {
  const d = ui.draft;
  const parts = priceParts(d);
  const auto = skillPrice(d);
  const role = d.roleOverride ?? skillRole(d);
  const n = v.playing;
  const list = ui.overlay === 'players';
  const total = v.settings.totalPlayers;
  const direct = v.mode === 'direct';
  return head(d.id ? 'Change player' : 'Add players', d.id ? esc(v.players.find((p) => p.id === d.id)?.name) : direct ? 'Ratings are optional' : list ? 'New players go into your list' : `Player ${n + 1} of ${Math.max(total, n + 1)}`, { links: v.screen === 'players' && !list && n ? link(`Players so far (${n})`, send({ type: 'go', to: 'ready' })) : '' }) + `<div class="body">
    ${ui.said ? `<p class="said">${esc(ui.said)}</p>` : ''}
    <div class="show looks"><button type="button" aria-label="Previous look" ${act('look', -1)}>‹</button><div id="p-pic">${draftPicture(d)}</div><button type="button" aria-label="Next look" ${act('look', 1)}>›</button></div>
    <div class="card">
      <div class="top">${ui.said ? '<p class="quiet">I understood</p>' : ''}
        <label class="sr" for="p-name">Player's name</label><input id="p-name" class="field name" maxlength="24" autocomplete="off" placeholder="Player's name" value="${esc(d.name)}" data-draft="name">
        <div class="row" style="margin-top:10px"><label for="p-role" class="quiet">Role</label><select id="p-role" class="chip" data-draft="roleOverride">${ROLES.map((r) => `<option value="${r}" ${r === role ? 'selected' : ''}>${ROLE_NAMES[r].one}</option>`).join('')}</select></div>
        <div class="row" style="margin-top:8px"><label for="p-gender" class="quiet">Man or woman</label><select id="p-gender" class="chip" data-draft="gender">${[['', 'Not set'], ['man', 'Man'], ['woman', 'Woman']].map(([k, l]) => `<option value="${k}" ${k === (d.gender ?? '') ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        ${direct ? `<div class="row" style="margin-top:8px"><label for="p-team" class="quiet">Team</label><select id="p-team" class="chip" data-draft="teamId"><option value="">No team</option>${v.squads.map((t) => `<option value="${t.id}" ${t.id === d.teamId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>` : ''}</div>
      ${Object.entries(SKILL_NAMES).map(([k, label]) => `<div class="row rating"><span>${label}</span><span class="dots" role="group" aria-label="${label}: ${d[k]} out of 5">${[1, 2, 3, 4, 5].map((i) => `<button type="button" class="${i <= d[k] ? 'on' : ''}" aria-label="${label} ${i}" ${act('rate', [k, i])}></button>`).join('')}</span><span class="num">${direct ? '' : money(parts[k])}</span></div>`).join('')}
      ${direct ? '' : `<div class="row foot"><span>Base price</span><span class="num" id="p-price">${money(d.priceOverride ?? auto)}</span></div>`}
    </div>
    ${direct ? '<p class="quiet">Ratings are optional. They only decide the role shown next to the name.</p>' : d.priceOverride != null || ui.editPrice
      ? `<label class="block">Your own price<input id="p-own" class="field" type="number" inputmode="numeric" min="1" value="${d.priceOverride ?? ''}" placeholder="${auto}" data-draft="priceOverride"></label>${link(`Use the price from skills (${money(auto)})`, act('autoPrice'))}`
      : `<p class="quiet">Price comes from skills. Tap a dot to change a rating, or ${link('set your own price', act('ownPrice'))}.</p>`}
    <div class="pair push"><button class="btn" ${act('back')}>Back</button><button class="btn main" ${act('savePlayer')}>Save player</button></div>
    ${list && !d.id ? `<button class="btn outline" ${act('savePlayer', true)}>Save and add another</button>` : ''}
    ${d.id ? `<button class="btn" ${act('removePlayer', d.id)}>Remove this player</button>` : ''}</div>`;
}

export function playersWait(v) {
  return head('Adding players', `${v.playing} of ${v.settings.totalPlayers} so far`) + `<div class="body">${playerList(v, false)}</div>`;
}

const playerList = (v, can) => `<div class="list">${v.players.filter((p) => can || !p.out).sort((a, b) => b.price - a.price || a.name.localeCompare(b.name)).map((p) => {
  const inner = `<span class="strong">${esc(p.name)}${p.captainOf ? '<span class="badge">Captain</span>' : ''}</span><span class="role">${ROLE_NAMES[p.role].short}</span><span class="price num">${money(p.price)}</span>`;
  return can ? `<div class="tick ${p.out ? 'off' : ''}"><input type="checkbox" id="in-${p.id}" aria-label="${esc(p.name)} plays in this auction" data-playing="${p.id}" ${p.out ? '' : 'checked'}><button type="button" class="row" ${act('editPlayer', p.id)}>${inner}</button></div>` : `<div class="row line">${inner}</div>`;
}).join('')}</div>`;

export function ready(v, ui, me) {
  const can = me.organiser;
  const m = v.money;
  const s = v.settings;
  const n = v.playing;
  const missing = v.teams.filter((t) => !t.captainId).length;
  const enough = n >= v.teams.length * 2;
  return head(`${count(n, 'player')} ready`, n < s.totalPlayers ? `You planned ${s.totalPlayers}` : sizesText(n, s.teams), { links: (can ? link('Auction settings', send({ type: 'go', to: 'setup' })) : '') + mainLinks(me) }) + `
    <section class="panel"><div class="half"><div><div class="num">${money(m.total)}</div>All players at base price</div>${m.share ? `<div><div class="num">${money(m.share)}</div>Full share, with ${s.extraPct}% extra</div>` : ''}</div>
      ${m.teams ? `<div class="split stack">${m.teams.map((t, i) => `<div class="row"><span>${esc(v.teams[i].name)}<br><span class="small">${count(t.size, 'player')}, captain ${money(t.captainPrice)}</span></span><span class="num">${money(t.money)}</span></div>`).join('')}</div><p class="small">Money to bid with. A captain's own price comes off the full share, but every team keeps enough to fill its places.</p>` : `<p class="split">${missing ? `Choose ${missing === 1 ? 'one more captain' : `${missing} captains`} to see the money for each team.` : 'Add more players to see the money.'}</p>`}</section>
    <div class="body">
      <h2>Captains</h2>
      ${v.teams.map((t) => (can ? `<div class="half"><label class="block small">Team name<input class="field" id="team-${t.id}" maxlength="24" value="${esc(t.name)}" data-team-name="${t.id}"></label><label class="block small">Captain<select class="field" id="cap-${t.id}" data-captain="${t.id}"><option value="">Choose</option>${v.players.filter((p) => !p.out).map((p) => `<option value="${p.id}" ${p.id === t.captainId ? 'selected' : ''}>${esc(p.name)}${p.captainOf && p.captainOf !== t.id ? ' (captain)' : ''}</option>`).join('')}</select></label></div>` : `<div class="row line"><span>${esc(t.name)}</span><span>${esc(v.players.find((p) => p.id === t.captainId)?.name ?? 'Not chosen')}</span></div>`)).join('')}
      <h2>Players</h2>
      ${can ? '<p class="quiet small">Untick anyone who is not playing. Tap a name to change skills, price or avatar.</p>' : ''}
      ${playerList(v, can)}
      ${can ? `${link('Add a player', act('addPlayer'), 'red')}
      <h2>Auction money</h2><div>${stepper('Extra bidding money, %', 'extraPct', s.extraPct, v.limits.extraPct, true, 5)}${stepper('Bid step', 'step', s.step, v.limits.step, true, 10)}</div>
      <button class="btn main push" ${missing || !enough ? 'disabled' : send({ type: 'startAuction' })}>${!enough ? `Add ${v.teams.length * 2 - n} more players` : missing ? 'Choose the captains' : 'Start the auction'}</button>
      ${link('Start again with new teams', send({ type: 'newGame' }))}` : ''}</div>`;
}

// ---------------------------------------------------------------- auction

const auctionLinks = (v, me) => link('Teams so far', act('open', 'squads')) + (me.organiser ? (v.auction.canUndoSale ? link('Undo last sale', send({ type: 'undoSale' })) : '') + link('More', act('open', 'more')) : link('Control the match', act('open', 'join')));

export function auction(v, ui, me) {
  const a = v.auction;
  if (!a.lot) return leftovers(v, ui, me);
  const lot = a.lot;
  const p = v.players.find((x) => x.id === lot.id);
  const role = ROLE_NAMES[lot.role];
  const top = lot.bids.at(-1);
  const team = (id) => a.teams.find((t) => t.id === id);
  const anyone = a.teams.some((t) => t.bid.can);
  const why = { full: 'Team is full', role: `${role.many} full`, money: 'Not enough money', leading: 'Leading', round: 'Not in this round' };
  const pic = figure(v, lot.id, top?.teamId, { cls: 'enter' });
  return `<header class="head lot">${ball}<p>${a.lastRound ? 'Last round' : `Player ${a.number} of ${a.of}`}</p><h1>${esc(lot.name)}</h1><div class="stage"><div><p class="strong">${role.one}</p><p class="skills">${[['Bat', p.bat], ['Bowl', p.bowl], ['Keep', p.keep], ['Field', p.field]].filter(([k, n]) => n || k !== 'Keep').map(([k, n]) => `<span>${k} <b>${n}/5</b></span>`).join('')}</p></div>${me.organiser ? `<button type="button" class="pic" aria-label="Change the avatar of ${esc(lot.name)}" ${act('avatarOf', lot.id)}>${pic}</button>` : `<div class="pic">${pic}</div>`}</div><nav class="links">${auctionLinks(v, me)}</nav></header>
    ${top ? `<div class="lead row" style="${color(v, top.teamId)}"><div>Highest bid<div class="wide">${esc(team(top.teamId).name)}</div></div><div class="num">${money(top.amount)}</div></div>` : `<div class="lead row" style="--c:var(--ink);--on:#fff"><div>${lot.price < p.price ? 'Lowered price' : 'Base price'}</div><div class="num">${money(lot.price)}</div></div>`}
    <div class="body"><div class="teams">${a.teams.map((t) => {
      const b = t.bid;
      return `<section class="team" style="${color(v, t.id)}" aria-label="${esc(t.name)}"><h3>${esc(t.name)}</h3><span class="quiet">Money left</span><span class="num">${money(t.money)}</span>
        <span>${b.can || b.reason === 'leading' ? `Can bid up to <b>${money(b.max)}</b>` : "Can't bid on this player"}</span><span>${role.many} <b>${t.roles[lot.role]} of ${a.limits[lot.role]}</b></span><span>${t.places ? `${count(t.places, 'place')} to fill` : 'Team is full'}</span>
        ${me.organiser ? `<button class="btn" ${b.can ? send({ type: 'bid', teamId: t.id, amount: b.next }) : 'disabled'}>${b.can ? `Bid ${money(b.next)}` : why[b.reason] ?? "Can't bid"}</button>
        ${b.can ? (ui.bidFor === t.id ? `<form novalidate data-bid="${t.id}"><label class="sr" for="own-bid">Bid for ${esc(t.name)}</label><input id="own-bid" class="field" type="number" inputmode="numeric" min="${b.least}" max="${b.max}" placeholder="${b.least} to ${b.max}" data-ui="ownBid" value="${esc(ui.ownBid)}"><button class="btn">Bid this</button></form>` : link('Other amount', act('otherBid', t.id))) : ''}` : ''}</section>`;
    }).join('')}</div>
    ${lot.bids.length ? `<p class="quiet">Bids so far</p><div class="pills">${lot.bids.map((b) => `<span class="pill" style="${color(v, b.teamId)}">${money(b.amount)}</span>`).join('')}</div>` : ''}
    ${me.organiser ? `<div class="push stack">${a.canUndoBid ? link(lot.bids.length ? 'Undo last bid' : 'Back to leftover players', send({ type: 'undoBid' })) : ''}
      ${top ? `<button class="btn main" ${send({ type: 'sold' })}>Sold to ${esc(team(top.teamId).name)}</button>`
        : a.lastRound ? `<button class="btn main" ${send({ type: 'sold' })}>No bids: ${esc(team(lot.noBidTeam).name)} takes this player for ${money(lot.price)}</button>`
        : `<button class="btn main" ${send({ type: 'unsold' })}>${anyone ? 'Unsold' : 'Nobody can bid. Keep for the last round'}</button>`}</div>` : ''}</div>`;
}

function leftovers(v, ui, me) {
  const a = v.auction;
  const name = (id) => esc(a.teams.find((t) => t.id === id).name);
  const reason = (l) => {
    if (l.kind === 'bid') return l.why === 'role-limit' ? `Every team has its limit of ${ROLE_NAMES[l.role].many.toLowerCase()}, so the limit is lifted. ${count(l.teams.length, 'team')} can bid.` : l.why === 'price' ? 'Nobody can pay the base price, so it is lowered.' : `${count(l.teams.length, 'team')} can take this player, so they bid again.`;
    return { 'only-fit': `Fits only in ${name(l.teams[0])}.`, 'last-places': `The free place is in ${name(l.teams[0])}.`, 'role-limit': `Role limit lifted. Only ${name(l.teams[0])} has a place.`, price: `Nobody can pay ${money(l.basePrice)}, so the price is lowered.` }[l.why];
  };
  return head(`${count(a.leftovers.length, 'player')} left`, 'Last round. Everyone joins a team.', { links: auctionLinks(v, me) }) + `<div class="body">
    ${a.leftovers.map((l) => `<section class="stack line"><div class="row"><div><h2>${esc(l.name)}</h2><span class="quiet">${ROLE_NAMES[l.role].one}</span></div><span class="num" style="font-size:26px">${money(l.price)}</span></div><p>${reason(l)}</p>
      ${me.organiser ? (l.kind === 'give' ? `<button class="btn" style="${color(v, l.teams[0])};background:var(--c);color:var(--on)" ${send({ type: 'give', playerId: l.id })}>Give to ${name(l.teams[0])} for ${money(l.price)}</button>` : `<button class="btn main" ${send({ type: 'reopen', playerId: l.id })}>Bid for ${esc(l.name)}</button>`) : ''}</section>`).join('')}</div>`;
}

const squads = (v) => (v.mode === 'direct' ? plainSquads(v) : `<div class="teams">${v.squads.map((t) => `<section class="squad" style="${color(v, t.id)}"><div class="top"><div class="wide">${esc(t.name)}</div>${count(t.squad.length, 'player')}${t.places ? `, ${t.places} to come` : ''}<br>${money(t.money)} left</div>${t.squad.map((p) => `<div class="row"><div><b>${esc(p.name)}</b><br><span class="quiet small">${ROLE_NAMES[p.role].short}${p.captain ? ', captain' : ''}</span></div><span class="num strong">${p.captain ? '' : money(p.paid)}</span></div>`).join('')}</section>`).join('')}</div>
  <p>Team strength, from base prices</p><div class="bars">${v.squads.map((t) => `<span style="${color(v, t.id)};flex-grow:${t.strength}">${money(t.strength)}</span>`).join('')}</div>`);
const plainSquads = (v) => `<div class="teams">${v.squads.map((t) => `<section class="squad" style="${color(v, t.id)}"><div class="top"><div class="wide">${esc(t.name)}</div>${count(t.squad.length, 'player')}</div>${t.squad.map((p) => `<div class="row"><div><b>${esc(p.name)}</b>${p.captain || p.rated ? `<br><span class="quiet small">${[p.rated ? ROLE_NAMES[p.role].short : '', p.captain ? 'captain' : ''].filter(Boolean).join(', ').replace(/^c/, 'C')}</span>` : ''}</div></div>`).join('')}</section>`).join('')}</div>`;

const PLAYOFFS = [['ipl', 'IPL playoffs', 'Qualifier 1, Eliminator, Qualifier 2, final', 4], ['semis', 'Semi-finals', 'Two semi-finals and a final', 4], ['final', 'Final only', 'The top two teams meet', 2], ['none', 'No final', 'The top of the table wins', 2]];
const oversSteppers = (v) => `<div>${stepper('Overs per side', 'overs', v.settings.overs, v.limits.overs, true)}${stepper('Most overs per bowler', 'maxOvers', v.settings.maxOvers, v.limits.maxOvers, true)}</div>`;

function drawForm(v, ui) {
  const n = v.squads.length;
  const straight = n > 2 && ui.format === 'knockout';
  const formats = n > 2 ? `<h3>Kind of tournament</h3><div class="stack">${choice('format', 'league', 'League first', 'Everyone meets everyone', { selected: !straight })}${choice('format', 'knockout', 'Knockout', 'Lose once and you are out', { selected: straight })}</div>` : '';
  if (straight) {
    const next = 2 ** Math.ceil(Math.log2(n)) - n;
    return `${formats}<p class="quiet">${count(n - 1, 'match', 'matches')}, up to the final. ${next ? `With ${n} teams, ${next === 1 ? '1 team goes' : `${next} teams go`} straight to the next round. ` : ''}Who meets who is drawn by chance.</p>
    <button class="btn main" ${send({ type: 'draw', legs: 1, playoffs: 'knockout' })}>Make the draw</button>`;
  }
  const legs = ui.legs ?? (n === 2 ? 3 : 1);
  const end = ui.playoffs ?? (n >= 4 ? 'ipl' : n === 3 ? 'final' : 'none');
  const league = legs * n * (n - 1) / 2;
  const later = { ipl: 4, semis: 3, final: 1, none: 0 }[end];
  return `${formats}<h3>${n === 2 ? 'Matches in the series' : 'Each team meets every other team'}</h3>
    <div class="grid4">${(n === 2 ? [1, 3, 5, 7] : [1, 2, 3, 4]).map((k) => `<button type="button" class="choice mid" aria-pressed="${k === legs}" ${act('pick', ['legs', k])}>${n === 2 ? k : { 1: 'Once', 2: 'Twice' }[k] ?? `${k} times`}</button>`).join('')}</div>
    <h3>How it ends</h3>
    <div class="stack">${PLAYOFFS.filter((p) => n >= p[3]).map(([k, name, about]) => choice('playoffs', k, name, about, { selected: k === end })).join('')}</div>
    <p class="quiet">${count(league, 'league match', 'league matches')}${later ? ` and ${count(later, 'playoff match', 'playoff matches')}` : ''}. The order is drawn by chance.</p>
    <button class="btn main" ${send({ type: 'draw', legs, playoffs: end })}>Make the draw</button>`;
}

const matchRow = (m, me) => `<div class="row line"><span><b>${m.teams.map(esc).join(' v ')}</b><br><span class="quiet">${esc(m.result ?? 'Not finished')}</span></span>${me.past ? link('Scorecard', act('pastMatch', m.id)) : me.organiser ? link(m.result ? 'Scorecard' : 'Continue', send({ type: 'openMatch', matchId: m.id })) : ''}</div>`;

export function teams(v, ui, me) {
  if (v.tournament) return tournament(v, ui, me);
  const can = me.organiser;
  const two = v.squads.length === 2;
  const pickA = ui.matchA ?? v.squads[0].id;
  const pickB = ui.matchB ?? v.squads[1].id;
  const choose = (id, key, value) => `<label class="block small">${key === 'matchA' ? 'First team' : 'Second team'}<select id="${id}" class="field" data-ui="${key}">${v.squads.map((t) => `<option value="${t.id}" ${t.id === value ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`;
  const direct = v.mode === 'direct';
  const sizes = v.squads.map((t) => t.squad.length);
  const even = Math.max(...sizes) - Math.min(...sizes) < 2;
  const own = direct ? link('Change teams', send({ type: 'go', to: 'squads' })) : v.matches.length ? '' : link('Undo last sale', send({ type: 'undoSale' }));
  const cup = two ? 'Series' : 'Tournament';
  const play = ui.play ?? 'match';
  return head('Teams are ready', even ? sizesText(sizes.reduce((n, x) => n + x, 0), sizes.length) : count(sizes.length, 'team'), { links: can ? own + link('More', act('open', 'more')) : link('Control the match', act('open', 'join')) }) + `<div class="body">${squads(v)}
    ${v.matches.length ? `<h2>Matches</h2>${v.matches.map((m) => matchRow(m, me)).join('')}` : ''}
    ${can ? `<h2>What do you want to play?</h2><div class="half">${[['match', 'One match'], ['cup', cup]].map(([k, l]) => `<button type="button" class="choice mid" aria-pressed="${k === play}" ${act('pick', ['play', k])}>${l}</button>`).join('')}</div>
    ${oversSteppers(v)}
    ${play === 'cup' ? `<p class="quiet">With a draw, caps and awards.</p>${drawForm(v, ui)}`
      : `${two ? '' : `<div class="half">${choose('match-a', 'matchA', pickA)}${choose('match-b', 'matchB', pickB)}</div>`}<button class="btn main" ${send({ type: 'startMatch', a: pickA, b: pickB })}>Start the match</button>`}` : ''}</div>`;
}

// ---------------------------------------------------------------- tournament

const word = (t) => (t.teams.length === 2 ? 'series' : 'tournament');
const tName = (t, id) => esc(t.teams.find((x) => x.id === id)?.name);
/** One side of a match in the draw: the team in its colours with its score, or who will come here. */
const slot = (v, t, f, k) => (f[k]
  ? `<div class="slot ${f.winner ? (f.winner === f[k] ? 'win' : 'out') : ''}" style="${color(v, f[k])}"><b>${tName(t, f[k])}</b>${f.scores?.[f[k]] ? `<span class="num">${esc(f.scores[f[k]])}</span>` : ''}</div>`
  : `<div class="slot open">${esc(f[`${k}Text`])}</div>`);
const CUP = '<svg class="cup" viewBox="0 0 64 64" aria-hidden="true"><path d="M17 12H7c0 14 5 20 13 21M47 12h10c0 14-5 20-13 21" fill="none" stroke="#f2b632" stroke-width="5"/><path d="M15 6h34c0 22-4 34-17 34S15 28 15 6z" fill="#f2b632"/><path d="M29 38h6v10h-6z" fill="#c98f17"/><path d="M20 48h24v9H20z" fill="#f2b632"/></svg>';
/** Lines from one row of the bracket to the next: [path, whether that result is known, dashed]. */
const join = (...lines) => `<svg class="join" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">${lines.map(([d, on, dash]) => `<path d="${d}" class="${on ? 'on' : ''} ${dash ? 'dash' : ''}"/>`).join('')}</svg>`;

/** The playoffs as a chart that ends at the trophy. `box` draws one match. */
function bracket(v, t, later, box) {
  const at = Object.fromEntries(later.map((f, i) => [f.stage, { f, html: box(f, i), won: !!f.winner }]));
  const { q1, el, q2, sf1, sf2, final } = at;
  const meet = (a, b) => join(['M25 0V5H50V10', a], ['M75 0V5H50V10', b]);
  const before = q1 ? `<div class="two">${q1.html}${el.html}</div>${join(['M25 0V10', q1.won], ['M42 0V5H68V10', q1.won, true], ['M80 0V10', el.won])}
      <div class="two"><i class="pole ${q1.won ? 'on' : ''}"></i>${q2.html}</div>${meet(q1.won, q2.won)}`
    : sf1 ? `<div class="two">${sf1.html}${sf2.html}</div>${meet(sf1.won, sf2.won)}` : '';
  return `<div class="bracket">${before}<div class="one">${final.html}</div>${join(['M50 0V10', final.won])}
    <div class="one winner">${CUP}<p class="wide">Winner</p>${t.champion ? `<div class="slot win" style="${color(v, t.champion)}"><b>${tName(t, t.champion)}</b></div>` : '<div class="slot open">Winner of the final</div>'}</div></div>
    ${q1 ? '<p class="quiet small">A full line is the winner going on. The dashed line is the loser of Qualifier 1, who gets a second chance.</p>' : ''}`;
}

/**
 * A knockout. Up to four teams it runs down to the trophy. With more, the two halves run
 * towards the final in the middle, so there are never more than two matches side by side.
 */
function knockoutBracket(v, t, box) {
  const by = Object.fromEntries(t.fixtures.map((f, i) => [f.stage, { f, i, kids: f.from.filter(([how]) => how === 'winner').map(([, stage]) => stage) }]));
  const won = (stage) => !!by[stage].f.winner;
  /** A match and everything that leads to it. `up` draws it the other way round; `half` is one side of a pair. */
  const tree = (stage, up, half) => {
    const { f, i, kids } = by[stage];
    const own = `<div class="${half ? 'cell' : 'one'}">${box(f, i)}</div>`;
    if (!kids.length) return own;
    const [a, b] = kids;
    const before = b ? `<div class="two ${up ? 'up' : 'down'}">${kids.map((k) => `<div>${tree(k, up, true)}</div>`).join('')}</div>` : tree(a, up, half);
    const lines = !b ? join(['M50 0V10', won(a)]) : up ? join(['M50 0V5H25V10', won(a)], ['M50 0V5H75V10', won(b)]) : join(['M25 0V5H50V10', won(a)], ['M75 0V5H50V10', won(b)]);
    return up ? own + lines + before : before + lines + own;
  };
  const { f, i, kids } = by.final;
  const champion = t.champion ? `<div class="slot win" style="${color(v, t.champion)}"><b>${tName(t, t.champion)}</b></div>` : '';
  if (kids.length === 2 && kids.some((k) => by[k].kids.length)) {
    return `<div class="bracket">${tree(kids[0], false)}${join(['M50 0V10', won(kids[0])])}
      <div class="one centre">${CUP}${box(f, i)}${champion && `<p class="wide">Winner</p>${champion}`}</div>
      ${join(['M50 0V10', won(kids[1])])}${tree(kids[1], true)}</div>`;
  }
  return `<div class="bracket">${tree('final', false)}${join(['M50 0V10', won('final')])}<div class="one winner">${CUP}<p class="wide">Winner</p>${champion || '<div class="slot open">Winner of the final</div>'}</div></div>`;
}

/** Rain or a tie in a knockout: there is no table to decide it, so the organiser does. */
function throughPage(v, ui) {
  const t = v.tournament;
  const f = t?.fixtures.find((x) => x.id === ui.through);
  if (!f?.a || !f.b) return null;
  return head('Who goes through?', esc(f.label)) + `<div class="body"><p>${f.status === 'tied' ? 'The match is tied and there is no Super Over.' : f.status === 'live' ? 'The match ends here, without a result.' : 'The match is not played.'} A knockout has no points table, so you decide, for example with a coin toss.</p>
    <div class="versus">${['a', 'b'].map((k) => `<button type="button" class="slot" style="${color(v, f[k])}" ${send({ type: 'noResult', fixtureId: f.id, through: f[k] })}><b>${tName(t, f[k])}</b><span class="small">goes through</span></button>`).join('<b class="vs">v</b>')}</div></div>`;
}
const isKnockout = (v) => v.tournament?.playoffs === 'knockout';
/** Ending a match without a winner: a question in a league, a choice in a knockout. */
const noResult = (v, fixtureId) => (isKnockout(v) ? act('goThrough', fixtureId) : send({ type: 'noResult', fixtureId }));

function tournament(v, ui, me) {
  const t = v.tournament;
  const can = me.organiser;
  const tab = ui.tab ?? (t.champion ? 'caps' : 'matches');
  const left = t.fixtures.filter((f) => f.status !== 'done').length;
  const links = me.past ? '' : can ? link('More', act('open', 'more')) : link('Control the match', act('open', 'join'));
  const top = t.champion ? champions(v, t, links) : head(t.teams.length === 2 ? 'The series' : 'Tournament', `${count(left, 'match', 'matches')} to play`, { links });
  const tabs = `<nav class="tabs">${[['matches', 'Matches'], ...(isKnockout(v) ? [] : [['table', 'Table']]), ['caps', 'Caps'], ['teams', 'Teams']].map(([k, l]) => `<button type="button" aria-pressed="${k === tab}" ${act('pick', ['tab', k])}>${l}</button>`).join('')}</nav>`;
  const body = { matches: () => fixtures(v, ui, t, me), table: () => pointsTable(v, t), caps: () => caps(v, ui, t, me.past), teams: () => `${can && v.mode === 'direct' ? link('Change teams', send({ type: 'go', to: 'squads' })) : ''}${squads(v)}` }[tab]();
  return `${top}${tabs}<div class="body">${me.past ? ui.pastButtons : ''}${body}</div>`;
}

// ---------------------------------------------------------------- past tournaments

const day = (iso, more = {}) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...more });
/** "26 Dec 2026", or "24 Dec to 26 Dec 2026" when it took more than a day. */
const days = (a, b) => (!a ? '' : day(a) === day(b) ? day(a) : `${day(a, new Date(a).getFullYear() === new Date(b).getFullYear() ? { year: undefined } : {})} to ${day(b)}`);

function pastPage(v, ui, me) {
  const { list, career } = ui.past;
  const tab = ui.pastTab ?? 'list';
  const tabs = `<nav class="tabs">${[['list', 'Tournaments'], ['career', 'Career']].map(([k, l]) => `<button type="button" aria-pressed="${k === tab}" ${act('pick', ['pastTab', k])}>${l}</button>`).join('')}</nav>`;
  const item = (x) => `<button type="button" class="past ${x.open ? 'open' : ''}" ${act('openPast', x.id)}><span class="small">${esc(x.kind)}, ${days(x.from, x.to)}</span><b>${esc(x.title)}</b><span class="small">${esc(x.text)}</span></button>`;
  const listed = list.length ? `<div class="stack">${list.map(item).join('')}</div>`
    : `<div class="empty">${CUP}<h2>Nothing here yet</h2><p>${v.tournament || v.matches.length ? 'What you are playing now comes here when you start something new.' : 'Play a tournament or a match. It comes here when you start something new.'} Every scorecard, the table and the caps are kept.</p></div>`;
  return head('Past tournaments', list.length ? `${list.length} kept` : 'Every result, and what each player did') + tabs + `<div class="body">${tab === 'list' ? listed : careerList(ui, career)}</div>`;
}

const CAREER = { runs: ['Runs', (p) => p.runs, 'run'], wickets: ['Wickets', (p) => p.wickets, 'wicket'], titles: ['Titles', (p) => p.titles, 'title'] };
function careerList(ui, career) {
  if (!career.length) return `<div class="empty">${CUP}<h2>No matches yet</h2><p>Runs, wickets and awards from every match add up here.</p></div>`;
  const by = ui.careerBy ?? 'runs';
  const [, value, one] = CAREER[by];
  const rows = [...career].sort((a, b) => value(b) - value(a) || b.runs - a.runs || b.wickets - a.wickets || a.name.localeCompare(b.name));
  const block = (title, list) => (list.length ? `<h3>${title}</h3><dl class="facts">${list.map(([k, x]) => `<div><dt>${esc(k)}</dt><dd class="num">${esc(x)}</dd></div>`).join('')}</dl>` : '');
  return `<div class="grid3">${Object.entries(CAREER).map(([k, [l]]) => `<button type="button" class="choice mid" aria-pressed="${k === by}" ${act('pick', ['careerBy', k])}>${l}</button>`).join('')}</div>
    <p class="quiet small">Every match counts, also what is being played now. Super Overs don't. Tap a player for more.</p>
    <div>${rows.map((p, i) => {
      const open = ui.careerOpen === p.name;
      return `<section class="line"><button type="button" class="row careerrow" aria-expanded="${open}" ${act('careerOpen', p.name)}><span><span class="quiet num">${i + 1}</span> <b>${esc(p.name)}</b><br><span class="quiet small">${count(p.matches, 'match', 'matches')}${by === 'runs' ? `, ${count(p.wickets, 'wicket')}` : `, ${count(p.runs, 'run')}`}</span></span><span class="value"><span class="num">${value(p)}</span><br><span class="quiet small">${value(p) === 1 ? one : `${one}s`}</span></span></button>
        ${open ? `<div class="stack more">${block('Batting', p.batting)}${block('Bowling', p.bowling)}${block('Fielding', p.fielding)}${p.honours.length ? `<h3>Won</h3><p>${p.honours.map(([k, n]) => `${esc(k)}${n > 1 ? ` (${n} times)` : ''}`).join(', ')}</p>` : ''}${p.batting.length || p.bowling.length || p.fielding.length ? '' : '<p class="quiet">Did not bat or bowl.</p>'}</div>` : ''}</section>`;
    }).join('')}</div>`;
}

/** One kept tournament, or the single matches played between two of them. Nothing here can change it. */
function pastOne(ui, me) {
  const { id, view: v } = ui.pastOne;
  const line = ui.past.list.find((x) => x.id === id);
  if (!line) return null;
  const pastButtons = (line.open ? `<p class="note">This one is not finished. ${me.organiser ? 'You can go on from where it stopped.' : ''}</p>${me.organiser ? `<button class="btn main" ${send({ type: 'bringBack', id })}>Continue this ${v.tournament ? word(v.tournament) : 'match'}</button>` : ''}` : '');
  const remove = me.organiser ? `<div class="body">${link('Delete this from the list', send({ type: 'deletePast', id }), 'red')}</div>` : '';
  const seen = { organiser: false, past: id };
  if (v.tournament) return tournament(v, { ...ui, tab: ui.tab, pastButtons, dealt: null, excel: {} }, seen) + remove;
  return head(esc(line.title), `${days(line.from, line.to)}`) + `<div class="body">${pastButtons}${v.matches.map((m) => matchRow(m, seen)).join('')}<h2>Teams</h2>${squads(v)}</div>${remove}`;
}

function champions(v, t, links) {
  const squad = v.squads.find((x) => x.id === t.champion);
  // The captain lifts the trophy in the middle, with team-mates on both sides. Colours are
  // swapped, so the shirts stand out from a background in the team's own colour.
  const [back, front] = colors(v, t.champion);
  const kit = { shirt: front, ink: back };
  const mates = squad.squad.slice(1, 5).map((p) => figure(v, p.id, t.champion, kit));
  const half = Math.ceil(mates.length / 2);
  return `<header class="head won champions" style="${color(v, t.champion)}"><h1>${esc(t.championText)}</h1><div class="party">${mates.slice(0, half).join('')}${figure(v, squad.captainId, t.champion, { ...kit, trophy: true, cls: 'lead-dancer' })}${mates.slice(half).join('')}</div><nav class="links">${links}</nav></header>`;
}

function fixtures(v, ui, t, me) {
  const can = me.organiser;
  const next = t.fixtures.find((f) => f.id === t.next);
  const teamsOf = (f) => `${tName(t, f.a)} v ${tName(t, f.b)}`;
  const nextCard = next && !me.past ? `<section class="panel nextup"><p>${next.status === 'todo' ? 'Next' : next.status === 'tied' ? 'Tied' : 'Being played'}: ${esc(next.label)}</p><h2>${teamsOf(next)}</h2>
    ${can ? (next.status === 'todo' ? `<button class="btn light" ${send({ type: 'startMatch', fixtureId: next.id })}>Start this match</button><p class="small">${count(v.settings.overs, 'over')} each side, at most ${v.settings.maxOvers} per bowler</p>` : `<button class="btn light" ${send({ type: 'openMatch', matchId: next.matchId })}>${next.status === 'tied' ? 'Decide the match' : 'Continue'}</button>`) : ''}</section>` : '';
  const buttons = (f) => {
    if (me.past && f.matchId) return `<div class="acts">${link('Scorecard', act('pastMatch', f.matchId))}</div>`;
    if (!can) return '';
    const list = [];
    if (f.noResult) list.push(link('Take it back', send({ type: 'resume', fixtureId: f.id })));
    if (f.matchId) list.push(link({ live: 'Continue', tied: 'Decide' }[f.status] ?? 'Scorecard', send({ type: 'openMatch', matchId: f.matchId })));
    if (f.status === 'todo') list.push(f.id !== t.next ? link('Play now', send({ type: 'startMatch', fixtureId: f.id })) : link('No play possible', noResult(v, f.id)));
    return list.length ? `<div class="acts">${list.join('')}</div>` : '';
  };
  const dealt = ui.dealt === t.id;
  const box = (f, i, cls, sides) => `<section class="fixture ${cls} ${dealt ? 'deal' : ''}" style="--i:${Math.min(i, 14)}"><p class="small strong">${esc(f.label)}</p>${sides}${f.text ? `<p class="small">${esc(f.text)}</p>` : f.status === 'live' ? '<p class="small">Being played</p>' : ''}${buttons(f)}</section>`;
  const versus = (f, i) => box(f, i, '', `<div class="versus">${slot(v, t, f, 'a')}<b class="vs">v</b>${slot(v, t, f, 'b')}</div>`);
  const league = t.fixtures.filter((f) => f.stage === 'league');
  const later = t.fixtures.filter((f) => f.stage !== 'league');
  const mine = new Set(t.fixtures.map((f) => f.id));
  const other = v.matches.filter((m) => !mine.has(m.fixtureId));
  const chart = (title, body) => `<section class="chart"><h2>${title}</h2>${body}</section>`;
  const tie = (f, i) => box(f, i, 'tie', slot(v, t, f, 'a') + slot(v, t, f, 'b'));
  const round = (f) => f.stage.split('-')[0];
  const straightIn = isKnockout(v) ? later.filter((f) => round(f) !== round(later[0])).flatMap((f) => f.from.filter(([how]) => how === 'team').map(([, id]) => tName(t, id))) : [];
  const leagueChart = isKnockout(v) ? '' : chart(later.length && t.leagueDone ? 'League' : 'The draw', league.map(versus).join(''));
  const laterChart = isKnockout(v) ? chart('The draw', `<p class="quiet small">Lose once and you are out.${straightIn.length ? ` Drawn straight into the next round: ${straightIn.join(', ')}.` : ''}</p>${knockoutBracket(v, t, tie)}`) : later.length ? chart(later.length > 1 ? 'Playoffs' : 'The final', `${t.leagueDone ? '' : `<p class="quiet small">The top ${t.through} teams in the table come here.</p>`}${bracket(v, t, later, (f, i) => tie(f, i + league.length))}`) : '';
  return `${nextCard}
    ${t.leagueDone ? laterChart + leagueChart : leagueChart + laterChart}
    ${other.length ? `<h2>Other matches</h2>${other.map((m) => matchRow(m, me)).join('')}` : ''}
    ${can ? (ui.newDraw ? `<h2>New draw</h2>${drawForm(v, ui)}` : `<h2>Change</h2>${oversSteppers(v)}<div class="row">${link(t.started ? 'Make a new draw' : 'Draw again', act('pick', ['newDraw', true]))}${link('Remove the draw', send({ type: 'removeDraw' }))}</div>`) : ''}`;
}

function pointsTable(v, t) {
  const rate = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}`;
  const line = t.playoffs !== 'none' && t.through < t.table.length;
  return `<table class="points"><thead><tr><th scope="col">Team</th><th scope="col"><abbr title="Played">P</abbr></th><th scope="col"><abbr title="Won">W</abbr></th><th scope="col"><abbr title="Lost">L</abbr></th><th scope="col"><abbr title="Tied or no result">N/R</abbr></th><th scope="col"><abbr title="Net run rate">NRR</abbr></th><th scope="col">Pts</th></tr></thead>
    <tbody>${t.table.map((r, i) => `<tr class="${line && i === t.through - 1 ? 'cutoff' : ''}"><td><span class="side"><i style="${color(v, r.id)}"></i><b>${esc(r.name)}</b></span></td><td>${r.played}</td><td>${r.won}</td><td>${r.lost}</td><td>${r.shared}</td><td>${rate(r.rate)}</td><td><b>${r.points}</b></td></tr>`).join('')}</tbody></table>
    <p class="quiet small">${line ? `The top ${t.through} go through. ` : ''}A win is 2 points. A tie that stands or no result is 1 point each. Teams level on points are split by net run rate (NRR): runs an over scored, minus runs an over given away.</p>`;
}

function caps(v, ui, t, past) {
  const inTeam = (w) => (w.teamId ? tName(t, w.teamId) : '');
  const names = (a) => a.winners.map((w) => esc(w.name)).join(' and ');
  const list = (a) => (a.top.length > 1 ? `${link(ui.openList === a.key ? 'Hide the list' : 'Top players', act('openList', a.key))}${ui.openList === a.key ? `<ol class="rank">${a.top.map((w) => `<li><span><b>${esc(w.name)}</b> <span class="quiet small">${inTeam(w)}</span></span><b class="num">${esc(w.value)}</b></li>`).join('')}</ol>` : ''}` : '');
  // Every cap is the same kind of card. Until somebody leads, the card shows the cap itself.
  const card = (a) => {
    const w = a.winners[0];
    const [c, on] = CAPS[a.key];
    const under = (w?.more ? `<p class="quiet small">${esc(w.more)}</p>` : '') + list(a);
    return `<section class="hero" style="--c:${c};--on:${on}"><div class="top"><div><p class="wide">${a.title}</p><p class="small">${esc(a.about)}</p>${w ? `<p class="name">${names(a)}</p><p>${a.winners.length === 1 ? inTeam(w) : ''}</p><p class="num">${esc(w.value)}</p>` : '<p class="name">Nobody yet</p>'}</div>${w ? figure(v, w.id, w.teamId, { cap: c, capInk: on }) : capIcon(a.key)}</div>${under ? `<div class="under">${under}</div>` : ''}</section>`;
  };
  return `<p class="quiet">${t.champion ? `Final winners of the ${word(t)}.` : past ? 'The leaders when it was put aside.' : 'The leaders so far. They change after every ball.'}</p>${t.awards.map(card).join('')}
    ${t.champion ? excelNote(ui, t.id) : ''}${t.started ? excelLink(t.id, t.champion ? `Download the ${word(t)} in Excel` : `Download the ${word(t)} in Excel so far`, past) : ''}`;
}

// ---------------------------------------------------------------- match

const teamName = (m, id) => esc(m.teams.find((t) => t.id === id)?.name);
const choice = (key, id, label, note = '', { selected = false, disabled = false } = {}) => `<button type="button" class="choice" aria-pressed="${selected}" ${disabled ? 'disabled' : act('pick', [key, id])}><span>${label}</span>${note ? `<span>${note}</span>` : ''}</button>`;
const undo = (m) => (m.canUndo ? `<button class="btn outline" ${send({ type: 'undoMatch' })}>Undo</button>` : '');

function scoreHead(v, me) {
  const m = v.match;
  const i = m.innings.at(-1);
  const label = m.label ? `<p>${esc(m.label)}</p>` : '';
  const links = link('Scorecard', act('open', 'scorecard')) + (v.tournament && m.fixtureId ? link(isKnockout(v) ? 'Caps' : 'Table and caps', act('open', 'standings')) : '') + (me.organiser ? link('More', act('open', 'more')) : link('Control the match', act('open', 'join')));
  if (!i) return head(m.teams.map((t) => esc(t.name)).join(' v '), `${m.label ? `${esc(m.label)}. ` : ''}${count(m.overs, 'over')} each`, { links: me.organiser ? link('More', act('open', 'more')) : link('Control the match', act('open', 'join')) });
  const side = m.chase ? `Need ${m.chase.runs} from ${count(m.chase.balls, 'ball')}` : `First innings, ${count(m.overs, 'over')}`;
  return `<header class="head">${label}<p class="strong">${teamName(m, i.batting)}</p><div class="score"><div class="big num">${i.runs}/${i.wickets}</div><div class="side"><div class="wide">${i.oversText} ${i.oversText === '1' ? 'over' : 'overs'}</div>${side}</div></div><nav class="links">${links}</nav></header>`;
}

export function match(v, ui, me) {
  const m = v.match;
  if (m.phase === 'done') return finished(v, ui, me);
  const i = m.innings.at(-1);
  const top = scoreHead(v, me);
  const live = i && i.batters.length ? liveNow(m, i) : '';
  if (!me.organiser) return `${top}<div class="body">${m.phase === 'break' ? `<h2>Innings break</h2><p>${teamName(m, i.bowling)} need ${i.runs + 1} to win.</p>` : live || '<p>The match is about to start.</p>'}${i ? standings(m, i) : ''}</div>`;
  let body;
  if (m.phase === 'toss') {
    const ok = ui.tossWinner && ui.tossChoice;
    body = `<h2>Who won the toss?</h2><div class="half">${m.teams.map((t) => choice('tossWinner', t.id, esc(t.name), '', { selected: ui.tossWinner === t.id })).join('')}</div>
      <h2>They chose to</h2><div class="half">${[['bat', 'Bat first'], ['bowl', 'Bowl first']].map(([k, l]) => choice('tossChoice', k, l, '', { selected: ui.tossChoice === k })).join('')}</div>
      <button class="btn main push" ${ok ? send({ type: 'toss', winner: ui.tossWinner, choice: ui.tossChoice }) : 'disabled'}>Save the toss</button>`;
  } else if (m.phase === 'break') {
    body = `<h2>Innings break</h2><p>${teamName(m, i.batting)} made ${i.runs}. ${teamName(m, i.bowling)} need ${i.runs + 1} to win from ${count(m.overs * 6, 'ball')}.</p>${standings(m, i)}
      <div class="push pair">${undo(m)}<button class="btn main" ${send({ type: 'secondInnings' })}>Start the second innings</button></div>`;
  } else if (i.need === 'openers') {
    const [a, b] = [ui.striker, ui.nonStriker].map((id) => (m.waiting.some((p) => p.id === id) ? id : null));
    body = `<h2>Who opens the batting?</h2><p class="quiet">Tap the batter who faces first, then the other one.</p><div class="stack">${m.waiting.map((p) => `<button type="button" class="choice" aria-pressed="${p.id === a || p.id === b}" ${act('opener', p.id)}><span>${esc(p.name)}</span><span>${p.id === a ? 'Faces first' : p.id === b ? 'Other end' : ''}</span></button>`).join('')}</div>
      <div class="push pair">${undo(m)}<button class="btn main" ${a && b ? send({ type: 'openers', striker: a, nonStriker: b }) : 'disabled'}>${a && b ? 'Start batting' : 'Choose two batters'}</button></div>`;
  } else if (i.need === 'batter') {
    const c = m.waiting.find((p) => p.id === ui.batter);
    body = `<h2>Who bats next?</h2><div class="stack">${m.waiting.map((p) => choice('batter', p.id, esc(p.name), '', { selected: ui.batter === p.id })).join('')}</div>
      <div class="push pair">${undo(m)}<button class="btn main" ${c ? send({ type: 'batter', playerId: c.id }) : 'disabled'}>${c ? `${esc(c.name)} to bat` : 'Choose a batter'}</button></div>`;
  } else if (i.need === 'bowler') {
    const c = m.bowlers.find((b) => b.id === ui.bowler && b.ok);
    const none = m.bowlers.every((b) => !b.ok);
    const note = (b) => (b.reason === 'limit' ? `Bowled ${m.maxOvers === 1 ? 'the 1 over allowed' : `all ${m.maxOvers} overs`}` : b.reason === 'last' ? 'Bowled the last over' : `${count(b.left, 'over')} left`);
    body = `<h2>Who bowls over ${i.overs.length + 1}?</h2>
      ${none ? `<p class="warn">Nobody is allowed to bowl this over. Undo, or raise the limit.</p><button class="btn" ${send({ type: 'limit', value: m.maxOvers + 1 })}>Let bowlers bowl ${m.maxOvers + 1} overs each</button>` : ''}
      <div class="stack">${[...m.bowlers].sort((x, y) => y.ok - x.ok).map((b) => choice('bowler', b.id, esc(b.name), note(b), { selected: c?.id === b.id, disabled: !b.ok })).join('')}</div>
      ${c?.risky && m.bowlers.some((b) => b.ok && !b.risky) ? `<p class="warn">If ${esc(c.name)} bowls now, a later over will have nobody allowed to bowl it.</p>` : ''}
      <div class="push pair">${undo(m)}<button class="btn main" ${c ? send({ type: 'bowler', playerId: c.id, confirm: true }) : 'disabled'}>${c ? `${esc(c.name)} to bowl` : 'Choose a bowler'}</button></div>`;
  } else body = live + standings(m, i, true) + `<div class="push stack">${ui.wicket ? wicketForm(m, i, ui) : ui.extra ? extraForm(ui) : keypad(m)}</div>`;
  return `${top}<div class="body">${body}</div>`;
}

function liveNow(m, i) {
  const bat = (id) => i.batters.find((b) => b.id === id);
  // The two at the crease stay in batting order, so rows don't jump about.
  const inNow = i.batters.filter((b) => b.id === i.striker || b.id === i.nonStriker);
  const over = i.overs.at(-1);
  const bowler = i.bowler && i.bowlers.find((b) => b.id === i.bowler);
  const done = over ? over.balls.filter((b) => !/wd|nb/.test(b)).length : 0;
  return `${i.freeHit ? '<p class="freehit"><b>Free hit</b> Only a run out counts as a wicket.</p>' : ''}<div>${inNow.map((b) => `<div class="row" style="padding:5px 0"><span><b>${esc(b.name)}</b>${b.id === i.striker ? '<span class="badge bat">batting</span>' : ''}</span><span class="num" style="font-stretch:100%">${b.runs} <span class="quiet">(${b.balls})</span></span></div>`).join('')}</div>
    ${bowler ? `<div class="row"><span>Bowling: <b>${esc(bowler.name)}</b></span><span>${bowler.overs} overs, ${count(bowler.runs, 'run')}${bowler.wickets ? `, ${count(bowler.wickets, 'wicket')}` : ''}</span></div>
    <div class="over"><span>Over ${i.overs.length}</span>${over.balls.map((b) => `<i class="${/W/.test(b) ? 'out' : /^[46]$/.test(b) ? 'hit' : ''}">${b}</i>`).join('')}${'<i class="todo"></i>'.repeat(Math.max(0, 6 - done))}</div>` : ''}`;
}

function standings(m, i, playing = false) {
  const overs = playing ? i.overs.slice(0, -1) : i.overs;
  return overs.length ? `<div><p class="quiet small">Runs in each over</p><div class="overs" tabindex="0" aria-label="Runs in each over">${overs.map((o) => `<div><b>${o.runs}</b>${esc(o.name)}</div>`).join('')}</div></div>` : '';
}

const key = (runs, cls = '') => `<button class="btn ${cls}" ${send({ type: 'ball', kind: 'bat', runs })}>${runs}</button>`;
const keypad = () => `<div class="grid3 keys">${key(0)}${key(1)}${key(2)}${key(3)}${key(4, 'dark')}${key(6, 'dark')}</div>
  <div class="grid4">${[['wide', 'Wide'], ['noball', 'No ball'], ['bye', 'Bye'], ['legbye', 'Leg bye']].map(([k, l]) => `<button class="btn" ${act('extra', k)}>${l}</button>`).join('')}</div>
  <div class="pair" style="grid-template-columns:2fr 1fr"><button class="btn red" ${act('wicket')}>Wicket</button><button class="btn outline" ${send({ type: 'undoMatch' })}>Undo</button></div>
  ${link('5 runs or more', act('extra', 'more'))}`;

function extraForm(ui) {
  const k = ui.extra;
  const title = { wide: 'Wide. Runs they ran?', noball: 'No ball. Runs as well?', bye: 'How many byes?', legbye: 'How many leg byes?', more: 'How many runs?' }[k];
  const runs = { wide: [0, 1, 2, 3, 4], noball: [0, 1, 2, 3, 4, 5, 6], bye: [1, 2, 3, 4], legbye: [1, 2, 3, 4], more: [5, 7] }[k];
  const make = (r) => ({ type: 'ball', kind: k === 'more' ? 'bat' : k, runs: r, ...(k === 'noball' && r ? { runsAs: ui.runsAs } : {}) });
  return `<h2>${title}</h2>${k === 'noball' ? `<div class="grid3">${[['bat', 'Off the bat'], ['bye', 'Byes'], ['legbye', 'Leg byes']].map(([id, l]) => choice('runsAs', id, l, '', { selected: ui.runsAs === id })).join('')}</div>` : ''}
    <div class="grid4 keys">${runs.map((r) => `<button class="btn" ${send(make(r))}>${r}</button>`).join('')}</div>
    <p class="quiet small">${{ wide: '1 is added for the wide.', noball: '1 is added for the no-ball.' }[k] ?? ''}</p><button class="btn outline" ${act('extra', null)}>Back</button>`;
}

const HOW = [['bowled', 'Bowled'], ['caught', 'Caught'], ['lbw', 'LBW'], ['runout', 'Run out'], ['stumped', 'Stumped'], ['hitwicket', 'Hit wicket']];
const KINDS = [['bat', 'Normal ball'], ['wide', 'Wide'], ['noball', 'No ball'], ['bye', 'Byes'], ['legbye', 'Leg byes']];

function wicketForm(m, i, ui) {
  const w = ui.wicket;
  const set = (k, id, label) => choice(`wicket.${k}`, id, label, '', { selected: w[k] === id });
  const kinds = { runout: KINDS, stumped: KINDS.slice(0, 2), hitwicket: KINDS.slice(0, 2) }[w.how];
  const fielders = m.teams.find((t) => t.id === i.bowling).players;
  const run = w.how === 'runout';
  const okay = w.how && (!run || (w.out && w.end));
  const ballAction = { type: 'ball', kind: w.kind, runs: run ? w.runs : 0, wicket: { how: w.how, ...(run ? { out: w.out, end: w.end } : {}), ...(w.fielder && ['caught', 'stumped', 'runout'].includes(w.how) ? { fielder: w.fielder } : {}) } };
  return `<h2>How was the batter out?</h2><div class="grid3">${HOW.map(([k, l]) => choice('wicket.how', k, l, '', { selected: w.how === k, disabled: i.freeHit && k !== 'runout' })).join('')}</div>${i.freeHit ? '<p class="quiet small">Free hit: only a run out counts. For anything else, go back and record the runs.</p>' : ''}
    ${run ? `<h3>Who is out?</h3><div class="half">${[i.striker, i.nonStriker].map((id) => set('out', id, esc(m.names[id]))).join('')}</div>
      <h3>Runs completed before the run out</h3><div class="grid4">${[0, 1, 2, 3].map((r) => set('runs', r, r)).join('')}</div>
      <h3>Which end was the run out at?</h3><div class="half">${set('end', 'striker', 'Batting end')}${set('end', 'nonStriker', "Bowler's end")}</div>` : ''}
    ${kinds ? `<label class="block">What kind of ball?<select class="field" id="w-kind" data-ui="wicket.kind">${kinds.map(([k, l]) => `<option value="${k}" ${w.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
    ${['caught', 'stumped', 'runout'].includes(w.how) ? `<label class="block">${{ caught: 'Caught by', stumped: 'Stumped by', runout: 'Run out by' }[w.how]}<select class="field" id="w-fielder" data-ui="wicket.fielder"><option value="">Not recorded</option>${fielders.map((p) => `<option value="${p.id}" ${w.fielder === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}
    <div class="pair"><button class="btn outline" ${act('wicket')}>Back</button><button class="btn red" ${okay ? send(ballAction) : 'disabled'}>Save wicket</button></div>`;
}

function card(m, i) {
  const extras = [['wide', 'wide'], ['noball', 'no ball'], ['bye', 'bye'], ['legbye', 'leg bye']].filter(([k]) => i.extras[k]).map(([k, l]) => `${i.extras[k]} ${l}`).join(', ');
  return `<section class="stack"><h2>${teamName(m, i.batting)} ${i.runs}/${i.wickets}</h2><p class="quiet">${i.oversText} ${i.oversText === '1' ? 'over' : 'overs'}${i.target ? `, target ${i.target}` : ''}</p>
    <table><thead><tr><th scope="col">Batting</th><th scope="col">Runs</th><th scope="col">Balls</th><th scope="col">4s</th><th scope="col">6s</th></tr></thead><tbody>${i.batters.map((b) => `<tr><td><b>${esc(b.name)}</b> <span class="quiet small">${esc(b.outText)}</span></td><td><b>${b.runs}</b></td><td>${b.balls}</td><td>${b.fours}</td><td>${b.sixes}</td></tr>`).join('')}<tr><td><b>Extras</b> <span class="quiet small">${extras}</span></td><td><b>${i.extras.total}</b></td><td></td><td></td><td></td></tr></tbody></table>
    ${i.yetToBat.length ? `<p class="small quiet">${i.endReason ? "Did not bat" : "Yet to bat"}: ${i.yetToBat.map(esc).join(', ')}</p>` : ''}
    ${i.bowlers.length ? `<table><thead><tr><th scope="col">Bowling</th><th scope="col">Overs</th><th scope="col">Runs</th><th scope="col">Wkt</th></tr></thead><tbody>${i.bowlers.map((b) => `<tr><td><b>${esc(b.name)}</b></td><td>${b.overs}</td><td>${b.runs}</td><td><b>${b.wickets}</b></td></tr>`).join('')}</tbody></table>` : ''}
    ${standings(m, i)}
    ${i.partnerships.length ? `<table><thead><tr><th scope="col">Partnerships</th><th scope="col">Runs</th><th scope="col">Balls</th></tr></thead><tbody>${i.partnerships.map((p) => `<tr><td>${p.names.map(esc).join(' and ')}${p.open ? ' <span class="quiet small">not out</span>' : ''}</td><td><b>${p.runs}</b></td><td>${p.balls}</td></tr>`).join('')}</tbody></table>` : ''}</section>`;
}
const cards = (m) => [...m.innings].reverse().map((i) => card(m, i)).join('<hr style="width:100%;border:0;border-top:2px solid var(--ink)">') || '<p>No balls yet.</p>';

const excelLink = (id, label = 'Download Excel file', past = null) => `<a class="btn" style="display:grid;place-items:center;text-decoration:none;color:inherit" href="./api/scorecard?id=${encodeURIComponent(id)}${past ? `&past=${encodeURIComponent(past)}` : ''}" download>${label}</a>`;
function excelNote(ui, id) {
  const x = ui.excel?.[id];
  if (!x) return '';
  return x.ok ? `<p class="note">Saved on the laptop in the <b>scorecards</b> folder:<br>${esc(x.name)}</p>` : '<p class="warn">The Excel file on the laptop could not be saved. If it is open in Excel, close it and it will save by itself.</p>';
}

function awardCard(v, ui, me) {
  const m = v.match;
  const a = m.award;
  if (!a) return '';
  return `<section class="panel star"><div class="row"><div><p>${esc(a.title)}</p><p class="name">${esc(a.name)}</p><p class="small">${teamName(m, a.teamId)}</p><p class="small">${esc(a.text)}</p></div>${figure(v, a.id, a.teamId)}</div>
    ${me.organiser ? (ui.pickAward ? `<label class="block small">${esc(a.title)}<select class="field" id="pick-award" data-award="${m.mainId}"><option value="">The app's choice, by points</option>${a.ranking.map((p) => `<option value="${p.id}" ${a.chosen && p.id === a.id ? 'selected' : ''}>${esc(p.name)}: ${esc(p.text)}</option>`).join('')}</select></label>` : link('Choose someone else', act('pick', ['pickAward', true]))) : ''}</section>`;
}

function finished(v, ui, me) {
  const m = v.match;
  const [a, b] = m.innings;
  const can = me.organiser;
  const open = m.final.tied && !m.final.winner && !m.accepted;
  const superNow = m.supers.find((x) => !x.result);
  const decide = !can || !open ? '' : `<div class="stack">${m.canSuper ? `<button class="btn main" ${send({ type: 'superOver' })}>Play ${m.supers.length ? 'another' : 'a'} Super Over</button>` : superNow ? `<button class="btn main" ${send({ type: 'openMatch', matchId: superNow.id })}>Continue the Super Over</button>` : ''}
      ${m.fixtureId ? `<button class="btn" ${noResult(v, m.fixtureId)}>${m.stage === 'league' ? 'No Super Over. Give each team 1 point' : isKnockout(v) ? 'No Super Over. Choose who goes through' : 'No Super Over. The higher team goes through'}</button>` : ''}</div>`;
  const others = can ? [m.isSuper ? link('Scorecard of the match', send({ type: 'openMatch', matchId: m.mainId })) : '', ...m.supers.filter((x) => x.id !== m.id && x.result).map((x) => link('Scorecard of the Super Over', send({ type: 'openMatch', matchId: x.id })))].join('') : '';
  return `<header class="head won" style="${m.final.winner ? color(v, m.final.winner) : ''}">${m.label ? `<p>${esc(m.label)}</p>` : ''}<h1>${esc(m.final.text)}</h1><p><b>${b.runs}/${b.wickets}</b> in ${b.oversText} ${b.oversText === '1' ? 'over' : 'overs'}. ${teamName(m, a.batting)} made ${a.runs}.</p></header><div class="body">${decide}${open ? '' : awardCard(v, ui, me)}${others}${excelNote(ui, m.mainId)}${excelLink(m.mainId)}${cards(m)}
    ${can ? `<div class="push pair">${undo(m)}<button class="btn main" ${send({ type: 'showTeams' })}>${!m.fixtureId ? 'Teams and next match' : isKnockout(v) ? 'Draw and next match' : 'Table and next match'}</button></div>` : ''}</div>`;
}

// ---------------------------------------------------------------- cards and side screens

export function understood(ui) {
  const c = ui.card;
  return `<div class="body"><p class="said">${esc(ui.said)}</p>${c.answer ? `<div class="note" style="white-space:pre-line">${esc(c.answer)}</div><button class="btn main push" ${act('dropCard')}>Done</button>` : `
    <section class="card"><div class="top"><p class="quiet">I understood</p><p class="name">${esc(c.title)}</p></div>${c.rows.map(([k, val]) => `<div class="row"><span>${esc(k)}</span><span class="value">${esc(val)}</span></div>`).join('')}${c.footer ? `<div class="row foot"><span>${esc(c.footer[0])}</span><span class="num">${esc(c.footer[1])}</span></div>` : ''}</section>
    ${c.warning ? `<p class="warn">${esc(c.warning)}</p>` : ''}
    <div class="pair push"><button class="btn" ${act('fixCard')}>Fix it</button><button class="btn main" ${act('saveCard')}>Save</button></div>`}</div>`;
}

export const confirmBox = (ui) => `<div class="body"><h2>Are you sure?</h2><p class="warn">${esc(ui.confirm.text)}</p><div class="pair push"><button class="btn" ${act('no')}>No, go back</button><button class="btn main" ${act('yes')}>Yes, do it</button></div></div>`;

function avatarCard(v, ui) {
  const p = v.players.find((x) => x.id === ui.avatarId);
  if (!p) return null;
  const set = (more) => send({ type: 'avatar', playerId: p.id, ...more });
  const g = p.gender ?? null;
  return head(esc(p.name), 'How this player looks', {}) + `<div class="body"><div class="show">${dancer(p, { shirt: '#26211d', ink: '#ffb81c' })}</div>
    <div class="grid3">${[['man', 'Man'], ['woman', 'Woman'], [null, 'Not set']].map(([k, l]) => `<button type="button" class="choice mid" aria-pressed="${g === k}" ${set({ gender: k })}>${l}</button>`).join('')}</div>
    <p class="quiet small">This also decides between "Man of the match" and "Woman of the match". Not set gives "Player of the match".</p>
    <div class="grid3" style="grid-template-columns:1fr 1fr"><button class="btn" ${set({ look: (lookOf(p) + LOOK_COUNT - 1) % LOOK_COUNT })}>Previous look</button><button class="btn" ${set({ look: (lookOf(p) + 1) % LOOK_COUNT })}>Next look</button></div>
    <button class="btn main push" ${act('back')}>Done</button></div>`;
}

function backupPage(v, ui, me) {
  const r = ui.restore;
  const here = me.phone ? 'this phone' : 'this laptop';
  const holds = (players, matches, past) => `${count(players, 'player')}, ${count(matches, 'match', 'matches')} and ${count(past, 'past tournament')}`;
  const day = r && !Number.isNaN(Date.parse(r.savedAt)) ? ` from ${esc(new Date(r.savedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }))}` : '';
  return head('Backup', `${holds(v.players.length, v.matches.length, ui.pastCount)} on ${here}`) + `<div class="body">
    ${r ? `<p class="warn">This backup${day} has ${holds(r.players, r.matches, r.past)}. Opening it replaces everything on ${here} now: ${holds(v.players.length, v.matches.length, ui.pastCount)}.</p>
      <div class="pair"><button class="btn" ${act('notNow')}>Keep this</button><button class="btn main" ${act('restore')}>Open the backup</button></div>`
    : `<h2>Save</h2><p>One file with your players, teams, matches, scores and past tournaments. ${me.phone ? 'Everything is only on this phone, so save one after each match day.' : 'Keep it safe, or open it on your phone.'}</p>
      <a class="btn main link-btn" href="./api/backup" download>Save a backup file</a>
      <h2>Open</h2><p>Use this to move everything between your laptop and your phone. It replaces what is on ${here}.</p>
      <label class="btn outline link-btn" for="backup-file">Choose a backup file</label><input class="sr" type="file" id="backup-file" accept=".json,application/json,text/plain">`}</div>`;
}

/** Everyone who ever plays, one card each. Auctions and teams both take their players from here. */
function playersPage(v, ui) {
  const n = v.players.length;
  const locked = !!v.auction;
  const skill = (p, k) => `<span class="meter"><span>${{ bat: 'Bat', bowl: 'Bowl', field: 'Field', keep: 'Keep' }[k]}</span><i style="--n:${p[k]}" role="img" aria-label="${p[k]} out of 5"></i></span>`;
  const card = (p) => `<button type="button" class="person" ${act(locked ? 'avatarOf' : 'editPlayer', p.id)}><span class="face">${dancer(p, { still: true, shirt: '#26211d', ink: '#ffb81c' })}</span><span class="about"><b>${esc(p.name)}</b>${Object.keys(SKILL_NAMES).some((k) => p[k]) ? `<span class="quiet small">${ROLE_NAMES[p.role].one}</span>${Object.keys(SKILL_NAMES).map((k) => skill(p, k)).join('')}` : `<span class="quiet small">${p.roleOverride ? `${ROLE_NAMES[p.role].one}. ` : ''}No skills set</span>`}</span></button>`;
  return head('Players', n ? `${n} in your list` : 'Nobody in your list yet') + `<div class="body">
    ${locked ? '<p class="note">The auction has started, so only avatars can change now. Start again from More to add players or change skills.</p>'
      : `<button class="btn main" ${act('addPlayer')}>Add a player</button>
    <form data-form="names"><label class="block small" for="new-names">Or add many names at once, and set their skills later</label><div class="adder"><input class="field" id="new-names" autocomplete="off" enterkeyhint="done" maxlength="1200" placeholder="Amit, Priya, Dev" data-ui="names" value="${esc(ui.names)}"><button class="btn">Add</button></div></form>`}
    ${n ? `<p class="quiet small">Tap a player to change ${locked ? 'the avatar' : 'the name, skills or avatar'}.</p><div class="people">${[...v.players].sort((a, b) => a.name.localeCompare(b.name)).map(card).join('')}</div>` : ''}
    ${n && (v.screen === 'home' || (ui.landing && ['setup', 'squads'].includes(v.screen) && !v.matches.length && !v.tournament)) ? link('Delete all players', send({ type: 'clearPlayers' })) : ''}</div>`;
}

/** Tick players from the list for one team. */
function choosePage(v, ui) {
  const t = v.squads.find((x) => x.id === ui.forTeam);
  if (!t) return null;
  const free = freePlayers(v);
  const n = free.filter((p) => ui.chosen.includes(p.id)).length;
  return head(esc(t.name), 'Tap everyone who plays for this team') + `<div class="body"><div class="faces">${free.map((p) => `<button type="button" aria-pressed="${ui.chosen.includes(p.id)}" ${act('tickPlayer', p.id)}>${dancer(p, { still: true, shirt: colors(v, t.id)[0], ink: colors(v, t.id)[1] })}<span>${esc(p.name)}</span></button>`).join('')}</div>
    <div class="pair push stick"><button class="btn" ${act('back')}>Back</button><button class="btn main" ${n ? act('addChosen') : 'disabled'}>${n ? `Add ${count(n, 'player')}` : 'Nobody chosen yet'}</button></div></div>`;
}

export function overlay(v, ui, me) {
  switch (ui.overlay) {
    case 'scorecard': return v.match ? head('Scorecard', v.match.teams.map((t) => esc(t.name)).join(' v ')) + `<div class="body">${cards(v.match)}${v.match.innings.length ? excelLink(v.match.mainId, v.match.final ? undefined : 'Download Excel file so far') : ''}</div>` : null;
    case 'past': return ui.past ? pastPage(v, ui, me) : null;
    case 'pastOne': return ui.past && ui.pastOne ? pastOne(ui, me) : null;
    case 'pastMatch': {
      const m = ui.pastMatch?.match;
      return m ? head(esc(m.final?.text ?? 'Not finished'), `${m.label ? `${esc(m.label)}. ` : ''}${m.teams.map((t) => esc(t.name)).join(' v ')}`) + `<div class="body">${m.award ? `<p class="note"><b>${esc(m.award.title)}: ${esc(m.award.name)}</b><br>${esc(m.award.text)}</p>` : ''}${cards(m)}${m.innings.length ? excelLink(m.mainId, undefined, ui.pastOne.id) : ''}</div>` : null;
    }
    case 'standings': return v.tournament ? head(isKnockout(v) ? 'Caps' : 'Table and caps', '') + `<div class="body">${isKnockout(v) ? '' : pointsTable(v, v.tournament)}${caps(v, ui, v.tournament)}</div>` : null;
    case 'backup': return me.organiser ? backupPage(v, ui, me) : null;
    case 'through': return me.organiser ? throughPage(v, ui) : null;
    case 'players': return me.organiser ? playersPage(v, ui) : null;
    case 'choose': return me.organiser && v.mode === 'direct' ? choosePage(v, ui) : null;
    case 'avatar': return me.organiser ? avatarCard(v, ui) : null;
    case 'squads': return v.squads ? head('Teams so far', '') + `<div class="body">${squads(v)}</div>` : null;
    case 'join': return head('Control the match', 'For the organiser') + `<form class="body" data-form="join"><label class="block">Code shown on the laptop, under Phones<input id="join-code" class="field" inputmode="numeric" autocomplete="off" maxlength="6" data-ui="code" value="${esc(ui.code)}"></label><p class="quiet">Without the code you can still watch live.</p><div class="pair push"><button type="button" class="btn" ${act('back')}>Back</button><button class="btn main">Use this code</button></div></form>`;
    case 'phones': return me.organiser ? head('Phones', 'Use the same Wi-Fi as the laptop') + `<div class="body"><p>Open this address in the phone's browser:</p>${(me.addresses ?? []).map((a) => `<p class="note strong" style="overflow-wrap:anywhere">${esc(a)}</p>`).join('') || '<p class="warn">The laptop is not on Wi-Fi.</p>'}
      <p>Anyone who opens it can watch live. To control the match from a phone, tap "Control the match" and type this code:</p><p class="note num" style="font-size:34px;letter-spacing:.12em">${esc(me.code)}</p>
      ${me.laptop ? link('Make a new code, and sign out other phones', act('newCode')) : ''}<p class="quiet small">If the page does not open, allow Node.js on private networks in Windows Firewall.</p></div>` : null;
    case 'more': return me.organiser ? head('More', '') + `<div class="body stack" style="align-content:start">${me.phone ? '' : `<button class="btn" ${act('open', 'model')}>Language model</button><button class="btn" ${act('open', 'phones')}>Phones</button>`}<button class="btn" ${act('open', 'backup')}>Backup</button><button class="btn" ${act('open', 'players')}>Players</button><button class="btn" ${act('openHistory')}>Past tournaments</button><button class="btn" ${act('typing')}>${ui.typing ? 'Hide' : 'Show'} the box for typed commands</button>
      ${v.match?.fixtureId && !v.match.final && !v.match.isSuper ? `<button class="btn" ${noResult(v, v.match.fixtureId)}>End this match with no result</button>` : ''}
      ${v.match ? `<button class="btn" ${send({ type: 'showTeams' })}>Teams and other matches</button><button class="btn" ${send({ type: 'removeMatch', matchId: v.match.id })}>${v.match.isSuper ? 'Delete this Super Over' : 'Delete this match'}</button>` : ''}
      ${v.auction ? `<button class="btn" ${send({ type: 'restartAuction' })}>Start the auction again</button>` : ''}
      <button class="btn" ${send({ type: 'newGame', keepTeams: true })}>Start again with the same teams</button><button class="btn" ${send({ type: 'newGame' })}>Start again with new teams</button></div>` : null;
    case 'model': return me.organiser ? model(ui) : null;
    default: return null;
  }
}

function model(ui) {
  const c = ui.model;
  const pick = (mode, title, text) => `<button type="button" class="choice" style="align-items:flex-start;flex-direction:column;gap:0" aria-pressed="${c.mode === mode}" ${act('pick', ['model.mode', mode])}><span>${title}</span><span style="text-align:left">${text}</span></button>`;
  const input = (label, path, value, extra = '') => `<label class="block">${label}<input class="field" id="m-${path.replaceAll('.', '-')}" autocomplete="off" spellcheck="false" data-ui="model.${path}" value="${esc(value)}" ${extra}></label>`;
  const online = `<label class="block">Service<select class="field" id="m-service" data-ui="model.online.service"><option value="claude" ${c.online.service === 'claude' ? 'selected' : ''}>Claude (Anthropic)</option><option value="other" ${c.online.service === 'other' ? 'selected' : ''}>Other, OpenAI style</option></select></label>
    ${input('Model', 'online.model', c.online.model)}${c.online.service === 'other' ? input('Address', 'online.address', c.online.address, 'placeholder="https://…/v1"') : ''}
    ${input('API key', 'key', c.key ?? '', `type="password" placeholder="${c.hasKey ? 'Saved. Type to replace it' : 'Your key goes here'}"`)}${c.hasKey ? link('Remove the saved key', act('removeKey')) : ''}
    <p class="note">Online requests leave this laptop: your words, player names and scores go to that service, and it may charge you. The key stays on the laptop.</p>`;
  return head('Language model', 'It turns your words into actions') + `<form class="body" data-form="model">
    ${pick('local', 'On your computer', 'Ollama. Free, and nothing leaves home.')}${pick('online', 'Online service', 'Uses an API key. Works on any computer.')}
    ${c.mode === 'local' ? `${input('Model', 'local.model', c.local.model)}${input('Address', 'local.address', c.local.address)}
      <label class="row note"><span>Ask the online service when the local model is not sure, and for questions${c.hasKey ? '' : '. Needs an API key'}</span><input type="checkbox" id="m-backup" data-ui="model.backup" ${c.backup ? 'checked' : ''} style="width:24px;height:24px;flex:none"></label>
      ${c.backup ? `<details ${c.hasKey ? '' : 'open'}><summary class="strong" style="padding:8px 0">Online service</summary><div class="stack" style="gap:14px;margin-top:8px">${online}</div></details>` : ''}` : online}
    <p class="note">The app works out money, limits and scores itself. The model never does the sums. Every button works without a model.</p>
    ${ui.modelCheck ? `<p class="${ui.modelCheck.ok ? 'note' : 'warn'}" role="status">${esc(ui.modelCheck.text)}</p>` : ''}
    <div class="pair push"><button type="button" class="btn" ${act('back')}>Back</button><button class="btn main">Use this model</button></div></form>`;
}
