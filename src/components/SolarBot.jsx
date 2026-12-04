import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Team Lambda's solar-panel cleaning robot, as a small simulation.
// A tilted table of dusty panels at golden hour; a rail-mounted brush bridge
// rides the panel frames from one end to the other and leaves clean glass
// behind. The dust then settles again and the cycle repeats.
//
// Units are metres. "Slope" coordinates live in the table's tilted frame:
// x runs along the row, y up the slope from the low edge, z out of the glass.

const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const PHONE = window.matchMedia('(max-width: 767px)').matches;

const N = 6;                 // panels in the table
const PW = 1.06;             // panel width
const PITCH = 1.08;          // panel + gap
const PH = 2.0;              // panel length up the slope
const W = N * PITCH;         // table width
const TILT = THREE.MathUtils.degToRad(24);
const LOW = 0.75;            // height of the low edge
const X_DOCK = -W / 2 - 0.42;  // brush parked off the left end
const X_END = W / 2 + 0.24;    // brush clear of the right end

// One cycle, in seconds. Everything the bot does is a pure function of the
// cycle time, so a test (or reduced motion) can show any moment of it.
const PHASES = [
  ['dusty', 1.8],    // parked, panels dirty
  ['sweep', 9.5],    // brushing left → right
  ['turn', 0.9],     // brush spins down at the far end
  ['return', 4.6],   // drives home, brush lifted
  ['clean', 3.8],    // clean panels in the light
  ['settle', 5.2],   // dust blows back in
];
const CYCLE = PHASES.reduce((s, p) => s + p[1], 0);
const ease = (t) => t * t * (3 - 2 * t);

function cycleAt(tc) {
  let t = ((tc % CYCLE) + CYCLE) % CYCLE;
  let name = PHASES[0][0];
  let k = 0;
  for (const [n, d] of PHASES) {
    if (t < d) { name = n; k = t / d; break; }
    t -= d;
  }
  // botX: where the brush is. front: glass left of this has been brushed.
  // dust: how much dust lies on unbrushed glass. spin: brush speed 0..1.
  const s = { phase: name, k, botX: X_DOCK, front: -1e3, dust: 1, spin: 0, lift: 0 };
  if (name === 'dusty') {
    s.spin = ease(Math.max(0, (k - 0.45) / 0.55));
  } else if (name === 'sweep') {
    s.botX = X_DOCK + (X_END - X_DOCK) * (0.08 * ease(k) + 0.92 * k);
    s.front = s.botX;
    s.spin = 1;
  } else if (name === 'turn') {
    s.botX = X_END; s.front = 1e3; s.spin = 1 - ease(k); s.lift = ease(k);
  } else if (name === 'return') {
    s.botX = X_END + (X_DOCK - X_END) * ease(k); s.front = 1e3; s.lift = 1;
  } else if (name === 'clean') {
    s.front = 1e3; s.lift = 1 - ease(Math.min(1, k * 3));
  } else {
    s.dust = ease(k);   // settle: nothing is brushed any more, dust fades back in
  }
  return s;
}
const phaseStart = (name) => {
  let t = 0;
  for (const [n, d] of PHASES) { if (n === name) return t; t += d; }
  return 0;
};

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Small deterministic random, so the dust and ground look the same every visit.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One monocrystalline module: 6 × 12 dark cells with clipped corners, three
// busbars each, fine fingers, pale backsheet showing in the gaps.
function panelTex() {
  return canvasTex(512, 1024, (g, w, h) => {
    g.fillStyle = '#c3cad3';
    g.fillRect(0, 0, w, h);
    const cols = 6;
    const rows = 12;
    const mx = 20;
    const my = 22;
    const cw = (w - mx * 2) / cols;
    const ch = (h - my * 2) / rows;
    const r = rng(7);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = mx + i * cw + 2;
        const y = my + j * ch + 2;
        const cwi = cw - 4;
        const chi = ch - 4;
        const k = 9;   // clipped corner
        const shade = 0.9 + r() * 0.2;
        const grad = g.createLinearGradient(x, y, x + cwi, y + chi);
        grad.addColorStop(0, `rgb(${Math.round(13 * shade)},${Math.round(24 * shade)},${Math.round(58 * shade)})`);
        grad.addColorStop(1, `rgb(${Math.round(8 * shade)},${Math.round(15 * shade)},${Math.round(40 * shade)})`);
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(x + k, y); g.lineTo(x + cwi - k, y); g.lineTo(x + cwi, y + k);
        g.lineTo(x + cwi, y + chi - k); g.lineTo(x + cwi - k, y + chi); g.lineTo(x + k, y + chi);
        g.lineTo(x, y + chi - k); g.lineTo(x, y + k);
        g.closePath();
        g.fill();
        // fingers
        g.strokeStyle = 'rgba(150,170,205,0.13)';
        g.lineWidth = 1;
        for (let f = 4; f < chi; f += 4) {
          g.beginPath(); g.moveTo(x + 2, y + f); g.lineTo(x + cwi - 2, y + f); g.stroke();
        }
        // busbars
        g.strokeStyle = 'rgba(200,208,220,0.62)';
        g.lineWidth = 2;
        for (let b = 1; b <= 3; b++) {
          const bx = x + (cwi * b) / 4;
          g.beginPath(); g.moveTo(bx, y); g.lineTo(bx, y + chi); g.stroke();
        }
      }
    }
  });
}

