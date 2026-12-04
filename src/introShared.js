// Shared pieces for the two intro sequences (QuantumIntro / QuantumIntroLite).
//
// • The violin outline uses the same Bézier control points as the 3-D violin
//   body in chladni-three.js, in the same units, so the intro's particle
//   violin can land exactly on top of the real one at the hand-off.
// • Theme tints let a returning visitor's saved theme colour the intro.
// • pickIntro() chooses which intro engine a device gets.

// ───────────────────────── violin geometry ─────────────────────────

// Right half of the body, top button → bottom centre. Each entry is a cubic:
// [start, control 1, control 2, end]. The left half is the mirror image.
const BODY_RIGHT = [
  [[0, 24.2], [2.2, 24.2], [3.8, 23.5], [5.2, 21.6]],
  [[5.2, 21.6], [7.8, 18.0], [8.6, 14.5], [8.0, 11.0]],
  [[8.0, 11.0], [7.5, 8.5], [5.6, 6.6], [3.6, 6.2]],
  [[3.6, 6.2], [2.8, 4.8], [2.6, 2.4], [3.0, -0.4]],
  [[3.0, -0.4], [3.4, -2.8], [3.0, -5.6], [4.4, -7.0]],
  [[4.4, -7.0], [6.8, -7.6], [10.2, -10.0], [11.2, -15.0]],
  [[11.2, -15.0], [12.4, -20.0], [10.6, -24.4], [7.6, -26.2]],
  [[7.6, -26.2], [5.0, -27.6], [2.4, -28.0], [0.0, -28.0]],
];

// Right f-hole (same path as makeFHolePath(+1) in chladni-three.js).
const FHOLE_RIGHT = [
  [[2.6, 1.8], [3.1, 1.5], [3.2, 0.6], [2.9, -0.4]],
  [[2.9, -0.4], [2.6, -1.4], [2.2, -2.3], [2.5, -3.5]],
  [[2.5, -3.5], [2.8, -4.7], [3.4, -5.2], [3.0, -5.9]],
  [[3.0, -5.9], [2.6, -6.6], [1.9, -6.2], [1.9, -5.5]],
  [[1.9, -5.5], [1.9, -5.0], [2.3, -4.7], [2.3, -4.4]],
  [[2.3, -4.4], [2.0, -3.3], [1.6, -2.2], [1.7, -0.8]],
  [[1.7, -0.8], [1.8, 0.4], [2.0, 1.0], [1.7, 1.6]],
];

export const STRING_X = [-1.05, -0.35, 0.35, 1.05];
export const STRING_Y0 = -16.6; // tailpiece end
export const STRING_Y1 = 41.0;  // nut
// Full violin extent, scroll included (used to fit the 2-D constellation).
export const VIOLIN_BOUNDS = { minX: -12.4, maxX: 12.4, minY: -28.0, maxY: 48.6 };

function cubic(seg, t) {
  const [a, b, c, d] = seg;
  const u = 1 - t;
  const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
  return [
    a[0] * w0 + b[0] * w1 + c[0] * w2 + d[0] * w3,
    a[1] * w0 + b[1] * w1 + c[1] * w2 + d[1] * w3,
  ];
}

// Dense polyline through a list of cubics.
function polyline(segs, steps = 48) {
  const out = [];
  segs.forEach((seg, si) => {
    for (let i = si === 0 ? 0 : 1; i <= steps; i++) out.push(cubic(seg, i / steps));
  });
  return out;
}

