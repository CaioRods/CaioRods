// =====================================================================
//  Liquid Glass asset generator · Caio Rodrigues profile README
//  node scripts/build-assets.mjs   →   assets/<name>-light.svg / -dark.svg
//
//  Refraction is a static port of the LiquidGlassSkill field
//  (github.com/stormaref/LiquidGlassSkill — formulas from
//  dashersw/liquid-glass-js, MIT © 2025 Armagan Amcalar):
//  a displacement map is baked per panel into a PNG, embedded with
//  <feImage>, and fed to <feDisplacementMap> over the panel's backdrop.
// =====================================================================
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
mkdirSync(OUT, { recursive: true });

// Source images supplied by the profile owner (src/wallpaper.webp, src/icons/*.png)
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const WALL = 'data:image/webp;base64,' + readFileSync(join(SRC, 'wallpaper.webp')).toString('base64');
const PROJ = (f) => {
  const b = readFileSync(join(SRC, 'projects', f));
  return `data:image/${f.endsWith('.png') ? 'png' : 'webp'};base64,${b.toString('base64')}`;
};
const ICON = (n) => 'data:image/png;base64,' + readFileSync(join(SRC, 'icons', n + '.png')).toString('base64');

const FONT = `-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Segoe UI Variable Display', 'Segoe UI', Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------------
//  Themes (Apple.com tokens + LiquidGlassSkill glass tokens)
// ---------------------------------------------------------------------
const THEMES = {
  light: {
    tile: '#F5F5F7', fg: '#1D1D1F', fg2: '#6E6E73', fg3: '#86868B', link: '#0066CC',
    border: 'rgba(30,33,45,0.12)', rimTop: 0.75, hair: 0.18, rimBottom: 0.1,
    shadow: { color: '#1E212D', opacity: 0.16, blur: 18, dy: 14 },
    frost: '#FFFFFF', frostOpacity: 0.55, spec: 0.95,
    mesh: [['#8B5CF6', 0.22], ['#EC4899', 0.16], ['#06B6D4', 0.16]],
    ribbonOpacity: 0.95, hairline: 'rgba(0,0,0,0.06)',
  },
  dark: {
    tile: '#000000', fg: '#F5F5F7', fg2: '#A1A1A6', fg3: '#86868B', link: '#2997FF',
    border: 'rgba(255,255,255,0.10)', rimTop: 0.55, hair: 0.12, rimBottom: 0.08,
    shadow: { color: '#000000', opacity: 0.6, blur: 22, dy: 18 },
    frost: '#000000', frostOpacity: 0.28, spec: 0.8,
    mesh: [['#8B5CF6', 0.3], ['#EC4899', 0.22], ['#06B6D4', 0.22]],
    ribbonOpacity: 0.9, hairline: 'rgba(255,255,255,0.08)',
  },
};

// ---------------------------------------------------------------------
//  PNG encoder (RGB, filter "Sub") — for the baked displacement maps
// ---------------------------------------------------------------------
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w * 3 + 1); raw[o] = 1; // Sub filter
    for (let x = 0; x < w * 3; x++) {
      const cur = rgb[y * w * 3 + x], left = x >= 3 ? rgb[y * w * 3 + x - 3] : 0;
      raw[o + 1 + x] = (cur - left) & 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------
//  Refraction field (LiquidGlassSkill / liquid-glass-js preset)
// ---------------------------------------------------------------------
const PRESET = { edgeIntensity: 0.015, rimIntensity: 0.028, edgeDistance: 0.5, rimDistance: 1.7, cornerBoost: 0.06, rippleEffect: 0.26 };
const mapCache = new Map();

/** Bake a displacement map. `thickness` widens the lens band (static SVGs are shown scaled down). */
function bakeMap(w, h, r, pageW, pageH, thickness = 1) {
  const key = [w, h, r, pageW, pageH, thickness].join();
  if (mapCache.has(key)) return mapCache.get(key);
  const ss = Math.max(0.25, Math.min(2, 1400 / Math.max(w, h)));
  const mw = Math.round(w * ss), mh = Math.round(h * ss);
  const fx = new Float32Array(mw * mh), fy = new Float32Array(mw * mh);
  const m = Math.min(w, h);
  let maxAbs = 0;
  for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
    const px = (i + 0.5) / ss, py = (j + 0.5) / ss;
    const tx = Math.abs(px - w / 2) - (w / 2 - r), ty = Math.abs(py - h / 2) - (h / 2 - r);
    const dist = Math.max(-(Math.hypot(Math.max(tx, 0), Math.max(ty, 0)) + Math.min(Math.max(tx, ty), 0) - r), 0) / thickness;
    const edgeFall = Math.exp(-dist * PRESET.edgeDistance), rimFall = Math.exp(-dist * PRESET.rimDistance);
    const total = edgeFall * PRESET.edgeIntensity + rimFall * PRESET.rimIntensity;
    const cx = px / w, cy = py / h;
    let nx = cx - 0.5, ny = cy - 0.5; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const corner = Math.exp(-(Math.max(Math.min(cx, 1 - cx), Math.min(cy, 1 - cy)) * m) * 0.3 / thickness) * PRESET.cornerBoost;
    const ripple = Math.sin((dist * thickness / m) * 25) * PRESET.rippleEffect * rimFall;
    const dx = (nx * (total + corner) - ny * ripple) * pageW;
    const dy = (ny * (total + corner) + nx * ripple) * pageH;
    fx[j * mw + i] = dx; fy[j * mw + i] = dy;
    maxAbs = Math.max(maxAbs, Math.abs(dx), Math.abs(dy));
  }
  const scale = Math.max(maxAbs * 2, 1e-4);
  const bias = scale * (128 / 255 - 0.5);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const rgb = Buffer.alloc(mw * mh * 3);
  for (let k = 0; k < mw * mh; k++) {
    rgb[k * 3] = clamp(255 * (0.5 + (fx[k] - bias) / scale));
    rgb[k * 3 + 1] = clamp(255 * (0.5 + (fy[k] - bias) / scale));
    rgb[k * 3 + 2] = 128;
  }
  const out = { uri: 'data:image/png;base64,' + encodePNG(mw, mh, rgb).toString('base64'), scale };
  mapCache.set(key, out);
  return out;
}

// ---------------------------------------------------------------------
//  Backdrops: ambient mesh (required by the skill) + ribbons that the
//  rim visibly bends.
// ---------------------------------------------------------------------
function backdrop(id, t, W, H, ribbons = [], wall = WALL) {
  const [v, p, c] = t.mesh;
  const meshDefs = `
    <radialGradient id="${id}-m1" cx="0.42" cy="0.38" r="0.6"><stop offset="0" stop-color="${v[0]}" stop-opacity="${v[1]}"/><stop offset="1" stop-color="${v[0]}" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}-m2" cx="0.62" cy="0.52" r="0.55"><stop offset="0" stop-color="${p[0]}" stop-opacity="${p[1]}"/><stop offset="1" stop-color="${p[0]}" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}-m3" cx="0.48" cy="0.7" r="0.6"><stop offset="0" stop-color="${c[0]}" stop-opacity="${c[1]}"/><stop offset="1" stop-color="${c[0]}" stop-opacity="0"/></radialGradient>`;
  const ribDefs = ribbons.map((r, i) => `<linearGradient id="${id}-r${i}" gradientUnits="userSpaceOnUse" x1="${r.g?.[0] ?? 0}" y1="${r.g?.[1] ?? 0}" x2="${r.g?.[2] ?? W}" y2="${r.g?.[3] ?? H}">${r.colors.map((col, k) => `<stop offset="${k / (r.colors.length - 1)}" stop-color="${col}"/>`).join('')}</linearGradient>`).join('');
  const ribs = ribbons.map((r, i) => `
    <path d="${r.d}" fill="none" stroke="url(#${id}-r${i})" stroke-width="${r.w}" stroke-linecap="round" opacity="${(r.o ?? 1) * t.ribbonOpacity}">
      <animateTransform attributeName="transform" type="translate" values="0 0;${r.dx ?? 40} ${r.dy ?? 20};0 0" dur="${r.dur ?? 14}s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"/>
    </path>`).join('');
  return {
    defs: meshDefs + ribDefs,
    // Wallpaper backdrop, oversized and slowly drifting so the refraction moves.
    group: `<g id="${id}">
      <rect width="${W}" height="${H}" fill="#1B2A8C"/>
      <image href="${wall}" x="${-W * 0.06}" y="${-H * 0.06}" width="${W * 1.12}" height="${H * 1.12}" preserveAspectRatio="xMidYMid slice">
        <animateTransform attributeName="transform" type="translate" values="0 0;${(-W * 0.05).toFixed(1)} ${(H * 0.04).toFixed(1)};0 0" dur="26s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"/>
      </image>
    </g>`,
  };
}

// ---------------------------------------------------------------------
//  One Liquid Glass panel = refraction + tint + rim (skill's CSS layer)
// ---------------------------------------------------------------------
function glass(id, t, { x, y, w, h, r, page, bd = 'bd', frost = 0, blur = 2, thickness = 2.2, dispersion = true, spec = true, shadow = true }) {
  const map = bakeMap(w, h, r, page[0], page[1], thickness);
  const S = map.scale;
  const margin = Math.ceil(S / 2 + 3 * blur * 0.35 + 4);
  const fr = { x: x - margin, y: y - margin, w: w + margin * 2, h: h + margin * 2 };
  const std = (blur * 0.35 * 2.2).toFixed(2);
  const disp = (sc, name) => `<feDisplacementMap in="SourceGraphic" in2="map" scale="${sc.toFixed(2)}" xChannelSelector="R" yChannelSelector="G" result="${name}"/>`;
  const filter = `
    <filter id="${id}-f" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x="${fr.x}" y="${fr.y}" width="${fr.w}" height="${fr.h}" color-interpolation-filters="sRGB">
      <feImage href="${map.uri}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>
      ${dispersion ? `
      ${disp(S, 'dr')}${disp(S * 1.05, 'dg')}${disp(S * 1.1, 'db')}
      <feColorMatrix in="dr" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="r"/>
      <feColorMatrix in="dg" type="matrix" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="g"/>
      <feColorMatrix in="db" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="b"/>
      <feBlend in="r" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="b" mode="screen" result="d"/>` : disp(S, 'd')}
      <feGaussianBlur in="d" stdDeviation="${std}" result="bl"/>
      <feColorMatrix in="bl" type="saturate" values="1.25"/>
    </filter>`;
  const R = (dx = 0, dy = 0, extra = '') => `<rect x="${x + dx}" y="${y + dy}" width="${w}" height="${h}" rx="${r}" ${extra}/>`;
  const cx = x + w / 2, cy = y + h / 2;
  return `
  <defs>
    ${filter}
    <clipPath id="${id}-c">${R()}</clipPath>
    <linearGradient id="${id}-tint" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.06"/><stop offset="1" stop-color="#B3B3B3" stop-opacity="0.06"/></linearGradient>
    <mask id="${id}-top" maskUnits="userSpaceOnUse">${R(0, 0, 'fill="#fff"')}${R(0, 1.5, 'fill="#000"')}</mask>
    <mask id="${id}-bot" maskUnits="userSpaceOnUse">${R(0, 0, 'fill="#fff"')}${R(0, -1.5, 'fill="#000"')}</mask>
    <linearGradient id="${id}-spec" gradientUnits="userSpaceOnUse" x1="${x}" y1="${y}" x2="${x + w}" y2="${y + h}">
      <stop offset="0" stop-color="#fff" stop-opacity="${t.spec}"/><stop offset="0.22" stop-color="#fff" stop-opacity="0"/>
      <stop offset="0.78" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="${t.spec * 0.7}"/>
      ${spec ? `<animateTransform attributeName="gradientTransform" type="rotate" values="-8 ${cx} ${cy};8 ${cx} ${cy};-8 ${cx} ${cy}" dur="9s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"/>` : ''}
    </linearGradient>
  </defs>
  ${shadow ? `<rect x="${x + 6}" y="${y + t.shadow.dy}" width="${w - 12}" height="${h - 8}" rx="${r}" fill="${t.shadow.color}" opacity="${t.shadow.opacity}" filter="url(#shadow)"/>` : ''}
  <g clip-path="url(#${id}-c)">
    <use href="#${bd}" filter="url(#${id}-f)"/>
    ${frost ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${t.frost}" opacity="${frost}"/>` : ''}
    ${R(0, 0, `fill="url(#${id}-tint)"`)}
  </g>
  ${R(0, 0, `fill="#fff" opacity="${t.rimTop}" mask="url(#${id}-top)"`)}
  ${R(0, 0, `fill="#fff" opacity="${t.rimBottom}" mask="url(#${id}-bot)"`)}
  <rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${h - 3}" rx="${r - 1.5}" fill="none" stroke="#fff" stroke-opacity="${t.hair}"/>
  <rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="${r - 0.5}" fill="none" stroke="${t.border}"/>
  <rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="${h - 2}" rx="${r - 1}" fill="none" stroke="url(#${id}-spec)" stroke-width="1.6"/>`;
}

// ---------------------------------------------------------------------
//  SVG wrappers
// ---------------------------------------------------------------------
const style = `<style>text{font-family:${FONT};}</style>`;
const commonDefs = `<filter id="shadow" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="18"/></filter>`;

function tile(t, { W, H, title, ribbons, body, r = 30, wall }) {
  const b = backdrop('bd', t, W, H, ribbons, wall);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>${style}
<defs>${commonDefs}${b.defs}<clipPath id="tile"><rect width="${W}" height="${H}" rx="${r}"/></clipPath>${b.group}</defs>
<g clip-path="url(#tile)">
  <use href="#bd"/>
  ${body}
</g>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="${r - 0.5}" fill="none" stroke="${t.hairline}"/>
</svg>`;
}

