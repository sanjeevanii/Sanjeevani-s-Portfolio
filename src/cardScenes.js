// cardScenes.js — the six 3-D card scenes: Chladni plate, Bloch sphere,
// tuning fork, neural net, vision field, quantum field.
//
// Loaded on demand (App imports this module when the first card nears the
// viewport), and drawn through ONE shared WebGL renderer: each card used to
// own a WebGLRenderer — six WebGL contexts on top of the hero's, the intro's
// and the background's. Browsers cap live contexts (mobile Safari hardest)
// and each holds its own buffers and compiled shaders.

import * as THREE from "three";
import { C, PHONE, REDUCE_MOTION, aspect, runWhenVisible } from "./chladni-three.js";

// ── One renderer for every card ──────────────────────────────────────────────
// It renders each scene into the bottom-left corner of a shared buffer, then
// copies that corner into the card's own 2-D canvas. The cards keep their own
// canvases, so page layout and stacking are exactly as before.
let shared = null;
function sharedRenderer() {
  if (shared) return shared;
  const canvas = document.createElement("canvas");
  // Let the browser restore the context after a GPU reset instead of losing it.
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(1);   // views size themselves in device pixels
  renderer.setScissorTest(true);
  shared = { renderer, w: 0, h: 0 };
  return shared;
}

function bindReadout(host, name) {
  let el = null;
  let last = '';
  return (text) => {
    if (text === last) return;
    last = text;
    if (!el || !el.isConnected) el = host.parentElement?.querySelector(`[data-readout="${name}"]`) || null;
    if (el) el.textContent = text;
  };
}

function makeView(host) {
  const s = sharedRenderer();
  const canvas = document.createElement("canvas");
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.pointerEvents = "auto";
  host.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  const ratioCap = PHONE ? 1.25 : 2;
  let w = 0, h = 0;
  const resize = () => {
    const r = host.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, ratioCap);
    w = Math.round(r.width * dpr);
    h = Math.round(r.height * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  };
  resize();
  new ResizeObserver(resize).observe(host);
  return {
    domElement: canvas,
    render(scene, camera) {
      if (w < 2 || h < 2) return;
      const { renderer } = s;
      if (w > s.w || h > s.h) {          // grow the shared buffer to the largest card
        s.w = Math.max(s.w, w);
        s.h = Math.max(s.h, h);
        renderer.setSize(s.w, s.h, false);
      }
      renderer.setViewport(0, 0, w, h);
      renderer.setScissor(0, 0, w, h);
      renderer.render(scene, camera);
      // GL's origin is bottom-left; as an image the corner sits at y = H − h.
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(renderer.domElement, 0, s.h - h, w, h, 0, 0, w, h);
    },
  };
}

// ───────────────────────── PLATE ─────────────────────────
// The vibrating plate is computed on the GPU: its surface and normals are
// exact functions of the Chladni mode in the vertex shader. (It used to
// rewrite 10,000 vertices and recompute their normals in JavaScript every
// frame.) The sand still settles by gradient descent on the CPU — with an
// analytic gradient, half the grains per frame — and the shader lifts each
// grain with the plate.
const CHLADNI_GLSL = `
  uniform float uN;
  uniform float uM;
  uniform float uDisp;   // amplitude × sin(ωt): the plate's excursion right now
  uniform float uHalf;   // half the plate's size in world units
  float chladniAt(vec2 p, out vec2 grad) {
    float nP = uN * PI, mP = uM * PI;
    float cnx = cos(nP * p.x), snx = sin(nP * p.x);
    float cmx = cos(mP * p.x), smx = sin(mP * p.x);
    float cmy = cos(mP * p.y), smy = sin(mP * p.y);
    float cny = cos(nP * p.y), sny = sin(nP * p.y);
    grad = vec2(-nP * snx * cmy + mP * smx * cny,
                -mP * cnx * smy + nP * cmx * sny);
    return cnx * cmy - cmx * cny;
  }
`;