// Resample a polyline to n points spaced evenly by arc length.
function resample(pts, n, closed) {
  const path = closed ? [...pts, pts[0]] : pts;
  const cum = [0];
  for (let i = 1; i < path.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  const out = [];
  const count = closed ? n : Math.max(2, n);
  let j = 1;
  for (let k = 0; k < count; k++) {
    const target = closed ? (k / n) * total : (k / (count - 1)) * total;
    while (j < cum.length - 1 && cum[j] < target) j++;
    const span = cum[j] - cum[j - 1] || 1;
    const f = Math.min(1, Math.max(0, (target - cum[j - 1]) / span));
    out.push([
      path[j - 1][0] + (path[j][0] - path[j - 1][0]) * f,
      path[j - 1][1] + (path[j][1] - path[j - 1][1]) * f,
    ]);
  }
  return out;
}

let bodyCache = null;
function bodyDense() {
  if (bodyCache) return bodyCache;
  const right = polyline(BODY_RIGHT);
  const left = right.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
  bodyCache = [...right, ...left];
  return bodyCache;
}

/** Closed body outline, n points, evenly spaced. */
export function bodyOutline(n) {
  return resample(bodyDense(), n, true);
}

/** Both f-holes as two open polylines of n points each. */
export function fHoles(n) {
  const right = resample(polyline(FHOLE_RIGHT, 16), n, false);
  return [right, right.map(([x, y]) => [-x, y])];
}

export function insideBody(x, y) {
  const poly = bodyDense();
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Scroll spiral, seen face-on (the real one curls in the Y-Z plane).
function scrollSpiral(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = t * Math.PI * 3.6;
    const r = 1.4 * Math.exp(-t * 1.4);
    out.push([0, 47.0 + Math.cos(a) * r, 0.4 + Math.sin(a) * r]);
  }
  return out;
}

/**
 * 3-D point cloud of the whole violin (body, f-holes, neck, pegbox, scroll,
 * strings) in the real violin's units. Returns flat [x, y, z] triples.
 */
export function violinPointCloud() {
  const pts = [];
  // Body outline at several depths reads as a volume, not a flat cut-out.
  const outline = bodyOutline(220);
  for (let d = -2.4; d <= 2.41; d += 0.4) {
    for (const [x, y] of outline) pts.push([x, y, d]);
  }
  // Sparse interior grid — clipped to the real outline, so the waist stays a waist.
  for (let y = -27; y <= 24; y += 0.9) {
    for (let x = -11.7; x <= 11.7; x += 1.8) {
      if (insideBody(x, y)) pts.push([x, y, 0]);
    }
  }
  // f-holes on the top plate
  for (const hole of fHoles(26)) for (const [x, y] of hole) pts.push([x, y, 2.5]);
  // Neck + fingerboard: two rails and a cambered top
  for (let y = 24.2; y <= 41.5; y += 0.45) {
    pts.push([-1.2, y, 1.6], [1.2, y, 1.6], [-1.4, y, 0.4], [1.4, y, 0.4], [0, y, 2.2]);
  }
  // Pegbox, widening slightly toward the scroll
  for (let y = 41.6; y <= 46.0; y += 0.4) {
    const hw = 1.0 + ((y - 41.6) / 4.4) * 0.2;
    pts.push([-hw, y, 0.4], [hw, y, 0.4]);
  }
  for (const [px, py] of [[1.6, 42.6], [-1.6, 43.6], [1.6, 44.6], [-1.6, 45.6]]) {
    for (let k = 0; k < 4; k++) pts.push([px * (1 + k * 0.15), py, 0.6]);
  }
  // Scroll curl, doubled for thickness
  for (const [, y, z] of scrollSpiral(40)) pts.push([-0.4, y, z], [0.4, y, z]);
  // Strings at the hero violin's real heights: over the bridge (z ≈ 7.2 at
  // y −8.6), straight down to the nut (2.26), afterlength to the tailpiece.
  for (const sx of STRING_X) {
    const zb = 3.72 + 1.85 * (1.9 - 0.0508 * sx * sx);
    for (let y = STRING_Y0; y <= STRING_Y1; y += 0.5) {
      const z = y <= -8.6
        ? 4.52 + (zb - 4.52) * ((y + 17.2) / 8.6)
        : zb + (2.26 - zb) * ((y + 8.6) / 49.6);
      pts.push([sx, y, z]);
    }
  }
  return pts;
}

/**
 * Flat constellation for the 2-D intro: nodes in violin units (y up) and the
 * edges between them. Kept to ~80 nodes so the canvas stays cheap on phones.
 */
export function violinConstellation() {
  const nodes = [];
  const edges = [];
  const addPath = (path, closed) => {
    const start = nodes.length;
    path.forEach((p) => nodes.push({ x: p[0], y: p[1] }));
    for (let i = start; i < nodes.length - 1; i++) edges.push([i, i + 1]);
    if (closed) edges.push([nodes.length - 1, start]);
  };
  addPath(bodyOutline(44), true);
  for (const hole of fHoles(5)) addPath(hole, false);
  // Neck rails
  addPath([[-1.2, 24.2], [-1.2, 30], [-1.15, 36], [-1.1, 41.6]], false);
  addPath([[1.2, 24.2], [1.2, 30], [1.15, 36], [1.1, 41.6]], false);
  // Pegbox + scroll loop
  addPath([[-1.1, 41.6], [-1.2, 44], [-1.0, 46.2], [0, 48.6], [1.0, 46.2], [1.2, 44], [1.1, 41.6]], false);
  // Bridge and the two outer strings (inner strings would crowd a phone screen)
  addPath([[-2.2, -9.4], [0, -8.6], [2.2, -9.4]], false);
  addPath([[STRING_X[0], STRING_Y0], [STRING_X[0], 12], [STRING_X[0], STRING_Y1]], false);
  addPath([[STRING_X[3], STRING_Y0], [STRING_X[3], 12], [STRING_X[3], STRING_Y1]], false);
  return { nodes, edges };
}

/** Pick `count` items spread evenly across an array (not the first `count`). */
export function strideSample(arr, count) {
  if (arr.length <= count) return arr.slice();
  const out = [];
  for (let i = 0; i < count; i++) out.push(arr[Math.floor((i * arr.length) / count)]);
  return out;
}

// ───────────────────────── theme tints ─────────────────────────

const hex = (h) => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];