function bare(t, { W, H, title, body, defs = '' }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>${style}<defs>${defs}</defs>${body}</svg>`;
}

const files = [];
const write = (name, svg) => { writeFileSync(join(OUT, name), svg.replace(/\n\s*\n/g, '\n')); files.push(name); };
// Panels sitting on the (dark) wallpaper always use the dark glass tokens, so text stays legible;
// only the page-level pieces (nav labels, headers, buttons) follow the visitor's theme.
const ON_WALLPAPER = ['hero', 'pillars', 'dock'];
const both = (name, fn) => {
  for (const [k, t] of Object.entries(THEMES)) write(`${name}-${k}.svg`, fn(ON_WALLPAPER.some((w) => name.startsWith(w)) ? THEMES.dark : t, k));
};

// Apple system colours
const A = { blue: '#0A84FF', cyan: '#64D2FF', indigo: '#5E5CE6', purple: '#BF5AF2', pink: '#FF375F', orange: '#FF9F0A', yellow: '#FFD60A', green: '#30D158', teal: '#40C8E0', mint: '#63E6E2' };

// Eyebrow gradient (Apple-style coloured kicker)
const eyebrowGrad = (id, cols, x1, x2) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="0" x2="${x2}" y2="0">${cols.map((c, i) => `<stop offset="${i / (cols.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;

// =====================================================================
//  HERO
// =====================================================================
both('hero', (t) => {
  const W = 1200, H = 660;
  const P = { x: 140, y: 112, w: 920, h: 420, r: 64 };
  const lines = ['Building technology with purpose.', 'Turning complexity into simplicity.', 'Designing the future, one line at a time.'];
  const cyc = 12;
  const tagF = lines.map((_, i) => `<filter id="tb${i}" x="-10%" y="-80%" width="120%" height="260%"><feGaussianBlur stdDeviation="8"><animate attributeName="stdDeviation" values="8;0;0;8;8" keyTimes="0;0.07;0.27;0.33;1" dur="${cyc}s" begin="${i * 4}s" repeatCount="indefinite"/></feGaussianBlur></filter>`).join('');
  const tags = lines.map((l, i) => `<text x="${W / 2}" y="${P.y + 268}" text-anchor="middle" font-size="30" font-weight="500" letter-spacing="-0.4" fill="${t.fg2}" opacity="0" filter="url(#tb${i})">${esc(l)}
    <animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;0.07;0.27;0.33;1" dur="${cyc}s" begin="${i * 4}s" repeatCount="indefinite"/>
    <animateTransform attributeName="transform" type="translate" values="0 10;0 0;0 0;0 -6;0 -6" keyTimes="0;0.07;0.27;0.33;1" dur="${cyc}s" begin="${i * 4}s" repeatCount="indefinite" calcMode="spline" keySplines=".2 .8 .2 1;0 0 1 1;.6 0 .8 .2;0 0 1 1"/></text>`).join('');
  const body = `
  <defs>${tagF}${eyebrowGrad('eb', [A.blue, A.purple, A.pink, A.orange], 420, 780)}</defs>
  ${glass('hero', t, { ...P, page: [W, H], frost: t.frostOpacity, blur: 6, thickness: 9 })}
  <text x="${W / 2}" y="${P.y + 92}" text-anchor="middle" font-size="17" font-weight="600" letter-spacing="3.2" fill="url(#eb)">SOFTWARE DEVELOPER · FULL-STACK · CREATIVE ENGINEERING</text>
  <text x="${W / 2}" y="${P.y + 206}" text-anchor="middle" font-size="112" font-weight="700" letter-spacing="-4.5" fill="${t.fg}">Caio Rodrigues</text>
  ${tags}
  <g transform="translate(${W / 2 - 128} ${P.y + 340})">
    <circle cx="8" cy="-6" r="6" fill="${A.green}"><animate attributeName="opacity" values="1;0.35;1" dur="2.4s" repeatCount="indefinite"/></circle>
    <text x="24" y="0" font-size="19" font-weight="500" fill="${t.fg3}">Available for new projects</text>
  </g>`;
  return tile(t, {
    W, H, r: 36, title: 'Caio Rodrigues — Software Developer',
    ribbons: [
      { d: 'M-120 560 C 180 330, 420 720, 760 470 S 1140 180, 1340 300', w: 120, colors: [A.cyan, A.blue, A.indigo], dur: 16, dx: 40, dy: -18 },
      { d: 'M-140 150 C 160 40, 420 260, 700 140 S 1080 -10, 1340 120', w: 96, colors: [A.purple, A.pink, A.orange], dur: 19, dx: -36, dy: 16 },
      { d: 'M640 800 C 820 590, 1020 690, 1340 520', w: 84, colors: [A.orange, A.yellow], dur: 13, dx: -30, dy: -14, o: 0.9 },
      { d: 'M-80 700 C 140 600, 260 640, 420 560', w: 60, colors: [A.mint, A.green], dur: 15, dx: 24, dy: -12, o: 0.85 },
    ],
    body,
  });
});

// =====================================================================
//  NAV ICONS (clickable, iOS 26 layered-glass style)
// =====================================================================
const GLYPH = {
  person: `<circle cx="0" cy="-12" r="13"/><path d="M-24 26c2-14 11-20 24-20s22 6 24 20"/>`,
  stack: `<rect x="-22" y="-10" width="44" height="34" rx="8"/><path d="M-16 -18h32M-10 -26h20"/>`,
  code: `<path d="M-12 -14 -26 0 -12 14M12 -14 26 0 12 14M5 -20 -5 20"/>`,
  compass: `<circle r="24"/><path d="M10 -10 4 4 -10 10 -4 -4Z" fill="#fff"/>`,
  camera: `<rect x="-24" y="-24" width="48" height="48" rx="14"/><circle r="11"/><circle cx="14" cy="-14" r="1.6" fill="#fff"/>`,
  bubble: `<path d="M0 -24c14 0 25 9.5 25 21.5S14 19 0 19c-3 0-6-.4-8.6-1.2L-20 24l3-10c-5-4-8-9.6-8-16.5C-25 -14.5-14-24 0-24Z"/>`,
  chart: `<path d="M-22 22V-4M-7 22V-20M8 22V2M23 22V-12"/>`,
};
const ICON_COLORS = {
  about: ['#5AC8FA', '#0A64FF'], work: ['#DA8FFF', '#7D2AE8'], stack: ['#7CF0C5', '#0FA37F'],
  stats: ['#FFB340', '#FF6A00'], portfolio: ['#3D3D42', '#0B0B0D'], instagram: ['#FF7AB0', '#E4405F'], contact: ['#5EF08A', '#1FAE4B'],
};
function navIcon(name, label) {
  both(`nav-${name}`, (t) => {
    // Some icons ship full-bleed (no macOS safe margin): shrink those to match the rest.
    const FULL_BLEED = { instagram: 0.8, contact: 0.8 };
    const k = FULL_BLEED[name] ?? 1;
    const W = 180, H = 200, S = 156 * k, x = (W - S) / 2, y = (156 - S) / 2;
    const body = `
      <image href="${ICON(name)}" x="${x}" y="${y}" width="${S}" height="${S}"/>
      <text x="${W / 2}" y="${H - 14}" text-anchor="middle" font-size="21" font-weight="500" letter-spacing="-0.2" fill="${t.fg}">${esc(label)}</text>`;
    return bare(t, { W, H, title: label, body });
  });
}
navIcon('about', 'About');
navIcon('work', 'Projects');
navIcon('stack', 'Stack');
navIcon('stats', 'Insights');
navIcon('portfolio', 'Portfolio');
navIcon('instagram', 'Instagram');
navIcon('contact', 'Message');

// =====================================================================
//  SECTION HEADERS (transparent — pure Apple typography)
// =====================================================================
function section(name, { eyebrow, title, sub, cols }) {
  both(`section-${name}`, (t) => {
    const W = 1200, H = sub ? 250 : 190;
    const ew = eyebrow.length * 12;
    return bare(t, {
      W, H, title: `${eyebrow} — ${title}`,
      defs: eyebrowGrad('eg', cols, W / 2 - ew / 2, W / 2 + ew / 2),
      body: `
      <text x="${W / 2}" y="54" text-anchor="middle" font-size="22" font-weight="600" letter-spacing="0.2" fill="url(#eg)">${esc(eyebrow)}</text>
      <text x="${W / 2}" y="146" text-anchor="middle" font-size="76" font-weight="700" letter-spacing="-2.8" fill="${t.fg}">${esc(title)}</text>
      ${sub ? `<text x="${W / 2}" y="208" text-anchor="middle" font-size="27" font-weight="500" letter-spacing="-0.3" fill="${t.fg3}">${esc(sub)}</text>` : ''}`,
    });
  });
}
section('about', { eyebrow: 'About me', title: 'Beyond the code.', sub: 'Engineering that makes complex things feel simple.', cols: [A.blue, A.cyan] });
section('work', { eyebrow: 'Selected work', title: 'Built for the real world.', sub: 'Tap a project to open its case study.', cols: [A.purple, A.pink] });
section('stack', { eyebrow: 'Technology', title: 'The tools behind the ideas.', sub: '', cols: [A.teal, A.green] });
section('stats', { eyebrow: 'GitHub insights', title: 'The developer behind the commits.', sub: '', cols: [A.orange, A.pink] });
section('connect', { eyebrow: 'Connect', title: "Let's build something remarkable.", sub: 'Have an idea, a project or an interesting challenge?', cols: [A.blue, A.purple, A.pink] });

// =====================================================================
//  PILLARS
// =====================================================================
both('pillars', (t) => {
  const W = 1200, H = 380;
  const cards = [
    { t: 'Software Engineering', s: 'Scalable applications', c: A.blue, g: GLYPH.code },
    { t: 'Product Development', s: 'Business solutions', c: A.purple, g: GLYPH.stack },
    { t: 'Digital Experience', s: 'Modern interfaces', c: A.pink, g: `<path d="M0 -24C2 -8 8 -2 24 0 8 2 2 8 0 24-2 8-8 2-24 0-8-2-2-8 0-24Z" fill="currentColor"/>` },
  ];
  const cw = 340, ch = 250, gap = 40, x0 = (W - cw * 3 - gap * 2) / 2, y0 = 64;
  const body = cards.map((c, i) => {
    const x = x0 + i * (cw + gap);
    return `
    ${glass(`p${i}`, t, { x, y: y0, w: cw, h: ch, r: 40, page: [W, H], frost: t.frostOpacity * 0.8, blur: 5, thickness: 7 })}
    <g transform="translate(${x + 62} ${y0 + 72})" fill="none" stroke="${c.c}" color="${c.c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${c.g}</g>
    <text x="${x + 36}" y="${y0 + 170}" font-size="27" font-weight="700" letter-spacing="-0.6" fill="${t.fg}">${esc(c.t)}</text>
    <text x="${x + 36}" y="${y0 + 206}" font-size="21" font-weight="500" fill="${t.fg3}">${esc(c.s)}</text>`;
  }).join('');
  return tile(t, {
    W, H, title: 'Software Engineering · Product Development · Digital Experience',
    ribbons: [
      { d: 'M-100 360 C 200 315, 420 395, 700 345 S 1060 310, 1320 355', w: 80, colors: [A.cyan, A.blue, A.purple, A.pink], dur: 17, dx: 30, dy: -10 },
      { d: 'M-60 60 C 200 20, 420 100, 700 50 S 1000 30, 1300 70', w: 64, colors: [A.mint, A.teal, A.blue], dur: 14, dx: 24, dy: 8, o: 0.85 },
      { d: 'M900 420 C 1000 340, 1120 380, 1300 330', w: 70, colors: [A.orange, A.yellow], dur: 15, dx: -20, dy: -6, o: 0.9 },
    ],
    body,
  });
});

// =====================================================================
//  LIQUID GLASS APP ICON — the icon itself becomes a glass slab:
//  its artwork is lens-bent toward the rim (inward refraction), then
//  gloss, bevel, specular rim and a passing shine are layered on top.
// =====================================================================
function glassIcon(id, href, { x, y, S, accent }) {
  const r = S * 0.225;
  const map = bakeMap(S, S, r, S * 3.2, S * 3.2, 3);
  const m = Math.ceil(map.scale / 2 + 6);
  const R = (extra = '', dy = 0) => `<rect x="${x}" y="${y + dy}" width="${S}" height="${S}" rx="${r}" ${extra}/>`;
  return `
  <defs>
    <filter id="${id}-lens" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x="${x - m}" y="${y - m}" width="${S + 2 * m}" height="${S + 2 * m}" color-interpolation-filters="sRGB">
      <feImage href="${map.uri}" x="${x}" y="${y}" width="${S}" height="${S}" preserveAspectRatio="none" result="map"/>
      <feDisplacementMap in="SourceGraphic" in2="map" scale="${(-map.scale).toFixed(2)}" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <clipPath id="${id}-c">${R()}</clipPath>
    <linearGradient id="${id}-gloss" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.42"/><stop offset="0.48" stop-color="#fff" stop-opacity="0.06"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="${id}-depth" cx="0.5" cy="1.05" r="0.75"><stop offset="0" stop-color="#000" stop-opacity="0.18"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <linearGradient id="${id}-spec" gradientUnits="userSpaceOnUse" x1="${x}" y1="${y}" x2="${x + S}" y2="${y + S}">
      <stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="0.3" stop-color="#fff" stop-opacity="0.08"/>
      <stop offset="0.7" stop-color="#fff" stop-opacity="0.05"/><stop offset="1" stop-color="#fff" stop-opacity="0.75"/>
      <animateTransform attributeName="gradientTransform" type="rotate" values="-12 ${x + S / 2} ${y + S / 2};12 ${x + S / 2} ${y + S / 2};-12 ${x + S / 2} ${y + S / 2}" dur="8s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"/>
    </linearGradient>
    <linearGradient id="${id}-shine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.38"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <mask id="${id}-top" maskUnits="userSpaceOnUse">${R('fill="#fff"')}${R('fill="#000"', 2)}</mask>
    <filter id="${id}-b" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${(S / 40).toFixed(1)}"/></filter>
    <filter id="${id}-sh" x="-40%" y="-40%" width="180%" height="200%"><feGaussianBlur stdDeviation="${(S / 9).toFixed(1)}"/></filter>
  </defs>
  <rect x="${x + S * 0.1}" y="${y + S * 0.2}" width="${S * 0.8}" height="${S * 0.86}" rx="${r}" fill="${accent}" opacity="0.55" filter="url(#${id}-sh)"/>
  <g clip-path="url(#${id}-c)">
    <g filter="url(#${id}-lens)"><image href="${href}" x="${x - S * 0.07}" y="${y - S * 0.07}" width="${S * 1.14}" height="${S * 1.14}" preserveAspectRatio="xMidYMid slice"/></g>
    ${R(`fill="url(#${id}-depth)"`)}
    ${R(`fill="url(#${id}-gloss)"`)}
    <rect x="${x - S}" y="${y - 10}" width="${S * 0.45}" height="${S + 20}" fill="url(#${id}-shine)" transform="skewX(-20)">
      <animateTransform attributeName="transform" type="translate" additive="sum" values="0 0;0 0;${S * 2.6} 0" keyTimes="0;0.62;1" dur="6s" repeatCount="indefinite"/>
    </rect>
    ${R(`fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="${(S / 18).toFixed(1)}" filter="url(#${id}-b)"`)}
  </g>
  ${R(`fill="#fff" opacity="0.9" mask="url(#${id}-top)"`)}
  <rect x="${x + 0.75}" y="${y + 0.75}" width="${S - 1.5}" height="${S - 1.5}" rx="${r - 0.75}" fill="none" stroke="url(#${id}-spec)" stroke-width="1.8"/>
  <rect x="${x + 0.5}" y="${y + 0.5}" width="${S - 1}" height="${S - 1}" rx="${r - 0.5}" fill="none" stroke="#000" stroke-opacity="0.12"/>`;
}

// =====================================================================
//  PROJECT CARDS (used as <summary> of <details> → tap to expand)
// =====================================================================
function project(name, p) {
  both(`project-${name}`, () => {
    // Light liquid glass over the brand wallpaper, tinted by the brand colour.
    const t = { ...THEMES.light, frostOpacity: 0.52, fg: '#1D1D1F', fg2: '#3A3A3C', fg3: '#636366', link: p.accent };
    const W = 1200, H = 560;
    const G = { x: 56, y: 52, w: 1088, h: 456, r: 52 };
    const L = G.x + 64, Rx = G.x + 600;
    const feats = p.features.map((f, i) => `
      <g transform="translate(${Rx} ${G.y + 112 + i * 54})">
        <circle cx="13" cy="-8" r="13" fill="${p.accent}"/>
        <path d="M7 -8 11 -4 19 -12.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        <text x="42" y="0" font-size="24" font-weight="500" fill="${t.fg}">${esc(f)}</text>
      </g>`).join('');
    const body = `
    <defs>
      <linearGradient id="ai" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="${p.icon[0]}"/><stop offset="1" stop-color="${p.icon[1]}"/></linearGradient>
      <linearGradient id="aig" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.5"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></linearGradient>
      ${eyebrowGrad('pe', p.eyebrowCols, L, L + 300)}
    </defs>
    ${glass('card', t, { ...G, page: [W, H], frost: t.frostOpacity, blur: 6, thickness: 9 })}
    ${glassIcon('appicon', PROJ(p.iconFile), { x: L, y: G.y + 44, S: 124, accent: p.accent })}
    <text x="${L}" y="${G.y + 206}" font-size="19" font-weight="700" letter-spacing="0.2" fill="url(#pe)">${esc(p.eyebrow)}</text>
    <text x="${L}" y="${G.y + 266}" font-size="52" font-weight="700" letter-spacing="-1.8" fill="${t.fg}">${esc(p.title)}</text>
    <text font-size="23" font-weight="400" fill="${t.fg2}">${p.desc.map((l, i) => `<tspan x="${L}" y="${G.y + 310 + i * 32}">${esc(l)}</tspan>`).join('')}</text>
    <text x="${L}" y="${G.y + 400}" font-size="19" font-weight="500" fill="${t.fg3}">${esc(p.stack.join('  ·  '))}</text>
    <line x1="${Rx - 40}" y1="${G.y + 64}" x2="${Rx - 40}" y2="${G.y + G.h - 64}" stroke="${t.fg}" stroke-opacity="0.1"/>
    <text x="${Rx}" y="${G.y + 74}" font-size="17" font-weight="600" letter-spacing="2.6" fill="${t.fg3}">HIGHLIGHTS</text>
    ${feats}
    <text x="${Rx}" y="${G.y + 416}" font-size="22" font-weight="500" fill="${t.link}">View case study
      <tspan dx="4">›</tspan>
      <animate attributeName="opacity" values="1;0.55;1" dur="2.8s" repeatCount="indefinite"/>
    </text>`;
    return tile(t, { W, H, title: `${p.title} — ${p.eyebrow}`, body, wall: PROJ(p.wallFile) });
  });
}

project('controladoria', {
  title: 'Controladoria AW', eyebrow: 'Enterprise software', mono: 'AW', accent: '#B33F3B', icon: ['#C9524C', '#9C2F2B'], eyebrowCols: ['#B33F3B', '#E0901F'],
  iconFile: 'aw-icon.webp', wallFile: 'aw-wallpaper.webp',
  desc: ['A complete operational management', 'ecosystem that modernizes corporate processes.'],
  features: ['Logistics & truck tracking', 'Weighing & receiving management', 'Real-time synchronization', 'Operational dashboards', 'Permission-based access control'],
  stack: ['Electron', 'Node.js', 'Express', 'SQLite', 'Socket.io'],
  ribbons: [
    { d: 'M-100 70 C 220 10, 480 110, 760 50 S 1120 20, 1320 60', w: 110, colors: [A.cyan, A.blue, A.indigo], dur: 18, dx: 30, dy: 14 },
    { d: 'M-80 570 C 240 515, 560 580, 900 530 S 1200 515, 1320 550', w: 84, colors: [A.mint, A.teal, A.blue], dur: 15, dx: -26, dy: -12 },
  ],
});
project('mm', {
  title: 'M&M Cebolas', eyebrow: 'Business platform', mono: 'M&M', accent: '#14553A', icon: ['#1E6B4A', '#0E3F2B'], eyebrowCols: ['#14553A', '#E08E2A'],
  iconFile: 'mm-icon.png', wallFile: 'mm-wallpaper.webp',
  desc: ['A business management platform focused on', 'digital transformation and efficiency.'],
  features: ['Centralized information', 'Process automation', 'Business management', 'Web-based access', 'Deployment & infrastructure'],
  stack: ['JavaScript', 'Node.js', 'Web', 'Linux', 'PM2'],
  ribbons: [
    { d: 'M-100 50 C 260 100, 520 10, 820 60 S 1160 90, 1320 40', w: 110, colors: [A.purple, A.pink, A.orange], dur: 17, dx: -30, dy: 14 },
    { d: 'M-80 555 C 200 515, 520 585, 840 530 S 1180 505, 1320 560', w: 84, colors: [A.orange, A.yellow, A.pink], dur: 19, dx: 28, dy: -12 },
  ],
});

// =====================================================================
//  DOCK (tech stack)
// =====================================================================
both('dock', (t) => {
  const W = 1200, H = 300;
  const groups = [
    { name: 'Languages', items: [['TS', '#3178C6', '#1E5BA8'], ['JS', '#F7DF1E', '#E0B800', '#111'], ['Py', '#3776AB', '#FFD43B'], ['HTML', '#F06529', '#E34C26'], ['CSS', '#2965F1', '#1B4AB8']] },
    { name: 'Frontend', items: [['react', '#20232A', '#0B0C0F'], ['N', '#1A1A1A', '#000'], ['tw', '#38BDF8', '#0EA5E9'], ['figma', '#2C2C2C', '#000']] },
    { name: 'Backend', items: [['node', '#6CC24A', '#3C873A'], ['ex', '#3A3D44', '#1B1D22'], ['electron', '#2B2E3A', '#47848F']] },
    { name: 'Data & Infra', items: [['PG', '#4169E1', '#2A4BAF'], ['mongo', '#13AA52', '#0B7A3B'], ['SQL', '#0F80CC', '#003B57'], ['linux', '#2B2B2B', '#000'], ['git', '#F05032', '#C73A1F'], ['gh', '#2A2F37', '#0D1117']] },
  ];
  const special = {
    react: `<g fill="none" stroke="#61DAFB" stroke-width="2"><ellipse rx="19" ry="7.5"/><ellipse rx="19" ry="7.5" transform="rotate(60)"/><ellipse rx="19" ry="7.5" transform="rotate(120)"/></g><circle r="3.6" fill="#61DAFB"/>`,
    electron: `<g fill="none" stroke="#9FEAF9" stroke-width="2"><ellipse rx="19" ry="7.5"/><ellipse rx="19" ry="7.5" transform="rotate(60)"/><ellipse rx="19" ry="7.5" transform="rotate(120)"/></g><circle r="3.2" fill="#9FEAF9"/>`,
    figma: `<g transform="translate(-9 -16)"><rect width="9" height="10.6" rx="4.5" fill="#F24E1E"/><rect x="9" width="9" height="10.6" rx="4.5" fill="#FF7262"/><rect y="10.6" width="9" height="10.6" rx="4.5" fill="#A259FF"/><circle cx="13.5" cy="15.9" r="4.5" fill="#1ABCFE"/><path d="M0 25.7a4.5 4.5 0 0 1 4.5-4.5H9v4.5a4.5 4.5 0 0 1-9 0Z" fill="#0ACF83"/></g>`,
    node: `<path d="M0 -20 17.3 -10 17.3 10 0 20 -17.3 10 -17.3 -10Z" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/><text y="5.5" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">JS</text>`,
    mongo: `<path d="M0 -21C7 -12 11 -5 10 3 9 11 3 15 1 17L0 22-1 17C-3 15-9 11-10 3-11-5-7-12 0-21Z" fill="#fff"/><path d="M0 -14V20" stroke="#0B7A3B" stroke-width="1.6"/>`,
    linux: `<ellipse cy="4" rx="13" ry="16" fill="#fff"/><ellipse cy="-6" rx="9" ry="10" fill="#111"/><ellipse cy="8" rx="8.5" ry="10" fill="#fff"/><circle cx="-3.5" cy="-8" r="2" fill="#fff"/><circle cx="3.5" cy="-8" r="2" fill="#fff"/><path d="M-3.5 -3 0 -1 3.5 -3 0 1Z" fill="#FFB300"/><ellipse cx="-8" cy="19" rx="6" ry="3" fill="#FFB300"/><ellipse cx="8" cy="19" rx="6" ry="3" fill="#FFB300"/>`,
    git: `<g transform="rotate(45)"><rect x="-15" y="-15" width="30" height="30" rx="5" fill="#fff"/></g><g stroke="#F05032" stroke-width="3" fill="none"><path d="M-5 -10V9M-5 -4 6 7"/></g><circle cx="-5" cy="-10" r="3.4" fill="#F05032"/><circle cx="-5" cy="9" r="3.4" fill="#F05032"/><circle cx="6" cy="7" r="3.4" fill="#F05032"/>`,
    gh: `<path d="M0-20a20 20 0 0 0-6.3 39c1 .2 1.4-.4 1.4-1v-3.5c-5.6 1.2-6.8-2.4-6.8-2.4-.9-2.3-2.2-2.9-2.2-2.9-1.8-1.2.1-1.2.1-1.2 2 .1 3.1 2.1 3.1 2.1 1.8 3.1 4.7 2.2 5.8 1.7.2-1.3.7-2.2 1.3-2.7-4.5-.5-9.1-2.2-9.1-9.9 0-2.2.8-4 2.1-5.4-.2-.5-.9-2.6.2-5.3 0 0 1.7-.5 5.5 2.1a19 19 0 0 1 10 0c3.8-2.6 5.5-2.1 5.5-2.1 1.1 2.7.4 4.8.2 5.3 1.3 1.4 2.1 3.2 2.1 5.4 0 7.7-4.7 9.4-9.1 9.9.7.6 1.4 1.8 1.4 3.7v5.5c0 .5.4 1.2 1.4 1A20 20 0 0 0 0-20Z" fill="#fff" transform="scale(0.95)"/>`,
  };
  const S = 46, GAP = 10, SEP = 26;
  const count = groups.reduce((a, g) => a + g.items.length, 0);
  const dockW = count * S + (count - 1) * GAP + (groups.length - 1) * SEP + 44;
  const dx = (W - dockW) / 2, dh = S + 26, dy = 104;
  let x = dx + 22, k = 0;
  const icons = [], labels = [], seps = [];
  groups.forEach((g, gi) => {
    const gx0 = x;
    g.items.forEach(([key, c1, c2, fg = '#fff']) => {
      const cx = x + S / 2, cy = dy + dh / 2, delay = (k * 0.14).toFixed(2);
      const glyph = special[key] ?? `<text y="${key.length > 3 ? 6 : 8}" text-anchor="middle" font-size="${key.length > 3 ? 15 : key.length > 2 ? 18 : 23}" font-weight="800" letter-spacing="-0.5" fill="${fg}">${esc(key)}</text>`;
      icons.push(`
      <g transform="translate(${cx} ${cy})"><g>
        <animateTransform attributeName="transform" type="translate" values="0 0;0 0;0 -14;0 0;0 0" keyTimes="0;0.04;0.1;0.16;1" dur="7s" begin="${delay}s" repeatCount="indefinite" calcMode="spline" keySplines="0 0 1 1;.2 .8 .2 1;.6 0 .4 1;0 0 1 1"/>
        <animateTransform attributeName="transform" type="scale" additive="sum" values="1;1;1.3;1;1" keyTimes="0;0.04;0.1;0.16;1" dur="7s" begin="${delay}s" repeatCount="indefinite" calcMode="spline" keySplines="0 0 1 1;.2 .8 .2 1;.6 0 .4 1;0 0 1 1"/>
        <defs><linearGradient id="d${k}" x1="0" y1="0" x2="0.5" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
        <rect x="${-S / 2}" y="${-S / 2}" width="${S}" height="${S}" rx="${S * 0.225}" fill="url(#d${k})"/>
        <rect x="${-S / 2}" y="${-S / 2}" width="${S}" height="${S / 2}" rx="${S * 0.225}" fill="#fff" opacity="0.14"/>
        <rect x="${-S / 2 + 0.5}" y="${-S / 2 + 0.5}" width="${S - 1}" height="${S - 1}" rx="${S * 0.225 - 0.5}" fill="none" stroke="#fff" stroke-opacity="0.4"/>
        <g transform="scale(${(S / 58).toFixed(3)})">${glyph}</g>
      </g></g>`);
      x += S + GAP; k++;
    });
    labels.push(`<text x="${(gx0 + x - GAP) / 2}" y="${dy + dh + 44}" text-anchor="middle" font-size="17" font-weight="600" fill="#F2F2F7" fill-opacity="0.9">${esc(g.name)}</text>`);
    if (gi < groups.length - 1) {
      seps.push(`<line x1="${x - GAP + SEP / 2}" y1="${dy + 16}" x2="${x - GAP + SEP / 2}" y2="${dy + dh - 16}" stroke="${t.fg}" stroke-opacity="0.18"/>`);
      x += SEP;
    }
  });
  const body = `
  ${glass('dock', t, { x: dx, y: dy, w: dockW, h: dh, r: 30, page: [W, H], frost: t.frostOpacity * 0.5, blur: 2, thickness: 5 })}
  ${seps.join('')}${icons.join('')}${labels.join('')}`;
  return tile(t, {
    W, H, title: 'TypeScript, JavaScript, Python, HTML, CSS, React, Next.js, Tailwind, Figma, Node.js, Express, Electron, PostgreSQL, MongoDB, SQLite, Linux, Git, GitHub',
    ribbons: [
      { d: 'M-100 110 C 200 60, 460 150, 760 90 S 1100 60, 1320 110', w: 90, colors: [A.mint, A.teal, A.blue, A.purple], dur: 16, dx: 30, dy: 12 },
      { d: 'M-60 320 C 260 270, 520 330, 900 280 S 1200 290, 1300 270', w: 50, colors: [A.yellow, A.orange, A.pink], dur: 13, dx: -24, dy: -10, o: 0.85 },
    ],
    body,
  });
});

// =====================================================================
//  BUTTONS (Apple CTA: tinted glass primary + clear glass secondary)
// =====================================================================
function button(name, { label, primary, w }) {
  both(`btn-${name}`, (t) => {
    const H = 72, r = 36, x = 4, y = 4, bw = w - 8, bh = H - 8;
    const fg = primary ? '#FFFFFF' : t.fg;
    const defs = `
      <linearGradient id="tint" x1="0" y1="0" x2="0" y2="1">${primary
        ? `<stop offset="0" stop-color="#2E8BFF"/><stop offset="1" stop-color="#0071E3"/>`
        : `<stop offset="0" stop-color="#fff" stop-opacity="${t === THEMES.dark ? 0.1 : 0.7}"/><stop offset="1" stop-color="${t === THEMES.dark ? '#B3B3B3' : '#fff'}" stop-opacity="${t === THEMES.dark ? 0.06 : 0.5}"/>`}</linearGradient>
      <linearGradient id="spec" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="0.25" stop-color="#fff" stop-opacity="0"/><stop offset="0.75" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0.55"/>
        <animateTransform attributeName="gradientTransform" type="rotate" values="-10 .5 .5;10 .5 .5;-10 .5 .5" dur="7s" repeatCount="indefinite"/></linearGradient>
      <mask id="top" maskUnits="userSpaceOnUse"><rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="${r - 4}" fill="#fff"/><rect x="${x}" y="${y + 1.5}" width="${bw}" height="${bh}" rx="${r - 4}" fill="#000"/></mask>`;
    const body = `
      <rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="${r - 4}" fill="url(#tint)"/>
      <rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="${r - 4}" fill="#fff" opacity="${primary ? 0.7 : t.rimTop}" mask="url(#top)"/>
      <rect x="${x + 0.5}" y="${y + 0.5}" width="${bw - 1}" height="${bh - 1}" rx="${r - 4.5}" fill="none" stroke="${primary ? 'rgba(0,113,227,0.5)' : t.border}"/>
      <rect x="${x + 1}" y="${y + 1}" width="${bw - 2}" height="${bh - 2}" rx="${r - 5}" fill="none" stroke="url(#spec)" stroke-width="1.4" opacity="${primary ? 0.8 : 1}"/>
      <text x="${w / 2}" y="${H / 2 + 7.5}" text-anchor="middle" font-size="21" font-weight="500" letter-spacing="-0.2" fill="${fg}">${esc(label)}</text>`;
    return bare(t, { W: w, H, title: label, defs, body });
  });
}
button('contact', { label: 'Get in touch', primary: true, w: 230 });
button('portfolio', { label: 'Explore portfolio  ›', primary: false, w: 270 });

console.log(`✓ ${files.length} files → assets/`);
