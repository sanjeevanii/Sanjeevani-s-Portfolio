import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import IntroGate from './IntroGate.jsx';
import { createIntroClock, useIntroControls } from './introControls.js';
import { violinPointCloud, introTint, rampColor, hexToRgb, rgba, clamp01, VIOLIN_BOUNDS } from './introShared.js';

// ─── Quantum Intro — the cinematic WebGL opening (desktop / capable GPUs) ────
// Timeline (virtual seconds — fast-forward compresses it, the gate holds it):
// 0.0 – 1.0s  Nebula horizon ignites · equation rain materializes
// 1.0 – 2.6s  Particles converge from a spherical shell into Chladni (5,4)
// 2.4 – 4.4s  Cymatic shimmer · vortex swirl
// 3.2 – 5.4s  Vortex collapses into the violin (body, f-holes, neck, scroll)
// 5.2 – 6.8s  Chromatic wave sweep · three resonance rings
// 5.6 – 7.4s  Resonant overdrive — shake, arcs, sparks
// 7.8 – 9.4s  Name calligraphy · underline · subtitle
// 9.6s        Gate: "enter with sound" / "enter quietly" — holds here
// exit        The particle violin flies onto the real 3-D violin underneath,
//             then the overlay dissolves and the orchestra fades in.
// ──────────────────────────────────────────────────────────────────────────────
const NAME_AT = 7.8;
const NAME_DUR = 1.1;
const UNDERLINE_AT = 8.6;
const PREWARM_AT = 9.0;     // fallback only — normally built right after frame one
const GATE_AT = 9.6;
const SHORT_START = 4.0;    // returning visitors join as the violin forms…
const SHORT_EXIT_AT = 9.0;  // …and leave as soon as the name is written
const EXIT_FADE_AT = 1.45;  // exit seconds before the overlay dissolves
const FADE_MS = 900;
const FADE_MS_QUICK = 550;
const VIOLIN_SCALE = 1.6;   // the intro draws the violin 1.6× the hero's units

const SYMBOLS = [
  '∇²', 'ℏ', '|ψ⟩', 'α|0⟩', 'β|1⟩', 'Ĥ', 'Δx', 'σ', 'ω', 'λ', 'Σ', '∫',
  'e^iθ', '½mv²', '⟨φ|ψ⟩', 'f₀', '440Hz', '∮', '∂²', 'φ', 'π', '↑↓',
  '∇·E', '∇×B', 'e⁻', 'γ', 'ρ', 'ξ', 'τ',
];

const FULL_NAME = 'Sanjeevani Shrivastava';
const SUBTITLE  = 'Data Science · ML · Computer Vision · Violin';

// Where the hero violin sits if its scene is not available (no WebGL, still hero).
const DEFAULT_POSE = {
  cam: [0, 14, 172],
  fov: 42,
  quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0.45, 0)).toArray(),
  pos: [0, 0, 0],
};

// Smooth deterministic pseudo-Perlin for camera handshake
function noise1(seed) {
  return (t) => {
    const x = t * 1.7 + seed;
    return Math.sin(x) * 0.6 + Math.sin(x * 2.3 + 1.1) * 0.3 + Math.sin(x * 5.1 + 2.7) * 0.15;
  };
}

function validPose(p) {
  return p && Array.isArray(p.cam) && p.cam.length === 3 && Array.isArray(p.quat) && p.quat.length === 4
    && Number.isFinite(p.fov) && p.cam.every(Number.isFinite) && p.quat.every(Number.isFinite);
}

