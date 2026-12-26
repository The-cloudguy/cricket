// A cartoon cricketer for every player, drawn in code, that dances while the bidding goes on.
// The moves are lists of poses; install() turns them into CSS once, so nothing runs while it plays.

const SKIN = ['#f1c9a5', '#e0ac7e', '#c98d5e', '#a86f45', '#8a5635'];
const HAIR = ['#1f1a17', '#3a2618', '#141414', '#5a3a22'];
// 12 looks: skin, hair colour, and which hair style of that list.
const LOOKS = Array.from({ length: 12 }, (_, i) => ({ skin: SKIN[(i * 2 + 1) % 5], hair: HAIR[i % 4], style: i % 6, glasses: i % 5 === 4 }));
export const LOOK_COUNT = LOOKS.length;

const hash = (text) => [...String(text)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
export const lookOf = (p) => p.look ?? hash(p.id + p.name) % LOOKS.length;

// Hair is in two parts: behind the head, and in front of it under the cap.
const STYLES = {
  man: [
    { front: 'M66 62c-3-22 8-36 34-36s37 14 34 36l-6-8c-12 4-44 4-56 0z' },
    { front: 'M66 62c-3-22 8-36 34-36s37 14 34 36l-6-8c-12 4-44 4-56 0z', beard: true },
    { front: 'M64 64c-4-24 10-39 36-39s40 15 36 39l-8-11c-14 3-42 3-56 0z', moustache: true },
    { back: '<circle cx="68" cy="58" r="11"/><circle cx="132" cy="58" r="11"/><circle cx="72" cy="42" r="12"/><circle cx="128" cy="42" r="12"/>', front: 'M66 60c0-22 10-34 34-34s34 12 34 34l-7-8c-12 3-42 3-54 0z' },
    { front: 'M67 58c-1-20 9-31 33-31s34 11 33 31l-5-6c-12 3-44 3-56 0z', stubble: true },
    { back: '<path d="M64 58c0 20 2 30 8 38h12V58zM136 58c0 20-2 30-8 38h-12V58z"/>', front: 'M65 62c-3-22 9-37 35-37s38 15 35 37l-7-9c-12 4-44 4-56 0z', beard: true },
  ],
  woman: [
    { back: '<g class="tail"><path d="M128 44c26 2 30 34 17 60-3 7-13 5-11-3 5-18 4-34-10-42z"/></g>', front: 'M66 64c-4-24 9-38 34-38s38 14 34 38l-8-14c-14 5-38 5-52 0z' },
    { back: '<path d="M64 52c-10 30-8 52-3 64h78c5-12 7-34-3-64z"/>', front: 'M64 70c-4-28 10-44 36-44s40 16 36 44l-9-19c-18 6-36 6-54 0z' },
    { back: '<circle cx="100" cy="17" r="13"/>', front: 'M66 62c-3-22 8-36 34-36s37 14 34 36l-7-10c-14 5-40 5-54 0z' },
    { back: '<path d="M64 50c-8 22-7 38-2 46h76c5-8 6-24-2-46z"/>', front: 'M64 72c-4-30 10-46 36-46s40 16 36 46l-8-21c-18 5-38 5-56 0z' },
    { back: '<g class="tail"><path d="M130 52c18 6 14 22 10 30s4 14 0 24-14 6-12-2 2-14 1-20-6-20-6-28z"/><circle cx="133" cy="108" r="5" fill="#e23b57"/></g>', front: 'M66 64c-4-24 9-38 34-38s38 14 34 38l-8-14c-14 5-38 5-52 0z' },
    { back: '<circle cx="62" cy="62" r="13"/><circle cx="138" cy="62" r="13"/><circle cx="60" cy="80" r="12"/><circle cx="140" cy="80" r="12"/><circle cx="68" cy="45" r="13"/><circle cx="132" cy="45" r="13"/>', front: 'M66 62c-3-22 8-36 34-36s37 14 34 36l-7-10c-14 5-40 5-54 0z' },
  ],
};
STYLES.any = [STYLES.man[0], STYLES.man[3], STYLES.woman[3], STYLES.man[2], STYLES.woman[5], STYLES.man[0]].map((x) => ({ ...x, moustache: false }));

const BAT = '<g transform="rotate(12 126 160)"><path d="M126 150v26" stroke="#2b2622" stroke-width="7" stroke-linecap="round"/><path d="M118 176h16l3 6v44c0 8-22 8-22 0v-44z" fill="#e8c48a" stroke="#b98d4f" stroke-width="2"/></g>';
const BALL = '<g><circle cx="126" cy="170" r="10" fill="#fff"/><path d="M121 163c5 4 5 10 1 14" fill="none" stroke="#a8132a" stroke-width="1.8" stroke-dasharray="2 1.6"/></g>';
// Drawn upside down: the arm that holds it points up.
const TROPHY = '<g><path d="M117 170h18v7h-18zM123 177h6v10h-6zM112 212c0-16 4-26 14-26s14 10 14 26zM110 210h32v5h-32zM113 206c-10 1-10-14 2-13M139 206c10 1 10-14-2-13" fill="none" stroke="#3a2a08" stroke-width="8" stroke-linejoin="round"/><path d="M117 170h18v7h-18z" fill="#c98f17"/><path d="M123 177h6v10h-6z" fill="#f2b632"/><path d="M112 212c0-16 4-26 14-26s14 10 14 26z" fill="#f2b632"/><path d="M113 206c-10 1-10-14 2-13M139 206c10 1 10-14-2-13" fill="none" stroke="#f2b632" stroke-width="4"/><path d="M110 210h32v5h-32z" fill="#ffd874"/></g>';

const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const limb = (x, y1, y2, color, width) => `<path d="M${x} ${y1}V${y2}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;

/**
 * p = {id, name, role, gender, look}. Options: `shirt` and `ink` colours, `cap` colour,
 * `still` to stand without dancing, `trophy` to hold the cup.
 */
export function dancer(p, { shirt = '#1d4ed8', ink = '#fff', cap = shirt, capInk = ink, still = false, trophy = false, cls = '' } = {}) {
  const look = LOOKS[lookOf(p) % LOOKS.length];
  const hair = STYLES[p.gender ?? 'any'][look.style];
  const keeper = p.role === 'keeper';
  const hand = (x) => (keeper ? `<circle cx="${x}" cy="165" r="12" fill="#e2a52b" stroke="#a87412" stroke-width="2"/>` : `<circle cx="${x}" cy="164" r="8" fill="${look.skin}"/>`);
  const held = trophy ? TROPHY : { batter: BAT, allrounder: BAT, bowler: BALL }[p.role] ?? '';
  const arm = (side, x, inside = '') => `<g class="j arm${side}">${limb(x, 106, 132, shirt, 18)}<g class="j fore${side}">${inside}${limb(x, 134, 158, look.skin, 12)}${hand(x)}</g></g>`;
  const leg = (side, x) => `<g class="j leg${side}">${limb(x, 162, 186, '#f4f1ec', 21)}<g class="j shin${side}">${limb(x, 187, 212, '#f4f1ec', 18)}<path d="M${x - 11} 220c0-9 5-11 11-11s11 2 11 11c0 4-22 4-22 0z" fill="#26211d"/><path d="M${x - 11} 221h22" stroke="${shirt}" stroke-width="3"/></g></g>`;
  const routine = trophy ? 'winner' : { batter: 'batter', allrounder: 'batter', bowler: 'bowler', keeper: 'keeper' }[p.role] ?? 'batter';
  return `<svg class="dancer ${still ? 'still' : `r-${routine}`} ${cls}" style="--skip:${-(hash(p.id) % 4) * 4}s" viewBox="0 0 200 236" role="img" aria-label="${e(p.name)}${still ? '' : ', dancing'}">
    <ellipse class="j shade" cx="100" cy="225" rx="44" ry="7" fill="#000" opacity=".22"/>
    <g class="j all" fill="none">${leg('L', 87)}${leg('R', 113)}
      <g class="j torso"><g class="j headback" fill="${look.hair}">${hair.back ?? ''}</g>
        ${arm('L', 72)}
        <path d="M74 98h52c7 0 10 5 9 12l-5 54H70l-5-54c-1-7 2-12 9-12z" fill="${shirt}"/><path d="M89 97l11 13 11-13z" fill="${look.skin}"/><path d="M68 146l1 8h62l1-8z" fill="${ink}" opacity=".35"/>
        <text x="100" y="140" text-anchor="middle" font-size="26" font-weight="800" fill="${ink}" style="font-stretch:125%">${e([...String(p.name).trim()][0]?.toUpperCase())}</text>
        ${arm('R', 128, held && `<g transform="translate(2 0)">${held}</g>`)}
        <g class="j head"><path d="M91 84h18v14c-5 6-13 6-18 0z" fill="${look.skin}"/><circle cx="67" cy="66" r="7" fill="${look.skin}"/><circle cx="133" cy="66" r="7" fill="${look.skin}"/>
          <path d="M68 54c0-20 12-28 32-28s32 8 32 28c0 24-12 40-32 40S68 78 68 54z" fill="${look.skin}"/>
          ${hair.beard ? `<path d="M68 62c2 24 14 35 32 35s30-11 32-35c-5 12-10 14-16 13-8-2-24-2-32 0-6 1-11-1-16-13z" fill="${look.hair}"/>` : ''}${hair.stubble ? `<path d="M70 68c4 18 14 26 30 26s26-8 30-26c-6 10-12 9-30 9s-24 1-30-9z" fill="${look.hair}" opacity=".28"/>` : ''}
          <path class="j blink" d="M86 62v5M114 62v5" stroke="#1b1512" stroke-width="7" stroke-linecap="round"/><path d="M80 53c3-3 8-3 11-1M109 52c3-2 8-2 11 1" stroke="${look.hair}" stroke-width="3" stroke-linecap="round"/>
          ${p.gender === 'woman' ? '<path d="M79 60l-4-3M121 60l4-3" stroke="#1b1512" stroke-width="2.5" stroke-linecap="round"/>' : ''}
          ${look.glasses ? '<path d="M77 64a9 9 0 0 0 18 0a9 9 0 0 0-18 0M105 64a9 9 0 0 0 18 0a9 9 0 0 0-18 0M95 63c3-2 7-2 10 0" stroke="#2b2622" stroke-width="2.5"/>' : ''}
          ${hair.moustache ? `<path d="M100 74c-5-4-13-2-16 3 6 2 12 1 16-1 4 2 10 3 16 1-3-5-11-7-16-3z" fill="${look.hair}"/>` : ''}
          <path d="M88 77c4 9 20 9 24 0z" fill="#fff" stroke="#7a2a22" stroke-width="2.5" stroke-linejoin="round"/>
          <path d="${hair.front}" fill="${look.hair}"/>
          <path d="M66 47c0-22 12-31 34-31s34 9 34 31c-20-5-48-5-68 0z" fill="${cap}"/><path d="M62 49c18-9 58-9 76 0 3 2 2 6-2 6-22-6-50-6-72 0-4 0-5-4-2-6z" fill="${cap}"/><path d="M62 49c18-9 58-9 76 0 3 2 2 6-2 6-22-6-50-6-72 0-4 0-5-4-2-6z" fill="#000" opacity=".22"/><circle cx="100" cy="31" r="6" fill="${capInk}" opacity=".85"/><circle cx="100" cy="16" r="3" fill="${cap}"/></g>
      </g></g></svg>`;
}

// ---------------------------------------------------------------- the moves

// Degrees for each joint; anything left out is 0. Positive is clockwise, so the arm on the
// left of the picture goes up and out with a positive number and the one on the right with a negative one.
// [a, b] means: arrive at a, then carry on from b (a full turn ends where it started).
const down = { y: 6, legL: 24, shinL: -30, legR: -24, shinR: 30 };
const MOVES = {
  bhangra: [
    { y: 0, armL: 152, foreL: 18, armR: -152, foreR: -18, legL: 42, shinL: -58, torso: 5, head: -6 },
    { ...down, armL: 128, foreL: 50, armR: -128, foreR: -50 },
    { y: 0, armL: 152, foreL: 18, armR: -152, foreR: -18, legR: -42, shinR: 58, torso: -5, head: 6 },
    { ...down, armL: 128, foreL: 50, armR: -128, foreR: -50 },
  ],
  floss: [
    { x: -9, armL: 50, armR: 38, torso: 6, legL: 10, legR: 6, head: -5 }, { x: 9, armL: -38, armR: -50, torso: -6, legL: -6, legR: -10, head: 5 },
    { x: -9, armL: 50, armR: 38, torso: 6, legL: 10, legR: 6, head: -5 }, { x: 9, armL: -38, armR: -50, torso: -6, legL: -6, legR: -10, head: 5 },
  ],
  disco: [
    { ...down, x: 5, armR: -158, armL: 34, foreL: -95, torso: -7, head: 8 }, { y: 2, armR: 38, foreR: 30, armL: 34, foreL: -95, torso: 6, head: -5 },
    { ...down, x: -5, armR: -158, armL: 34, foreL: -95, torso: -7, head: 8 }, { y: 2, armR: 38, foreR: 30, armL: 34, foreL: -95, torso: 6, head: -5 },
  ],
  jump: [
    { y: 10, legL: 32, shinL: -46, legR: -32, shinR: 46, armL: 25, foreL: -40, armR: -25, foreR: 40 }, { y: -20, armL: 150, armR: -150, legL: 26, legR: -26, head: 0 },
    { y: 10, legL: 32, shinL: -46, legR: -32, shinR: 46, armL: 25, foreL: -40, armR: -25, foreR: 40 }, { y: -20, armL: 165, foreL: -20, armR: -165, foreR: 20, legL: -8, shinL: 40, legR: 8, shinR: -40 },
  ],
  // Swings the bat like a big hit, then holds it up to the crowd.
  bigHit: [
    { y: 5, legL: 14, legR: -20, shinR: 14, armR: -118, foreR: -46, armL: 20, foreL: -70, torso: 10, head: -8 }, { y: 0, x: -6, legL: 28, shinL: -10, legR: -14, armR: 66, foreR: 26, armL: 60, foreL: 20, torso: -12, head: 6 },
    { y: -6, armR: -160, foreR: -8, armL: 36, foreL: -98, legL: 8, legR: -8, head: 4 }, { y: 0, armR: -140, foreR: -24, armL: 36, foreL: -98, legL: 14, legR: -14, head: -4 },
  ],
  // The bowling arm goes right round.
  bowl: [
    { y: 2, armR: -100, armL: 120, legL: 34, shinL: -50, torso: 6 }, { y: -8, armR: -190, armL: 60, legL: 40, shinL: -20, legR: -10, torso: -4 },
    { y: 4, x: -6, armR: -290, armL: 20, legL: 24, legR: -26, torso: -12, head: 6 }, { y: 0, armR: [-360, 0], armL: 10, foreL: -20 },
  ],
  // Low behind the stumps, then a jumping catch.
  keep: [
    { y: 14, legL: 44, shinL: -72, legR: -44, shinR: 72, armL: 14, foreL: -58, armR: -14, foreR: 58, head: 0 }, { y: 14, x: 6, legL: 44, shinL: -72, legR: -44, shinR: 72, armL: 10, foreL: -74, armR: -10, foreR: 74, head: 6 },
    { y: -16, armL: 172, foreL: 14, armR: -172, foreR: -14, legL: 12, legR: -12 }, { y: 4, armL: 60, foreL: 90, armR: -60, foreR: -90, legL: 14, shinL: -14, legR: -14, shinR: 14, head: -5 },
  ],
  lift: [
    { y: 0, armR: -165, foreR: -6, armL: 150, torso: -3, head: -4, legL: 10, legR: -10 }, { y: -10, armR: -172, armL: 165, torso: 0, legL: 16, legR: -16 },
    { y: 0, armR: -165, foreR: -6, armL: 150, torso: 3, head: 4, legL: 10, legR: -10 }, { ...down, armR: -158, foreR: -14, armL: 130, foreL: 40 },
  ],
};
// Four moves of 4 seconds each, danced twice through its four poses.
const ROUTINES = { batter: ['bhangra', 'bigHit', 'floss', 'disco'], bowler: ['bowl', 'bhangra', 'disco', 'jump'], keeper: ['keep', 'floss', 'bhangra', 'jump'], winner: ['lift', 'lift', 'lift', 'lift'] };
const JOINTS = { torso: '100px 160px', head: '100px 92px', headback: '100px 92px', armL: '72px 106px', foreL: '72px 134px', armR: '128px 106px', foreR: '128px 134px', legL: '87px 160px', shinL: '87px 187px', legR: '113px 160px', shinR: '113px 187px' };
const LOOP = 16;

export function danceCss() {
  const out = [];
  // --beat is minus the time so far, so redrawing the screen never restarts the dance.
  out.push(`.dancer{overflow:visible;display:block}.dancer .j{animation:${LOOP}s ease-in-out infinite;animation-delay:calc(var(--beat,0s) + var(--skip,0s))}`);
  for (const [name, moves] of Object.entries(ROUTINES)) {
    const poses = moves.flatMap((m) => [...MOVES[m], ...MOVES[m]]);
    const frames = (get, style) => {
      const lines = [];
      for (let i = 0; i <= poses.length; i++) {
        const v = get(poses[i % poses.length]);
        const at = (i / poses.length) * 100;
        const [end, start] = Array.isArray(v) ? v : [v, v];
        lines.push(`${at.toFixed(3)}%{transform:${style(end)}}`);
        if (end !== start && i < poses.length) lines.push(`${(at + 0.001).toFixed(3)}%{transform:${style(start)}}`);
      }
      return lines.join('');
    };
    const rule = (joint, body) => out.push(`@keyframes ${name}-${joint}{${body}}.r-${name} .${joint}{animation-name:${name}-${joint}}`);
    for (const joint of Object.keys(JOINTS)) {
      const key = joint === 'headback' ? 'head' : joint;
      rule(joint, frames((p) => p[key] ?? 0, (v) => `rotate(${v}deg)`));
    }
    rule('all', frames((p) => `${p.x ?? 0}px,${p.y ?? 0}px`, (v) => `translate(${v})`));
    rule('shade', frames((p) => ((p.y ?? 0) < -5 ? 0.78 : 1), (v) => `scale(${v})`));
  }
  for (const [joint, origin] of Object.entries(JOINTS)) out.push(`.dancer .${joint}{transform-origin:${origin}}`);
  out.push('.dancer .shade{transform-origin:100px 225px}.dancer .blink{transform-origin:100px 64px;animation-name:blink;animation-duration:4s}@keyframes blink{0%,94%,100%{transform:none}97%{transform:scaleY(.1)}}');
  out.push('.dancer .tail{transform-origin:128px 50px;animation:tail 1s ease-in-out infinite alternate;animation-delay:var(--beat,0s)}@keyframes tail{from{transform:rotate(-7deg)}to{transform:rotate(9deg)}}');
  out.push('.dancer.still .j,.dancer.still .tail{animation:none}.dancer.still .armL{transform:rotate(9deg)}.dancer.still .armR{transform:rotate(-9deg)}');
  out.push('@media (prefers-reduced-motion:reduce){.dancer .j,.dancer .tail{animation:none}}');
  return out.join('\n');
}

export function install() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(danceCss());
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}