// Each tint mirrors the site theme of the same name in index.css.
// `ramp` colours the particle violin from the bottom of the body to the scroll.
export const INTRO_TINTS = {
  concert: {
    bg: '#040108',
    bgLite: ['#02010a', '#050312', '#0a0618'],
    primary: '#c9a227', bright: '#f1c75a', accent: '#00e5ff', soft: '#f2e8d5', violet: '#9b5cff',
    ramp: ['#9400ff', '#00e5ff', '#d9a600', '#d97300'],
    nebula: { deep: [0.012, 0.008, 0.028], ink: [0.06, 0.03, 0.12], ember: [0.14, 0.07, 0.04] },
    name: ['#fff4c8', '#f1c75a', '#d49a1f', '#7a4f0c'],
  },
  quantum: {
    bg: '#000306',
    bgLite: ['#000204', '#010810', '#020a12'],
    primary: '#ff00ff', bright: '#ff8cff', accent: '#00e5ff', soft: '#d8fbff', violet: '#7a00ff',
    ramp: ['#ff00ff', '#7a00ff', '#00e5ff', '#d8fbff'],
    nebula: { deep: [0.0, 0.008, 0.016], ink: [0.0, 0.05, 0.08], ember: [0.12, 0.0, 0.12] },
    name: ['#ffffff', '#9ff8ff', '#00e5ff', '#9a00a0'],
  },
  blueprint: {
    bg: '#030812',
    bgLite: ['#030812', '#071224', '#0b1a30'],
    primary: '#60a5fa', bright: '#cfe4ff', accent: '#38bdf8', soft: '#ffffff', violet: '#6d7cff',
    ramp: ['#1e40af', '#38bdf8', '#60a5fa', '#e0efff'],
    nebula: { deep: [0.008, 0.016, 0.04], ink: [0.025, 0.06, 0.13], ember: [0.05, 0.1, 0.2] },
    name: ['#ffffff', '#cfe4ff', '#60a5fa', '#1e3a8a'],
  },
  starwars: {
    bg: '#00030a',
    bgLite: ['#00030a', '#020a16', '#061226'],
    primary: '#7dd3fc', bright: '#e0f6ff', accent: '#ffffff', soft: '#b9e2ff', violet: '#8a5cff',
    ramp: ['#6a3cff', '#38bdf8', '#7dd3fc', '#e0f6ff'],
    nebula: { deep: [0.0, 0.008, 0.024], ink: [0.015, 0.05, 0.11], ember: [0.07, 0.035, 0.13] },
    name: ['#ffffff', '#b9e2ff', '#7dd3fc', '#1e5f8a'],
  },
};

export function currentTintName() {
  try {
    const t = document.documentElement.getAttribute('data-theme');
    if (t && INTRO_TINTS[t]) return t;
  } catch { /* no DOM */ }
  return 'concert';
}

export function introTint() {
  return INTRO_TINTS[currentTintName()];
}

/** Colour along the tint's 4-stop ramp, t in 0..1, as [r, g, b] 0..1. */
export function rampColor(tint, t) {
  const stops = tint.ramp.map(hex);
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  return [0, 1, 2].map((k) => stops[i][k] + (stops[i + 1][k] - stops[i][k]) * f);
}

export const hexToRgb = hex;

export function rgba(h, a) {
  const [r, g, b] = hex(h);
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
}

// ───────────────────────── choosing an intro ─────────────────────────

const SEEN_KEY = 'psan-intro-seen';

export function introSeen() {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; }
}

export function markIntroSeen() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode */ }
}

// Software renderers (SwiftShader, llvmpipe) and very small machines get the
// 2-D intro: 7,800 additive particles plus bloom would stutter there.
function canRunHeavyIntro() {
  try {
    if ((navigator.hardwareConcurrency || 8) < 4) return false;
    if (navigator.deviceMemory && navigator.deviceMemory < 4) return false;
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

/**
 * Which intro to play, and whether to play the short version.
 *   ?intro=heavy | ?intro=lite  force an engine (demos, testing)
 *   ?replay                     force the full-length cut for a returning visitor
 */
export function pickIntro({ isPhone }) {
  let params = null;
  try { params = new URLSearchParams(window.location.search); } catch { /* ignore */ }
  const forced = params && params.get('intro');
  const short = introSeen() && !(params && params.has('replay'));
  if (forced === 'heavy' || forced === 'lite') return { engine: forced, short };
  const engine = !isPhone && canRunHeavyIntro() ? 'heavy' : 'lite';
  return { engine, short };
}

// ───────────────────────── easing ─────────────────────────

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);