export default function QuantumIntro({ onComplete, onEnter, onPrewarm, getHeroPose, short = false }) {
  const containerRef = useRef(null);
  const canvasRef    = useRef(null);
  const gateVisibleRef = useRef(false);
  const prewarmedRef = useRef(false);
  const cbRef = useRef({});
  const tint = useMemo(() => introTint(), []);
  const [clock] = useState(() => createIntroClock({
    nameAt: NAME_AT, gateAt: GATE_AT, startAt: short ? SHORT_START : 0, short,
  }));
  const [letterCount, setLetterCount] = useState(0);
  const [underlineT,  setUnderlineT]  = useState(0);
  const [showName,    setShowName]    = useState(false);
  const [gateVisible, setGateVisible] = useState(false);
  const [exiting,     setExiting]     = useState(false);
  const [fading,      setFading]      = useState(false);
  const [quickFade,   setQuickFade]   = useState(false);

  const nameLetters = useMemo(() => FULL_NAME.split(''), []);

  // Latest callbacks, without making the scene effect depend on them —
  // a rebuild of the scene on every parent render would loop forever.
  useEffect(() => { cbRef.current = { onComplete, onEnter, onPrewarm, getHeroPose }; });

  const prewarm = useCallback(() => {
    if (prewarmedRef.current) return;
    prewarmedRef.current = true;
    try { cbRef.current.onPrewarm?.(); } catch (e) { console.error('intro prewarm failed:', e); }
  }, []);

  // sound: enter with the violin; quick: skip / short version (faster hand-off)
  const choose = useCallback((sound, quick) => {
    if (!clock.beginExit({ sound, quick })) return;
    prewarm(); // the hero violin must exist before we can fly onto it
    gateVisibleRef.current = false;
    setExiting(true);
    setQuickFade(quick);
    // Called inside the click / keydown handler, so audio may start here.
    try { cbRef.current.onEnter?.(sound); } catch (e) { console.error('intro enter failed:', e); }
  }, [clock, prewarm]);

  useIntroControls({ clock, gateVisibleRef, stageRef: containerRef, choose });

  // ─── 2D equation rain on its own canvas ─────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const colW = 32, rowH = 28;
    let w = 0, h = 0;
    const drops = [], speed = [];

    const size = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cols = Math.floor(w / colW);
      while (drops.length < cols) { drops.push(Math.random() * -80); speed.push(0.45 + Math.random() * 0.5); }
      drops.length = cols; speed.length = cols;
    };
    size();
    window.addEventListener('resize', size);

    const top = hexToRgb(tint.violet), mid = hexToRgb(tint.accent), bot = hexToRgb(tint.primary);
    const bg = hexToRgb(tint.bg).map((v) => Math.round(v * 255));
    const head = hexToRgb(tint.soft).map((v) => Math.round(v * 255));
    function chroma(norm) {
      const [a, b, t] = norm < 0.42 ? [top, mid, norm / 0.42] : [mid, bot, (norm - 0.42) / 0.58];
      return a.map((v, i) => Math.round((v + (b[i] - v) * t) * 255));
    }

    let frame = 0;
    let raf;
    function loop() {
      raf = requestAnimationFrame(loop);
      const s = clock.s;
      const vt = s.vt;
      // The rain sits above the WebGL layer (screen blend), so it fades back
      // to a whisper once the violin forms instead of veiling it. On exit it
      // fades out (inline opacity would otherwise beat the CSS exit rule).
      canvas.style.opacity = s.exit ? '0' : (0.12 + 0.5 * (1 - clamp01((vt - 3.0) / 2.5))).toFixed(3);
      if (s.exit && s.exit.t > 0.6) return; // faded out; stop paying for it
      // dense early, then sparser as the 3D scene takes over
      const trail = vt < 2.2 ? 0.16 : Math.min(0.55, 0.16 + (vt - 2.2) * 0.13);
      ctx.fillStyle = `rgba(${bg[0]},${bg[1]},${bg[2]},${trail})`;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < drops.length; i++) {
        const sym = SYMBOLS[Math.floor((frame * 0.25 + i * 7) % SYMBOLS.length)];
        const y = drops[i] * rowH;
        const [r, g, b] = chroma(Math.max(0, Math.min(1, drops[i] / (h / rowH))));
        ctx.fillStyle = `rgba(${r},${g},${b},0.55)`;
        ctx.font = `${13 + (i % 3)}px "Space Mono", monospace`;
        ctx.fillText(sym, i * colW, y);
        ctx.fillStyle = `rgba(${head[0]},${head[1]},${head[2]},0.85)`;
        ctx.font = `bold ${14 + (i % 3)}px "Space Mono", monospace`;
        ctx.fillText(sym, i * colW, y - 30);
        if (y > h && Math.random() > 0.965) drops[i] = 0;
        drops[i] += speed[i];
      }
      frame++;
    }
    loop();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, [clock, tint]);

  // ─── Three.js scene ─────────────────────────────────────────────────────────
  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch (e) {
      // WebGL went away between detection and now: hand straight to the site.
      console.error('intro WebGL unavailable:', e);
      const id = setTimeout(() => cbRef.current.onComplete?.(), 0);
      return () => clearTimeout(id);
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    // No tone mapping — additive blending already aggregates brightness, ACES on top crushes everything to white.
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'qi-gl';
    host.appendChild(renderer.domElement);

    const scene  = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 2000);
    camera.position.set(0, 0, 90);

    // ── Composer with a *restrained* bloom — only the brightest highlights glow ─
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.55, // strength (was 1.15 — was washing everything to white)
      0.45, // radius
      0.78  // threshold — only bright cores bloom, not the whole frame
    );
    composer.addPass(bloom);

    // ── Background nebula (full-screen shader plane), tinted by the saved theme ─
    const nebulaMat = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        intensity: { value: 1 },
        aspect: { value: window.innerWidth / window.innerHeight },
        deepCol:  { value: new THREE.Vector3(...tint.nebula.deep) },
        inkCol:   { value: new THREE.Vector3(...tint.nebula.ink) },
        emberCol: { value: new THREE.Vector3(...tint.nebula.ember) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float time;
        uniform float intensity;
        uniform float aspect;
        uniform vec3 deepCol;
        uniform vec3 inkCol;
        uniform vec3 emberCol;
        varying vec2 vUv;

        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          float a = hash(i), b = hash(i + vec2(1,0));
          float c = hash(i + vec2(0,1)), d = hash(i + vec2(1,1));
          vec2 u = f*f*(3.0 - 2.0*f);
          return mix(a,b,u.x) + (c-a)*u.y*(1.0-u.x) + (d-b)*u.x*u.y;
        }
        float fbm(vec2 p){
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 5; i++) { v += a * vnoise(p); p *= 2.07; a *= 0.55; }
          return v;
        }

        void main() {
          vec2 uv = vUv - 0.5;
          uv.x *= aspect;

          float r = length(uv);
          vec2 q = uv * 2.0;
          q += vec2(time * 0.04, -time * 0.02);
          float n = fbm(q + fbm(q * 1.5 + time * 0.05));

          vec3 col = mix(deepCol, inkCol, smoothstep(0.2, 0.75, n));
          col      = mix(col, emberCol, smoothstep(0.65, 0.98, n) * 0.35);

          // strong radial vignette so the frame edges stay deep and the focus is the center
          col *= smoothstep(1.05, 0.10, r);
          col += deepCol * 0.6;

          float pulse = exp(-r * 5.5) * (0.08 + 0.03 * sin(time * 0.8));
          col += pulse * (inkCol * 2.5 + emberCol);

          // starfield twinkles (kept — these *should* bloom)
          // (each star is a soft round point inside its grid cell, not the whole cell)
          vec2 sp = vUv * vec2(220.0, 130.0);
          vec2 cell = floor(sp);
          float st = step(0.9975, hash(cell));
          vec2 fp = (fract(sp) - 0.5) * vec2(aspect * 130.0 / 220.0, 1.0);
          float dotMask = smoothstep(0.32, 0.0, length(fp));
          col += st * dotMask * (0.55 + 0.35 * sin(time * 3.0 + hash(cell) * 6.28)) * vec3(0.85, 0.92, 1.0);

          gl_FragColor = vec4(col * intensity, 1.0);
        }
      `,
      depthWrite: false, depthTest: false,
    });
    const nebulaGeo = new THREE.PlaneGeometry(2, 2);
    const nebula    = new THREE.Mesh(nebulaGeo, nebulaMat);
    nebula.frustumCulled = false;
    nebula.renderOrder = -10;
    scene.add(nebula);

    // ── Violin target points — the full instrument, in the hero violin's units ──
    const violinPts = violinPointCloud();
    // Halved from 72k → fewer, brighter, more legible particles. Additive blending compounds otherwise.
    const N = Math.min(violinPts.length * 2, 22000);
    const spanY = VIOLIN_BOUNDS.maxY - VIOLIN_BOUNDS.minY;

    // ── Chladni (5,4) target positions ────────────────────────────────────────
    function chladni(x, y) {
      return Math.sin(5 * Math.PI * x) * Math.sin(4 * Math.PI * y)
           - Math.sin(4 * Math.PI * x) * Math.sin(5 * Math.PI * y);
    }

    // ── Attribute buffers ─────────────────────────────────────────────────────
    const positions     = new Float32Array(N * 3);
    const chladniPos    = new Float32Array(N * 3);
    const targetPos     = new Float32Array(N * 3);
    const phases        = new Float32Array(N);
    const particleColor = new Float32Array(N * 3);
    const particleSize  = new Float32Array(N);

    for (let i = 0; i < N; i++) {
      // scatter cloud — spherical shell rather than cube → looks like a quantum field
      const u = Math.random(), v = Math.random();
      const theta = u * Math.PI * 2;
      const phi   = Math.acos(2 * v - 1);
      const radius = 120 + Math.random() * 90;
      positions[i*3]     = radius * Math.sin(phi) * Math.cos(theta);
      positions[i*3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.85;
      positions[i*3 + 2] = radius * Math.cos(phi);

      let cx, cy, tries = 0;
      do {
        cx = (Math.random() - 0.5) * 2;
        cy = (Math.random() - 0.5) * 2;
        tries++;
      } while (Math.abs(chladni(cx, cy)) > 0.05 && tries < 50);
      chladniPos[i*3] = cx * 44; chladniPos[i*3 + 1] = cy * 56; chladniPos[i*3 + 2] = (Math.random() - 0.5) * 22;

      const vp = violinPts[i % violinPts.length];
      targetPos[i*3]     = vp[0] * VIOLIN_SCALE;
      targetPos[i*3 + 1] = vp[1] * VIOLIN_SCALE;
      targetPos[i*3 + 2] = vp[2] * VIOLIN_SCALE;

      phases[i] = Math.random() * Math.PI * 2;
      particleSize[i] = 0.7 + Math.random() * 0.8;

      // themed colour ramp from the bottom of the body up to the scroll
      const [r, g, b] = rampColor(tint, (vp[1] - VIOLIN_BOUNDS.minY) / spanY);
      particleColor[i*3] = r; particleColor[i*3 + 1] = g; particleColor[i*3 + 2] = b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',   new THREE.BufferAttribute(positions,     3));
    geo.setAttribute('chladniPos', new THREE.BufferAttribute(chladniPos,    3));
    geo.setAttribute('targetPos',  new THREE.BufferAttribute(targetPos,     3));
    geo.setAttribute('phase',      new THREE.BufferAttribute(phases,        1));
    geo.setAttribute('pColor',     new THREE.BufferAttribute(particleColor, 3));
    geo.setAttribute('pSize',      new THREE.BufferAttribute(particleSize,  1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        time:        { value: 0 },
        phaseA:      { value: 0 },
        phaseB:      { value: 0 },
        chromaWave:  { value: 0 },
        swirl:       { value: 0 },
        crazyAmp:    { value: 0 },
        electricArc: { value: 0 },
        settle:      { value: 0 },
        globalAlpha: { value: 1 },
      },
      vertexShader: `
        uniform float time;
        uniform float phaseA;
        uniform float phaseB;
        uniform float chromaWave;
        uniform float swirl;
        uniform float crazyAmp;
        uniform float electricArc;
        uniform float settle;
        attribute vec3 chladniPos;
        attribute vec3 targetPos;
        attribute float phase;
        attribute vec3 pColor;
        attribute float pSize;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vHot;

        void main() {
          float tA = smoothstep(0.0, 1.0, phaseA);
          vec3 posA = mix(position, chladniPos, tA);

          // Chladni vibration on nodal lines
          float vibFreq = 9.0 + phase * 1.7;
          vec3 vib = vec3(
            sin(time * vibFreq + phase) * 0.55,
            cos(time * vibFreq * 1.1 + phase) * 0.55,
            sin(time * vibFreq * 0.7 + phase) * 0.28
          ) * (tA * (1.0 - phaseB));
          posA += vib;

          float tB = smoothstep(0.0, 1.0, phaseB);

          // logarithmic vortex spin
          float dist  = length(posA.xy);
          float angle = swirl * (0.04 + dist * 0.0028) + phase * 0.6;
          float ca = cos(angle), sa = sin(angle);
          vec3 vortexed = vec3(posA.x*ca - posA.y*sa, posA.x*sa + posA.y*ca, posA.z * 0.45);

          // acoustic resonance pulse expanding outward as it settles
          float pulse  = sin(time * 9.0 + length(targetPos.xy) * 0.25) * (1.0 - tB) * 2.4;
          vec3 outDir  = normalize(targetPos + vec3(0.001));
          vec3 settled = targetPos + outDir * pulse;

          vec3 finalPos = mix(vortexed, settled, tB);

          // chromatic wave ripple sweeping the silhouette (relaxes away on exit)
          float wavePhase = length(targetPos.xy) * 0.07 - chromaWave * 4.2;
          float wave      = smoothstep(0.0, 0.35, chromaWave) * sin(wavePhase) * 0.95 * tB * (1.0 - settle);
          finalPos += outDir * wave;

          // overdrive shake (3 freq + perpendicular flutter)
          float crazy = crazyAmp * tB;
          float f1 = sin(time * 18.0 + phase * 3.1) * 1.9;
          float f2 = cos(time * 31.0 + targetPos.y * 0.4 + phase) * 1.25;
          float f3 = sin(time * 47.0 + length(targetPos) * 0.3) * 0.75;
          finalPos += outDir * (f1 + f2 + f3) * crazy;
          vec3 perp = vec3(-outDir.y, outDir.x, 0.0);
          float flutter = sin(time * 23.0 + phase * 5.0 + targetPos.y * 0.5) * 1.5;
          finalPos += perp * flutter * crazy * 0.65;

          // electric arc displacement + sparks
          float arc = sin(time * 55.0 + phase * 7.3 + targetPos.y * 0.8)
                    * cos(time * 37.0 + phase * 3.1 + targetPos.x * 0.6)
                    * electricArc * tB * 3.6;
          finalPos += outDir * arc;
          float spark = step(0.945, fract(sin(phase * 127.1 + time * 0.7) * 43758.5)) * electricArc;
          finalPos += vec3(sin(phase*31.4), cos(phase*27.2), sin(phase*19.1)) * 5.5 * spark;

          vec4 mv = modelViewMatrix * vec4(finalPos, 1.0);

          // color: chromatic palette + flashes
          float flashT = smoothstep(0.05, 0.0, abs(wavePhase)) * chromaWave * (1.0 - settle);
          float heatT  = crazyAmp * smoothstep(0.0, 1.5, abs(f1 + f2));
          vColor = mix(pColor, vec3(1.0), max(flashT * 0.75, heatT * 0.9));
          float arcGlow = electricArc * step(0.92, fract(sin(phase * 53.1 + time) * 12345.6));
          vColor = mix(vColor, vec3(0.55, 1.0, 1.0), arcGlow);

          vHot = max(heatT, arcGlow);
          vAlpha = mix(0.55, 1.0, tB) + crazyAmp * 0.55;

          float sz = mix(6.0, 2.0, tB) * pSize * (240.0 / -mv.z);
          sz += crazy * 4.5;
          gl_PointSize = max(1.0, sz);
          gl_Position  = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vHot;
        uniform float globalAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.0, d);
          vec3 col = vColor * (0.4 + 0.7 * core);
          float alpha = core * vAlpha * globalAlpha * 0.55;
          alpha = clamp(alpha + vHot * 0.22, 0.0, 0.9);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const pts3 = new THREE.Points(geo, mat);
    scene.add(pts3);

    // ── Star highlight sprites (bokeh layer floating above main cloud) ────────
    const STAR_N = 180;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(STAR_N * 3);
    const starCol = new Float32Array(STAR_N * 3);
    const starPhs = new Float32Array(STAR_N);
    const starPalette = [tint.bright, tint.accent, tint.violet, tint.soft].map(hexToRgb);
    for (let i = 0; i < STAR_N; i++) {
      const u = Math.random(), v = Math.random();
      const theta = u * Math.PI * 2;
      const phi   = Math.acos(2 * v - 1);
      const radius = 35 + Math.random() * 70;
      starPos[i*3]     = radius * Math.sin(phi) * Math.cos(theta);
      starPos[i*3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      starPos[i*3 + 2] = radius * Math.cos(phi);
      const hue = Math.random();
      const c = starPalette[hue < 0.4 ? 0 : hue < 0.7 ? 1 : hue < 0.9 ? 2 : 3];
      starCol[i*3] = c[0]; starCol[i*3+1] = c[1]; starCol[i*3+2] = c[2];
      starPhs[i] = Math.random() * 100;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color',    new THREE.BufferAttribute(starCol, 3));
    starGeo.setAttribute('phase',    new THREE.BufferAttribute(starPhs, 1));

    // procedural star sprite (4-point starburst) so highlights read as stars not dots
    function makeStarSprite() {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const g = c.getContext('2d');
      const cx = 64, cy = 64;
      const halo = g.createRadialGradient(cx, cy, 0, cx, cy, 60);
      halo.addColorStop(0,   'rgba(255,255,255,1.0)');
      halo.addColorStop(0.15,'rgba(255,255,255,0.55)');
      halo.addColorStop(0.55,'rgba(255,255,255,0.08)');
      halo.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      g.fillStyle = halo;
      g.fillRect(0, 0, 128, 128);
      g.globalCompositeOperation = 'lighter';
      const flare = g.createLinearGradient(0, cy, 128, cy);
      flare.addColorStop(0,    'rgba(255,255,255,0)');
      flare.addColorStop(0.45, 'rgba(255,255,255,0.7)');
      flare.addColorStop(0.5,  'rgba(255,255,255,1)');
      flare.addColorStop(0.55, 'rgba(255,255,255,0.7)');
      flare.addColorStop(1,    'rgba(255,255,255,0)');
      g.fillStyle = flare;
      g.fillRect(0, cy - 1.5, 128, 3);
      g.save();
      g.translate(cx, cy); g.rotate(Math.PI / 2);
      g.translate(-cx, -cy);
      g.fillRect(0, cy - 1.5, 128, 3);
      g.restore();
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }
    const starTex = makeStarSprite();

    const starMat = new THREE.ShaderMaterial({
      uniforms: {
        time:     { value: 0 },
        mapTex:   { value: starTex },
        scale:    { value: 1.0 },
        alphaMul: { value: 0.0 },
      },
      vertexShader: `
        uniform float time;
        uniform float scale;
        attribute float phase;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = color;
          vTwinkle = 0.55 + 0.45 * sin(time * (1.4 + phase * 0.01) + phase);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (28.0 + 18.0 * sin(phase * 0.7)) * scale * (200.0 / -mv.z);
          gl_Position  = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D mapTex;
        uniform float alphaMul;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec4 s = texture2D(mapTex, gl_PointCoord);
          float a = s.a * vTwinkle * alphaMul;
          gl_FragColor = vec4(vColor * s.rgb, a);
        }
      `,
      transparent: true,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // ── Hair-thin expanding rings at violin lock-in ─
    const ringGroup = new THREE.Group();
    const pulseRings = [];
    const ringColors = [tint.bright, tint.primary, tint.accent];
    for (let i = 0; i < 3; i++) {
      const torus = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.06, 8, 120),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(ringColors[i]),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      torus.rotation.x = Math.PI * 0.04;
      torus.scale.setScalar(0.01);
      pulseRings.push({ mesh: torus, delay: i * 0.18 });
      ringGroup.add(torus);
    }
    ringGroup.position.set(0, -2, 8);
    scene.add(ringGroup);

    // ── Orbital halo: 3D ribbon of particles around the violin ────────────────
    const RING_N = 2000;
    const ringGeo = new THREE.BufferGeometry();
    const ringPos = new Float32Array(RING_N * 3);
    const ringPhase = new Float32Array(RING_N);
    const ringCol = new Float32Array(RING_N * 3);
    for (let i = 0; i < RING_N; i++) {
      ringPhase[i] = (i / RING_N) * Math.PI * 2;
      const [r, g, b] = rampColor(tint, i / RING_N);
      ringCol[i*3] = r; ringCol[i*3+1] = g; ringCol[i*3+2] = b;
    }
    ringGeo.setAttribute('position', new THREE.BufferAttribute(ringPos, 3));
    ringGeo.setAttribute('phase',    new THREE.BufferAttribute(ringPhase, 1));
    ringGeo.setAttribute('color',    new THREE.BufferAttribute(ringCol, 3));
    const ringMat = new THREE.PointsMaterial({
      size: 0.75, vertexColors: true,
      transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const ring = new THREE.Points(ringGeo, ringMat);
    scene.add(ring);
    let ringAngle = 0;

    // ── Camera handshake noise channels ───────────────────────────────────────
    const nX = noise1(0.11), nY = noise1(7.4), nZ = noise1(15.9);

    // ── Animation loop ────────────────────────────────────────────────────────
    let animFrame = 0;
    let last = performance.now();
    let nameStarted = false, lastLetters = -1, lastUnderline = -1, gateShown = false;
    let exitStart = null, fadeStarted = false, fadeTimer = 0, firstFramed = false;
    const tmpV = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();

    const easeInOut = (t) => t < 0.5 ? 2*t*t : 1 - Math.pow(-2*t+2, 2)/2;
    const easeOut   = (t) => 1 - Math.pow(1 - t, 3);
    const easeInOutCubic = (t) => (t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3)/2);

    const readPose = () => {
      let p;
      try { p = cbRef.current.getHeroPose?.(); } catch { p = null; }
      return validPose(p) ? p : DEFAULT_POSE;
    };

    function animate(now = performance.now()) {
      animFrame = requestAnimationFrame(animate);
      clock.tick((now - last) / 1000);
      last = now;
      const s  = clock.s;
      const t  = s.vt;   // choreography
      const ta = s.ta;   // ambient shimmer / sway
      const ex = s.exit;
      const calm = ex ? 0 : 1;
      const m = ex ? easeInOutCubic(clamp01((ex.t - 0.15) / 1.5)) : 0; // hand-off morph

      if (t >= PREWARM_AT) prewarm();
      if (!ex && s.atGate && !gateShown && !short) {
        gateShown = true;
        gateVisibleRef.current = true;
        setGateVisible(true);
      }
      if (short && !ex && t >= SHORT_EXIT_AT) choose(false, true);

      mat.uniforms.time.value       = ta;
      nebulaMat.uniforms.time.value = ta;
      starMat.uniforms.time.value   = ta;

      mat.uniforms.phaseA.value = easeInOut(clamp01((t - 1.0) / 1.6));
      mat.uniforms.swirl.value  = clamp01((t - 2.4) / 2.0) * 13.0;
      mat.uniforms.phaseB.value = easeInOut(clamp01((t - 3.2) / 2.2));
      mat.uniforms.chromaWave.value = clamp01((t - 5.4) / 1.2);
      mat.uniforms.settle.value = m;
      // Overdrive is skipped entirely once the visitor has chosen to go in.
      const crazyRaw = clamp01((t - 5.6) / 0.5) * (1 - clamp01((t - 6.6) / 0.8)) * calm;
      mat.uniforms.crazyAmp.value = easeInOut(crazyRaw) * 0.45;
      const arcRaw = clamp01((t - 5.4) / 0.6) * (1 - clamp01((t - 7.2) / 0.5)) * calm;
      mat.uniforms.electricArc.value = arcRaw * (0.25 + 0.25 * Math.sin(ta * 8.5));

      starMat.uniforms.alphaMul.value = clamp01((t - 4.6) / 1.4) * 0.55 * (1 - m);
      starMat.uniforms.scale.value = 0.85 + crazyRaw * 0.25;

      for (let i = 0; i < pulseRings.length; i++) {
        const { mesh, delay } = pulseRings[i];
        const local = t - 5.2 - delay;
        if (local < 0) { mesh.material.opacity = 0; continue; }
        const lifeT = clamp01(local / 1.8);
        const radius = 6 + easeOut(lifeT) * 70;
        mesh.scale.set(radius, radius, radius);
        mesh.material.opacity = (1 - lifeT) * 0.85 * (1 - m);
      }

      nebulaMat.uniforms.intensity.value =
        (0.55 + 0.18 * easeInOut(clamp01((t - 2.0) / 4.0))) * (1 - 0.35 * m);

      // Orbital halo (5.0s → 8.8s). Skipped once invisible — 2,000 points a frame.
      const ringAlpha = t > 5.0 ? clamp01((t - 5.0) / 0.6) * (1 - clamp01((t - 8.0) / 0.8)) * calm : 0;
      ringMat.opacity = ringAlpha * 0.9;
      if (ringAlpha > 0) {
        const orbitSpeed = 1.3 + 4.0 * clamp01((t - 5.4) / 0.5) * (1 - clamp01((t - 6.7) / 1.0));
        ringAngle += orbitSpeed * 0.016;
        const arr = ringGeo.attributes.position.array;
        for (let i = 0; i < RING_N; i++) {
          const ph = ringPhase[i] + ringAngle;
          const r1 = 24 + 9 * Math.sin(ph * 3 + t * 0.5);
          const orbit = Math.floor(i / (RING_N / 3));
          if (orbit === 0) {
            arr[i*3]   = Math.cos(ph) * r1;
            arr[i*3+1] = Math.sin(ph * 0.6) * 38;
            arr[i*3+2] = Math.sin(ph) * r1 * 0.3;
          } else if (orbit === 1) {
            const ca = Math.cos(0.9), sa = Math.sin(0.9);
            const x  = Math.cos(ph + ringAngle * 0.7) * r1;
            const y  = Math.sin(ph * 0.8 - t * 0.3) * 32;
            arr[i*3]   = x;
            arr[i*3+1] = y * ca - r1 * 0.4 * sa;
            arr[i*3+2] = y * sa + r1 * 0.4 * ca;
          } else {
            const spiral = i % (RING_N / 3);
            const st = spiral / (RING_N / 3);
            arr[i*3]   = Math.cos(ph * 2) * (r1 * 0.4 + st * 11);
            arr[i*3+1] = (st - 0.5) * 64;
            arr[i*3+2] = Math.sin(ph * 2) * (r1 * 0.4 + st * 11) * 0.5;
          }
        }
        ringGeo.attributes.position.needsUpdate = true;
        ring.rotation.y = t * 0.32;
      }

      if (!ex) {
        // Camera dolly + handshake noise + overdrive pulse
        const zoomT = clamp01((t - 2.4) / 4.2);
        const isMobile = window.innerWidth < 768;
        const startZ = isMobile ? 160 : 90;
        const zoomInAmt = isMobile ? 40 : 22;
        const baseZ = startZ - easeOut(zoomT) * zoomInAmt;
        const shakeAmp = crazyRaw * 4.5;
        camera.position.x = nX(ta) * shakeAmp * 0.6;
        camera.position.y = nY(ta) * shakeAmp * 0.5;
        camera.position.z = baseZ + nZ(ta) * shakeAmp * 0.4 + Math.sin(ta * 6.0) * crazyRaw * 3.5;
        camera.lookAt(0, 0, 0);

        // Violin sway (from 4.5s), escalating during overdrive, breathing at the gate
        if (t > 4.5) {
          const wild = crazyRaw * 1.25;
          const st = ta - 4.5;
          pts3.rotation.y = Math.sin(st * (0.5 + wild * 4))   * (0.18 + wild * 0.5);
          pts3.rotation.x = -0.08 + Math.sin(st * (0.3 + wild * 2)) * (0.04 + wild * 0.3);
          pts3.rotation.z = Math.sin((ta - 5.0) * wild * 3) * wild * 0.4;
          stars.rotation.copy(pts3.rotation);
        }
      } else {
        // ── Hand-off: fly the particle violin onto the real one ──────────────
        if (!exitStart) {
          exitStart = { cam: camera.position.clone(), fov: camera.fov, q: pts3.quaternion.clone() };
        }
        const pose = readPose();
        camera.position.lerpVectors(exitStart.cam, tmpV.fromArray(pose.cam), m);
        camera.fov = exitStart.fov + (pose.fov - exitStart.fov) * m;
        camera.updateProjectionMatrix();
        camera.lookAt(0, 0, 0);
        pts3.quaternion.slerpQuaternions(exitStart.q, tmpQ.fromArray(pose.quat), m);
        pts3.scale.setScalar(1 + (1 / VIOLIN_SCALE - 1) * m);
        pts3.position.fromArray(pose.pos).multiplyScalar(m);
        stars.quaternion.copy(pts3.quaternion);

        if (!fadeStarted && ex.t >= EXIT_FADE_AT) {
          fadeStarted = true;
          setFading(true);
          fadeTimer = setTimeout(() => {
            try { cbRef.current.onComplete?.(); } catch (e) { console.error(e); }
          }, ex.quick ? FADE_MS_QUICK : FADE_MS);
        }
      }

      // Name calligraphy reveal + underline draw
      if (t > NAME_AT && !nameStarted && !(ex && ex.quick)) { setShowName(true); nameStarted = true; }
      if (nameStarted && !ex) {
        const count = Math.floor(easeOut(clamp01((t - NAME_AT) / NAME_DUR)) * FULL_NAME.length);
        if (count !== lastLetters) { setLetterCount(count); lastLetters = count; }
        const uT = Math.round(clamp01((t - UNDERLINE_AT) / 0.8) * 100) / 100;
        if (uT !== lastUnderline) { setUnderlineT(uT); lastUnderline = uT; }
      }

      composer.render();
      // Build the hero scene right after the first frame is on screen. Its
      // ~0.35s of setup lands on a still, dark opening frame — not on the
      // name reveal — and the violin then sleeps until the hand-off.
      if (!firstFramed) { firstFramed = true; setTimeout(prewarm, 0); }
    }
    animate();

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      nebulaMat.uniforms.aspect.value = camera.aspect;
      renderer.setSize(window.innerWidth, window.innerHeight);
      composer.setSize(window.innerWidth, window.innerHeight);
      bloom.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(animFrame);
      clearTimeout(fadeTimer);
      geo.dispose(); mat.dispose();
      starGeo.dispose(); starMat.dispose(); starTex.dispose();
      ringGeo.dispose(); ringMat.dispose();
      pulseRings.forEach(({ mesh }) => { mesh.geometry.dispose(); mesh.material.dispose(); });
      nebulaGeo.dispose(); nebulaMat.dispose();
      composer.dispose?.();
      renderer.dispose();
      if (host.contains(renderer.domElement)) host.removeChild(renderer.domElement);
    };
    // The scene must mount exactly once; callbacks are read through cbRef.
  }, [clock, tint, prewarm, choose, short]);

  const showSkip = !gateVisible && !exiting;

  return (
    <div
      ref={containerRef}
      className={`qi-stage${exiting ? ' exiting' : ''}${fading ? ' fading' : ''}${fading && quickFade ? ' quick' : ''}`}
      style={{ backgroundColor: tint.bg }}
      role="dialog"
      aria-modal="true"
      aria-label="Intro — Sanjeevani Shrivastava"
    >
      {/* 2D equation rain — sits behind the WebGL scene at low opacity */}
      <canvas ref={canvasRef} className="qi-rain" aria-hidden="true" />

      <div className="qi-bottom">
        {showName && (
          <div className="qi-name-block">
            <div
              className="qi-name"
              aria-label={FULL_NAME}
              style={{
                '--qi-name-grad': `linear-gradient(180deg, ${tint.name[0]} 0%, ${tint.name[1]} 45%, ${tint.name[2]} 60%, ${tint.name[3]} 100%)`,
                filter: `drop-shadow(0 0 28px ${rgba(tint.primary, 0.55)}) drop-shadow(0 0 60px ${rgba(tint.accent, 0.25)})`,
              }}
            >
              {nameLetters.map((ch, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className={`qi-letter${i < letterCount ? ' on' : ''}`}
                  style={{ whiteSpace: ch === ' ' ? 'pre' : 'normal' }}
                >{ch}</span>
              ))}
            </div>

            {/* underline that draws itself */}
            <div className="qi-underline" style={{ background: rgba(tint.bright, 0.10) }}>
              <div style={{
                transform: `scaleX(${underlineT})`,
                background: `linear-gradient(90deg, ${rgba(tint.accent, 0)} 0%, ${tint.accent} 18%, ${tint.bright} 50%, ${tint.accent} 82%, ${rgba(tint.accent, 0)} 100%)`,
                boxShadow: `0 0 18px ${rgba(tint.bright, 0.6)}, 0 0 36px ${rgba(tint.accent, 0.35)}`,
              }} />
            </div>

            <div
              className="qi-subtitle"
              style={{
                color: tint.accent,
                opacity: Math.min(1, underlineT * 1.6) * 0.85,
                transform: `translateY(${(1 - Math.min(1, underlineT * 1.6)) * 6}px)`,
                textShadow: `0 0 14px ${rgba(tint.accent, 0.55)}`,
              }}
            >
              {SUBTITLE}
            </div>
          </div>
        )}
        {!short && <IntroGate visible={gateVisible && !exiting} tint={tint} onChoose={choose} />}
      </div>

      {/* Wavefunction + acoustic watermarks */}
      <div className="qi-watermark top" style={{ color: rgba(tint.accent, 0.42) }} aria-hidden="true">
        <div>⟨ψ|ψ⟩ = 1</div>
        <div>iℏ ∂ψ/∂t = Ĥψ</div>
        <div>Δx · Δp ≥ ℏ/2</div>
      </div>
      <div className="qi-watermark bottom" style={{ color: rgba(tint.bright, 0.42) }} aria-hidden="true">
        <div>∇²u = (1/c²) ∂²u/∂t²</div>
        <div>f₀ ≈ 440 Hz · open A</div>
        <div>cymatic mode (5, 4)</div>
      </div>

      {showSkip && (
        <button type="button" className="qi-skip" onClick={() => choose(false, true)} aria-label="Skip intro">
          skip <span aria-hidden="true">›</span>
          <span className="qi-skip-hint">esc</span>
        </button>
      )}

      {/* Vignette + film-grain finishing pass */}
      <div className="qi-vignette" aria-hidden="true" />
      <div className="qi-grain" aria-hidden="true" />
    </div>
  );
}