// Grey-scale noise the dust shader samples at two scales.
function noiseTex() {
  const t = canvasTex(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    const r = rng(11);
    // value noise from a coarse lattice, plus grain
    const L = 32;
    const lat = Array.from({ length: (L + 1) * (L + 1) }, () => r());
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * L;
        const fy = (y / h) * L;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = ease(fx - ix);
        const ty = ease(fy - iy);
        const at = (a, b) => lat[(b % L) * (L + 1) + (a % L)];
        const v = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty)
          + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
        const n = Math.round(255 * Math.min(1, Math.max(0, v * 0.75 + r() * 0.25)));
        const o = (y * w + x) * 4;
        img.data[o] = n; img.data[o + 1] = n; img.data[o + 2] = n; img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, false);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Dry ground: packed sand with scattered stones.
function groundTex() {
  const t = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#a3917a';
    g.fillRect(0, 0, w, h);
    const r = rng(23);
    // soft patches of lighter and darker soil
    for (let i = 0; i < 70; i++) {
      const x = r() * w;
      const y = r() * h;
      const rad = 30 + r() * 80;
      const c = g.createRadialGradient(x, y, 0, x, y, rad);
      const tone = r() > 0.5 ? '178,158,128' : '74,60,44';
      c.addColorStop(0, `rgba(${tone},${0.1 + r() * 0.1})`);
      c.addColorStop(1, `rgba(${tone},0)`);
      g.fillStyle = c;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // grain
    for (let i = 0; i < 16000; i++) {
      g.fillStyle = r() > 0.5 ? `rgba(190,170,138,${0.05 + r() * 0.12})` : `rgba(58,46,32,${0.05 + r() * 0.14})`;
      g.fillRect(r() * w, r() * h, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    // small stones, each with its shadow on the side away from the sun
    for (let i = 0; i < 110; i++) {
      const x = r() * w;
      const y = r() * h;
      const s = 0.8 + r() * 1.8;
      const v = 120 + r() * 50;
      g.fillStyle = 'rgba(36,28,20,0.4)';
      g.beginPath(); g.ellipse(x + 1.2, y - 0.8, s, s * 0.7, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = `rgba(${Math.round(v + 16)},${Math.round(v + 4)},${Math.round(v - 14)},0.9)`;
      g.beginPath(); g.ellipse(x, y, s, s * 0.7, 0, 0, Math.PI * 2); g.fill();
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(70, 70);
  return t;
}

// The sky, as an equirectangular picture: dusk blue overhead, a pink belt
// opposite the sun, a warm glow round the sun, thin clouds.
// u = 0.25 is the direction the camera faces (−z); the sun sits behind it.
function skyTex(sunU, sunElev) {
  return canvasTex(2048, 1024, (g, w, h) => {
    const hz = h / 2;
    const sky = g.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#0d1634');
    sky.addColorStop(0.45, '#1f2c5e');
    sky.addColorStop(0.78, '#4d4f86');
    sky.addColorStop(0.93, '#b98a98');
    sky.addColorStop(1, '#e2b08e');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, hz);
    // sun glow (drawn twice so it wraps across the seam)
    const sy = hz - (sunElev / (Math.PI / 2)) * hz;
    for (const sx of [sunU * w, sunU * w - w, sunU * w + w]) {
      const glow = g.createRadialGradient(sx, sy, 0, sx, sy, w * 0.3);
      glow.addColorStop(0, 'rgba(255,214,150,0.95)');
      glow.addColorStop(0.08, 'rgba(255,176,104,0.7)');
      glow.addColorStop(0.35, 'rgba(240,130,90,0.22)');
      glow.addColorStop(1, 'rgba(240,130,90,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, w, hz);
      g.fillStyle = '#fff3d6';
      g.beginPath(); g.arc(sx, sy, 9, 0, Math.PI * 2); g.fill();
    }
    // Thin clouds catching the low sun. The clean glass mirrors the sky high
    // behind the array (u ≈ 0.25, 35–65° up), so the brightest bands go there.
    const r = rng(5);
    const cloud = (cx, cy, cwid, chei, a) => {
      const warm = cy / hz;
      const c = g.createRadialGradient(cx, cy, 0, cx, cy, cwid);
      const rgb = `${Math.round(215 + 40 * warm)},${Math.round(176 + 24 * warm)},${Math.round(196 - 30 * warm)}`;
      c.addColorStop(0, `rgba(${rgb},${a})`);
      c.addColorStop(0.5, `rgba(${rgb},${a * 0.45})`);
      c.addColorStop(1, `rgba(${rgb},0)`);
      g.save();
      g.translate(cx, cy);
      g.rotate(-0.08);
      g.scale(1, chei / cwid);
      g.translate(-cx, -cy);
      g.fillStyle = c;
      g.fillRect(cx - cwid, cy - cwid, cwid * 2, cwid * 2);
      g.restore();
    };
    for (let i = 0; i < 40; i++) cloud(r() * w, hz * (0.1 + r() * 0.75), 80 + r() * 240, 6 + r() * 14, 0.14 + r() * 0.22);
    for (let i = 0; i < 26; i++) {
      cloud(w * (0.25 + (r() - 0.5) * 0.3), hz * (0.24 + r() * 0.42), 70 + r() * 200, 7 + r() * 13, 0.5 + r() * 0.4);
    }
    // ground, then a ridge of far hills on the horizon
    const land = g.createLinearGradient(0, hz, 0, h);
    land.addColorStop(0, '#6d5647');
    land.addColorStop(0.2, '#4c3a2c');
    land.addColorStop(1, '#2a2018');
    g.fillStyle = land;
    g.fillRect(0, hz, w, hz);
  });
}

// Brush roll: dark bristles with pale helical rows, so the spin reads.
function brushTex() {
  const t = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#121317';
    g.fillRect(0, 0, w, h);
    const r = rng(3);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${70 + r() * 60},${74 + r() * 60},${86 + r() * 60},${0.12 + r() * 0.2})`;
      g.fillRect(r() * w, r() * h, 1, 2 + r() * 5);
    }
    g.strokeStyle = 'rgba(120,128,146,0.5)';
    g.lineWidth = 9;
    for (let k = -2; k < 4; k++) {
      g.beginPath();
      g.moveTo(-10, k * 64);
      g.lineTo(w + 10, k * 64 + 128);
      g.stroke();
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 7);
  return t;
}

function lambdaTex() {
  return canvasTex(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = '#d6343a';
    g.font = '700 104px Georgia, "Times New Roman", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('λ', 64, 66);
  });
}

function softDot() {
  return canvasTex(64, 64, (g) => {
    const c = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    c.addColorStop(0, 'rgba(255,255,255,1)');
    c.addColorStop(0.4, 'rgba(255,255,255,0.45)');
    c.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = c;
    g.fillRect(0, 0, 64, 64);
  }, false);
}

export default function SolarBot() {
  const hostRef = useRef(null);
  const stateRef = useRef(null);
  const barRef = useRef(null);
  const pctRef = useRef(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const disposables = [];
    const keep = (x) => { disposables.push(x); return x; };

    const renderer = new THREE.WebGLRenderer({ antialias: !PHONE, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PHONE ? 1 : 1.25));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const el = renderer.domElement;
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = '100%';
    host.appendChild(el);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 2.6, 0.3, 240);

    // ── sky, sun, air ──
    // The sun is low, in front of the array and to the left (behind the camera).
    const sunDir = new THREE.Vector3(-0.72, 0.27, 0.64).normalize();
    const sunU = Math.atan2(sunDir.z, sunDir.x) / (Math.PI * 2) + 0.5;
    const sky = keep(skyTex(sunU, Math.asin(sunDir.y)));
    sky.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = sky;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = keep(pmrem.fromEquirectangular(sky).texture);
    pmrem.dispose();
    scene.environment = envTex;
    scene.environmentIntensity = 1.0;
    scene.fog = new THREE.Fog(0x7b6a76, 24, 150);

    const sun = new THREE.DirectionalLight(0xffcd9c, 4.1);
    sun.position.copy(sunDir).multiplyScalar(24);
    sun.target.position.set(0, 0.8, -2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(PHONE ? 512 : 1024, PHONE ? 512 : 1024);
    {
      const c = sun.shadow.camera;
      c.left = -9; c.right = 9; c.top = 7; c.bottom = -5; c.near = 2; c.far = 60;
    }
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 2.5;
    sun.shadow.autoUpdate = false;   // only the bot moves: redraw the map when it does
    sun.shadow.needsUpdate = true;
    scene.add(sun, sun.target);
    scene.add(new THREE.HemisphereLight(0x8fa2ee, 0x54463a, 0.7));

    // ── materials ──
    const noise = keep(noiseTex());
    const cells = keep(panelTex());
    cells.wrapS = THREE.RepeatWrapping;
    cells.repeat.set(N, 1);

    // Module glass. The dust is painted in the shader: it lies on glass the
    // brush has not reached (world x beyond uFront), thicker along the low
    // edge where it collects, and it kills the mirror finish under it.
    const glassMaterial = (front, dust) => {
      const u = { uFront: { value: front }, uDust: { value: dust }, uNoise: { value: noise } };
      const m = keep(new THREE.MeshPhysicalMaterial({
        map: cells, roughness: 0.05, metalness: 0, ior: 2.25, envMapIntensity: 1.7,
      }));
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nvarying vec2 vPanelUv;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPanelUv = uv;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
            varying vec3 vWp;
            varying vec2 vPanelUv;
            uniform float uFront;
            uniform float uDust;
            uniform sampler2D uNoise;`)
          .replace('#include <map_fragment>', `#include <map_fragment>
            float dGrain = texture2D(uNoise, vPanelUv * vec2(${(N * 2.3).toFixed(1)}, 4.6)).r;
            float dBlot = texture2D(uNoise, vPanelUv * vec2(${(N * 0.31).toFixed(2)}, 0.47) + 0.37).r;
            float unbrushed = smoothstep(uFront - 0.02, uFront + 0.09, vWp.x + (dGrain - 0.5) * 0.07);
            float lowEdge = smoothstep(0.3, 0.0, vPanelUv.y);
            float dustMask = clamp(uDust * mix(0.035, 1.0, unbrushed) * (0.42 + 0.5 * dBlot + 0.22 * dGrain) * (1.0 + 0.55 * lowEdge), 0.0, 0.93);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.50, 0.35) * (0.72 + 0.5 * dGrain), dustMask);`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            roughnessFactor = mix(roughnessFactor, 0.96, smoothstep(0.0, 0.6, dustMask));`)
          .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
            float dustKill = 1.0 - 0.9 * smoothstep(0.0, 0.7, dustMask);
            material.specularColor *= dustKill;
            material.specularColorBlended *= dustKill;
            material.specularF90 *= dustKill;`);
      };
      m.userData.u = u;
      return m;
    };
    const glassMain = glassMaterial(-1e3, 1);
    const glassFar = glassMaterial(-1e3, 0.85);

    const alu = keep(new THREE.MeshStandardMaterial({ color: 0xb4b8be, roughness: 0.42, metalness: 0.9 }));
    const steel = keep(new THREE.MeshStandardMaterial({ color: 0x7d8288, roughness: 0.6, metalness: 0.75 }));
    const blackShell = keep(new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.38, metalness: 0.05, side: THREE.DoubleSide }));
    const blackBox = keep(new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.6, metalness: 0.05 }));
    const printed = keep(new THREE.MeshStandardMaterial({ color: 0x6e7278, roughness: 0.7, metalness: 0 }));
    const tyre = keep(new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.92, metalness: 0 }));
    const brushMat = keep(new THREE.MeshStandardMaterial({ map: keep(brushTex()), roughness: 0.95, metalness: 0 }));
    const packMat = keep(new THREE.MeshStandardMaterial({ color: 0x1d2a44, roughness: 0.5, metalness: 0.1 }));
    const ledMat = keep(new THREE.MeshBasicMaterial({ color: 0x7dff9a, toneMapped: false }));

    // ── geometry helpers ──
    const box = (w, h, d, x, y, z) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      return g;
    };
    const merged = (list) => {
      const g = keep(mergeGeometries(list));
      list.forEach((x) => x.dispose());
      return g;
    };
    const mesh = (geo, mat, cast = true, receive = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast;
      m.receiveShadow = receive;
      return m;
    };

    // One table: glass, module frames, the rails the bot rides, the racking.
    const glassGeo = keep(new THREE.PlaneGeometry(W, PH));
    glassGeo.translate(0, PH / 2, 0);

    const frameBars = [];
    for (let i = 0; i < N; i++) {
      const cx = -W / 2 + PITCH * (i + 0.5);
      const t = 0.032;   // bar width
      const zc = -0.006; // sits a little proud of the glass
      const d = 0.04;
      frameBars.push(box(PW, t, d, cx, t / 2, zc), box(PW, t, d, cx, PH - t / 2, zc));
      frameBars.push(box(t, PH, d, cx - PW / 2 + t / 2, PH / 2, zc), box(t, PH, d, cx + PW / 2 - t / 2, PH / 2, zc));
    }
    // parking rails past both ends, in line with the frame edges
    const railLen = 0.74;
    for (const s of [-1, 1]) {
      const cx = s * (W / 2 + railLen / 2);
      const xEnd = s * (W / 2 + railLen - 0.02);
      for (const y of [0.016, PH - 0.016]) {
        frameBars.push(box(railLen, 0.032, 0.04, cx, y, -0.006));
        frameBars.push(box(0.04, 0.05, 0.075, xEnd, y, 0.02));   // end stop
      }
    }
    const frameGeo = merged(frameBars);

    const rackBars = [];
    const postXs = [-2.7, -0.9, 0.9, 2.7];
    rackBars.push(box(W + 1.2, 0.05, 0.05, 0, 0.45, -0.06), box(W + 1.2, 0.05, 0.05, 0, 1.55, -0.06));
    postXs.forEach((x) => rackBars.push(box(0.05, 1.8, 0.07, x, 1.0, -0.12)));
    const rackGeo = merged(rackBars);

    const sinT = Math.sin(TILT);
    const cosT = Math.cos(TILT);
    const postList = [];
    postXs.forEach((x) => {
      for (const y of [0.45, 1.55]) {
        const top = LOW + y * sinT - 0.15 * cosT;
        const z = -y * cosT - 0.15 * sinT;
        postList.push(box(0.07, top, 0.07, x, top / 2, z));
      }
    });
    const postGeo = merged(postList);

    const buildTable = (glassMat) => {
      const root = new THREE.Group();
      const slope = new THREE.Group();
      slope.position.set(0, LOW, 0);
      slope.rotation.x = TILT - Math.PI / 2;
      root.add(slope);
      slope.add(mesh(glassGeo, glassMat, false, true));
      slope.add(mesh(frameGeo, alu));
      slope.add(mesh(rackGeo, steel));
      root.add(mesh(postGeo, steel));
      return { root, slope };
    };

    const main = buildTable(glassMain);
    main.root.position.set(0, 0, 1.0);
    scene.add(main.root);
    [[-1.4, -6.2], [0.9, -13.4]].forEach(([x, z]) => {
      const t = buildTable(glassFar);
      t.root.position.set(x, 0, z);
      scene.add(t.root);
    });

    const ground = mesh(keep(new THREE.PlaneGeometry(420, 420)), keep(new THREE.MeshStandardMaterial({
      map: keep(groundTex()), color: 0xe9e6e1, roughness: 1, metalness: 0,
    })), false, true);
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    // Far hills: two ridgelines standing on the horizon, paler with distance.
    const ridge = (radius, lo, hi, color, seed) => {
      const r = rng(seed);
      const seg = 220;
      const pos = [];
      const col = [];
      const idx = [];
      const crest = new THREE.Color(color);
      const haze = new THREE.Color(0x8d7488).lerp(crest, 0.25);
      let hgt = (lo + hi) / 2;
      const heights = [];
      for (let i = 0; i <= seg; i++) {
        hgt += (r() - 0.5) * (hi - lo) * 0.22;
        hgt = Math.max(lo, Math.min(hi, hgt));
        heights.push(hgt);
      }
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const blend = Math.min(1, Math.min(i, seg - i) / 12);   // close the ring smoothly
        const y = heights[i] * blend + heights[0] * (1 - blend);
        const x = Math.cos(a) * radius;
        const z = Math.sin(a) * radius;
        pos.push(x, -1, z, x, y, z);
        col.push(haze.r, haze.g, haze.b, crest.r * (0.9 + 0.1 * y / hi), crest.g * (0.9 + 0.1 * y / hi), crest.b);
        if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, keep(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));
      scene.add(m);
    };
    ridge(200, 9, 24, 0x6a5878, 41);
    ridge(150, 3, 11, 0x4b3f58, 42);

    // ── the bot ──
    // A bridge across the slope: brush roll under a black cowl, an aluminium
    // beam behind it, and a carriage on each panel edge.
    const bot = new THREE.Group();
    main.slope.add(bot);
    const BRUSH_R = 0.07;
    const BRUSH_Z = 0.064;

    const brush = mesh(keep(new THREE.CylinderGeometry(BRUSH_R, BRUSH_R, PH + 0.05, 22, 1, false)), brushMat);
    brush.position.set(0, PH / 2, BRUSH_Z);
    bot.add(brush);

    const cowl = mesh(keep(new THREE.CylinderGeometry(0.098, 0.098, PH + 0.12, 28, 1, true, -Math.PI * 0.62, Math.PI * 1.24)), blackShell);
    cowl.position.set(0, PH / 2, BRUSH_Z + 0.006);
    bot.add(cowl);

    const bridge = [
      box(0.046, PH + 0.36, 0.046, -0.165, PH / 2, 0.15),            // extrusion beam
    ];
    for (let y = 0.25; y < PH; y += 0.5) bridge.push(box(0.13, 0.03, 0.02, -0.1, y, 0.165)); // brackets to the cowl
    bot.add(mesh(merged(bridge), alu));

    const wheels = [];
    const wheelGeo = keep(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 20));
    const hubGeo = keep(new THREE.CylinderGeometry(0.018, 0.018, 0.034, 12));
    const rollerGeo = keep(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 14));
    rollerGeo.rotateX(Math.PI / 2);
    const carriage = (yEdge, out) => {
      // yEdge: the frame bar this carriage rides (0.016 or PH − 0.016); out: −1 low, +1 high
      const yBody = yEdge + out * 0.1;
      const g = new THREE.Group();
      g.add(mesh(keep(box(0.4, 0.17, 0.12, 0, yBody, 0.125)), blackBox));
      g.add(mesh(keep(box(0.44, 0.05, 0.05, 0, yEdge + out * 0.005, 0.085)), printed));   // axle block
      for (const x of [-0.14, 0.14]) {
        const w = mesh(wheelGeo, tyre);
        w.position.set(x, yEdge, 0.014 + 0.042);
        const hub = mesh(hubGeo, alu, false, false);
        w.add(hub);
        g.add(w);
        wheels.push(w);
        const roller = mesh(rollerGeo, printed);   // hugs the outside of the frame
        roller.position.set(x, yEdge + out * 0.038, -0.004);
        g.add(roller);
      }
      bot.add(g);
      return yBody;
    };
    const yLow = carriage(0.016, -1);
    const yHigh = carriage(PH - 0.016, +1);

    // Drive end (high side): motor, controller box, status light, antenna.
    const motorGeo = keep(new THREE.CylinderGeometry(0.036, 0.036, 0.15, 18));
    motorGeo.rotateZ(Math.PI / 2);
    const motor = mesh(motorGeo, steel);
    motor.position.set(0.02, yHigh + 0.02, 0.215);
    bot.add(motor);
    const brain = mesh(keep(box(0.2, 0.11, 0.05, -0.08, yHigh - 0.01, 0.21)), printed);
    bot.add(brain);
    const led = new THREE.Mesh(keep(new THREE.SphereGeometry(0.011, 10, 8)), ledMat);
    led.position.set(-0.15, yHigh - 0.03, 0.24);
    bot.add(led);
    const antennaGeo = keep(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6));
    antennaGeo.rotateX(Math.PI / 2);
    const antenna = mesh(antennaGeo, blackBox);
    antenna.position.set(-0.01, yHigh + 0.03, 0.315);
    bot.add(antenna);
    // Battery end (low side).
    bot.add(mesh(keep(box(0.24, 0.1, 0.06, 0, yLow, 0.215)), packMat));

    const mark = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(0.1, 0.1)),
      keep(new THREE.MeshBasicMaterial({ map: keep(lambdaTex()), transparent: true, depthWrite: false })),
    );
    mark.position.set(0, PH * 0.78, BRUSH_Z + 0.006 + 0.0995);
    bot.add(mark);

    // ── dust in the air ──
    // Kicked up along the brush while it sweeps; simulated in the slope frame.
    const P = PHONE ? 90 : 160;
    const pPos = new Float32Array(P * 3);
    const pFade = new Float32Array(P);
    const pSize = new Float32Array(P);
    const pVel = new Float32Array(P * 3);
    const pLife = new Float32Array(P);
    const pSpan = new Float32Array(P);
    const dustGeo = keep(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    dustGeo.setAttribute('aFade', new THREE.BufferAttribute(pFade, 1));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
    dustGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 30);
    const dustMat = keep(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uMap: { value: keep(softDot()) }, uScale: { value: 400 } },
      vertexShader: `
        attribute float aFade;
        attribute float aSize;
        uniform float uScale;
        varying float vFade;
        void main() {
          vFade = aFade;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap;
        varying float vFade;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a * vFade;
          gl_FragColor = vec4(vec3(0.96, 0.8, 0.6), a * 0.5);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    const dustCloud = new THREE.Points(dustGeo, dustMat);
    dustCloud.frustumCulled = false;
    main.slope.add(dustCloud);
    const prand = rng(99);
    let pNext = 0;
    const emit = (x, speed) => {
      const i = pNext;
      pNext = (pNext + 1) % P;
      pPos[i * 3] = x + 0.06 + prand() * 0.05;
      pPos[i * 3 + 1] = prand() * PH;
      pPos[i * 3 + 2] = 0.02 + prand() * 0.05;
      pVel[i * 3] = speed * (0.5 + prand() * 0.9) + 0.25;
      pVel[i * 3 + 1] = -0.15 - prand() * 0.35;
      pVel[i * 3 + 2] = 0.35 + prand() * 0.75;
      pSpan[i] = 1.1 + prand() * 1.5;
      pLife[i] = pSpan[i];
      pSize[i] = 0.12 + prand() * 0.16;
    };

    // ── camera ──
    const camHome = new THREE.Vector3(-3.5, 1.62, 6.3);
    const camLook = new THREE.Vector3(0.25, 0.98, 0);
    const lookNow = new THREE.Vector3().copy(camLook);
    let followX = 0;
    let follow = 0.22;
    let pull = 1;
    let parX = 0;
    let parY = 0;
    let wantX = 0;
    let wantY = 0;
    const placeCamera = (t) => {
      const drift = REDUCE ? 0 : Math.sin(t * 0.12) * 0.25;
      camera.position.set(
        camLook.x + (camHome.x - camLook.x) * pull + parX * 1.1 + drift,
        camHome.y + (pull - 1) * 0.5 - parY * 0.35,
        camLook.z + (camHome.z - camLook.z) * pull,
      );
      lookNow.set(camLook.x + followX, camLook.y, camLook.z);
      camera.lookAt(lookNow);
    };
    const fit = () => {
      const r = host.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      renderer.setSize(r.width, r.height, false);
      camera.aspect = r.width / r.height;
      // A narrow stage steps back a little, and instead of fitting the whole
      // row it tracks the bot along it.
      pull = Math.min(1.4, Math.max(1, 2.5 / camera.aspect));
      follow = camera.aspect < 1.9 ? 0.72 : 0.22;
      camera.updateProjectionMatrix();
      dustMat.uniforms.uScale.value = r.height * renderer.getPixelRatio() * 0.9;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);

    // ── the cycle ──
    let tc = REDUCE ? phaseStart('sweep') + 5.4 : 0;   // reduced motion: one still, mid-sweep
    let rush = false;      // "run the bot" pressed: hurry through the waiting
    let held = null;       // test hook: freeze at a cycle time
    let alive = true;
    let onScreen = false;
    let raf = 0;
    let last = 0;
    let hudAt = 0;
    let lastBotX = X_DOCK;
    let lastShadowX = X_DOCK;
    let shadowWait = 0;
    let brushAngle = 0;
    let emitDebt = 0;
    let elapsed = 0;
    let frames = 0;
    const HUD_LABEL = {
      dusty: 'panels dusty · bot docked',
      sweep: 'brushing',
      turn: 'end of row',
      return: 'returning to dock',
      clean: 'panels clean',
      settle: 'dust settling',
    };
    const soiling = (s) => {
      // share of the glass still under dust
      const done = Math.min(1, Math.max(0, (s.front + W / 2) / W));
      return s.dust * (1 - done * 0.965);
    };

    const apply = (s, dt) => {
      const u = glassMain.userData.u;
      u.uFront.value = s.front;
      u.uDust.value = s.dust;
      bot.position.x = s.botX;
      const vx = dt > 0 ? (s.botX - lastBotX) / dt : 0;
      lastBotX = s.botX;
      // wheels roll with the travel; the brush spins on its own motor
      const roll = -s.botX / 0.042;
      wheels.forEach((w) => { w.rotation.y = roll; });
      brushAngle += dt * s.spin * 16;
      brush.rotation.y = brushAngle;
      brush.position.z = BRUSH_Z + s.lift * 0.018;
      led.visible = s.phase === 'sweep' || s.phase === 'return' ? Math.sin(elapsed * 14) > -0.2 : Math.sin(elapsed * 3) > 0.6;

      // dust thrown ahead of the brush
      if (s.phase === 'sweep' && dt > 0) {
        emitDebt += dt * (PHONE ? 36 : 64);
        while (emitDebt >= 1) { emit(s.botX, Math.max(0.4, vx)); emitDebt -= 1; }
      }
      let dustDirty = false;
      for (let i = 0; i < P; i++) {
        if (pLife[i] <= 0) {
          if (pFade[i] !== 0) { pFade[i] = 0; dustDirty = true; }
          continue;
        }
        dustDirty = true;
        pLife[i] -= dt;
        const k = Math.max(0, pLife[i] / pSpan[i]);
        pVel[i * 3] += (0.55 - pVel[i * 3]) * dt * 0.9;          // the breeze carries it along the row
        pVel[i * 3 + 1] += -0.35 * dt;                          // and down the slope
        pVel[i * 3 + 2] += (-0.5 - pVel[i * 3 + 2] * 1.2) * dt;  // it hangs, then sinks
        pPos[i * 3] += pVel[i * 3] * dt;
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
        pPos[i * 3 + 2] = Math.max(0.01, pPos[i * 3 + 2] + pVel[i * 3 + 2] * dt);
        pFade[i] = Math.min(1, (1 - k) * 6) * k;
        pSize[i] += dt * 0.11;
      }
      // Upload only while a grain is alive. Idle phases were rewriting the whole cloud.
      if (dustDirty) {
        dustGeo.attributes.position.needsUpdate = true;
        dustGeo.attributes.aFade.needsUpdate = true;
        dustGeo.attributes.aSize.needsUpdate = true;
      }
    };

    const hud = (s) => {
      const pct = Math.round(soiling(s) * 100);
      if (stateRef.current) stateRef.current.textContent = HUD_LABEL[s.phase];
      if (pctRef.current) pctRef.current.textContent = `soiling ${pct}%`;
      if (barRef.current) barRef.current.style.transform = `scaleX(${Math.max(0.01, pct / 100)})`;
    };

    const step = (now) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      elapsed += dt;
      if (held != null) tc = held;
      else if (!REDUCE) {
        const waiting = cycleAt(tc).phase;
        const hurry = rush && (waiting === 'clean' || waiting === 'settle' || waiting === 'dusty');
        if (rush && waiting === 'sweep') rush = false;
        tc += dt * (hurry ? 4 : 1);
      }
      const s = cycleAt(tc);
      apply(s, held != null ? 0 : dt);
      // The shadow map is a second full draw. The bot crawls, so a few times
      // a second is enough and the soft edge hides the steps.
      shadowWait += dt;
      if (shadowWait >= 0.12 && Math.abs(s.botX - lastShadowX) > 0.02) {
        sun.shadow.needsUpdate = true;
        lastShadowX = s.botX;
        shadowWait = 0;
      }
      // pan a little with the bot, so it stays the subject of the frame
      followX += (s.botX * follow - followX) * (held != null ? 1 : 1 - Math.exp(-dt * 1.6));
      parX += (wantX - parX) * (1 - Math.exp(-dt * 3));
      parY += (wantY - parY) * (1 - Math.exp(-dt * 3));
      placeCamera(elapsed);
      if (now - hudAt > 160) { hud(s); hudAt = now; }
      renderer.render(scene, camera);
      frames += 1;
    };

    const frame = (now) => {
      raf = 0;
      if (!alive || !onScreen || document.visibilityState === 'hidden') return;
      step(now);
      // reduced motion: draw when something changes, not every frame
      if (!REDUCE || held != null) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!raf && alive && onScreen && document.visibilityState !== 'hidden') {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    };
    const io = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      if (onScreen) kick();
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }, { rootMargin: '32px 0px', threshold: 0 });
    io.observe(host);
    const onVis = () => {
      if (document.visibilityState === 'hidden') { if (raf) cancelAnimationFrame(raf); raf = 0; } else kick();
    };
    document.addEventListener('visibilitychange', onVis);
    const onResizeKick = () => kick();
    window.addEventListener('resize', onResizeKick);

    // Look around a little with the pointer.
    const onMove = (e) => {
      const r = host.getBoundingClientRect();
      wantX = ((e.clientX - r.left) / r.width - 0.5) * 2;
      wantY = ((e.clientY - r.top) / r.height - 0.5) * 2;
      if (REDUCE) kick();
    };
    const onLeave = () => { wantX = 0; wantY = 0; };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);

    // "run the bot": start a pass now if it is idle, or hurry the dust back first.
    host.__run = () => {
      const p = cycleAt(tc).phase;
      if (REDUCE) { tc = (tc + 2.2) % CYCLE; kick(); return; }
      if (p === 'dusty') tc = phaseStart('sweep');
      else if (p === 'clean' || p === 'settle') rush = true;
    };
    // Test hooks: freeze the cycle at a time (null resumes) and read its state.
    host.__seek = (t) => { held = t; kick(); };
    host.__solar = () => ({ ...cycleAt(tc), tc, cycle: CYCLE, soiling: soiling(cycleAt(tc)), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, frames });

    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResizeKick);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      delete host.__run;
      delete host.__seek;
      delete host.__solar;
      disposables.forEach((d) => d.dispose());
      sun.shadow.map?.dispose();
      renderer.dispose();
      if (el.parentNode === host) host.removeChild(el);
    };
  }, []);

  return (
    <div className="solar-exhibit-inner">
      <div
        className="solar-stage"
        ref={hostRef}
        role="img"
        aria-label="Simulation: a rail-mounted robot brushes the dust off a row of solar panels at sunrise, leaving clean glass behind it."
      />
      <div className="solar-hud" aria-hidden="true">
        <span className="lab solar-state" ref={stateRef}>panels dusty · bot docked</span>
        <span className="solar-meter"><span ref={barRef} /></span>
        <span className="lab solar-pct" ref={pctRef}>soiling 100%</span>
      </div>
      <button type="button" className="try-pill solar-run" onClick={() => hostRef.current?.__run?.()}>
        <span className="try-pill-dot" aria-hidden="true" /> run the bot
      </button>
    </div>
  );
}