export function createPlate(host) {
  const renderer = makeView(host);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, aspect(host), 0.1, 1000);
  camera.position.set(0, 11, 22);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.AmbientLight(0xffd690, 0.4));
  const key = new THREE.DirectionalLight(0xfff4d0, 1.5);
  key.position.set(8, 22, 14);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xc9a227, 0.55);
  rim.position.set(-15, 8, -10);
  scene.add(rim);

  const SIZE = 100;       // grid resolution per side
  const PLATE = 14;       // world size
  const HALF = PLATE / 2;
  const geo = new THREE.PlaneGeometry(PLATE, PLATE, SIZE - 1, SIZE - 1);
  geo.rotateX(-Math.PI / 2);

  const plateUniforms = {
    uN: { value: 5 }, uM: { value: 4 }, uDisp: { value: 0 }, uHalf: { value: HALF },
  };
  const mat = new THREE.MeshStandardMaterial({
    color: 0x281610, roughness: 0.55, metalness: 0.08,
    side: THREE.DoubleSide, flatShading: false,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, plateUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + CHLADNI_GLSL)
      .replace("#include <beginnormal_vertex>", `
        vec2 cGrad;
        float cVal = chladniAt(position.xz / uHalf, cGrad);
        // surface y = f·uDisp, so its slope is ∂f · uDisp / uHalf
        vec3 objectNormal = normalize(vec3(-cGrad.x * uDisp / uHalf, 1.0, -cGrad.y * uDisp / uHalf));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        transformed.y += cVal * uDisp;`);
  };
  mat.customProgramCacheKey = () => "chladni-plate-surface";
  const plate = new THREE.Mesh(geo, mat);
  scene.add(plate);

  // Gold edge frame
  const frameSegs = [
    [[-PLATE/2, 0,-PLATE/2],[ PLATE/2, 0,-PLATE/2]],
    [[ PLATE/2, 0,-PLATE/2],[ PLATE/2, 0, PLATE/2]],
    [[ PLATE/2, 0, PLATE/2],[-PLATE/2, 0, PLATE/2]],
    [[-PLATE/2, 0, PLATE/2],[-PLATE/2, 0,-PLATE/2]],
  ];
  const frameGeo = new THREE.BufferGeometry();
  const fp = [];
  for (const [a, b] of frameSegs) { fp.push(...a, ...b); }
  frameGeo.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3));
  const frame = new THREE.LineSegments(
    frameGeo,
    new THREE.LineBasicMaterial({ color: C.gold })
  );
  frame.position.y = 0.04;
  scene.add(frame);

  // Center clamp dot (gold)
  const clamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.4, 16),
    new THREE.MeshStandardMaterial({ color: C.gold, metalness: 0.6, roughness: 0.3 })
  );
  clamp.position.y = -0.18;
  scene.add(clamp);

  // Sand: x/z live on the CPU (they settle); height comes from the shader.
  const N_GRAINS = 1500;
  const grainPos = new Float32Array(N_GRAINS * 3);
  for (let i = 0; i < N_GRAINS; i++) {
    grainPos[i*3+0] = (Math.random() - 0.5) * PLATE * 0.94;
    grainPos[i*3+1] = 0;
    grainPos[i*3+2] = (Math.random() - 0.5) * PLATE * 0.94;
  }
  const grainGeo = new THREE.BufferGeometry();
  const grainAttr = new THREE.BufferAttribute(grainPos, 3);
  grainAttr.setUsage(THREE.DynamicDrawUsage);
  grainGeo.setAttribute("position", grainAttr);
  const grainMat = new THREE.PointsMaterial({
    color: C.parchment, size: 0.07, sizeAttenuation: true,
    transparent: true, opacity: 0.9,
  });
  grainMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, plateUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + CHLADNI_GLSL)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vec2 gGrad;
        transformed.y = chladniAt(position.xz / uHalf, gGrad) * uDisp + 0.07;`);
  };
  grainMat.customProgramCacheKey = () => "chladni-plate-sand";
  const grains = new THREE.Points(grainGeo, grainMat);
  grains.frustumCulled = false;
  scene.add(grains);

  // Chladni mode (n, m) — mutable so external inputs (mic-driven pitch detection)
  // can morph the plate in real time. Each frame we lerp curN/curM toward the
  // targets for a smooth, musical transition between modes.
  let curN = 5,   curM = 4;
  let targetN = 5, targetM = 4;
  let targetDrive = 1.0, curDrive = 1.0;
  // Expose mode-set API — clamped to musically interesting integer-ish ranges.
  host.__setPlateMode = (n, m, drive = 1.0) => {
    targetN = Math.max(1, Math.min(10, +n || 1));
    targetM = Math.max(1, Math.min(10, +m || 1));
    targetDrive = Math.max(0, Math.min(2.5, +drive));
  };
  host.__getPlateMode = () => ({ n: Math.round(curN), m: Math.round(curM) });

  // Mouse parallax
  let mx = 0, my = 0;
  host.addEventListener("pointermove", (e) => {
    const r = host.getBoundingClientRect();
    mx = ((e.clientX - r.left) / r.width) * 2 - 1;
    my = ((e.clientY - r.top) / r.height) * 2 + 1;
  });

  const SLICE = 2;   // grains updated per frame: 1 / SLICE of them, SLICE× the step
  let cursor = 0;
  const clock = new THREE.Timer();
  runWhenVisible(host, () => {
    clock.update();
    const t = clock.getElapsed();
    const omega = 2.2;

    curDrive += (targetDrive - curDrive) * 0.15;
    const A = 0.7 * curDrive;
    const swing = Math.sin(omega * t);
    const env = Math.abs(swing) * curDrive; // pulse 0..curDrive

    // Smoothly interpolate (n, m) toward target so mode changes look fluid
    curN += (targetN - curN) * 0.15;
    curM += (targetM - curM) * 0.15;
    plateUniforms.uN.value = curN;
    plateUniforms.uM.value = curM;
    plateUniforms.uDisp.value = A * swing;

    // Sand: gradient descent on |f| toward the nodal lines (analytic gradient).
    const nP = curN * Math.PI, mP = curM * Math.PI;
    const step = 0.0025 * (0.2 + env) * SLICE;
    const jit = 0.0006 * env * Math.SQRT2;          // random walk: √SLICE
    const start = cursor;
    const end = Math.min(N_GRAINS, start + Math.ceil(N_GRAINS / SLICE));
    const gp = grainPos;
    for (let i = start; i < end; i++) {
      let x = gp[i*3] / HALF;
      let z = gp[i*3+2] / HALF;
      const cnx = Math.cos(nP * x), snx = Math.sin(nP * x);
      const cmx = Math.cos(mP * x), smx = Math.sin(mP * x);
      const cmz = Math.cos(mP * z), smz = Math.sin(mP * z);
      const cnz = Math.cos(nP * z), snz = Math.sin(nP * z);
      const f = cnx * cmz - cmx * cnz;
      const gx = -nP * snx * cmz + mP * smx * cnz;
      const gz = -mP * cnx * smz + nP * cmx * snz;
      // Normalize the gradient so steep antinodes don't fling grains
      const len = Math.hypot(gx, gz) || 1;
      const sgn = f >= 0 ? 1 : -1;
      x -= sgn * (gx / len) * step + (Math.random() - 0.5) * jit;
      z -= sgn * (gz / len) * step + (Math.random() - 0.5) * jit;
      gp[i*3] = Math.max(-0.985, Math.min(0.985, x)) * HALF;
      gp[i*3+2] = Math.max(-0.985, Math.min(0.985, z)) * HALF;
    }
    cursor = end >= N_GRAINS ? 0 : end;
    grainAttr.clearUpdateRanges();
    grainAttr.addUpdateRange(start * 3, (end - start) * 3);
    grainAttr.needsUpdate = true;

    // Camera parallax
    const tx = mx * 4.0;
    const ty = 11 + (-my) * 3.5;
    camera.position.x += (tx - camera.position.x) * 0.05;
    camera.position.y += (ty - camera.position.y) * 0.05;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
  });

  const obs = new ResizeObserver(() => {
    camera.aspect = aspect(host);
    camera.updateProjectionMatrix();
  });
  obs.observe(host);
}

// ───────────────────────── BLOCH ─────────────────────────
export function createBloch(host) {
  const renderer = makeView(host);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, aspect(host), 0.1, 100);
  camera.position.set(2.6, 1.6, 2.6);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 0.45));
  const key = new THREE.DirectionalLight(0xffffff, 0.85);
  key.position.set(3, 4, 3);
  scene.add(key);

  // Wireframe sphere
  const sphere = new THREE.LineSegments(
    new THREE.WireframeGeometry(new THREE.SphereGeometry(1, 28, 18)),
    new THREE.LineBasicMaterial({ color: C.gold, transparent: true, opacity: 0.16 })
  );
  scene.add(sphere);

  // Equator + meridian (bold)
  function ringLoop(rotX, rotY, color = C.gold, opacity = 0.55) {
    const pts = [];
    const N = 96;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const l = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
    l.rotation.x = rotX; l.rotation.y = rotY;
    return l;
  }
  scene.add(ringLoop(0, 0));            // equator (XZ plane → y=0)
  scene.add(ringLoop(Math.PI / 2, 0));  // meridian (XY plane)
  scene.add(ringLoop(0, Math.PI / 2));  // meridian (YZ plane)

  // ── Color-coded axes (X red · Y gold/computational · Z green) ──
  const AXIS_COLOR = { x: 0xff5d6c, y: 0xc9a227, z: 0x6fff9f };
  function makeAxis(dir, color, len = 1.4) {
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3().copy(dir).multiplyScalar(-len),
      new THREE.Vector3().copy(dir).multiplyScalar(len),
    ]);
    const baseOpacity = 0.5;
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: baseOpacity });
    return { mesh: new THREE.Line(g, mat), mat, baseOpacity };
  }
  const axisX = makeAxis(new THREE.Vector3(1, 0, 0), AXIS_COLOR.x);
  const axisY = makeAxis(new THREE.Vector3(0, 1, 0), AXIS_COLOR.y);
  const axisZ = makeAxis(new THREE.Vector3(0, 0, 1), AXIS_COLOR.z);
  scene.add(axisX.mesh); scene.add(axisY.mesh); scene.add(axisZ.mesh);

  // ── Axis labels (canvas sprites) ──
  function makeLabel(text, hex) {
    const c = document.createElement('canvas');
    c.width = 192; c.height = 96;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 192, 96);
    const r = (hex >> 16) & 255, gC = (hex >> 8) & 255, b = hex & 255;
    g.shadowColor = `rgba(${r},${gC},${b},0.85)`;
    g.shadowBlur = 14;
    g.fillStyle = `rgba(${r},${gC},${b},1)`;
    g.font = 'italic bold 56px "Cormorant Garamond", "EB Garamond", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 96, 50);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const s = new THREE.Sprite(m);
    s.scale.set(0.36, 0.18, 1);
    return s;
  }
  const lblX  = makeLabel('x',   AXIS_COLOR.x); lblX.position.set( 1.55, 0, 0);
  const lblXn = makeLabel('−x',  AXIS_COLOR.x); lblXn.position.set(-1.55, 0, 0);
  const lblZ  = makeLabel('z',   AXIS_COLOR.z); lblZ.position.set(0, 0,  1.55);
  const lblZn = makeLabel('−z',  AXIS_COLOR.z); lblZn.position.set(0, 0, -1.55);
  const lbl0  = makeLabel('|0⟩', AXIS_COLOR.y); lbl0.position.set(0,  1.55, 0);
  const lbl1  = makeLabel('|1⟩', AXIS_COLOR.y); lbl1.position.set(0, -1.55, 0);
  scene.add(lblX, lblXn, lblZ, lblZn, lbl0, lbl1);

  // Pole markers
  function pole(y) {
    const g = new THREE.SphereGeometry(0.05, 14, 10);
    const m = new THREE.MeshBasicMaterial({ color: C.gold });
    const s = new THREE.Mesh(g, m);
    s.position.y = y;
    return s;
  }
  scene.add(pole(1));
  scene.add(pole(-1));

  // ── State arrow (cyan) — points along +Y by default = |0⟩ ──
  const state = new THREE.Group();
  const shaftG = new THREE.CylinderGeometry(0.028, 0.028, 0.92, 16);
  shaftG.translate(0, 0.46, 0);
  state.add(new THREE.Mesh(shaftG, new THREE.MeshBasicMaterial({ color: C.cyan })));
  const tipG = new THREE.ConeGeometry(0.085, 0.20, 18);
  tipG.translate(0, 1.0, 0);
  state.add(new THREE.Mesh(tipG, new THREE.MeshBasicMaterial({ color: C.cyan })));
  // Tip glow halo (pulsing)
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 18, 14),
    new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.20, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  halo.position.y = 1.05;
  state.add(halo);
  scene.add(state);

  // ── Particle trail along the arrow's arc ──
  const TRAIL_N = 80;
  const trailGeo = new THREE.BufferGeometry();
  const trailPos = new Float32Array(TRAIL_N * 3);
  const trailAge = new Float32Array(TRAIL_N);
  for (let i = 0; i < TRAIL_N; i++) trailAge[i] = 1.0; // start "dead"
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('age', new THREE.BufferAttribute(trailAge, 1));
  const trailMat = new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    uniforms: { uColor: { value: new THREE.Color(C.cyan) } },
    vertexShader: `
      attribute float age;
      varying float vAge;
      void main() {
        vAge = age;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (10.0 * (1.0 - age)) * (160.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vAge;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.0, d) * (1.0 - vAge);
        gl_FragColor = vec4(uColor, a * 0.9);
      }
    `,
  });
  const trail = new THREE.Points(trailGeo, trailMat);
  scene.add(trail);
  let trailHead = 0;

  // ── Pulse ring — expands from center on each gate apply ──
  const pulseRing = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.025, 8, 96),
    new THREE.MeshBasicMaterial({ color: C.gold, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  scene.add(pulseRing);
  let pulseT = 1.0;
  const pulseAxis = new THREE.Vector3(0, 1, 0);

  // ── Phase ring — when rotation axis ∥ state, spin a ring around the tip ──
  const phaseRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.20, 0.014, 8, 48),
    new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  scene.add(phaseRing);
  let phaseT = 1.0;

  // ── Gate state ──
  const currentQ = new THREE.Quaternion();
  const animFromQ = new THREE.Quaternion();
  const targetQ = new THREE.Quaternion();
  let animating = false;
  let animStart = 0;
  const ANIM_DUR = 1.0;
  let activeAxisVec = null;  // for axis highlight during animation
  const ZERO = new THREE.Vector3(0, 1, 0); // |0⟩ direction

  host.__applyGate = (gate) => {
    if (animating || phaseT < 1) return;
    let axis, color;
    switch (gate) {
      case "X": axis = new THREE.Vector3(1, 0, 0); color = AXIS_COLOR.x; break;
      case "Y": axis = new THREE.Vector3(0, 0, 1); color = AXIS_COLOR.z; break;
      case "Z": axis = new THREE.Vector3(0, 1, 0); color = AXIS_COLOR.y; break;
      case "H": axis = new THREE.Vector3(1, 1, 0).normalize(); color = 0xff8acc; break;
      default:  axis = new THREE.Vector3(0, 1, 0); color = 0xffffff;
    }

    // Where does the state vector currently point?
    const arrowDir = ZERO.clone().applyQuaternion(currentQ);
    const alignment = Math.abs(arrowDir.dot(axis));

    if (alignment > 0.985) {
      // State is (nearly) parallel to rotation axis → rotation = global phase only.
      // Pulse a colored ring around the arrow tip to indicate "phase tick".
      phaseT = 0;
      phaseRing.material.color.setHex(color);
      phaseRing.position.copy(arrowDir).multiplyScalar(1.0);
      // Orient ring with its face perpendicular to the arrow (normal = arrowDir).
      // lookAt(origin) makes -Z point at origin → +Z points along arrowDir → ring plane ⟂ arrow.
      phaseRing.lookAt(0, 0, 0);
      // Also flash a small pulse in the rotation plane
      pulseT = 0;
      pulseRing.material.color.setHex(color);
      pulseRing.lookAt(axis);
      pulseAxis.copy(axis);
      return;
    }

    // Real rotation animation
    const rot = new THREE.Quaternion().setFromAxisAngle(axis, Math.PI);
    targetQ.copy(currentQ).premultiply(rot);
    animFromQ.copy(currentQ);
    animStart = clock.getElapsed();
    animating = true;
    activeAxisVec = axis.clone();

    // Pulse ring oriented perpendicular to the rotation axis
    pulseT = 0;
    pulseRing.material.color.setHex(color);
    pulseRing.rotation.set(0, 0, 0);
    pulseRing.lookAt(axis);
    pulseAxis.copy(axis);
  };

  // Optional reset
  host.__resetBloch = () => {
    if (animating) return;
    targetQ.identity();
    animFromQ.copy(currentQ);
    animStart = clock.getElapsed();
    animating = true;
    activeAxisVec = null;
  };

  // ── Camera slow-orbit ──
  let camAngle = Math.atan2(2.6, 2.6);
  const camR = 3.2;
  const clock = new THREE.Timer();
  let lastT = 0;
  const arrowNow = new THREE.Vector3();
  const setKet = bindReadout(host, 'ket');

  runWhenVisible(host, () => {
    clock.update();
    const t = clock.getElapsed();
    const dt = Math.min(0.05, t - lastT);
    lastT = t;

    // Gate animation + trail spawn
    if (animating) {
      const aT = (t - animStart) / ANIM_DUR;
      // ease in-out cubic for cinematic feel
      const e = aT >= 1 ? 1 : (aT < 0.5 ? 4 * aT * aT * aT : 1 - Math.pow(-2 * aT + 2, 3) / 2);
      currentQ.copy(animFromQ).slerp(targetQ, e);
      state.quaternion.copy(currentQ);

      // Spawn trail particles along the arrow's arc — sample 3 points per frame
      for (let k = 0; k < 3; k++) {
        const tipPos = new THREE.Vector3(0, 1.0 + k * 0.02, 0).applyQuaternion(currentQ);
        trailPos[trailHead * 3]     = tipPos.x;
        trailPos[trailHead * 3 + 1] = tipPos.y;
        trailPos[trailHead * 3 + 2] = tipPos.z;
        trailAge[trailHead] = 0;
        trailHead = (trailHead + 1) % TRAIL_N;
      }

      if (aT >= 1) {
        animating = false;
        currentQ.copy(targetQ);
        // Snap target onto unit sphere for numerical safety
        activeAxisVec = null;
      }
    }

    // Age all trail particles
    for (let i = 0; i < TRAIL_N; i++) {
      trailAge[i] = Math.min(1, trailAge[i] + dt * 0.7);
    }
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.age.needsUpdate = true;

    // Axis highlight — brighten whichever axis is closest to the active rotation axis
    const axes = [
      { obj: axisX, dir: new THREE.Vector3(1, 0, 0), highlight: AXIS_COLOR.x },
      { obj: axisY, dir: new THREE.Vector3(0, 1, 0), highlight: AXIS_COLOR.y },
      { obj: axisZ, dir: new THREE.Vector3(0, 0, 1), highlight: AXIS_COLOR.z },
    ];
    for (const a of axes) {
      const aligned = activeAxisVec ? Math.abs(a.dir.dot(activeAxisVec)) : 0;
      const target = a.obj.baseOpacity + aligned * 0.5;
      a.obj.mat.opacity += (target - a.obj.mat.opacity) * 0.18;
    }

    arrowNow.set(0, 1, 0).applyQuaternion(currentQ);
    let ketLabel = '';
    if (animating || phaseT < 1) ketLabel = 'turning';
    else if (arrowNow.y > 0.92) ketLabel = '|0⟩';
    else if (arrowNow.y < -0.92) ketLabel = '|1⟩';
    else ketLabel = 'superposition';
    setKet(ketLabel);

    // Halo pulse
    halo.material.opacity = 0.16 + 0.18 * (0.5 + 0.5 * Math.sin(t * 2.4));
    const haloScale = 1.0 + 0.18 * Math.sin(t * 2.4);
    halo.scale.setScalar(haloScale);

    // Pulse ring expansion
    if (pulseT < 1) {
      pulseT += dt / 1.1;
      const s = 0.25 + pulseT * 1.4;
      pulseRing.scale.set(s, s, 1);
      pulseRing.material.opacity = (1 - pulseT) * (1 - pulseT) * 0.8;
    }

    // Phase ring pulse (orientation set on trigger, here just scale + opacity)
    if (phaseT < 1) {
      phaseT += dt / 0.85;
      phaseRing.material.opacity = Math.sin(phaseT * Math.PI) * 0.85;
      const ps = 0.8 + phaseT * 1.4;
      phaseRing.scale.set(ps, ps, 1);
    }

    // Idle orbit is camera drift. Reduced motion keeps the sphere still
    // until a gate is applied.
    if (!REDUCE_MOTION) camAngle += 0.0035;
    camera.position.x = Math.cos(camAngle) * camR;
    camera.position.z = Math.sin(camAngle) * camR;
    camera.position.y = 1.5;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
  });

  const obs = new ResizeObserver(() => {
    camera.aspect = aspect(host);
    camera.updateProjectionMatrix();
  });
  obs.observe(host);
}

// ───────────────────────── FORK ─────────────────────────
export function createFork(host) {

  const renderer = makeView(host);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, aspect(host), 0.1, 100);
  camera.position.set(0, 0, 14);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.AmbientLight(0xffd690, 0.5));
  const key = new THREE.DirectionalLight(0xfff4d0, 1.4);
  key.position.set(3, 5, 4);
  scene.add(key);
  const back = new THREE.DirectionalLight(0xc9a227, 0.4);
  back.position.set(-3, -2, -3);
  scene.add(back);

  const fork = new THREE.Group();
  scene.add(fork);

  const mat = new THREE.MeshStandardMaterial({
    color: C.gold, metalness: 0.75, roughness: 0.28,
  });

  // prongs
  const prongGeo = new THREE.CylinderGeometry(0.13, 0.13, 4.6, 16);
  const prongL = new THREE.Mesh(prongGeo, mat);
  prongL.position.set(-0.65, 1.5, 0);
  fork.add(prongL);
  const prongR = new THREE.Mesh(prongGeo, mat);
  prongR.position.set(0.65, 1.5, 0);
  fork.add(prongR);

  // tips (rounded)
  const tipGeo = new THREE.SphereGeometry(0.13, 12, 8);
  const tipL = new THREE.Mesh(tipGeo, mat);
  tipL.position.set(-0.65, 3.8, 0); fork.add(tipL);
  const tipR = new THREE.Mesh(tipGeo, mat);
  tipR.position.set(0.65, 3.8, 0); fork.add(tipR);

  // crosspiece (yoke) — rounded
  const yokeGeo = new THREE.CylinderGeometry(0.16, 0.16, 1.5, 18);
  yokeGeo.rotateZ(Math.PI / 2);
  const yoke = new THREE.Mesh(yokeGeo, mat);
  yoke.position.set(0, -0.85, 0);
  fork.add(yoke);
  // shoulders (round corners)
  const sh = new THREE.SphereGeometry(0.16, 14, 10);
  const shL = new THREE.Mesh(sh, mat); shL.position.set(-0.65, -0.85, 0); fork.add(shL);
  const shR = new THREE.Mesh(sh, mat); shR.position.set( 0.65, -0.85, 0); fork.add(shR);

  // stem
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 2.4, 16), mat);
  stem.position.set(0, -2.05, 0);
  fork.add(stem);
  // foot
  const footGeo = new THREE.SphereGeometry(0.42, 18, 14);
  footGeo.scale(1, 0.55, 1);
  const foot = new THREE.Mesh(footGeo, mat);
  foot.position.set(0, -3.4, 0);
  fork.add(foot);

  fork.scale.setScalar(0.9);
  fork.position.y = 0.4;
  fork.rotation.x = -0.05;

  let ringTime = -10;
  host.addEventListener("click", () => {
    ringTime = clock.getElapsed();
  });

  const clock = new THREE.Timer();
  runWhenVisible(host, () => {
    clock.update();
    const t = clock.getElapsed();
    fork.rotation.y = REDUCE_MOTION ? 0 : Math.sin(t * 0.45) * 0.32;

    const dt = t - ringTime;
    if (dt < 3) {
      const damp = Math.exp(-dt * 1.6);
      const f = 6.5;
      const a = 0.18 * damp * Math.sin(2 * Math.PI * f * dt);
      prongL.position.x = -0.65 - a;
      tipL.position.x   = -0.65 - a;
      prongR.position.x =  0.65 + a;
      tipR.position.x   =  0.65 + a;
    } else {
      prongL.position.x = -0.65; tipL.position.x = -0.65;
      prongR.position.x =  0.65; tipR.position.x =  0.65;
    }

    renderer.render(scene, camera);
  });

  const obs = new ResizeObserver(() => {
    camera.aspect = aspect(host);
    camera.updateProjectionMatrix();
  });
  obs.observe(host);
}

// ───────────────────────── NEURAL NET ─────────────────────────
// Four fixed layers, edges only between neighbours. Pulse walks one path
// from the input layer to the output layer.
export function createNeural(host) {
  const renderer = makeView(host);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, aspect(host), 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);

  const group = new THREE.Group();
  scene.add(group);

  const LAYERS = [4, 6, 5, 3];
  const nodes = [];
  LAYERS.forEach((count, li) => {
    const x = -2.4 + li * 1.6;
    for (let i = 0; i < count; i++) {
      const y = (i - (count - 1) / 2) * 0.74;
      const z = ((i + li) % 2 === 0 ? 1 : -1) * (li === 0 || li === 3 ? 0.12 : 0.38);
      const pos = new THREE.Vector3(x, y, z);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(li === 0 || li === 3 ? 0.12 : 0.09, 14, 10),
        new THREE.MeshBasicMaterial({ color: 0x00e5ff })
      );
      mesh.position.copy(pos);
      group.add(mesh);
      nodes.push({ pos, mesh, li, heat: 0 });
    }
  });

  const edgePairs = [];
  for (let li = 0; li < LAYERS.length - 1; li++) {
    const left = nodes.filter((n) => n.li === li);
    const right = nodes.filter((n) => n.li === li + 1);
    for (const u of left) for (const v of right) edgePairs.push([u, v]);
  }
  const edgePos = new Float32Array(edgePairs.length * 6);
  edgePairs.forEach(([u, v], i) => {
    edgePos[i * 6] = u.pos.x; edgePos[i * 6 + 1] = u.pos.y; edgePos[i * 6 + 2] = u.pos.z;
    edgePos[i * 6 + 3] = v.pos.x; edgePos[i * 6 + 4] = v.pos.y; edgePos[i * 6 + 5] = v.pos.z;
  });
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePos, 3));
  group.add(new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({
    color: 0x00e5ff, transparent: true, opacity: 0.22,
  })));

  const livePos = new Float32Array(6);
  const liveGeo = new THREE.BufferGeometry();
  liveGeo.setAttribute('position', new THREE.BufferAttribute(livePos, 3));
  const liveLine = new THREE.Line(liveGeo, new THREE.LineBasicMaterial({
    color: 0xf2e8d5, transparent: true, opacity: 0.95,
  }));
  liveLine.visible = false;
  group.add(liveLine);

  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xf2e8d5 })
  );
  dot.visible = false;
  group.add(dot);

  let mouseX = 0, mouseY = 0;
  host.addEventListener('pointermove', (e) => {
    const rect = host.getBoundingClientRect();
    mouseX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouseY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  });

  let pulse = null;
  const setRead = bindReadout(host, 'net');
  host.__pulseNet = () => {
    const path = [];
    for (let li = 0; li < LAYERS.length; li++) {
      const layer = nodes.filter((n) => n.li === li);
      path.push(layer[Math.floor(Math.random() * layer.length)]);
    }
    pulse = { path, t: 0 };
    setRead('firing');
  };

  let last = performance.now();
  runWhenVisible(host, () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (!REDUCE_MOTION) group.rotation.y += dt * 0.28;
    group.rotation.x += (mouseY * 0.45 - group.rotation.x) * 0.08;
    group.rotation.z += (-mouseX * 0.35 - group.rotation.z) * 0.08;

    if (pulse) {
      pulse.t += dt * (REDUCE_MOTION ? 4 : 1.7);
      const hops = pulse.path.length - 1;
      const seg = Math.min(hops - 1, Math.floor(pulse.t));
      const f = Math.min(1, pulse.t - seg);
      const a = pulse.path[seg];
      const b = pulse.path[seg + 1];
      a.heat = 1;
      b.heat = Math.max(b.heat, f);
      livePos[0] = a.pos.x; livePos[1] = a.pos.y; livePos[2] = a.pos.z;
      livePos[3] = b.pos.x; livePos[4] = b.pos.y; livePos[5] = b.pos.z;
      liveGeo.attributes.position.needsUpdate = true;
      liveLine.visible = true;
      dot.visible = true;
      dot.position.lerpVectors(a.pos, b.pos, f);
      if (pulse.t >= hops) {
        pulse.path.forEach((n) => { n.heat = 1; });
        pulse = null;
        setRead('through');
      }
    } else {
      liveLine.visible = false;
      dot.visible = false;
    }

    for (const n of nodes) {
      n.heat *= Math.exp(-dt * 1.6);
      const hot = Math.min(1, n.heat);
      n.mesh.material.color.setRGB(hot * 0.95, 0.55 + hot * 0.4, 1);
      n.mesh.scale.setScalar(1 + hot * 0.85);
    }

    renderer.render(scene, camera);
  });

  const obs = new ResizeObserver(() => {
    camera.aspect = aspect(host);
    camera.updateProjectionMatrix();
  });
  obs.observe(host);
}

// ───────────────────────── VISION FIELD ─────────────────────────
export function createVision(host) {
  const renderer = makeView(host);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, aspect(host), 0.1, 100);
  camera.position.set(0, 5, 10);
  camera.lookAt(0, 0, 0);

  const group = new THREE.Group();
  scene.add(group);

  const grid = new THREE.GridHelper(10, 10, 0xc9a227, 0xc9a227);
  grid.material.transparent = true;
  grid.material.opacity = 0.42;
  group.add(grid);

  const geo = new THREE.ConeGeometry(2, 4, 4, 1, true);
  const mat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, wireframe: true, transparent: true, opacity: 0.85 });
  const cone = new THREE.Mesh(geo, mat);
  cone.position.y = 2;
  cone.rotation.x = Math.PI;
  group.add(cone);

  const marks = [[0, 0], [1.7, 1.15], [-1.85, 0.55], [0.85, -1.65], [-0.7, -1.45]].map(([x, z]) => {
    const mark = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.05, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xc9a227 })
    );
    mark.position.set(x, 0.04, z);
    group.add(mark);
    return mark;
  });

  let mouseX = 0, mouseY = 0;
  let sweep = -1;
  const setRead = bindReadout(host, 'vision');
  const coneWorld = new THREE.Vector3();
  const originWorld = new THREE.Vector3();
  const markWorld = new THREE.Vector3();
  const aim = new THREE.Vector3();

  host.addEventListener('pointermove', (e) => {
    if (sweep >= 0) return;
    const rect = host.getBoundingClientRect();
    mouseX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouseY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  });

  host.__sweepVision = () => { sweep = 0; };

  let last = performance.now();
  runWhenVisible(host, () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (sweep >= 0) {
      sweep += dt;
      const a = sweep / 2.4;
      mouseX = Math.sin(a * Math.PI * 2) * 0.9;
      mouseY = Math.cos(a * Math.PI) * 0.62;
      if (sweep >= 2.4) sweep = -1;
    }

    if (!REDUCE_MOTION) group.rotation.y += dt * 0.35;
    cone.position.x = mouseX * 2;
    cone.position.z = -mouseY * 2;
    cone.lookAt(0, 0, 0);

    cone.getWorldPosition(coneWorld);
    group.getWorldPosition(originWorld);
    aim.copy(originWorld).sub(coneWorld);
    const aimLen = aim.length() || 1;
    aim.multiplyScalar(1 / aimLen);
    let seen = 0;
    for (const mark of marks) {
      mark.getWorldPosition(markWorld);
      markWorld.sub(coneWorld);
      const along = markWorld.dot(aim);
      const lateral2 = markWorld.lengthSq() - along * along;
      const hit = along > 0.15 && lateral2 < (along * 0.5) * (along * 0.5);
      mark.material.color.setHex(hit ? 0x00e5ff : 0xc9a227);
      if (hit) seen += 1;
    }
    setRead(seen === 0 ? 'clear' : `${seen} in frame`);

    renderer.render(scene, camera);
  });

  const obs = new ResizeObserver(() => {
    camera.aspect = aspect(host);
    camera.updateProjectionMatrix();
  });
  obs.observe(host);
}

// ───────────────────────── QUANTUM FIELD THEORY ─────────────────────────
// The field and its virtual particles move on the GPU. (They used to rewrite
// 3,721 grid vertices and 800 particles in JavaScript every frame.)
export function createQuantumField(host) {
  const renderer = makeView(host);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, aspect(host), 0.1, 100);
  camera.position.set(0, 15, 20);
  camera.lookAt(0, 0, 0);

  const group = new THREE.Group();
  scene.add(group);

  const fieldUniforms = {
    uTime: { value: 0 },
    uMouse: { value: new THREE.Vector2() },
    uEnergy: { value: 0 },
  };

  // Math-based field grid
  const size = 30;
  const segments = 60;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  // Custom material for the quantum fluctuations
  const mat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    wireframe: true,
    transparent: true,
    opacity: 0.3
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, fieldUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        uniform float uTime;
        uniform vec2 uMouse;
        uniform float uEnergy;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        {
          // vacuum fluctuations (base quantum foam)
          float y = sin(position.x * 0.6 + uTime) * cos(position.z * 0.5 + uTime * 0.8) * 0.4;
          // energy excitation from interaction (pointer), spreading as a ring
          float dist = length(position.xz - uMouse);
          y += step(dist, 12.0) * sin(dist * 2.0 - uTime * 8.0) * (12.0 - dist) * 0.25 * uEnergy;
          transformed.y = y;
        }`);
  };
  mat.customProgramCacheKey = () => "qft-field";
  const plane = new THREE.Mesh(geo, mat);
  plane.frustumCulled = false;
  group.add(plane);

  // Virtual particles popping in and out
  const pGeo = new THREE.BufferGeometry();
  const pCount = 800;
  const pos = new Float32Array(pCount * 3);
  const phases = new Float32Array(pCount);
  for (let i = 0; i < pCount; i++) {
    pos[i*3] = (Math.random() - 0.5) * size;
    pos[i*3+1] = (Math.random() - 0.5) * 8;
    pos[i*3+2] = (Math.random() - 0.5) * size;
    phases[i] = Math.random() * Math.PI * 2;
  }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const pMat = new THREE.PointsMaterial({ color: 0xff0044, size: 0.15, transparent: true, opacity: 0.8 });
  pMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = fieldUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute float aPhase;
        uniform float uTime;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        // the old per-frame drift (Σ 0.08·sin(3t + φ), t += 0.05) integrates to this
        transformed.y += 0.533 * (cos(aPhase) - cos(uTime * 3.0 + aPhase));`);
  };
  pMat.customProgramCacheKey = () => "qft-particles";
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  group.add(points);

  let mouseX = 0, mouseY = 0;
  let targetX = 0, targetY = 0;
  let energy = 0;
  const setRead = bindReadout(host, 'field');

  host.addEventListener('pointermove', (e) => {
    const rect = host.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    targetX = (nx - 0.5) * size;
    targetY = (ny - 0.5) * size;
    energy = 1.0; // Inject energy on move
  });

  host.__exciteField = () => {
    targetX = 0;
    targetY = 0;
    mouseX = 0;
    mouseY = 0;
    energy = 1.35;
  };

  let time = 0;
  let last = performance.now();
  runWhenVisible(host, () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // Keep the old 60fps step (0.05) while the pointer is stirring the field,
    // and still let a click travel when reduced motion is on.
    if (!REDUCE_MOTION || energy > 0.04) time += 0.05;

    mouseX += (targetX - mouseX) * 0.1;
    mouseY += (targetY - mouseY) * 0.1;
    energy *= Math.exp(-dt * 1.15);

    fieldUniforms.uTime.value = time;
    fieldUniforms.uMouse.value.set(mouseX, mouseY);
    fieldUniforms.uEnergy.value = energy;
    setRead(energy > 0.12 ? 'excited' : 'vacuum');

    // Rotate slightly
    group.rotation.y = Math.sin(time * 0.1) * 0.1;

    renderer.render(scene, camera);
  });

  const obs = new ResizeObserver(() => {
    camera.aspect = aspect(host);
    camera.updateProjectionMatrix();
  });
  obs.observe(host);
}
