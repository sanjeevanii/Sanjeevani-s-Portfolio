// chladni-three.js
// Four 3-D scenes for the Chladni portfolio:
//   createViolin(host)  — 3-D violin, drag-to-orbit, click-to-pluck
//   createPlate(host)   — Chladni plate w/ live sand grains
//   createBloch(host)   — Bloch sphere with one-qubit gates
//   createFork(host)    — tuning fork in the footer, click to ring
//
// All scenes share the page palette: rosin / parchment / gold / cyan.

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const C = {
  rosin: 0x1a0e05,
  parchment: 0xf2e8d5,
  parchD: 0xa89978,
  gold: 0xc9a227,
  goldD: 0x6e5616,
  wood: 0x6b3818,
  woodD: 0x3a1c0a,
  ebony: 0x0e0703,
  cyan: 0x00e5ff,
};

export const REDUCE_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const PHONE = window.matchMedia('(max-width: 767px)').matches;

// ─────────────────── shared boilerplate ───────────────────
function makeRenderer(host, { alpha = true, maxRatio = 2 } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha });
  // Phones share the GPU with the intro. Cap the buffer so a later scene
  // does not allocate a full 3x framebuffer.
  const ratioCap = PHONE ? 1.25 : maxRatio;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ratioCap));
  const resize = () => {
    const r = host.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    renderer.setSize(r.width, r.height, false);
  };
  resize();
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.pointerEvents = "auto"; // CRITICAL: ensure canvas receives mouse/touch events
  host.appendChild(renderer.domElement);
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  return { renderer, resize, ro };
}

export function aspect(host) {
  const r = host.getBoundingClientRect();
  return Math.max(0.001, r.width / Math.max(1, r.height));
}

// ─────────────────── draw-call diet ───────────────────
// The procedural instruments were built one mesh (and often one material) at a
// time — 28 harp strings, 47 piano keys, frets, pegs, lacing — and every mesh
// is a separate draw call. First, materials with identical settings are shared;
// then static leaf meshes that share a material are baked into one geometry.
// Anything animated or special is marked `userData.keep` and left alone.
function materialKey(m) {
  const hex = (c) => (c && c.isColor ? c.getHexString() : '');
  return [
    m.type, hex(m.color), hex(m.emissive), m.emissiveIntensity, m.metalness, m.roughness,
    m.clearcoat, m.clearcoatRoughness, m.sheen, hex(m.sheenColor), m.envMapIntensity,
    m.opacity, m.transparent, m.side, m.blending, m.depthWrite, m.depthTest, m.colorWrite,
    m.toneMapped, m.wireframe, m.vertexColors, m.flatShading, m.alphaTest,
    m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits,
    m.map ? m.map.uuid : '', m.bumpMap ? m.bumpMap.uuid : '', m.bumpScale,
    // shader-patched materials carry their own uniforms: never share them
    m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? m.uuid : '',
  ].join('|');
}

function shareMaterials(root, skip) {
  const pool = new Map();
  root.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material) || skip(o)) return;
    const k = materialKey(o.material);
    const hit = pool.get(k);
    if (!hit) pool.set(k, o.material);
    else if (hit !== o.material) o.material = hit;
  });
}

function mergeStaticMeshes(root, skip) {
  const groups = [];
  root.traverse((o) => { if (o === root || o.isGroup || o.isScene) groups.push(o); });
  let removed = 0;
  for (const group of groups) {
    const buckets = new Map();
    for (const child of group.children) {
      if (!child.isMesh || child.children.length || Array.isArray(child.material)) continue;
      if (skip(child) || child.material.transparent || child.renderOrder !== 0) continue;
      const g = child.geometry;
      const key = child.material.uuid + (g.index ? ':i:' : ':n:') + Object.keys(g.attributes).sort().join(',');
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(child);
    }
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const geos = list.map((m) => {
        m.updateMatrix();
        const gg = m.geometry.clone();
        gg.applyMatrix4(m.matrix);
        gg.clearGroups();
        return gg;
      });
      const merged = mergeGeometries(geos, false);
      geos.forEach((gg) => gg.dispose());
      if (!merged) continue;
      for (const m of list) { group.remove(m); m.geometry.dispose(); }
      group.add(new THREE.Mesh(merged, list[0].material));
      removed += list.length - 1;
    }
  }
  return removed;
}

// Critically-damped-ish spring, semi-implicit Euler. `s` is { x, v }.
// omega = stiffness (rad/s), zeta = damping ratio (<1 overshoots a little).
function springStep(s, target, omega, zeta, dt) {
  const a = omega * omega * (target - s.x) - 2 * zeta * omega * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
}

// Draw only while the host is on screen and the tab is visible.
// The loop stops completely off-screen, so a scene below the fold
// does not keep a second WebGL render running behind the hero.
export function runWhenVisible(host, step) {
  let raf = 0;
  let alive = true;
  let onScreen = false;
  const frame = () => {
    raf = 0;
    if (!alive || !onScreen || document.visibilityState === 'hidden') return;
    step();
    if (alive && onScreen && document.visibilityState !== 'hidden') {
      raf = requestAnimationFrame(frame);
    }
  };
  const kick = () => {
    if (!raf && alive && onScreen && document.visibilityState !== 'hidden') {
      raf = requestAnimationFrame(frame);
    }
  };
  const io = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    if (onScreen) kick();
    else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }, { rootMargin: '160px 0px', threshold: 0 });
  io.observe(host);
  const onVis = () => {
    if (document.visibilityState === 'hidden') {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    } else kick();
  };
  document.addEventListener('visibilitychange', onVis);
  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
  };
}

// ───────────────────────── VIOLIN ─────────────────────────
// opts.holdEntrance — keep the camera at its opening pose and the ensemble
// hidden until host.__beginEntrance() is called. The intro uses this so its
// particle violin can land on the real one before the orchestra fades in.
export function createViolin(host, opts = {}) {
  // Full-screen hero: capped at 1.5× pixel density. Behind bloom and film
  // grain the difference to 2× is invisible, and it is ~44% fewer pixels.
  const { renderer, ro: hostRo } = makeRenderer(host, { maxRatio: 1.5 });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a0e05);
  // No fog — it was hiding background instruments

  const camera = new THREE.PerspectiveCamera(42, aspect(host), 0.1, 1000);
  camera.position.set(0, 14, 172);
  camera.lookAt(0, 0, 0);

  // Post-processing setup
  const renderScene = new RenderPass(scene, camera);
  // Optional: clear background so bloom doesn't wash out the transparent alpha
  renderScene.clearColor = new THREE.Color(0x000000);
  renderScene.clearAlpha = 0;
  
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.22, // strength — 0.6 turned the ivory keys into a white slab
    0.4,
    0.82
  );
  
  const composer = new EffectComposer(renderer);
  composer.addPass(renderScene);
  composer.addPass(bloomPass);

  // ── Lighting: warm key + overhead lift so the scroll and flute
  // read in the upper half, without lifting the dark backdrop.
  scene.add(new THREE.AmbientLight(0x5c3d22, 1.05));
  const key = new THREE.DirectionalLight(0xfff0cc, 1.75);
  key.position.set(22, 38, 36); scene.add(key);
  const lift = new THREE.DirectionalLight(0xffe6c0, 0.72);
  lift.position.set(-6, 72, 48); scene.add(lift);
  const rim = new THREE.DirectionalLight(0xc9a227, 1.15);
  rim.position.set(-30, 18, -22); scene.add(rim);
  const fill = new THREE.PointLight(0xffd690, 1.15, 340);
  fill.position.set(0, 16, 52); scene.add(fill);
  const cool = new THREE.PointLight(0x6b8db8, 0.4, 240);
  cool.position.set(-22, 6, -10); scene.add(cool);

  const violin = new THREE.Group();
  scene.add(violin);

  // ── Studio Environment Map (for photorealistic varnish reflections) ──
  const envCanvas = document.createElement("canvas");
  envCanvas.width = 512; envCanvas.height = 256;
  const eCtx = envCanvas.getContext("2d");
  eCtx.fillStyle = "#020101"; eCtx.fillRect(0, 0, 512, 256); // dark room
  // overhead warm softbox
  const sb = eCtx.createRadialGradient(256, 64, 10, 256, 64, 140);
  sb.addColorStop(0, "#fff0e0"); sb.addColorStop(1, "transparent");
  eCtx.fillStyle = sb; eCtx.fillRect(0, 0, 512, 256);
  // cool rim window
  const rw = eCtx.createRadialGradient(64, 128, 5, 64, 128, 90);
  rw.addColorStop(0, "#aaccff"); rw.addColorStop(1, "transparent");
  eCtx.fillStyle = rw; eCtx.fillRect(0, 0, 512, 256);
  
  const envTex = new THREE.CanvasTexture(envCanvas);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  scene.environment = envTex;

  // ── Procedural varnished-wood texture (canvas) ──
  function makeWoodTex() {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 1024;
    const g = c.getContext("2d");
    
    // base — rich warm amber/brown gradient
    const grad = g.createRadialGradient(512, 400, 50, 512, 512, 600);
    grad.addColorStop(0, "#b05a18");
    grad.addColorStop(0.4, "#803008");
    grad.addColorStop(0.8, "#401004");
    grad.addColorStop(1, "#1a0400");
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 1024);
    
    // Normal/Bump canvas
    const cB = document.createElement("canvas");
    cB.width = 1024; cB.height = 1024;
    const gB = cB.getContext("2d");
    gB.fillStyle = "#8080ff"; gB.fillRect(0, 0, 1024, 1024);

    // subtle vertical grain
    for (let y = 0; y < 1024; y += 2) {
      const wob = Math.sin(y * 0.015) * 8;
      const a = 0.03 + 0.04 * Math.sin(y * 0.02);
      g.strokeStyle = `rgba(0,0,0,${a})`;
      g.lineWidth = 1 + Math.random();
      g.beginPath();
      g.moveTo(0, y + wob);
      g.lineTo(1024, y - wob);
      g.stroke();
    }
    
    // sweeping flame tiger-stripes
    for (let i = 0; i < 80; i++) {
      const y = Math.random() * 1024;
      const width = 10 + Math.random() * 20;
      const curve = 30 + Math.random() * 50;
      
      // color stripe
      g.strokeStyle = `rgba(255, 180, 80, ${0.03 + Math.random() * 0.04})`;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(300, y + curve, 700, y - curve, 1024, y);
      g.stroke();

      // subtle bump for stripes
      gB.strokeStyle = `rgba(0, 0, 0, ${0.015})`;
      gB.lineWidth = width;
      gB.beginPath();
      gB.moveTo(0, y);
      gB.bezierCurveTo(300, y + curve, 700, y - curve, 1024, y);
      gB.stroke();
    }
    
    // deep varnish speckles
    g.globalAlpha = 0.15;
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = Math.random() < 0.3 ? "#ffcc66" : "#000000";
      g.fillRect(Math.random() * 1024, Math.random() * 1024, 1.5, 1.5);
    }
    
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    // Map UVs so texture spans smoothly
    tex.repeat.set(0.02, 0.02);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;

    const bump = new THREE.CanvasTexture(cB);
    bump.repeat.set(0.02, 0.02);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
    return { tex, bump };
  }
  const { tex: woodTex, bump: woodBump } = makeWoodTex();

  // ── Body silhouette: classical violin ──
  const shape = new THREE.Shape();
  // Start at top button (neck joint)
  shape.moveTo(0, 24.2);
  shape.bezierCurveTo(2.2, 24.2, 3.8, 23.5, 5.2, 21.6);
  shape.bezierCurveTo(7.8, 18.0, 8.6, 14.5, 8.0, 11.0);  // upper bout R
  shape.bezierCurveTo(7.5, 8.5, 5.6, 6.6, 3.6, 6.2);     // shoulder into C-bout R
  shape.bezierCurveTo(2.8, 4.8, 2.6, 2.4, 3.0, -0.4);    // C-bout R upper
  shape.bezierCurveTo(3.4, -2.8, 3.0, -5.6, 4.4, -7.0);  // C-bout R lower
  shape.bezierCurveTo(6.8, -7.6, 10.2, -10.0, 11.2, -15.0); // lower bout shoulder
  shape.bezierCurveTo(12.4, -20.0, 10.6, -24.4, 7.6, -26.2); // lower bout R
  shape.bezierCurveTo(5.0, -27.6, 2.4, -28.0, 0.0, -28.0);   // bottom center
  // mirror left
  shape.bezierCurveTo(-2.4, -28.0, -5.0, -27.6, -7.6, -26.2);
  shape.bezierCurveTo(-10.6, -24.4, -12.4, -20.0, -11.2, -15.0);
  shape.bezierCurveTo(-10.2, -10.0, -6.8, -7.6, -4.4, -7.0);
  shape.bezierCurveTo(-3.0, -5.6, -3.4, -2.8, -3.0, -0.4);
  shape.bezierCurveTo(-2.6, 2.4, -2.8, 4.8, -3.6, 6.2);
  shape.bezierCurveTo(-5.6, 6.6, -7.5, 8.5, -8.0, 11.0);
  shape.bezierCurveTo(-8.6, 14.5, -7.8, 18.0, -5.2, 21.6);
  shape.bezierCurveTo(-3.8, 23.5, -2.2, 24.2, 0, 24.2);

  // F-hole shape (cutout) — true italic-ƒ silhouette
  function makeFHolePath(side /* +1 or -1 */) {
    const p = new THREE.Path();
    // Drawn for right side; mirror via side
    const s = side;
    p.moveTo(s * 2.6, 1.8);
    p.bezierCurveTo(s * 3.1, 1.5, s * 3.2, 0.6, s * 2.9, -0.4);
    p.bezierCurveTo(s * 2.6, -1.4, s * 2.2, -2.3, s * 2.5, -3.5);
    p.bezierCurveTo(s * 2.8, -4.7, s * 3.4, -5.2, s * 3.0, -5.9);
    p.bezierCurveTo(s * 2.6, -6.6, s * 1.9, -6.2, s * 1.9, -5.5);
    p.bezierCurveTo(s * 1.9, -5.0, s * 2.3, -4.7, s * 2.3, -4.4);
    p.bezierCurveTo(s * 2.0, -3.3, s * 1.6, -2.2, s * 1.7, -0.8);
    p.bezierCurveTo(s * 1.8, 0.4, s * 2.0, 1.0, s * 1.7, 1.6);
    p.bezierCurveTo(s * 1.4, 2.2, s * 0.9, 2.0, s * 1.0, 1.4);
    p.bezierCurveTo(s * 1.1, 0.8, s * 1.5, 0.6, s * 1.6, 0.2);
    p.lineTo(s * 1.6, 0.2);
    p.bezierCurveTo(s * 1.7, -0.4, s * 1.6, -1.0, s * 1.4, -1.0);
    p.bezierCurveTo(s * 1.0, -1.0, s * 0.7, -0.4, s * 0.9, 0.4);
    p.bezierCurveTo(s * 1.1, 1.4, s * 2.0, 2.0, s * 2.6, 1.8);
    return p;
  }
  shape.holes.push(makeFHolePath(+1));
  shape.holes.push(makeFHolePath(-1));

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 4.2, bevelEnabled: true, bevelThickness: 1.6,
    bevelSize: 1.05, bevelSegments: 14, curveSegments: 64,
  });
  bodyGeo.translate(0, 0, -2.1);

  // Arching: the top and back plates are arched in the shader (see bodyMat),
  // not by moving vertices. An extruded cap only has vertices on its outline,
  // so lifting them tilted a few long flat triangles — the hard diagonal
  // shading break that used to cross the upper bout. The plates stay flat
  // (z = ±3.7) and every pixel gets the arch's true, smooth normal.
  bodyGeo.computeVertexNormals();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: woodTex,
    bumpMap: woodBump,
    bumpScale: 0.015,
    // Tuned over a 9-pose sweep (no white bloom blob, no milky wash): a
    // moderately sharp coat over a steeply arched plate (uArch below), little
    // environment reflection — the room is dark, the lights make the glints.
    roughness: 0.36,
    metalness: 0.05,
    clearcoat: 0.65,
    clearcoatRoughness: 0.16,
    sheen: 0.5,
    sheenColor: new THREE.Color(0xffa050),
    envMapIntensity: 0.4, // the studio softbox otherwise lays a milky film over the wood
  });
  // Plate arching, per pixel: surface z = ±(3.7 + A·(1 − (x/11)² − (y/26)²)),
  // so the normal is (2A·x/121, 2A·y/676, ±1) in violin space.
  // Arch height (top, back). A real violin's arching steepens toward the
  // edges; this steep a dome keeps highlights to compact, rolling glints.
  const archUniform = { value: new THREE.Vector2(2.4, 1.5) };
  bodyMat.onBeforeCompile = (shader) => {
    shader.uniforms.uArch = archUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vArchPos;
        varying vec3 vArchX;
        varying vec3 vArchY;
        varying vec3 vArchZ;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vArchPos = position;
        vArchX = normalMatrix * vec3(1.0, 0.0, 0.0);
        vArchY = normalMatrix * vec3(0.0, 1.0, 0.0);
        vArchZ = normalMatrix * vec3(0.0, 0.0, 1.0);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec2 uArch;
        varying vec3 vArchPos;
        varying vec3 vArchX;
        varying vec3 vArchY;
        varying vec3 vArchZ;`)
      .replace('#include <normal_fragment_maps>', `{
          vec3 zv = normalize(vArchZ);
          float facing = dot(normal, zv);          // +1 top plate, −1 back plate
          float r2 = vArchPos.x * vArchPos.x / 121.0 + vArchPos.y * vArchPos.y / 676.0;
          if (abs(facing) > 0.8 && r2 < 1.0) {
            float s = sign(facing);
            float amp = s > 0.0 ? uArch.x : uArch.y;
            vec3 nv = normalize(normalize(vArchX) * (2.0 * amp * vArchPos.x / 121.0)
                              + normalize(vArchY) * (2.0 * amp * vArchPos.y / 676.0)
                              + zv * s);
            normal = normalize(mix(normal, nv, smoothstep(0.8, 0.95, abs(facing))));
            nonPerturbedNormal = normal;   // the clearcoat arches too
          }
        }
        #include <normal_fragment_maps>`);
  };
  bodyMat.customProgramCacheKey = () => 'violin-arched-plates';
  // The ribs (sides) and f-hole insides
  const sideMat = new THREE.MeshPhysicalMaterial({
    color: 0x4a2008,
    roughness: 0.6,
    metalness: 0.0,
    clearcoat: 0.2,
  });

  // Array of materials: [0] = face/back, [1] = sides/extrusion
  const body = new THREE.Mesh(bodyGeo, [bodyMat, sideMat]);
  body.castShadow = true;
  violin.add(body);

  // ── Shadow Baffle: violin-silhouette plane sitting inside the body ─────
  // Previously a 24×55 rectangle — at oblique camera angles its corners poked
  // past the body's curved outline and showed as a black rectangle behind the
  // violin. Building it from the same body shape (no f-hole holes) makes it
  // impossible to ever extend outside the body silhouette. DoubleSide so it
  // backs *both* the front and back f-holes when the camera orbits.
  const baffleOutline = shape.getPoints(160);
  const baffleShape   = new THREE.Shape(baffleOutline);
  const baffleGeo     = new THREE.ShapeGeometry(baffleShape);
  baffleGeo.scale(0.96, 0.96, 1);
  const baffle = new THREE.Mesh(
    baffleGeo,
    new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide })
  );
  baffle.position.set(0, 0, 0);
  violin.add(baffle);

  // ── "Sanjeevani" gold-leaf engraving on the upper bout (maker's mark) ──
  function makeNameTex() {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 256;
    const g = c.getContext("2d");
    g.clearRect(0, 0, 1024, 256);
    const cx = 512, cy = 132;
    g.textAlign = "center";
    g.textBaseline = "middle";

    // warm halo behind the letters so it reads on dark varnish
    g.shadowColor = "rgba(255, 210, 120, 0.55)";
    g.shadowBlur = 28;
    g.font = "italic 600 138px 'Cormorant Garamond', 'EB Garamond', Garamond, serif";
    g.fillStyle = "rgba(245, 215, 130, 0.9)";
    g.fillText("Sanjeevani", cx, cy);

    // main gold-leaf fill with vertical sheen
    g.shadowBlur = 8;
    const grad = g.createLinearGradient(0, cy - 70, 0, cy + 70);
    grad.addColorStop(0.0, "#fff4c0");
    grad.addColorStop(0.45, "#f1c75a");
    grad.addColorStop(0.55, "#d49a1f");
    grad.addColorStop(1.0, "#7a4f0c");
    g.fillStyle = grad;
    g.fillText("Sanjeevani", cx, cy);

    // bright specular highlight along the top of the letterforms
    g.shadowBlur = 0;
    g.globalCompositeOperation = "source-atop";
    const hl = g.createLinearGradient(0, cy - 70, 0, cy);
    hl.addColorStop(0, "rgba(255,255,240,0.55)");
    hl.addColorStop(1, "rgba(255,255,240,0)");
    g.fillStyle = hl;
    g.fillRect(cx - 320, cy - 70, 640, 70);
    g.globalCompositeOperation = "source-over";

    // serif flourish dots flanking the name
    g.fillStyle = "rgba(241, 199, 90, 0.9)";
    g.font = "italic 300 56px 'Cormorant Garamond', serif";
    g.fillText("·", cx - 300, cy + 4);
    g.fillText("·", cx + 300, cy + 4);

    // hairline rules above and below
    g.strokeStyle = "rgba(241, 199, 90, 0.55)";
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(cx - 210, 36);  g.lineTo(cx + 210, 36);
    g.moveTo(cx - 210, 228); g.lineTo(cx + 210, 228);
    g.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }
  const nameTex = makeNameTex();
  const nameMat = new THREE.MeshBasicMaterial({
    map: nameTex,
    transparent: true,
    depthWrite: false,
    toneMapped: false, // keep the gold from getting crushed by ACES tone mapping
  });
  const nameMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(7.6, 1.9),
    nameMat
  );
  // Upper bout, between fingerboard end (y≈18.5) and f-holes (y≈+2);
  // top plate dome at this point is z≈2.55, so hover at 2.72 to avoid z-fight.
  nameMesh.position.set(0, 15.5, 2.72);
  nameMesh.renderOrder = 2;
  violin.add(nameMesh);

  // ── Background Instruments — Detailed Procedural Models ──
  const blackLacquer = new THREE.MeshPhysicalMaterial({
    color: 0x1a0f06, roughness: 0.2, metalness: 0.32,
    clearcoat: 0.8, clearcoatRoughness: 0.1,
    emissive: 0x2a1408, emissiveIntensity: 0.2,
    // the studio env map's cool "window" turned the piano lid pale blue
    envMapIntensity: 0.45,
  });
  const ivoryMat = new THREE.MeshPhysicalMaterial({
    color: 0xf3ead2, roughness: 0.48, metalness: 0.0,
    emissive: 0x2a1c08, emissiveIntensity: 0.03
  });
  const onyxMat = new THREE.MeshPhysicalMaterial({
    color: 0x050302, roughness: 0.24, metalness: 0.14,
    emissive: 0x100804, emissiveIntensity: 0.06
  });
  const woodMat = new THREE.MeshPhysicalMaterial({
    color: 0x6b3210, roughness: 0.64, metalness: 0.0,
    emissive: 0x3a1a08, emissiveIntensity: 0.18
  });
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xc9a227, roughness: 0.3, metalness: 0.72,
    emissive: 0x4a3400, emissiveIntensity: 0.16
  });
  const stringMat = new THREE.MeshPhysicalMaterial({
    color: 0xd0c8a0, roughness: 0.38, metalness: 0.6,
    emissive: 0x302818, emissiveIntensity: 0.06
  });

  // Background orchestra. Rest poses live on the groups; the animate
  // loop only adds a small weighted bob, then sinks the whole group on scroll.
  const ensemble = new THREE.Group();
  scene.add(ensemble);

  // ─── GRAND PIANO ───────────────────────────────────────────
  const piano = new THREE.Group();

  // Body: grand piano uses a curved lathe profile for the wing shape
  // We'll extrude a piano-shaped outline for the top-view silhouette
  const pianoBodyShape = new THREE.Shape();
  pianoBodyShape.moveTo(0, 0);
  pianoBodyShape.lineTo(14, 0);
  pianoBodyShape.bezierCurveTo(17, 0, 18, 2, 18, 5);
  pianoBodyShape.bezierCurveTo(18, 10, 16, 14, 12, 16);
  pianoBodyShape.bezierCurveTo(8, 18, 4, 17, 0, 14);
  pianoBodyShape.lineTo(0, 0);

  const pianoBodyGeo = new THREE.ExtrudeGeometry(pianoBodyShape, {
    depth: 6, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelSegments: 4, curveSegments: 32
  });
  const pianoBody = new THREE.Mesh(pianoBodyGeo, blackLacquer);
  pianoBody.rotation.x = -Math.PI / 2;
  pianoBody.position.set(-9, 7, 8);
  piano.add(pianoBody);

  // Lid (propped open at angle)
  const lidShape = new THREE.Shape();
  lidShape.moveTo(0, 0); lidShape.lineTo(14, 0);
  lidShape.bezierCurveTo(17, 0, 18, 2, 18, 5);
  lidShape.bezierCurveTo(18, 10, 16, 14, 12, 16);
  lidShape.bezierCurveTo(8, 18, 4, 17, 0, 14);
  lidShape.lineTo(0, 0);
  const lidGeo = new THREE.ExtrudeGeometry(lidShape, {
    depth: 0.4, bevelEnabled: false, curveSegments: 32
  });
  const lid = new THREE.Mesh(lidGeo, blackLacquer);
  lid.rotation.x = -Math.PI / 2 + 0.55; // propped open ~32 degrees
  lid.position.set(-9, 13.5, 8);
  piano.add(lid);

  // Lid prop stick
  const propGeo = new THREE.CylinderGeometry(0.12, 0.12, 10, 8);
  const prop = new THREE.Mesh(propGeo, blackLacquer);
  prop.position.set(4, 13, -2);
  prop.rotation.z = 0.3;
  piano.add(prop);

  // Keys (white keys across the keyboard)
  const keyboardGroup = new THREE.Group();
  const WHITE_KEYS = 28;
  for (let i = 0; i < WHITE_KEYS; i++) {
    const wk = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.4, 3.2), ivoryMat);
    wk.position.set(i * 0.5 - (WHITE_KEYS * 0.5 * 0.5) + 0.25, 7.2, 9.5);
    keyboardGroup.add(wk);
  }
  // Black keys (sharps/flats)
  const blackKeyPattern = [1, 1, 0, 1, 1, 1, 0]; // relative to white keys
  let bkIdx = 0;
  for (let i = 0; i < WHITE_KEYS - 1; i++) {
    if (blackKeyPattern[i % 7]) {
      const bk = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.55, 1.8), onyxMat);
      bk.position.set(i * 0.5 - (WHITE_KEYS * 0.5 * 0.5) + 0.5, 7.6, 8.4);
      keyboardGroup.add(bk);
    }
  }
  piano.add(keyboardGroup);

  // Keyboard fallboard (flat piece above keys)
  const fallboard = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.4, 1.2), blackLacquer);
  fallboard.position.set(0, 7.5, 7.2);
  piano.add(fallboard);

  // Three legs (height 7, touching the body at Y=7)
  const legGeo = new THREE.CylinderGeometry(0.5, 0.4, 7, 12);
  [[-8, 3.5, -8], [8, 3.5, -8], [0, 3.5, 8]].forEach(([x, y, z]) => {
    const leg = new THREE.Mesh(legGeo, blackLacquer);
    leg.position.set(x, y, z);
    piano.add(leg);
  });

  // Three pedals
  const pedalGeo = new THREE.BoxGeometry(0.8, 0.3, 1.8);
  [-1, 0, 1].forEach((i) => {
    const pedal = new THREE.Mesh(pedalGeo, goldMat);
    pedal.position.set(i * 1.2, 0.8, -6.5);
    pedal.rotation.x = 0.3;
    piano.add(pedal);
  });

  // Pedal lyre (frame holding pedals)
  const lyreGeo = new THREE.BoxGeometry(4, 6.2, 0.4);
  const lyre = new THREE.Mesh(lyreGeo, blackLacquer);
  lyre.position.set(0, 3.9, -6.8);
  piano.add(lyre);

  // Music stand / desk
  const deskGeo = new THREE.BoxGeometry(10, 5, 0.3);
  const desk = new THREE.Mesh(deskGeo, blackLacquer);
  desk.position.set(2, 16, 2);
  desk.rotation.x = 0.25;
  piano.add(desk);

  piano.position.set(-48, -12, -34);
  piano.rotation.set(0, 0.62, 0);
  piano.scale.setScalar(0.92);
  ensemble.add(piano);

  // ─── ACOUSTIC GUITAR ────────────────────────────────────────
  const guitar = new THREE.Group();

  // Lower bout (bigger round part) — lathe
  const lowerBoutPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(3, 0.5),
    new THREE.Vector2(5.5, 2),
    new THREE.Vector2(7, 5),
    new THREE.Vector2(7.2, 8),
    new THREE.Vector2(7, 11),
    new THREE.Vector2(5.5, 13),
    new THREE.Vector2(3, 14.5),
    new THREE.Vector2(0, 15),
  ];
  const lowerBoutGeo = new THREE.LatheGeometry(lowerBoutPts, 48);
  const lowerBout = new THREE.Mesh(lowerBoutGeo, woodMat);
  lowerBout.position.y = -15;
  guitar.add(lowerBout);

  // Upper bout (smaller round part)
  const upperBoutPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(2.5, 0.5),
    new THREE.Vector2(4.5, 2),
    new THREE.Vector2(5.5, 5),
    new THREE.Vector2(5.3, 8),
    new THREE.Vector2(4.5, 10),
    new THREE.Vector2(2.5, 11.5),
    new THREE.Vector2(0, 12),
  ];
  const upperBoutGeo = new THREE.LatheGeometry(upperBoutPts, 48);
  const upperBout = new THREE.Mesh(upperBoutGeo, woodMat);
  upperBout.position.y = 0;
  guitar.add(upperBout);

  // Waist connector
  const waistGeo = new THREE.CylinderGeometry(3.2, 3.8, 2.5, 32);
  const waist = new THREE.Mesh(waistGeo, woodMat);
  waist.position.y = -1.5;
  guitar.add(waist);

  // Soundhole
  const sholeRing = new THREE.Mesh(
    new THREE.RingGeometry(1.8, 2.4, 48),
    new THREE.MeshPhysicalMaterial({ color: 0xc9a227, roughness: 0.3, emissive: 0x8B6914, emissiveIntensity: 0.6, side: THREE.DoubleSide })
  );
  sholeRing.rotation.x = -Math.PI / 2;
  sholeRing.position.set(0, 0.3, -4.5);
  guitar.add(sholeRing);

  // Soundhole dark circle
  const sholeDark = new THREE.Mesh(
    new THREE.CircleGeometry(1.8, 48),
    new THREE.MeshPhysicalMaterial({ color: 0x050302, emissive: 0x000000, side: THREE.DoubleSide })
  );
  sholeDark.rotation.x = -Math.PI / 2;
  sholeDark.position.set(0, 0.32, -4.5);
  guitar.add(sholeDark);

  // Neck
  const guitarNeck = new THREE.Mesh(new THREE.BoxGeometry(2.0, 26, 1.4), woodMat);
  guitarNeck.position.y = 22;
  guitar.add(guitarNeck);

  // Fretboard (darker wood overlay on neck)
  const guitarFretboard = new THREE.Mesh(new THREE.BoxGeometry(1.9, 24, 0.5), onyxMat);
  guitarFretboard.position.set(0, 22, 0.5);
  guitar.add(guitarFretboard);

  // Frets (thin silver bars across neck)
  for (let i = 0; i < 12; i++) {
    const fret = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.2, 0.4), stringMat);
    fret.position.set(0, 11 + i * 1.8, 0.7);
    guitar.add(fret);
  }

  // Headstock
  const headstock = new THREE.Mesh(new THREE.BoxGeometry(2.6, 4.5, 1.2), woodMat);
  headstock.position.y = 36;
  guitar.add(headstock);

  // 6 tuning pegs (3 per side)
  [-1, 0, 1].forEach((row) => {
    [-1, 1].forEach((side) => {
      const pegBase = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.8, 10), goldMat);
      pegBase.rotation.z = Math.PI / 2;
      pegBase.position.set(side * 1.4, 34.5 + row * 1.4, 0);
      guitar.add(pegBase);
      const pegKnob = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), goldMat);
      pegKnob.position.set(side * 2.2, 34.5 + row * 1.4, 0);
      guitar.add(pegKnob);
    });
  });

  // Bridge
  const guitarBridge = new THREE.Mesh(new THREE.BoxGeometry(4, 0.6, 1.2), onyxMat);
  guitarBridge.position.set(0, -10, -0.5);
  guitar.add(guitarBridge);

  // 6 guitar strings
  for (let i = 0; i < 6; i++) {
    const strGeo = new THREE.CylinderGeometry(0.035 + i * 0.01, 0.035 + i * 0.01, 50, 6);
    const str = new THREE.Mesh(strGeo, stringMat);
    str.position.set((i - 2.5) * 0.32, 10, 0.25);
    guitar.add(str);
  }

  guitar.position.set(66, 2, -42);
  guitar.rotation.set(0.02, -0.42, 0);
  guitar.scale.setScalar(0.55);
  ensemble.add(guitar);

  // ─── TUNING FORK (enhanced) ─────────────────────────────────
  const forkGrp = new THREE.Group();
  const fHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 8, 16), blackLacquer);
  fHandle.position.y = -4; forkGrp.add(fHandle);
  const fBase = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.2, 20), blackLacquer);
  fBase.position.y = 0.4; forkGrp.add(fBase);
  // U-shaped tines built with a curved tube. Polished steel with its own
  // material: it glows warm while ringing in sympathy with an A (see onNoteVisual).
  const forkSteel = new THREE.MeshPhysicalMaterial({
    color: 0xb9b6ae, metalness: 0.92, roughness: 0.26, clearcoat: 0.3,
    emissive: 0xffc46b, emissiveIntensity: 0,
  });
  const forkTines = [];
  for (const side of [-1, 1]) {
    const tinePts = [];
    for (let t = 0; t <= 40; t++) {
      const a = (t / 40) * Math.PI;
      tinePts.push(new THREE.Vector3(side * (0.6 + Math.sin(a) * 0.3), 1 + Math.cos(a) * 6 + 6, 0));
    }
    const tineCurve = new THREE.CatmullRomCurve3(tinePts);
    const tineGeo = new THREE.TubeGeometry(tineCurve, 40, 0.38, 10, false);
    const tine = new THREE.Mesh(tineGeo, forkSteel);
    tine.userData.keep = true;
    tine.userData.side = side;
    forkTines.push(tine);
    forkGrp.add(tine);
  }
  forkGrp.position.set(-26, 16, -38);
  forkGrp.rotation.set(0, 0.2, 0);
  forkGrp.scale.setScalar(0.8);
  ensemble.add(forkGrp);

  // ─── METRONOME (enhanced pyramid shape) ─────────────────────
  const metro = new THREE.Group();
  // Main body: tapered box like a real metronome
  const mBodyShape = new THREE.Shape();
  mBodyShape.moveTo(-3, 0); mBodyShape.lineTo(3, 0);
  mBodyShape.lineTo(2, 12); mBodyShape.lineTo(-2, 12); mBodyShape.lineTo(-3, 0);
  const mBodyGeo = new THREE.ExtrudeGeometry(mBodyShape, { depth: 4, bevelEnabled: true, bevelSize: 0.3, bevelSegments: 3 });
  const mBody = new THREE.Mesh(mBodyGeo, blackLacquer);
  mBody.position.set(0, 0, -2);
  metro.add(mBody);
  // Window (tempo marking window)
  const mWindow = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.5, 0.3), ivoryMat);
  mWindow.position.set(0, 5, 2.1);
  metro.add(mWindow);
  // Pendulum rod
  // Pivot at the top of the rod so the swing hangs like a real pendulum.
  const mRod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 11, 0.18), blackLacquer);
  mRod.geometry.translate(0, -5.5, 0);
  mRod.position.set(0, 11.2, 2.25);
  metro.add(mRod);
  const mBob = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 0.8), goldMat);
  mBob.position.set(0, -8.2, 0);
  mRod.add(mBob);
  // Feet
  [-2, 2].forEach(x => {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 4.5), blackLacquer);
    foot.position.set(x, -0.3, 0);
    metro.add(foot);
  });
  metro.position.set(20, -8, -40);
  metro.rotation.set(0, -0.28, 0);
  metro.scale.setScalar(0.9);
  ensemble.add(metro);

  // ─── ELECTRIC GUITAR (Stratocaster-style, candy-apple red) ────
  // Sits high-left, well clear of the piano at (-42, -10, -18).
  const eguitar = new THREE.Group();

  // Body — offset double cutaway (Strat silhouette)
  const egBodyShape = new THREE.Shape();
  egBodyShape.moveTo(0, -10);
  egBodyShape.bezierCurveTo(4.2, -10, 7.0, -7.6, 7.0, -3.6);
  egBodyShape.bezierCurveTo(7.0, 0.5, 5.6, 3.4, 4.6, 5.0);
  egBodyShape.bezierCurveTo(3.6, 6.4, 3.0, 7.6, 3.8, 9.2);
  egBodyShape.bezierCurveTo(4.8, 11.4, 5.4, 12.6, 4.4, 13.6);
  egBodyShape.bezierCurveTo(3.4, 14.2, 2.0, 14.2, 1.0, 13.4);
  egBodyShape.lineTo(0.7, 12.2);
  egBodyShape.lineTo(-0.7, 12.2);
  egBodyShape.lineTo(-1.0, 13.4);
  egBodyShape.bezierCurveTo(-2.6, 14.4, -5.4, 14.0, -7.2, 12.0);
  egBodyShape.bezierCurveTo(-8.6, 9.8, -7.0, 7.4, -5.4, 6.2);
  egBodyShape.bezierCurveTo(-6.4, 5.0, -7.2, 3.0, -7.2, 0.0);
  egBodyShape.bezierCurveTo(-7.2, -4.0, -4.2, -10, 0, -10);

  const egBodyGeo = new THREE.ExtrudeGeometry(egBodyShape, {
    depth: 1.8, bevelEnabled: true, bevelThickness: 0.45, bevelSize: 0.40, bevelSegments: 5, curveSegments: 32,
  });
  egBodyGeo.translate(0, 0, -0.9);
  const egBody = new THREE.Mesh(egBodyGeo, new THREE.MeshPhysicalMaterial({
    color: 0xc4001d, metalness: 0.25, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.05,
    sheen: 0.5, sheenColor: 0xff5070,
  }));
  eguitar.add(egBody);

  // Pickguard — pearloid cream, scooped for the 3 pickups
  const pgShape = new THREE.Shape();
  pgShape.moveTo(-5.0, 4.5);
  pgShape.bezierCurveTo(-5.4, 7.0, -3.4, 8.6, -1.0, 8.8);
  pgShape.bezierCurveTo(1.6, 8.8, 3.4, 7.4, 4.2, 6.0);
  pgShape.bezierCurveTo(5.0, 3.4, 5.0, -1.0, 4.0, -3.6);
  pgShape.bezierCurveTo(3.0, -5.4, 0.6, -5.6, -0.8, -4.6);
  pgShape.bezierCurveTo(-2.8, -3.4, -4.4, 0.4, -5.0, 4.5);
  const pgGeo = new THREE.ExtrudeGeometry(pgShape, { depth: 0.18, bevelEnabled: false, curveSegments: 24 });
  pgGeo.translate(0, 0, 0.92);
  const pickguard = new THREE.Mesh(pgGeo, new THREE.MeshPhysicalMaterial({
    color: 0xf4ecd0, metalness: 0.08, roughness: 0.32, clearcoat: 0.6, sheen: 0.4, sheenColor: 0xfff8dc,
  }));
  eguitar.add(pickguard);

  // 3 single-coil pickups
  for (let i = 0; i < 3; i++) {
    const py = 5.4 - i * 3.6;
    const pup = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.85, 0.28),
      new THREE.MeshPhysicalMaterial({ color: 0x0a0a08, roughness: 0.55, metalness: 0.12 })
    );
    pup.position.set(-0.4, py, 1.10);
    eguitar.add(pup);
    // 6 pole pieces per pickup
    for (let p = 0; p < 6; p++) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.42, 8),
        new THREE.MeshPhysicalMaterial({ color: 0xc8c8c0, metalness: 0.95, roughness: 0.22 })
      );
      pole.rotation.x = Math.PI / 2;
      pole.position.set(-0.4 + (p - 2.5) * 0.46, py, 1.26);
      eguitar.add(pole);
    }
  }

  // 3 control knobs (volume / tone / tone)
  for (let k = 0; k < 3; k++) {
    const knob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.30, 0.42, 16),
      new THREE.MeshPhysicalMaterial({ color: 0xf4ecd0, metalness: 0.08, roughness: 0.28, clearcoat: 0.5 })
    );
    knob.rotation.x = Math.PI / 2;
    knob.position.set(2.4 - k * 0.5, -2.4 - k * 1.0, 1.24);
    eguitar.add(knob);
    // tiny gold indicator line on each knob
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.32, 0.05),
      new THREE.MeshPhysicalMaterial({ color: 0xc9a227, metalness: 0.9, roughness: 0.25 })
    );
    tick.position.copy(knob.position);
    tick.position.z = 1.40;
    eguitar.add(tick);
  }

  // 5-way pickup selector switch
  const swPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 1.5, 0.08),
    new THREE.MeshPhysicalMaterial({ color: 0xb8b8b8, metalness: 0.92, roughness: 0.25 })
  );
  swPlate.position.set(3.4, 0.8, 1.04);
  eguitar.add(swPlate);
  const swLever = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.95, 8),
    new THREE.MeshPhysicalMaterial({ color: 0xf4ecd0, metalness: 0.1, roughness: 0.3 })
  );
  swLever.position.set(3.4, 0.8, 1.45);
  eguitar.add(swLever);

  // Tremolo bridge plate
  const tremPlate = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 1.4, 0.18),
    new THREE.MeshPhysicalMaterial({ color: 0xcccccc, metalness: 0.95, roughness: 0.22 })
  );
  tremPlate.position.set(-0.4, -6.2, 1.08);
  eguitar.add(tremPlate);
  // 6 saddles
  for (let s = 0; s < 6; s++) {
    const saddle = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.55, 0.35),
      new THREE.MeshPhysicalMaterial({ color: 0xdddddd, metalness: 0.95, roughness: 0.18 })
    );
    saddle.position.set(-0.4 + (s - 2.5) * 0.46, -5.85, 1.25);
    eguitar.add(saddle);
  }
  // Tremolo arm
  const tremArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 6.5, 10),
    new THREE.MeshPhysicalMaterial({ color: 0xcccccc, metalness: 0.95, roughness: 0.22 })
  );
  tremArm.position.set(-3.4, -8.4, 1.35);
  tremArm.rotation.z = 0.55;
  eguitar.add(tremArm);
  const tremTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 10),
    new THREE.MeshPhysicalMaterial({ color: 0xf4ecd0, metalness: 0.1, roughness: 0.3 })
  );
  tremTip.position.set(-5.4, -10.0, 1.35);
  eguitar.add(tremTip);

  // Output jack (recessed into the lower bout side)
  const jack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.38, 0.55, 16),
    new THREE.MeshPhysicalMaterial({ color: 0xc8c8c8, metalness: 0.95, roughness: 0.22 })
  );
  jack.rotation.z = Math.PI / 2;
  jack.position.set(7.1, -5.0, 0);
  eguitar.add(jack);

  // Neck — maple
  const eNeck = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 21, 0.85),
    new THREE.MeshPhysicalMaterial({ color: 0xd9a070, roughness: 0.32, metalness: 0.05, clearcoat: 0.5 })
  );
  eNeck.position.set(0, 23, 0.55);
  eguitar.add(eNeck);
  // Fretboard — rosewood
  const eFretboard = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 20.5, 0.3),
    new THREE.MeshPhysicalMaterial({ color: 0x2a1408, roughness: 0.5, metalness: 0.05 })
  );
  eFretboard.position.set(0, 23, 1.02);
  eguitar.add(eFretboard);
  // 22 frets
  for (let f = 0; f < 22; f++) {
    const fret = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.07, 0.36),
      new THREE.MeshPhysicalMaterial({ color: 0xdddddd, metalness: 0.95, roughness: 0.2 })
    );
    fret.position.set(0, 13 + f * 0.9, 1.18);
    eguitar.add(fret);
  }
  // Dot inlays (ivory) — 3rd, 5th, 7th, 9th, 12th (double), 15th, 17th, 19th frets
  [3, 5, 7, 9, 15, 17, 19].forEach((pos) => {
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.13, 16),
      new THREE.MeshBasicMaterial({ color: 0xf2e8d5 })
    );
    dot.rotation.x = -Math.PI / 2;
    dot.position.set(0, 13.45 + pos * 0.9, 1.19);
    eguitar.add(dot);
  });
  // 12th fret — double dot
  for (const x of [-0.42, 0.42]) {
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.13, 16),
      new THREE.MeshBasicMaterial({ color: 0xf2e8d5 })
    );
    dot.rotation.x = -Math.PI / 2;
    dot.position.set(x, 13.45 + 12 * 0.9, 1.19);
    eguitar.add(dot);
  }

  // Headstock — Strat-style asymmetric
  const headShape = new THREE.Shape();
  headShape.moveTo(-1.4, 0);
  headShape.bezierCurveTo(-1.5, 1.4, -1.75, 3.0, -1.3, 4.4);
  headShape.bezierCurveTo(-0.9, 5.6, -0.2, 6.0, 0.6, 5.8);
  headShape.bezierCurveTo(1.3, 5.4, 1.6, 4.6, 1.65, 3.4);
  headShape.bezierCurveTo(1.65, 2.0, 1.5, 0.5, 1.4, 0);
  headShape.lineTo(-1.4, 0);
  const headGeo = new THREE.ExtrudeGeometry(headShape, {
    depth: 0.45, bevelEnabled: true, bevelSize: 0.1, bevelSegments: 3, curveSegments: 20,
  });
  const headstockE = new THREE.Mesh(headGeo, new THREE.MeshPhysicalMaterial({
    color: 0xd9a070, roughness: 0.32, metalness: 0.05, clearcoat: 0.5,
  }));
  headstockE.position.set(0, 33.6, 0.55);
  eguitar.add(headstockE);

  // 6 in-line tuning pegs (Strat-style on the upper edge)
  for (let t = 0; t < 6; t++) {
    const peg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.55, 12),
      new THREE.MeshPhysicalMaterial({ color: 0xcccccc, metalness: 0.95, roughness: 0.2 })
    );
    peg.position.set(-1.0 + t * 0.45, 35.0 + t * 0.18, 1.05);
    eguitar.add(peg);
    const pegButton = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.18, 0.22),
      new THREE.MeshPhysicalMaterial({ color: 0xdddddd, metalness: 0.95, roughness: 0.2 })
    );
    pegButton.position.set(peg.position.x, peg.position.y, 1.55);
    eguitar.add(pegButton);
  }

  // 6 strings (bridge → nut)
  for (let i = 0; i < 6; i++) {
    const sGeo = new THREE.CylinderGeometry(0.038 + i * 0.010, 0.038 + i * 0.010, 40, 6);
    const sMesh = new THREE.Mesh(sGeo, new THREE.MeshPhysicalMaterial({
      color: 0xe2dcc7, metalness: 0.95, roughness: 0.22,
    }));
    sMesh.position.set((i - 2.5) * 0.27, 14, 1.32);
    eguitar.add(sMesh);
  }

  // Far upper-left placement — well separated from piano (-42, -10, -18)
  eguitar.position.set(-72, 8, -48);
  eguitar.rotation.set(0, 0.42, 0.08);
  eguitar.scale.setScalar(0.6);
  ensemble.add(eguitar);

  // ─── SHEET MUSIC STAND (elegant tripod with sheet on top) ─────
  const standGrp = new THREE.Group();
  // tripod pole
  const standPole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 28, 12), blackLacquer);
  standPole.position.y = 0; standGrp.add(standPole);
  // tripod feet (3)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 7, 8), blackLacquer);
    foot.rotation.z = 0.5;
    foot.position.set(Math.cos(a) * 2.8, -13, Math.sin(a) * 2.8);
    foot.rotation.y = -a;
    foot.rotation.x = 0.65;
    standGrp.add(foot);
  }
  // music tray frame
  const trayFrame = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, 0.6), goldMat);
  trayFrame.position.y = 13;
  standGrp.add(trayFrame);
  // sheet music (tilted ivory rectangle)
  const sheetMat = new THREE.MeshPhysicalMaterial({ color: 0xf4ecd8, emissive: 0x3a3018, emissiveIntensity: 0.04, roughness: 0.86, side: THREE.DoubleSide });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(13, 10), sheetMat);
  sheet.position.set(0, 18, -1.3);
  sheet.rotation.x = -0.35;
  sheet.userData.keep = true; // flutters in the idle loop
  standGrp.add(sheet);
  // staff lines on sheet (5 horizontal gold lines)
  for (let i = 0; i < 5; i++) {
    const line = new THREE.Mesh(
      new THREE.BoxGeometry(11, 0.05, 0.02),
      new THREE.MeshBasicMaterial({ color: 0x6e5616 })
    );
    line.position.set(0, 19 + i * 0.4 - 1, -1.2);
    line.rotation.x = -0.35;
    standGrp.add(line);
  }
  standGrp.position.set(36, -8, -36);
  standGrp.rotation.set(0, -0.35, 0);
  standGrp.scale.setScalar(0.78);
  ensemble.add(standGrp);

  // ─── GRAND HARP (large triangular harp on far right) ──────────
  const harp = new THREE.Group();
  // soundboard (vertical pillar, tapered)
  const harpBoardShape = new THREE.Shape();
  harpBoardShape.moveTo(-1.2, -22);
  harpBoardShape.lineTo(1.8, -22);
  harpBoardShape.lineTo(2.2, 20);
  harpBoardShape.lineTo(-0.6, 20);
  harpBoardShape.lineTo(-1.2, -22);
  const harpBoardGeo = new THREE.ExtrudeGeometry(harpBoardShape, { depth: 2.6, bevelEnabled: true, bevelSize: 0.3, bevelSegments: 3 });
  harpBoardGeo.translate(0, 0, -1.3);
  const harpBoard = new THREE.Mesh(harpBoardGeo, new THREE.MeshPhysicalMaterial({
    color: 0x6b3818, roughness: 0.5, metalness: 0.05, clearcoat: 0.4, sheen: 0.3, sheenColor: 0xc9a227,
  }));
  harp.add(harpBoard);
  // gold-leaf decorative top crown (the curved arm)
  const harpCrownPts = [];
  for (let t = 0; t <= 60; t++) {
    const u = t / 60;
    harpCrownPts.push(new THREE.Vector3(
      0 - u * 16,
      20 - u * 6 + Math.sin(u * Math.PI) * 6,
      0
    ));
  }
  const harpCrownGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(harpCrownPts), 60, 0.9, 12, false);
  const harpCrown = new THREE.Mesh(harpCrownGeo, new THREE.MeshPhysicalMaterial({
    color: 0xc9a227, metalness: 0.95, roughness: 0.2, clearcoat: 0.8,
  }));
  harp.add(harpCrown);
  // pillar (front vertical column with gold ornament)
  const harpPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 42, 14), new THREE.MeshPhysicalMaterial({
    color: 0x4a2008, roughness: 0.5, metalness: 0.1,
  }));
  harpPillar.position.set(-16, -1, 0);
  harpPillar.rotation.z = 0.18;
  harp.add(harpPillar);
  // Strings: one merged mesh (was 28 meshes, 28 materials, 28 draw calls).
  // Tuned to C major from C2 (long, i = 0) upward. Each vertex keeps its
  // string's index in `aStr`, so the shader can make one string ring in
  // sympathy when the violin sounds its pitch (harpRing[i] = 0..1).
  const HARP_N = 28;
  const DIATONIC = [0, 2, 4, 5, 7, 9, 11];
  const harpPitch = [];
  const harpRing = new Float32Array(HARP_N);
  const harpGeos = [];
  const placer = new THREE.Object3D();
  for (let i = 0; i < HARP_N; i++) {
    const u = i / (HARP_N - 1);
    const top = new THREE.Vector3(-u * 15.5, 19 - u * 5, 0.6);
    const bot = new THREE.Vector3(-u * 1.5, -20 + u * 1.5, 0.6);
    const mid = new THREE.Vector3((top.x + bot.x) / 2, (top.y + bot.y) / 2, 0.6);
    const len = top.distanceTo(bot);
    // 10 height segments so the string can actually bend when it rings
    const sg = new THREE.CylinderGeometry(0.045, 0.045, len, 6, 10);
    placer.position.copy(mid);
    placer.rotation.set(0, 0, 0);
    placer.lookAt(top);
    placer.rotateX(Math.PI / 2);
    placer.updateMatrix();
    sg.applyMatrix4(placer.matrix);
    sg.setAttribute('aStr', new THREE.BufferAttribute(new Float32Array(sg.attributes.position.count).fill(i), 1));
    harpGeos.push(sg);
    harpPitch.push(65.406 * Math.pow(2, Math.floor(i / 7) + DIATONIC[i % 7] / 12));
  }
  const harpStringMat = new THREE.MeshPhysicalMaterial({
    color: 0xe8c862, metalness: 0.9, roughness: 0.25, emissive: 0x6e5616, emissiveIntensity: 0.2,
  });
  const harpUniforms = { uHarp: { value: harpRing }, uTime: { value: 0 } };
  harpStringMat.onBeforeCompile = (shader) => {
    shader.uniforms.uHarp = harpUniforms.uHarp;
    shader.uniforms.uTime = harpUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aStr;
        uniform float uHarp[${HARP_N}];
        uniform float uTime;
        varying float vRing;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ring = uHarp[int(aStr + 0.5)];
        float bend = sin(PI * uv.y);           // fundamental mode shape
        transformed.x += ring * 0.3 * bend * sin(uTime * (30.0 - aStr * 0.5) + aStr * 1.7);
        vRing = ring * bend;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n        varying float vRing;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.78, 0.36) * vRing * 1.5;`);
  };
  harpStringMat.customProgramCacheKey = () => 'harp-sympathetic-strings';
  const harpStrings = new THREE.Mesh(mergeGeometries(harpGeos), harpStringMat);
  harpGeos.forEach((g) => g.dispose());
  harpStrings.userData.keep = true;
  harp.add(harpStrings);
  // base (wider foot)
  const harpBase = new THREE.Mesh(new THREE.BoxGeometry(20, 1.6, 4), new THREE.MeshPhysicalMaterial({ color: 0x4a2008, roughness: 0.5, metalness: 0.05 }));
  harpBase.position.set(-8, -23, 0);
  harp.add(harpBase);
  harp.position.set(52, 4, -46);
  harp.rotation.set(0, -0.38, 0);
  harp.scale.setScalar(0.58);
  ensemble.add(harp);

  // ─── FLUTE — cylinder axis is local +Y. A Z rotation of π/2 lays it
  // along world X so the camera on +Z sees the side, not a hairline.
  const fluteGrp = new THREE.Group();
  // Brushed silver. The old polished settings mirrored the studio softbox
  // and rendered as a solid white bar; this keeps a highlight but holds detail.
  const fluteSilver = new THREE.MeshPhysicalMaterial({
    color: 0xa9abb3, metalness: 0.9, roughness: 0.46, clearcoat: 0.15,
    envMapIntensity: 0.5,
  });
  const fluteBody = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.05, 20, 24), fluteSilver);
  fluteGrp.add(fluteBody);
  const fluteKeys = new THREE.MeshPhysicalMaterial({ color: 0x1c1c22, metalness: 0.7, roughness: 0.4 });
  for (let i = 0; i < 7; i++) {
    const key = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.16, 8, 20), fluteKeys);
    key.rotation.x = Math.PI / 2;
    key.position.y = -8.2 + i * 2.35;
    fluteGrp.add(key);
  }
  const fluteHead = new THREE.Mesh(
    new THREE.CylinderGeometry(1.28, 1.12, 3.2, 24),
    fluteSilver
  );
  fluteHead.position.y = 11.4;
  fluteGrp.add(fluteHead);
  // Left of the violin neck, above the piano. World span is about x −43…−25.
  fluteGrp.position.set(-34, 24, -24);
  fluteGrp.rotation.set(0.08, 0.25, Math.PI / 2);
  fluteGrp.scale.setScalar(0.95);
  ensemble.add(fluteGrp);

  // ─── TABLA (Indian classical drum pair — personal touch) ──────
  const tablaGrp = new THREE.Group();
  // Right drum (smaller, higher pitch) — "dayan"
  const dayanShell = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 2.0, 6.5, 24),
    new THREE.MeshPhysicalMaterial({ color: 0x6b3818, roughness: 0.45, metalness: 0.08, clearcoat: 0.5 })
  );
  dayanShell.position.set(3.5, 0, 0); tablaGrp.add(dayanShell);
  // black drumhead patch (syahi)
  const dayanHead = new THREE.Mesh(
    new THREE.CylinderGeometry(2.45, 2.45, 0.18, 24),
    new THREE.MeshPhysicalMaterial({ color: 0xf2e2c0, roughness: 0.65 })
  );
  dayanHead.position.set(3.5, 3.4, 0); tablaGrp.add(dayanHead);
  const dayanSyahi = new THREE.Mesh(
    new THREE.CircleGeometry(1.0, 24),
    new THREE.MeshPhysicalMaterial({ color: 0x0a0805, roughness: 0.4 })
  );
  dayanSyahi.rotation.x = -Math.PI / 2;
  dayanSyahi.position.set(3.5, 3.50, 0); tablaGrp.add(dayanSyahi);
  // Left drum (larger, lower pitch) — "bayan", brass/copper
  const bayanShell = new THREE.Mesh(
    new THREE.CylinderGeometry(2.9, 2.6, 5.0, 28),
    new THREE.MeshPhysicalMaterial({ color: 0xc97a3c, metalness: 0.85, roughness: 0.28, clearcoat: 0.6 })
  );
  bayanShell.position.set(-3.5, -0.5, 0); tablaGrp.add(bayanShell);
  const bayanHead = new THREE.Mesh(
    new THREE.CylinderGeometry(2.95, 2.95, 0.18, 28),
    new THREE.MeshPhysicalMaterial({ color: 0xf2e2c0, roughness: 0.65 })
  );
  bayanHead.position.set(-3.5, 2.1, 0); tablaGrp.add(bayanHead);
  const bayanSyahi = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 24),
    new THREE.MeshPhysicalMaterial({ color: 0x0a0805, roughness: 0.4 })
  );
  bayanSyahi.rotation.x = -Math.PI / 2;
  bayanSyahi.position.set(-2.8, 2.20, 0); tablaGrp.add(bayanSyahi);
  // Lacing (gold cords around each shell — abstracted as gold ring bands)
  for (const x of [3.5, -3.5]) {
    for (const y of [1.5, 0, -1.5]) {
      const lace = new THREE.Mesh(
        new THREE.TorusGeometry(x > 0 ? 2.4 : 2.85, 0.08, 6, 20),
        new THREE.MeshPhysicalMaterial({ color: 0xc9a227, metalness: 0.9, roughness: 0.25 })
      );
      lace.rotation.x = Math.PI / 2;
      lace.position.set(x, y, 0);
      tablaGrp.add(lace);
    }
  }
  // Drumheads move (membrane thump), so they stay separate meshes.
  const tablaHeads = [
    { head: dayanHead, patch: dayanSyahi, y: dayanHead.position.y, py: dayanSyahi.position.y, s: { x: 0, v: 0 } },
    { head: bayanHead, patch: bayanSyahi, y: bayanHead.position.y, py: bayanSyahi.position.y, s: { x: 0, v: 0 } },
  ];
  for (const d of tablaHeads) { d.head.userData.keep = true; d.patch.userData.keep = true; }
  tablaGrp.position.set(42, -14, -28);
  tablaGrp.rotation.set(0.05, -0.3, 0);
  tablaGrp.scale.setScalar(0.78);
  ensemble.add(tablaGrp);

  // ── Draw-call diet for the ensemble (see mergeStaticMeshes) ──
  const keepFlag = (o) => !!o.userData.keep;
  shareMaterials(ensemble, keepFlag);
  mergeStaticMeshes(ensemble, keepFlag);


  // ── Purfling: gold-line inlay tracing the body outline ──
  function makePurflingLine(z) {
    const pts = shape.getPoints(220);
    const arr = new Float32Array(pts.length * 3);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      // shrink slightly inward toward center
      const k = 0.95;
      arr[i * 3 + 0] = p.x * k;
      arr[i * 3 + 1] = p.y * k;
      arr[i * 3 + 2] = z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    return g;
  }
  const purflingTop = new THREE.LineLoop(
    makePurflingLine(3.75),
    new THREE.LineBasicMaterial({ color: 0xd9b94a, transparent: true, opacity: 0.85 })
  );
  violin.add(purflingTop);
  const purflingBack = new THREE.LineLoop(
    makePurflingLine(-3.75),
    new THREE.LineBasicMaterial({ color: 0x8a6a1a, transparent: true, opacity: 0.4 })
  );
  violin.add(purflingBack);

  // ── Bridge: properly cut maple shape with carved feet ──
  // It stands on the top plate (z 3.7) and carries the strings ~3.5 units
  // above it. Before, it lay flat and sat inside the wood, and the strings
  // dipped into the body over the upper bout.
  const BRIDGE_Y = -8.6;          // where the speaking length begins
  const BRIDGE_FEET_Z = 3.68;
  const BRIDGE_SCALE = 1.85;      // arch height 1.9 (shape units) → 3.5
  const bridgeArch = (x) => 1.9 - 0.0508 * x * x; // the shape's top curve, |x| ≤ 1.1
  const bridgeShape = new THREE.Shape();
  bridgeShape.moveTo(-2.6, 0);
  bridgeShape.lineTo(-2.0, 0); bridgeShape.lineTo(-2.0, 0.4);
  bridgeShape.lineTo(-1.4, 0.4); bridgeShape.lineTo(-1.4, 0);
  bridgeShape.lineTo(1.4, 0);
  bridgeShape.lineTo(1.4, 0.4); bridgeShape.lineTo(2.0, 0.4);
  bridgeShape.lineTo(2.0, 0); bridgeShape.lineTo(2.6, 0);
  bridgeShape.lineTo(2.0, 1.6);
  bridgeShape.bezierCurveTo(1.4, 2.0, -1.4, 2.0, -2.0, 1.6);
  bridgeShape.lineTo(-2.6, 0);
  // bridge "kidney" cutouts
  const k1 = new THREE.Path();
  k1.absarc(-0.7, 0.9, 0.32, 0, Math.PI * 2);
  bridgeShape.holes.push(k1);
  const k2 = new THREE.Path();
  k2.absarc(0.7, 0.9, 0.32, 0, Math.PI * 2);
  bridgeShape.holes.push(k2);
  const bridgeGeo = new THREE.ExtrudeGeometry(bridgeShape, {
    depth: 0.18, bevelEnabled: true, bevelThickness: 0.05,
    bevelSize: 0.05, bevelSegments: 3, curveSegments: 24,
  });
  const bridgeMat = new THREE.MeshPhysicalMaterial({
    color: 0xc88a44, roughness: 0.45, metalness: 0.1, clearcoat: 0.6,
  });
  // shape height → +z (standing up), extrusion → thickness along y
  bridgeGeo.scale(1, BRIDGE_SCALE, 1);
  bridgeGeo.rotateX(Math.PI / 2);
  const bridge = new THREE.Mesh(bridgeGeo, bridgeMat);
  bridge.position.set(0, BRIDGE_Y + 0.12, BRIDGE_FEET_Z);
  violin.add(bridge);

  // ── Tailpiece: ebony, taper toward saddle ──
  const tpShape = new THREE.Shape();
  tpShape.moveTo(-1.6, 0); tpShape.lineTo(1.6, 0);
  tpShape.bezierCurveTo(1.2, -1, 1.0, -3, 0.7, -4.6);
  tpShape.bezierCurveTo(0.4, -5.6, -0.4, -5.6, -0.7, -4.6);
  tpShape.bezierCurveTo(-1.0, -3, -1.2, -1, -1.6, 0);
  const tpGeo = new THREE.ExtrudeGeometry(tpShape, {
    depth: 0.55, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 4, curveSegments: 32,
  });
  // Satin, oiled ebony. The old mirror lacquer turned the whole fingerboard
  // white once the neck angle tipped it toward the key light.
  const ebonyMat = new THREE.MeshPhysicalMaterial({
    color: 0x050302, roughness: 0.55, metalness: 0.0, specularIntensity: 0.55,
    envMapIntensity: 0.3,
  });
  const tp = new THREE.Mesh(tpGeo, ebonyMat);
  tp.position.set(0, -16.8, 3.8);   // rests on the lower bout (surface z 3.7)
  violin.add(tp);
  // four fine-tuner pegs (gold knobs)
  for (let i = 0; i < 4; i++) {
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 8),
      new THREE.MeshPhysicalMaterial({ color: C.gold, metalness: 1.0, roughness: 0.15, clearcoat: 1.0 })
    );
    knob.position.set([-1.05, -0.35, 0.35, 1.05][i], -17.7, 4.62); // one fine tuner per string, on the tailpiece
    violin.add(knob);
  }

  // ── Saddle (small ebony block at base of body) ──
  const saddle = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.5, 0.4),
    ebonyMat
  );
  saddle.position.set(0, -23.6, 3.85);
  violin.add(saddle);

  // ── Endpin (round black) ──
  const endpin = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 16, 12),
    ebonyMat
  );
  endpin.position.set(0, -27.6, 0);
  violin.add(endpin);

  // ── Chinrest (curved cup, on player's left of tailpiece) ──
  const chinShape = new THREE.Shape();
  chinShape.moveTo(-2.4, 1.4);
  chinShape.bezierCurveTo(-1.0, 2.4, 1.0, 2.4, 2.4, 1.4);
  chinShape.bezierCurveTo(2.6, -0.6, 2.0, -3.4, 0.6, -4.0);
  chinShape.bezierCurveTo(-1.0, -4.0, -2.6, -2.6, -2.4, 1.4);
  const chinGeo = new THREE.ExtrudeGeometry(chinShape, {
    depth: 1.0, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.5, bevelSegments: 6, curveSegments: 24,
  });
  // scoop the top center down to suggest the cup
  {
    const pos = chinGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (z > 0.3) {
        const r = Math.hypot(x / 2.2, y / 2.4);
        pos.setZ(i, z - Math.max(0, 1 - r * r) * 0.65);
      }
    }
    pos.needsUpdate = true;
  }
  chinGeo.computeVertexNormals();
  const chin = new THREE.Mesh(chinGeo, ebonyMat);
  chin.position.set(-3.6, -22.4, 3.0);
  violin.add(chin);
  // chinrest brace
  const brace = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 5, 12),
    new THREE.MeshPhysicalMaterial({ color: 0xc9a060, metalness: 0.7, roughness: 0.3 })
  );
  brace.rotation.z = Math.PI / 2;
  brace.position.set(-3.6, -22.4, 0);
  violin.add(brace);

  // ── Neck (rounded D-profile) ──
  const neckShape = new THREE.Shape();
  neckShape.moveTo(-1.4, 1.0); neckShape.lineTo(1.4, 1.0);
  neckShape.bezierCurveTo(1.7, 0.4, 1.5, -0.6, 0.0, -1.0);
  neckShape.bezierCurveTo(-1.5, -0.6, -1.7, 0.4, -1.4, 1.0);
  const neckGeo = new THREE.ExtrudeGeometry(neckShape, {
    depth: 13, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.2, bevelSegments: 4, curveSegments: 16,
  });
  neckGeo.translate(0, 0, -6.5);
  neckGeo.rotateX(-Math.PI / 2);
  const neckMat = new THREE.MeshPhysicalMaterial({
    color: 0xd0a070, map: woodTex, roughness: 0.5, metalness: 0.04, clearcoat: 0.25, clearcoatRoughness: 0.35,
    envMapIntensity: 0.6,
  });
  const neck = new THREE.Mesh(neckGeo, neckMat);
  neck.position.set(0, 31, 0.5);
  violin.add(neck);

  // ── Fingerboard (long ebony, gentle camber) ──
  const fbGeo = new THREE.BoxGeometry(2.4, 23, 0.7, 1, 24, 1);
  // camber the top
  {
    const pos = fbGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      if (z > 0.3) {
        pos.setZ(i, z - (x * x) * 0.05);
      }
    }
    pos.needsUpdate = true;
  }
  fbGeo.computeVertexNormals();
  const fb = new THREE.Mesh(fbGeo, ebonyMat);
  fb.position.set(0, 30, 1.85);
  violin.add(fb);
  // nut (small bone strip)
  const nut = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.4, 0.35),
    new THREE.MeshPhysicalMaterial({ color: 0xefe2c0, roughness: 0.5 })
  );
  nut.position.set(0, 41.4, 2.05);
  violin.add(nut);

  // ── Pegbox (tapered, with side-walls) ──
  const pbShape = new THREE.Shape();
  pbShape.moveTo(-1.0, 0); pbShape.lineTo(1.0, 0);
  pbShape.lineTo(1.2, 4.4); pbShape.lineTo(-1.2, 4.4);
  pbShape.lineTo(-1.0, 0);
  const pbGeo = new THREE.ExtrudeGeometry(pbShape, {
    depth: 2.2, bevelEnabled: true, bevelThickness: 0.18, bevelSize: 0.18, bevelSegments: 3, curveSegments: 8,
  });
  pbGeo.translate(0, 0, -1.1);
  const pegbox = new THREE.Mesh(pbGeo, neckMat);
  pegbox.position.set(0, 41.6, 0.4);
  violin.add(pegbox);
  // peg shafts (4 tapered cylinders, 2 each side)
  const pegMatPhys = new THREE.MeshPhysicalMaterial({ color: 0x0d0608, metalness: 0.15, roughness: 0.4, clearcoat: 0.5 });
  const pegPositions = [[ 1, 42.6], [-1, 43.6], [ 1, 44.6], [-1, 45.6]];
  const pegParts = [];
  for (const [sx, py] of pegPositions) {
    const stub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.16, 1.8, 14),
      pegMatPhys
    );
    stub.rotation.z = Math.PI / 2;
    stub.position.set(sx * 1.6, py, 0.6);
    violin.add(stub);
    pegParts.push(stub);
    // peg head (small flat heart)
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 8),
      pegMatPhys
    );
    head.scale.set(0.6, 1.1, 1.0);
    head.position.set(sx * 2.4, py, 0.6);
    violin.add(head);
    pegParts.push(head);
  }

  // ── Scroll: spiral built from a logarithmic curve ──
  const scrollGroup = new THREE.Group();
  const spiralPts = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const a = t * Math.PI * 3.6; // 1.8 turns
    const r = 1.4 * Math.exp(-t * 1.4);
    spiralPts.push(new THREE.Vector3(0, Math.cos(a) * r + 1.0, Math.sin(a) * r));
  }
  const spiralCurve = new THREE.CatmullRomCurve3(spiralPts);
  const scrollGeo = new THREE.TubeGeometry(spiralCurve, 120, 0.42, 12, false);
  const scrollMesh = new THREE.Mesh(scrollGeo, neckMat);
  scrollGroup.add(scrollMesh);
  // mirror on the back side too for thickness
  const scrollGeo2 = new THREE.TubeGeometry(spiralCurve, 120, 0.32, 10, false);
  const scrollMesh2 = new THREE.Mesh(scrollGeo2, neckMat);
  scrollMesh2.position.x = -0.4;
  scrollGroup.add(scrollMesh2);
  scrollMesh.position.x = 0.4;
  scrollGroup.position.set(0, 46.0, 0.4);
  violin.add(scrollGroup);

  // ── Neck angle ──
  // Neck, fingerboard, nut, pegbox, pegs and scroll tilt back 4.9° about the
  // neck heel and rise 1.5, as on a real violin. The fingerboard now clears
  // the top plate (its end sat inside the body) and stays flush with the neck.
  const NECK_ANGLE = 0.0863;
  const neckAsm = new THREE.Group();
  neckAsm.position.set(0, 24.2, 1.5);
  neckAsm.rotation.x = -NECK_ANGLE;
  for (const part of [neck, fb, nut, pegbox, scrollGroup, ...pegParts]) {
    violin.remove(part);
    part.position.y -= 24.2;
    neckAsm.add(part);
  }
  violin.add(neckAsm);

  // ── Strings: real 3-D wires (tube geometry) ──
  const SEG = 64;
  const strings = [];
  const STRING_X = [-1.05, -0.35, 0.35, 1.05];
  // G3 196, D4 293.66, A4 440, E5 659.25
  const STRING_FREQ = [196.00, 293.66, 440.00, 659.25];
  // string wire color (G & D copper-wound, A & E silver/gold)
  const STRING_COLOR = [0xd4a06a, 0xd9b07a, 0xefe2c0, 0xf6efd6];

  // Taut and straight from the bridge top to the nut (a real string cannot
  // sag); the afterlength runs down to the tailpiece. Every point clears the
  // measured top plate and the angled fingerboard.
  const STR_TAIL = { y: -17.2, z: 4.52 };
  const STR_NUT = { y: 41.0, z: 2.26 };
  const bridgeTopZ = (sx) => BRIDGE_FEET_Z + BRIDGE_SCALE * bridgeArch(sx) + 0.04;
  // height of the string plane above y (used by the bow, rosin and strumming)
  const STRING_SLOPE = (STR_NUT.z - bridgeTopZ(0.35)) / (STR_NUT.y - BRIDGE_Y);
  const stringZAt = (y) => bridgeTopZ(0.35) + STRING_SLOPE * (y - BRIDGE_Y);
  function buildStringPath(sx) {
    const pts = [];
    const zb = bridgeTopZ(sx);
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG;
      const y = STR_TAIL.y + (STR_NUT.y - STR_TAIL.y) * t;
      const z = y <= BRIDGE_Y
        ? STR_TAIL.z + (zb - STR_TAIL.z) * ((y - STR_TAIL.y) / (BRIDGE_Y - STR_TAIL.y))
        : zb + (STR_NUT.z - zb) * ((y - BRIDGE_Y) / (STR_NUT.y - BRIDGE_Y));
      pts.push(new THREE.Vector3(sx, y, z));
    }
    return pts;
  }
  function makeTubeFromPoints(pts, radius) {
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.TubeGeometry(curve, SEG * 2, radius, 8, false);
  }
  // tweakables (mutated by host.__setStringStyle)
  let stringRadiusMul = 1.0;        // overall thickness multiplier
  let stringEmissive  = 0.0;        // base glow
  let stringPalette   = "default";  // default | gold | neon
  const PALETTES = {
    // realistic steel / silver / wound aluminum colors
    default: [0xc8c8d0, 0xd0d0d8, 0xd8d8e0, 0xdfdfe5],
    gold:    [0xc9a227, 0xd9b32f, 0xe8c349, 0xf2d36a],
    neon:    [0xff7a3d, 0xffc24a, 0x7af0ff, 0x00e5ff],
    ivory:   [0xf2e8d5, 0xf2e8d5, 0xf2e8d5, 0xf2e8d5],
    // Star Wars easter egg — G/D/A/E strings as cyan / green / blue / purple lightsaber blades
    saber:   [0x6cf0ff, 0x66ff66, 0x5ea7ff, 0xb869ff],
  };
  const HALO_COLOR = { default: 0xc9a227, gold: 0xc9a227, neon: 0x00e5ff, ivory: 0xf2e8d5, saber: 0xffffff };
  // The scene renders through the bloom composer, whose target has no
  // anti-aliasing, so a string thinner than a pixel breaks up into dots. 4×
  // MSAA fixed that but halved the frame rate on 2× screens; instead no string
  // is ever drawn thinner than ~1.25 device pixels at the hero camera distance.
  let minStringRadius = 0;
  function updateMinStringRadius() {
    const hPx = host.getBoundingClientRect().height * renderer.getPixelRatio();
    if (!(hPx > 0)) return false;
    const pxPerUnit = hPx / (2 * 138 * Math.tan(THREE.MathUtils.degToRad(21)));
    const next = 0.62 / pxPerUnit;
    const changed = Math.abs(next - minStringRadius) > minStringRadius * 0.05;
    minStringRadius = next;
    return changed;
  }
  updateMinStringRadius();
  function baseRadiusFor(i) { return Math.max((0.05 - i * 0.006) * stringRadiusMul, minStringRadius); }

  // ── String vibration: physical shapes, computed on the GPU ───────────────
  // A real string at 196–659 Hz moves far faster than any frame rate, so the
  // motion is shown slowed to 6–10 Hz, but with the true shapes:
  //  · a pluck is the sum of the first four modes of a string released from
  //    one point (sin(nπp)/n²), and higher modes die faster — so the kinked
  //    triangle softens into a clean sine as it rings down;
  //  · a bow stroke is Helmholtz motion — one sharp corner racing between the
  //    bridge and the nut inside a parabolic envelope.
  // The halo tube widens into the lens-shaped blur a vibrating string leaves
  // to the eye. Per frame: a few uniforms per string; no geometry rebuilds.
  const VIB_SPAN = new THREE.Vector2(BRIDGE_Y, STR_NUT.y); // speaking length: bridge → nut (y)
  const VIB_FREQ = [6.2, 7.3, 8.6, 10.0];          // slowed fundamentals, G → E
  const VIB_GLSL = `
    uniform vec2 uSpan;
    uniform vec4 uPluck;  // amplitude, seconds since pluck, pluck point 0..1, frequency
    uniform vec4 uBow;    // amplitude, phase (cycles), -, -
    uniform float uLens;  // halo only: widen into the persistence-of-vision lens
    vec2 stringDisp(float xi) {
      float d = 0.0;
      float env = 0.0;
      if (uPluck.x > 0.0001) {
        for (int n = 1; n <= 4; n++) {
          float fn = float(n);
          float mode = sin(fn * PI * uPluck.z) / (fn * fn)
                     * exp(-uPluck.y * 1.15 * pow(fn, 1.5))
                     * sin(fn * PI * xi);
          d += mode * cos(PI2 * fn * uPluck.w * uPluck.y);
          env += abs(mode);
        }
        d *= uPluck.x;
        env *= uPluck.x;
      }
      if (uBow.x > 0.0001) {
        float ph = fract(uBow.y);
        float c = clamp(ph < 0.5 ? ph * 2.0 : 2.0 - ph * 2.0, 0.02, 0.98);
        float side = ph < 0.5 ? 1.0 : -1.0;
        float shape = xi < c ? xi / c : (1.0 - xi) / (1.0 - c);
        d += uBow.x * side * 4.0 * c * (1.0 - c) * shape;
        env += uBow.x * 4.0 * xi * (1.0 - xi);
      }
      return vec2(d, env);
    }
  `;
  const VIB_VERTEX = `#include <begin_vertex>
    {
      float xi = clamp((position.y - uSpan.x) / (uSpan.y - uSpan.x), 0.0, 1.0);
      vec2 de = stringDisp(xi);
      transformed.x += de.x * 0.55;
      transformed.z += de.x * 0.2;
      transformed += normal * de.y * uLens;
    }`;
  function installVibration(material, uniforms) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VIB_GLSL)
        .replace('#include <begin_vertex>', VIB_VERTEX);
    };
    material.customProgramCacheKey = () => 'violin-string-vibration';
  }

  for (let i = 0; i < 4; i++) {
    const basePts = buildStringPath(STRING_X[i]);
    const radius = baseRadiusFor(i);
    const tubeGeo = makeTubeFromPoints(basePts, radius);
    const mat = new THREE.MeshPhysicalMaterial({
      color: PALETTES[stringPalette][i],
      metalness: 0.9, roughness: 0.22, clearcoat: 0.6,
      emissive: 0x000000, emissiveIntensity: 0,
    });
    const pluckU = new THREE.Vector4(0, 0, 0.25, VIB_FREQ[i]);
    const bowU = new THREE.Vector4(0, 0, 0, 0);
    installVibration(mat, {
      uSpan: { value: VIB_SPAN }, uPluck: { value: pluckU }, uBow: { value: bowU }, uLens: { value: 0 },
    });
    const mesh = new THREE.Mesh(tubeGeo, mat);
    mesh.userData.keep = true;
    violin.add(mesh);
    // soft halo tube (slightly larger, additive) for visibility
    const haloGeo = makeTubeFromPoints(basePts, radius * 2.6);
    const haloMat = new THREE.MeshBasicMaterial({
      color: HALO_COLOR[stringPalette],
      transparent: true, opacity: 0.0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    installVibration(haloMat, {
      uSpan: { value: VIB_SPAN }, uPluck: { value: pluckU }, uBow: { value: bowU }, uLens: { value: 0.6 },
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.userData.keep = true;
    violin.add(halo);
    strings.push({
      mesh, halo, basePts, radius, idx: i,
      freq: STRING_FREQ[i],
      pluckU, bowU,
      // excitation state, all on the performance.now() clock (seconds)
      pluckT0: -100, pluckA: 0,
      bowT0: -100, bowDur: 0, bowA: 0, bowPhase: 0, bowDrive: 1,
      glow: 0,
    });
  }
  function refreshStringGeometry() {
    for (let i = 0; i < strings.length; i++) {
      const s = strings[i];
      s.radius = baseRadiusFor(i);
      s.mesh.geometry.dispose();
      s.mesh.geometry = makeTubeFromPoints(s.basePts, s.radius);
      s.halo.geometry.dispose();
      // Saber blades get a wider, brighter halo per string, capped below the
      // string spacing so the glow stays tight (from the hero distance the
      // four still read as one blade — the strings are ~5 px apart).
      const haloMul = stringPalette === "saber" ? Math.min(4.2, 0.3 / s.radius) : 2.6;
      s.halo.geometry = makeTubeFromPoints(s.basePts, s.radius * haloMul);
      s.mesh.material.color.setHex(PALETTES[stringPalette][i]);
      // In saber mode, each blade's halo is its own color (true lightsaber glow)
      const haloHex = stringPalette === "saber" ? PALETTES.saber[i] : HALO_COLOR[stringPalette];
      s.halo.material.color.setHex(haloHex);
      s.mesh.material.emissive.setHex(PALETTES[stringPalette][i]);
      s.mesh.material.emissiveIntensity = stringEmissive;
      s.halo.material.opacity = baseHaloOpacity();
    }
  }
  host.__setStringStyle = (opts = {}) => {
    if (typeof opts.radiusMul === "number") stringRadiusMul = opts.radiusMul;
    if (typeof opts.emissive  === "number") stringEmissive  = opts.emissive;
    if (typeof opts.bgHex === "number") {
      if (scene.background) scene.background.setHex(opts.bgHex);
      if (scene.fog) scene.fog.color.setHex(opts.bgHex);
      // renderScene.clearColor is not always initialized — skip it
    }
    if (typeof opts.palette   === "string") {
      stringPalette = opts.palette;
      applyAirPalette(stringPalette);
      
      // Dynamic Lighting & Bloom Themes based on palette
      if (stringPalette === "saber") {
        // Jedi mode — bright bloom, cool ambient, blades glow like real lightsabers
        // (a tighter bloom than before: now the strings are visible end to
        //  end, a wide one fused the four blades into one white beam)
        bloomPass.strength = 0.95;
        bloomPass.radius = 0.55;
        bloomPass.threshold = 0.2;
        key.color.setHex(0x88ccff);
        rim.color.setHex(0xb869ff);
        cool.intensity = 1.0;
      } else if (stringPalette === "neon") {
        bloomPass.strength = 1.2;
        bloomPass.radius = 0.9;
        bloomPass.threshold = 0.1;
        key.color.setHex(0xa0e0ff);
        rim.color.setHex(0xff00ff);
        cool.intensity = 0.8;
      } else if (stringPalette === "gold") {
        bloomPass.strength = 0.7;
        bloomPass.radius = 0.6;
        bloomPass.threshold = 0.2;
        key.color.setHex(0xffe7b8);
        rim.color.setHex(0xffffff);
        cool.intensity = 0.35;
      } else {
        // default / ivory (natural classical studio). Threshold 0.8 keeps
        // varnish glints crisp instead of blooming into a haze.
        bloomPass.strength = 0.25;
        bloomPass.radius = 0.4;
        bloomPass.threshold = 0.8;
        key.color.setHex(0xffe7b8);
        rim.color.setHex(0xc9a227);
        cool.intensity = 0.35;
      }
    }
    refreshStringGeometry();
  };
  // All excitation times use this one clock. (They used to be stamped with
  // performance.now() but compared against the violin's own Timer, which
  // starts when the violin is built — so every pluck glowed at full strength
  // and every bow stroke threw the bow off-screen for that many seconds.)
  const nowS = () => performance.now() / 1000;

  function baseHaloOpacity() {
    return stringPalette === "saber" ? Math.max(0.55, stringEmissive * 0.8) : stringEmissive * 0.6;
  }

  // Visual excitation of string i (sound is separate: playNote).
  //   pluck — a fingertip: rings down on its own
  //   bow   — sustained for `dur`, then a short release
  function exciteString(i, { kind = "pluck", amp = 0.4, dur = 0.5, at } = {}) {
    const s = strings[i];
    if (!s) return;
    const n = nowS();
    if (kind === "bow") {
      s.bowT0 = n; s.bowDur = dur; s.bowA = amp;
    } else {
      s.pluckT0 = n; s.pluckA = amp;
      s.pluckU.z = at ?? (0.18 + Math.random() * 0.16);
    }
    // the body answers every note with a tiny rocking impulse
    rot.y.v += (Math.random() - 0.5) * 0.12 * amp;
    rot.x.v += 0.04 * amp;
  }

  // Per frame: excitation state → shader uniforms and glow.
  function updateStrings(now, dt) {
    let total = 0;
    for (const s of strings) {
      const tp = now - s.pluckT0;
      const pluckLive = tp >= 0 && tp < 4.5;
      s.pluckU.x = pluckLive ? s.pluckA : 0;
      s.pluckU.y = pluckLive ? tp : 0;

      const tb = now - s.bowT0;
      let env = 0;
      if (tb >= 0) {
        const attack = Math.min(1, tb / 0.07);
        env = tb < s.bowDur ? attack : attack * Math.exp(-(tb - s.bowDur) / 0.22);
        if (env < 0.004) env = 0;
      }
      s.bowU.x = s.bowA * env * s.bowDrive;
      if (s.bowU.x > 0) s.bowPhase += dt * s.pluckU.w; // Helmholtz cycles
      s.bowU.y = s.bowPhase;

      const energy = Math.min(1, Math.max(pluckLive ? s.pluckA * Math.exp(-tp * 1.15) : 0, s.bowU.x) / 0.45);
      total += energy;
      if (energy > 0.01) {
        s.mesh.material.emissive.setHex(0xfff2d8);
        s.mesh.material.emissiveIntensity = Math.max(stringEmissive, energy * 0.45);
        s.halo.material.opacity = Math.max(baseHaloOpacity(), energy * 0.4);
        s.glow = energy;
      } else if (s.glow > 0) {
        s.mesh.material.emissive.setHex(PALETTES[stringPalette][s.idx]);
        s.mesh.material.emissiveIntensity = stringEmissive;
        s.halo.material.opacity = baseHaloOpacity();
        s.glow = 0;
      }
    }
    return total;
  }

  // ── Bow: real stick + horsehair ribbon ──
  const bow = new THREE.Group();
  const bowStickPts = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    bowStickPts.push(new THREE.Vector3(
      -16 + 32 * t,
      Math.sin(t * Math.PI) * 0.4,
      0
    ));
  }
  const bowStickGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(bowStickPts), 60, 0.18, 10, false
  );
  const bowStick = new THREE.Mesh(bowStickGeo, new THREE.MeshPhysicalMaterial({
    color: 0x3a2010, roughness: 0.45, metalness: 0.1, clearcoat: 0.5,
  }));
  bow.add(bowStick);
  const bowHair = new THREE.Mesh(
    new THREE.BoxGeometry(32, 0.06, 0.18),
    new THREE.MeshPhysicalMaterial({ color: 0xefe2c0, roughness: 0.95, sheen: 0.6 })
  );
  bowHair.position.y = -0.42;
  bow.add(bowHair);
  // frog (nut at heel)
  const frog = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.7, 0.7),
    new THREE.MeshPhysicalMaterial({ color: 0x0d0608, metalness: 0.4, roughness: 0.3, clearcoat: 0.7 })
  );
  frog.position.set(-15, -0.22, 0);
  bow.add(frog);
  // tip
  const tip = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.7, 0.45),
    new THREE.MeshPhysicalMaterial({ color: 0xefe2c0, roughness: 0.5 })
  );
  tip.position.set(15.6, -0.1, 0);
  bow.add(tip);
  // gold ferrule
  const ferrule = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.35, 16),
    new THREE.MeshPhysicalMaterial({ color: C.gold, metalness: 0.95, roughness: 0.2 })
  );
  ferrule.rotation.z = Math.PI / 2;
  ferrule.position.set(-13.5, -0.2, 0);
  bow.add(ferrule);
  // initial bow rest pose: parallel to strings, tucked to the right
  bow.position.set(18, 2, -2);
  bow.rotation.z = Math.PI / 2;
  violin.add(bow); // ADD TO VIOLIN GROUP so it rotates with it
  // ── Bow physics ────────────────────────────────────────────────────────
  // Every bow channel is a spring, so the bow has weight: it eases into a
  // stroke, leans into fast movement and settles back to rest with a small
  // overshoot — at any frame rate.
  const BOW_REST = { px: 18, py: 2, pz: -2, rx: 0, ry: 0, rz: Math.PI / 2 };
  const bowS = {};
  for (const k in BOW_REST) bowS[k] = { x: BOW_REST[k], v: 0 };
  // Crossing strings: a player raises or lowers the bow arm so the hair meets
  // one string. Tilt about the string axis, G (left) → E (right).
  const BOW_TILT = [0.24, 0.08, -0.08, -0.24];
  const SOUND_Y = -4.6;     // sounding point, between bridge and fingerboard
  let bowStroke = null;     // { t0, dur, dir, str } on the nowS() clock
  let bowFlip = 1;          // strokes alternate down-bow / up-bow, like a player
  function startBowStroke(i, dur = 0.55, dir) {
    bowFlip = -bowFlip;
    bowStroke = { t0: nowS(), dur: Math.max(0.3, Math.min(1.6, dur)), dir: dir ?? bowFlip, str: i };
  }

  // Interactive bow: follows the pointer while it is over the violin.
  let interactiveBow = false;
  const interactiveBowTarget = { x: 18, y: 2, z: -2, rx: 0, ry: 0, rz: Math.PI / 2, str: 2 };

  // ── Body physics: rotation springs with inertia ──
  // Tilt slightly so it reads as 3-D from the start.
  const rot = { x: { x: -0.18, v: 0 }, y: { x: 0.45, v: 0 } };
  let dragging = false;
  let lx = 0, ly = 0, lastMoveT = 0;
  let dragVX = 0, dragVY = 0;   // angular velocity of the drag (rad/s)
  let spinFree = 0;             // seconds left of free spin after a fling
  const SPIN_FREE = 0.9;

  // Phones must be able to scroll. The violin fills the first screen, and
  // touch-action: none there swallows every swipe. Drag-to-spin stays for a mouse.
  host.style.touchAction = PHONE ? "pan-y" : "none";
  host.style.cursor = "pointer";

  // Use host directly — Three.js canvas is a transparent overlay on the host div
  host.addEventListener("pointerdown", (e) => {
    if (PHONE && e.pointerType === "touch") return;
    dragging = true; lx = e.clientX; ly = e.clientY;
    lastMoveT = e.timeStamp; dragVX = 0; dragVY = 0; spinFree = 0;
    rot.x.v = 0; rot.y.v = 0;
    try { host.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    // Fling: keep the drag's angular velocity, unless the pointer had stopped.
    const still = e && e.timeStamp - lastMoveT > 90;
    rot.y.v = still ? 0 : Math.max(-14, Math.min(14, dragVY));
    rot.x.v = still ? 0 : Math.max(-5, Math.min(5, dragVX));
    spinFree = Math.abs(rot.y.v) > 1.2 ? SPIN_FREE : 0;
    try { host.releasePointerCapture(e.pointerId); } catch { /* already released */ }
  };
  host.addEventListener("pointerup", endDrag);
  host.addEventListener("pointercancel", endDrag);

  // Strumming state + the plane the strings lie in (violin space): through
  // the bridge top, sloping down to the nut.
  let lastStrumX = null;
  const lastStrumT = [0, 0, 0, 0];
  const stringPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
    new THREE.Vector3(0, -STRING_SLOPE, 1).normalize(), new THREE.Vector3(0, BRIDGE_Y, bridgeTopZ(0.35)));
  const invViolin = new THREE.Matrix4();
  const localRay = new THREE.Ray();
  const planeHit = new THREE.Vector3();
  function stringPlaneHit(ray) {
    // matrixWorld is from the last rendered frame — exactly what is on screen
    invViolin.copy(violin.matrixWorld).invert();
    localRay.copy(ray).applyMatrix4(invViolin);
    return localRay.intersectPlane(stringPlane, planeHit);
  }
  let targetRotX = -0.18;
  let targetRotY = 0;

  host.addEventListener("pointermove", (e) => {
    const rect = host.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    // ── Violin parallax & drag spin ──
    if (dragging) {
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      const ddt = Math.max(0.004, Math.min(0.1, (e.timeStamp - lastMoveT) / 1000));
      lastMoveT = e.timeStamp;
      rot.y.x += dx * 0.008;
      rot.x.x = Math.max(-0.9, Math.min(0.9, rot.x.x + dy * 0.005));
      // smoothed drag velocity → the fling on release
      dragVY += ((dx * 0.008) / ddt - dragVY) * 0.4;
      dragVX += ((dy * 0.005) / ddt - dragVX) * 0.4;
      targetRotX = rot.x.x;
      targetRotY = 0;
    } else {
      targetRotY = nx * 0.35;
      targetRotX = -0.18 + ny * 0.2;
    }

    // ── Interactive bow (works even while dragging) ──
    // Up/down slides the bow along its length; left/right picks the string.
    if (Math.abs(nx) < 0.95 && Math.abs(ny) < 0.95) {
      interactiveBow = true;
      const str = Math.max(0, Math.min(3, Math.floor((nx + 1) * 2)));
      interactiveBowTarget.x = ny * 16;
      interactiveBowTarget.y = SOUND_Y - 1.2;
      interactiveBowTarget.z = stringZAt(SOUND_Y - 1.2) + 0.14;
      interactiveBowTarget.rx = -0.18;
      interactiveBowTarget.ry = BOW_TILT[str];
      interactiveBowTarget.rz = nx * 0.08;
      interactiveBowTarget.str = str;
    } else {
      interactiveBow = false;
    }

    // ── Strum: crossing a string with the pointer plucks it ──
    // The pointer ray meets the plane the strings lie in; a string sounds
    // when the pointer crosses its line between two moves, so a quick sweep
    // strums every string it passes. (Raycasting the strings themselves
    // missed most of them: the tubes are under a pixel wide on screen.)
    ndc.set(nx, ny);
    raycaster.setFromCamera(ndc, camera);
    const hit = stringPlaneHit(raycaster.ray);
    if (hit && !dragging && hit.y > VIB_SPAN.x && hit.y < VIB_SPAN.y && Math.abs(hit.x) < 3.2) {
      if (lastStrumX !== null) {
        const tnow = performance.now();
        for (let i = 0; i < 4; i++) {
          const sx = STRING_X[i];
          if ((lastStrumX - sx) * (hit.x - sx) < 0 && tnow - lastStrumT[i] > 70) {
            lastStrumT[i] = tnow;
            pluckString(i, { vol: 0.12, dur: 0.8, animateBow: false });
          }
        }
      }
      lastStrumX = hit.x;
    } else {
      lastStrumX = null;
    }
  });
  host.addEventListener("pointerleave", () => { lastStrumX = null; });

  // ── WebAudio violin synth — concert-grade additive + body-resonance model ──
  let actx = null;
  let masterVerb = null;
  let dryGain = null;
  let masterMuteGain = null;
  let masterBus = null;       // shared post-saturation bus that feeds verb+dry
  if (window.__psan_muted === undefined) window.__psan_muted = false;

  // ── Build a stereo concert-hall impulse: early reflections + diffuse tail ──
  function makeConcertImpulse(ctx) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 4.5);          // 4.5 s tail
    const ir = ctx.createBuffer(2, len, sr);
    // Discrete early reflections (slightly different L/R = stereo width)
    const tapsL = [
      [0.011, 0.46], [0.024, 0.34], [0.041, 0.28],
      [0.063, 0.21], [0.089, 0.16], [0.118, 0.12],
    ];
    const tapsR = [
      [0.014, 0.42], [0.029, 0.32], [0.045, 0.26],
      [0.068, 0.20], [0.094, 0.15], [0.122, 0.11],
    ];
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      const taps = ch === 0 ? tapsL : tapsR;
      for (const [t, a] of taps) {
        const i = Math.floor(t * sr);
        if (i < len) data[i] = (Math.random() > 0.5 ? 1 : -1) * a;
      }
      // Two-stage exponential diffuse tail (initial fast + long lush)
      for (let i = 0; i < len; i++) {
        if (data[i] !== 0) continue;
        const t = i / sr;
        const fast = Math.exp(-t * 4.5);
        const slow = Math.exp(-t * 0.55);
        const decay = fast * 0.30 + slow * 0.70;
        data[i] = (Math.random() * 2 - 1) * decay * 0.55;
      }
      // Decorrelate gently — gentle high-frequency roll using a 1-pole IIR
      let prev = 0;
      for (let i = 0; i < len; i++) {
        prev = data[i] * 0.55 + prev * 0.45;
        data[i] = prev;
      }
    }
    return ir;
  }

  // ── Soft tanh waveshaper curve for analog-style saturation ────────────────
  function makeTanhCurve(amount = 1.6) {
    const n = 4096;
    const curve = new Float32Array(n);
    const norm = Math.tanh(amount);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * amount) / norm;
    }
    return curve;
  }

  function ensureAudio() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
      if (actx) {
        // ─── Master signal chain ───
        // [perNote out] ──► masterBus ─► softSaturator ─► compressor ─┬─► dryGain ──► masterMuteGain ──► destination
        //                                                              └─► masterVerb ─► wetGain ─► masterMuteGain ─►   (parallel send)

        masterBus = actx.createGain();
        masterBus.gain.value = 1.0;

        // Soft saturation — adds analog warmth & glues harmonics
        const sat = actx.createWaveShaper();
        sat.curve = makeTanhCurve(1.55);
        sat.oversample = '4x';

        // Compressor — controls peaks of stacked notes, adds body
        const comp = actx.createDynamicsCompressor();
        comp.threshold.value = -20;
        comp.knee.value = 18;
        comp.ratio.value = 3.5;
        comp.attack.value = 0.006;
        comp.release.value = 0.22;

        // Stereo concert-hall reverb
        masterVerb = actx.createConvolver();
        masterVerb.buffer = makeConcertImpulse(actx);

        // Subtle high-shelf on the wet to keep reverb airy, not muddy
        const wetEQ = actx.createBiquadFilter();
        wetEQ.type = 'highshelf';
        wetEQ.frequency.value = 4000;
        wetEQ.gain.value = 1.5;

        const wetGain = actx.createGain(); wetGain.gain.value = 0.55;
        dryGain        = actx.createGain(); dryGain.gain.value = 0.92;
        masterMuteGain = actx.createGain(); masterMuteGain.gain.value = 1.0;

        // Global Analyser for Audio Reactivity
        const analyser = actx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.85;
        window.__psan_analyser = analyser;
        window.__psan_audioData = new Uint8Array(analyser.frequencyBinCount);

        // Wire
        masterBus.connect(sat);
        sat.connect(comp);
        comp.connect(dryGain);
        comp.connect(masterVerb);
        masterVerb.connect(wetEQ);
        wetEQ.connect(wetGain);
        dryGain.connect(masterMuteGain);
        wetGain.connect(masterMuteGain);
        masterMuteGain.connect(analyser);
        analyser.connect(actx.destination);
      }
    }
    if (!actx) return null; // no Web Audio in this browser
    if (actx.state === 'suspended') {
      // Only attempt to resume if the user has interacted
      if (navigator.userActivation && navigator.userActivation.hasBeenActive) {
        actx.resume().catch(() => {});
      }
    }

    // Attach global unlock listeners on first creation
    if (!actx.__unlockAttached) {
      actx.__unlockAttached = true;
      const unlock = () => {
        if (actx && actx.state === 'suspended') actx.resume().catch(()=>{});
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock);
      window.addEventListener('keydown', unlock);
    }
    
    return actx;
  }

  // ── Build per-note body resonance chain (6 violin formants + HPF + LPF) ───
  function buildBodyChain(ctx) {
    const peaks = [
      { f: 280,  q: 4.0, g: 9 },   // A0 — air mode (the "thump")
      { f: 460,  q: 3.5, g: 7 },   // A1 — Helmholtz
      { f: 720,  q: 3.0, g: 6 },   // T1 — top plate
      { f: 1100, q: 2.4, g: 4 },   // body
      { f: 2800, q: 1.6, g: 5 },   // bridge hill
      { f: 4500, q: 2.0, g: 3 },   // brilliance
    ];
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass'; hpf.frequency.value = 80; hpf.Q.value = 0.7;
    let prev = hpf;
    for (const p of peaks) {
      const f = ctx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = p.f;
      f.Q.value = p.q;
      f.gain.value = p.g;
      prev.connect(f);
      prev = f;
    }
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass'; lpf.frequency.value = 8500; lpf.Q.value = 0.7;
    prev.connect(lpf);
    return { input: hpf, output: lpf };
  }

  function playNote(freq, dur = 1.6, vol = 0.18) {
    // Visual response first: the site starts muted, and the ensemble should
    // still answer the violin for visitors who keep it that way.
    onNoteVisual(freq, vol);
    if (window.__psan_muted) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    
    // If the context is still suspended (e.g. Chrome blocked it or it's still transitioning),
    // do NOT call start() because it will flood the console with warnings.
    if (ctx.state === 'suspended') {
      return;
    }
    const t0 = ctx.currentTime;

    // ── Per-note master gain (dynamic envelope happens here) ──
    const out = ctx.createGain();
    out.gain.value = 0;

    // ── Body resonance: oscillators feed in, EQ'd output → master bus ──
    const body = buildBodyChain(ctx);
    body.output.connect(out);
    out.connect(masterBus);

    // ── Harmonic partial bank (additive) — violin-like spectral envelope ──
    // Weights tuned to favor the fundamental and first few partials, then taper.
    const PARTIALS = [1.00, 0.78, 0.55, 0.40, 0.28, 0.20, 0.13, 0.09, 0.06, 0.04];
    const oscs = [];
    const detunes = [];
    for (let h = 0; h < PARTIALS.length; h++) {
      const partialFreq = freq * (h + 1);
      if (partialFreq > ctx.sampleRate * 0.45) break; // avoid aliasing
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = partialFreq;
      // Tiny per-partial detune offset adds chorus depth without phasing
      osc.detune.value = (h - 1) * 0.6;
      const g = ctx.createGain();
      // Top partials get a small extra dip — real violin spectrum drops faster
      const extraDip = h >= 7 ? 0.5 : 1.0;
      g.gain.value = PARTIALS[h] * extraDip;
      osc.connect(g).connect(body.input);
      oscs.push(osc);
      detunes.push(osc.detune);
    }

    // ── Sub-harmonic-aware buzz layer (very subtle sawtooth at fundamental) ──
    const buzz = ctx.createOscillator();
    buzz.type = 'sawtooth';
    buzz.frequency.value = freq;
    const buzzG = ctx.createGain();
    buzzG.gain.value = 0.07;
    buzz.connect(buzzG).connect(body.input);
    oscs.push(buzz);
    detunes.push(buzz.detune);

    // ── Pitch vibrato — delayed and swelling, with a slight random rate ──
    const vibRate = 5.5 + Math.random() * 0.7;
    const pitchLFO = ctx.createOscillator();
    pitchLFO.type = 'sine';
    pitchLFO.frequency.value = vibRate;
    const pitchLFOgain = ctx.createGain();
    pitchLFOgain.gain.setValueAtTime(0, t0);
    pitchLFOgain.gain.linearRampToValueAtTime(0, t0 + 0.20);                // 200ms hold (real player setup)
    pitchLFOgain.gain.linearRampToValueAtTime(freq * 0.009, t0 + 0.85);     // swell to ~0.9% depth (~15 cents)
    pitchLFO.connect(pitchLFOgain);
    for (const d of detunes) pitchLFOgain.connect(d);
    pitchLFO.start(t0); pitchLFO.stop(t0 + dur + 0.6);

    // ── Amplitude vibrato — adds expression (real vibrato is pitch + amp) ──
    const ampLFO = ctx.createOscillator();
    ampLFO.type = 'sine';
    ampLFO.frequency.value = vibRate * 0.985; // tiny rate offset for organic feel
    const ampLFOgain = ctx.createGain();
    ampLFOgain.gain.setValueAtTime(0, t0);
    ampLFOgain.gain.linearRampToValueAtTime(0, t0 + 0.22);
    ampLFOgain.gain.linearRampToValueAtTime(vol * 0.06, t0 + 0.85);          // 6% amp modulation
    ampLFO.connect(ampLFOgain);
    ampLFOgain.connect(out.gain);
    ampLFO.start(t0); ampLFO.stop(t0 + dur + 0.6);

    // Start oscillators
    for (const o of oscs) { o.start(t0); o.stop(t0 + dur + 0.6); }

    // ── Bow-rosin attack noise — band-passed around 5×fundamental ──
    const nSize = Math.floor(ctx.sampleRate * 0.45);
    const nBuf = ctx.createBuffer(1, nSize, ctx.sampleRate);
    const nData = nBuf.getChannelData(0);
    for (let i = 0; i < nSize; i++) nData[i] = (Math.random() * 2 - 1);
    const noise = ctx.createBufferSource(); noise.buffer = nBuf;
    const nFilt = ctx.createBiquadFilter();
    nFilt.type = 'bandpass';
    nFilt.frequency.value = Math.max(1200, Math.min(5500, freq * 5));
    nFilt.Q.value = 1.2;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0, t0);
    nGain.gain.linearRampToValueAtTime(vol * 0.32, t0 + 0.025);              // sharper attack edge
    nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);              // quick decay
    noise.connect(nFilt).connect(nGain).connect(body.input);
    noise.start(t0);

    // ── Master envelope — fast attack → smooth swell → sustain → exp release ──
    // Carefully shaped to feel like a real bow change, not a synthesizer.
    out.gain.setValueAtTime(0, t0);
    out.gain.linearRampToValueAtTime(vol * 0.42, t0 + 0.040);                // initial rosin grab
    out.gain.linearRampToValueAtTime(vol * 0.95, t0 + 0.180);                // bow speed picks up
    out.gain.linearRampToValueAtTime(vol,         t0 + 0.45);                // full bow weight
    out.gain.setValueAtTime(vol,                  t0 + Math.max(0.5, dur * 0.7));
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.4);
  }

  // ── Pluck a string by index (animated bow stroke + audio) ──
  // ── Play a string: sound + bow stroke + vibration ──
  // animateBow:false is a fingertip brushing across it (hover): a light pluck.
  function pluckString(i, options = {}) {
    const s = strings[i]; if (!s) return;
    const scale = Math.min(2.2, (options.amp ?? 0.08) / 0.08);
    playNote(s.freq, options.dur ?? 1.4, options.vol ?? 0.16);
    if (options.animateBow !== false) {
      const strokeDur = Math.max(0.4, Math.min(1.4, (options.dur ?? 1.1) * 0.5));
      exciteString(i, { kind: "bow", amp: 0.42 * scale, dur: strokeDur });
      startBowStroke(i, strokeDur);
    } else {
      exciteString(i, { kind: "pluck", amp: 0.34 * scale });
    }
  }

  // ── Pointer interaction: click strings (raycast) ──
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let downX = 0, downY = 0, downT = 0;
  host.addEventListener("pointerdown", (e) => {
    downX = e.clientX; downY = e.clientY; downT = performance.now();
  });
  host.addEventListener("pointerup", (e) => {
    const dx = e.clientX - downX, dy = e.clientY - downY;
    if (Math.hypot(dx, dy) > 6 || performance.now() - downT > 400) return;
    const r = host.getBoundingClientRect();
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    // Nearest string where the click meets the strings' plane (a tap within
    // the fingerboard's width); the tubes themselves are too thin to hit.
    const hit = stringPlaneHit(raycaster.ray);
    if (!hit || hit.y < VIB_SPAN.x - 6 || hit.y > VIB_SPAN.y || Math.abs(hit.x) > 3.2) return;
    let idx = 0;
    for (let i = 1; i < 4; i++) if (Math.abs(hit.x - STRING_X[i]) < Math.abs(hit.x - STRING_X[idx])) idx = i;
    pluckString(idx);
  });

  // ── Keyboard playable: 1234 = G D A E ──
  function onKey(e) {
    if (e.repeat) return;
    const m = { "1": 0, "2": 1, "3": 2, "4": 3, "g": 0, "d": 1, "a": 2, "e": 3 };
    const k = e.key.toLowerCase();
    if (m[k] !== undefined) { pluckString(m[k]); }
  }
  window.addEventListener("keydown", onKey);

  // expose for HTML buttons
  host.__pluck = pluckString;

  // ── Her name, played on her own violin ─────────────────────────────────────
  // Each letter of "Sanjeevani Shrivastava" maps to a degree of A natural minor
  // (letter index mod 7 → scale degree). The phrase sits in A minor and resolves
  // home to a long A4. Nobody else has this melody.
  let __signaturePlaying = false;
  host.__playSignature = (volume = 0.12) => {
    if (__signaturePlaying) return;
    __signaturePlaying = true;

    // Pitches in A natural minor
    const A4 = 440.00, B4 = 493.88, C5 = 523.25, D5 = 587.33;
    const E5 = 659.25, F5 = 698.46, G5 = 783.99;
    // string indices: 0=G, 1=D, 2=A, 3=E (open) — for the visual brush only
    const score = [
      // ─── S · a · n · j · e · e · v · a · n · i ───
      { i: 3, fr: E5, d: 0.34 }, // S → E5
      { i: 2, fr: A4, d: 0.32 }, // A → A4
      { i: 3, fr: G5, d: 0.30 }, // N → G5
      { i: 2, fr: C5, d: 0.28 }, // J → C5
      { i: 3, fr: E5, d: 0.50 }, // E → E5  (held)
      { i: 3, fr: E5, d: 0.22 }, // E → E5  (quick echo)
      { i: 2, fr: A4, d: 0.32 }, // V → A4
      { i: 2, fr: A4, d: 0.28 }, // A → A4
      { i: 3, fr: G5, d: 0.32 }, // N → G5
      { i: 2, fr: B4, d: 0.60 }, // I → B4  (rising lift before the breath)
      { rest: 0.25 },            // breath between names
      // ─── S · h · r · i · v · a · s · t · a · v · a ───
      { i: 3, fr: E5, d: 0.28 }, // S → E5
      { i: 2, fr: A4, d: 0.34 }, // H → A4
      { i: 2, fr: D5, d: 0.38 }, // R → D5
      { i: 2, fr: B4, d: 0.28 }, // I → B4
      { i: 2, fr: A4, d: 0.32 }, // V → A4
      { i: 2, fr: A4, d: 0.28 }, // A → A4
      { i: 3, fr: E5, d: 0.42 }, // S → E5
      { i: 3, fr: F5, d: 0.28 }, // T → F5  (the only F — a subtle color tone)
      { i: 2, fr: A4, d: 0.28 }, // A → A4
      { i: 2, fr: A4, d: 0.28 }, // V → A4
      { i: 2, fr: A4, d: 1.10 }, // A → A4  (final resolution, long)
    ];

    let t = 0;
    for (const n of score) {
      if (n.rest !== undefined) { t += n.rest; continue; }
      setTimeout(() => {
        exciteString(n.i, { kind: "bow", amp: 0.34, dur: n.d });
        startBowStroke(n.i, n.d * 1.1);
        playNote(n.fr, n.d * 1.35, volume);
      }, t * 1000);
      t += n.d;
    }
    // Allow re-play after the last note's release tail finishes
    setTimeout(() => { __signaturePlaying = false; }, t * 1000 + 600);
  };

  // ── MIDI pluck — drive the violin from a real MIDI keyboard ────────────────
  // Picks the closest open string for the *visual* animation, plays the *exact*
  // requested pitch through the synth. Velocity 0–1 scales amplitude + volume.
  host.__pluckMidi = (midi, velocity = 0.7) => {
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    // Find closest string by log-distance (so an octave above E still hits E string)
    let bestIdx = 0, bestDelta = Infinity;
    for (let i = 0; i < strings.length; i++) {
      const d = Math.abs(Math.log2(strings[i].freq / freq));
      if (d < bestDelta) { bestDelta = d; bestIdx = i; }
    }
    const vel = Math.max(0, Math.min(1, velocity));
    exciteString(bestIdx, { kind: "bow", amp: 0.24 + vel * 0.34, dur: 0.45 });
    playNote(freq, 0.95, 0.10 + velocity * 0.10);
    // Quick bow brush so it feels alive without dominating the scene
    startBowStroke(bestIdx, 0.45);
  };
  host.__setMute = (mute) => {
    window.__psan_muted = mute;
    if (masterMuteGain && actx) {
      const t = actx.currentTime;
      masterMuteGain.gain.cancelScheduledValues(t);
      masterMuteGain.gain.setValueAtTime(masterMuteGain.gain.value, t);
      masterMuteGain.gain.linearRampToValueAtTime(mute ? 0 : 1, t + 0.4);
    }
  };
  host.__isMuted = () => window.__psan_muted;
  // Call from inside a click/keydown handler. Resolves once the context is
  // running, so the first note after it is not dropped by playNote's
  // "still suspended" guard.
  host.__unlockAudio = () => {
    const ctx = ensureAudio();
    if (!ctx) return Promise.resolve(false);
    if (ctx.state === 'running') return Promise.resolve(true);
    return ctx.resume().then(() => ctx.state === 'running', () => false);
  };
  host.__playMelody = (id) => {
    let notes = [];
    // Note frequency table — kept inline so the score reads like a score
    const Eb3 = 156, F3 = 175, G3 = 196, Ab3 = 208, A3 = 220, Bb3 = 233, B3 = 247;
    const C4 = 262, D4 = 294, Eb4 = 311, E4 = 330, F4 = 349, Fs4 = 370, G4 = 392, Ab4 = 415, A4 = 440, Bb4 = 466, B4 = 494;
    const C5 = 523, Db5 = 554, D5 = 587, Eb5 = 622, E5 = 659, F5 = 698, Fs5 = 740, G5 = 784, A5 = 880;

    if (id === 2) {
      // Bach Partita No. 2, Chaconne excerpt
      notes = [
        { i: 1, d: 0.75 }, { i: 2, d: 0.25 }, { i: 1, d: 0.5 }, { i: 0, d: 0.5 },
        { i: 1, d: 1.0 }, { i: 2, d: 0.5, fr: 493 }, { i: 2, d: 0.5 },
        { i: 1, d: 1.5 }
      ];
    } else if (id === 3) {
      // ── Imperial March (Star Wars) — G minor, opening phrase ──
      notes = [
        { i: 0, d: 0.50 },                       // G
        { i: 0, d: 0.50 },                       // G
        { i: 0, d: 0.50 },                       // G
        { i: 0, d: 0.38, fr: Eb3 },              // Eb (dotted 8th)
        { i: 0, d: 0.14, fr: Bb3 },              // Bb (16th)
        { i: 0, d: 0.50 },                       // G
        { i: 0, d: 0.38, fr: Eb3 },              // Eb
        { i: 0, d: 0.14, fr: Bb3 },              // Bb
        { i: 0, d: 0.90 },                       // G (long)
        { i: 1, d: 0.50 },                       // D
        { i: 1, d: 0.50 },                       // D
        { i: 1, d: 0.50 },                       // D
        { i: 1, d: 0.38, fr: Eb4 },              // Eb high
        { i: 1, d: 0.14, fr: Bb3 },              // Bb
        { i: 1, d: 0.50, fr: Fs4 },              // F#
        { i: 1, d: 0.38, fr: Eb3 },              // Eb low
        { i: 1, d: 0.14, fr: Bb3 },              // Bb
        { i: 0, d: 1.20 },                       // G (resolution)
      ];
    } else if (id === 4) {
      // ── Cantina Band (Star Wars) — bouncy swing in A minor / C major ──
      notes = [
        { i: 2, d: 0.20 },                       // A
        { i: 2, d: 0.20, fr: G4 },               // G
        { i: 2, d: 0.20 },                       // A
        { i: 2, d: 0.20, fr: G4 },               // G
        { i: 2, d: 0.20 },                       // A
        { i: 2, d: 0.20, fr: G4 },               // G
        { i: 2, d: 0.20, fr: F4 },               // F
        { i: 2, d: 0.20, fr: E4 },               // E
        { i: 2, d: 0.40, fr: F4 },               // F (hold)
        { i: 2, d: 0.20, fr: E4 },               // E
        { i: 2, d: 0.40, fr: F4 },               // F
        { i: 1, d: 0.40, fr: C4 },               // C
        { i: 2, d: 0.20, fr: D4 },               // D
        { i: 2, d: 0.20, fr: E4 },               // E
        { i: 2, d: 0.20, fr: F4 },               // F
        { i: 2, d: 0.20, fr: G4 },               // G
        { i: 2, d: 0.60 },                       // A (resolution)
      ];
    } else if (id === 5) {
      // ── Binary Sunset / Force Theme — B♭ major, soaring ──
      notes = [
        { i: 1, d: 1.20, fr: Bb3 },              // Bb (long sustain)
        { i: 1, d: 0.50, fr: F4 },               // F (lift)
        { i: 1, d: 0.50, fr: Eb4 },              // Eb
        { i: 2, d: 1.00, fr: D5 },               // D (peak)
        { i: 2, d: 0.50, fr: C5 },               // C
        { i: 2, d: 0.50, fr: D5 },               // D
        { i: 2, d: 1.20, fr: Bb4 },              // Bb (resolve)
        { i: 1, d: 0.50, fr: G4 },               // G
        { i: 1, d: 0.50, fr: F4 },               // F
        { i: 1, d: 1.40, fr: Eb4 },              // Eb (long)
      ];
    } else if (id === 6) {
      // ── Duel of the Fates — dramatic, descending choral motif ──
      notes = [
        { i: 0, d: 0.30, fr: C4 },               // C
        { i: 0, d: 0.30, fr: F4 },               // F
        { i: 0, d: 0.30, fr: G4 },               // G
        { i: 0, d: 0.30, fr: Ab4 },              // Ab
        { i: 0, d: 0.45, fr: Ab4 },              // Ab (held)
        { i: 0, d: 0.30, fr: G4 },               // G
        { i: 0, d: 0.55, fr: F4 },               // F
        { i: 0, d: 0.45, fr: C4 },               // C
        // restate up an octave
        { i: 2, d: 0.30, fr: C5 },               // C high
        { i: 2, d: 0.30, fr: F5 },               // F
        { i: 2, d: 0.30, fr: G5 },               // G
        { i: 2, d: 0.30, fr: Ab4 },              // back down
        { i: 2, d: 0.80, fr: F4 },               // F (held)
      ];
    } else if (id === 7) {
      // ── Rey's Theme — gentle, hopeful melodic line ──
      notes = [
        { i: 1, d: 0.50, fr: Bb3 },              // Bb
        { i: 2, d: 0.25, fr: Eb5 },              // Eb
        { i: 2, d: 0.25 },                       // A
        { i: 1, d: 0.25, fr: G4 },               // G
        { i: 1, d: 0.50, fr: Bb4 },              // Bb high
        { i: 1, d: 0.35, fr: G4 },               // G
        { i: 2, d: 0.65 },                       // A (held)
        { i: 1, d: 0.45, fr: F4 },               // F
        { i: 1, d: 0.45, fr: G4 },               // G
        { i: 1, d: 1.00, fr: Bb4 },              // Bb (resolve)
      ];
    } else if (id === 8) {
      // ── Across the Stars (Anakin & Padmé love theme) — sweeping descent ──
      notes = [
        { i: 2, d: 0.50, fr: Db5 },              // Db5
        { i: 2, d: 0.50, fr: C5 },               // C
        { i: 1, d: 0.50, fr: Bb4 },              // Bb
        { i: 1, d: 0.50, fr: Ab4 },              // Ab
        { i: 1, d: 0.75, fr: G4 },               // G (held)
        { i: 1, d: 0.40, fr: F4 },               // F
        { i: 1, d: 0.40, fr: G4 },               // G
        { i: 1, d: 1.10, fr: Bb4 },              // Bb (swell)
        { i: 2, d: 0.50, fr: C5 },               // C
        { i: 1, d: 0.50, fr: Ab4 },              // Ab
        { i: 1, d: 1.30, fr: G4 },               // G (long resolve)
      ];
    } else {
      // Bach Partita No. 2, Chaconne (Epic Opening Chords / id=1)
      const Cs5 = 554;
      notes = [
        // Measure 1
        // D minor chord: D4(idx=1), A4(idx=2), F5(idx=3)
        { i: 1, d: 0, fr: D4 }, { i: 2, d: 0, fr: A4 }, { i: 3, d: 1.0, fr: F5 },
        // A major/C# chord: E4(idx=1), A4(idx=2), C#5(idx=3)
        { i: 1, d: 0, fr: E4 }, { i: 2, d: 0, fr: A4 }, { i: 3, d: 0.4, fr: Cs5 },
        // D minor chord: D4(idx=1), A4(idx=2), D5(idx=3)
        { i: 1, d: 0, fr: D4 }, { i: 2, d: 0, fr: A4 }, { i: 3, d: 0.7, fr: D5 },
        // Bb major chord: D4(idx=1), G4(idx=2), Bb4(idx=3)
        { i: 1, d: 0, fr: D4 }, { i: 2, d: 0, fr: G4 }, { i: 3, d: 0.7, fr: Bb4 },
        
        // Measure 2
        // G minor chord: G3(idx=0), D4(idx=1), Bb4(idx=2)
        { i: 0, d: 0, fr: G3 }, { i: 1, d: 0, fr: D4 }, { i: 2, d: 1.0, fr: Bb4 },
        // A major chord: A3(idx=0), E4(idx=1), C#5(idx=2)
        { i: 0, d: 0, fr: A3 }, { i: 1, d: 0, fr: E4 }, { i: 2, d: 0.4, fr: Cs5 },
        // D minor resolution: D4(idx=1), A4(idx=2), F5(idx=3)
        { i: 1, d: 0, fr: D4 }, { i: 2, d: 0, fr: A4 }, { i: 3, d: 1.8, fr: F5 },
      ];
    }
    let t = 0;
    for (const n of notes) {
      setTimeout(() => {
        if (n.fr) {
          // chord tones (d = 0) ring together; the last one carries the stroke
          exciteString(n.i, { kind: "bow", amp: 0.4, dur: Math.max(0.35, n.d) });
          playNote(n.fr, 0.6, 0.16);
          if (n.d > 0) startBowStroke(n.i, Math.max(0.3, n.d));
        } else {
          pluckString(n.i, { dur: n.d * 1.2, vol: 0.16 });
        }
      }, t * 1000);
      t += n.d;
    }
  };

  const ensembleMats = [];
  const seenMats = new Set();
  ensemble.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of list) {
      if (seenMats.has(mat)) continue;
      seenMats.add(mat);
      mat.userData.baseOpacity = mat.opacity == null ? 1 : mat.opacity;
      ensembleMats.push(mat);
    }
  });
  // ── Draw-call diet for the violin's own fittings (pegs, knobs, purfling…) ──
  shareMaterials(violin, keepFlag);
  mergeStaticMeshes(violin, keepFlag);

  // ── Ensemble physics ─────────────────────────────────────────────────────
  // Each instrument hangs on its own spring. On scroll the orchestra sinks
  // like objects with weight: the flute and fork react first, the piano and
  // harp lag, and each leans outward a little while it moves.
  //   [object, stiffness ω, drop factor, idle bob amp, bob freq, bob phase]
  const ensembleBodies = [
    [piano,    3.4, 1.00, 0.18, 0.45, 0.0],
    [guitar,   4.4, 1.05, 0.22, 0.50, 1.1],
    [forkGrp,  6.5, 1.10, 0.20, 0.60, 0.4],
    [metro,    5.2, 1.00, 0.08, 0.42, 2.0],
    [eguitar,  4.6, 1.08, 0.20, 0.48, 0.7],
    [standGrp, 5.0, 1.00, 0.10, 0.40, 1.4],
    [harp,     3.8, 1.02, 0.20, 0.38, 2.2],
    [fluteGrp, 6.8, 1.12, 0.22, 0.55, 0.0],
    [tablaGrp, 5.6, 0.98, 0.10, 0.50, 2.4],
  ].map(([o, w, drop, ba, bf, bp]) => ({
    o, w, drop, ba, bf, bp,
    rest: o.position.clone(),
    side: Math.sign(o.position.x) || 1,
    sy: { x: 0, v: 0 }, sz: { x: 0, v: 0 }, lean: 0,
  }));
  const bodyOf = new Map(ensembleBodies.map((b) => [b.o, b]));
  const violinSink = { x: 0, v: 0 };

  // ── Sympathetic resonance ──────────────────────────────────────────────
  // Real physics, shown, not heard: a string or fork driven at (or near) its
  // own frequency starts to ring. Every note the violin plays checks:
  //   · the A-440 tuning fork — rings for 440 Hz, and more weakly for A3 and
  //     D3, whose 2nd and 3rd overtones are 440 Hz;
  //   · each harp string — unison, or an octave / twelfth relationship;
  //   · the tabla — low notes thump the bass drum, high notes the treble.
  let forkE = 0;
  let noteGlow = 0;
  const airPush = { x: 0, v: 0 };
  function onNoteVisual(freq, vol = 0.15) {
    if (!(freq > 0)) return;
    const w = Math.min(1, vol / 0.16);
    for (const [k, gain] of [[1, 1], [2, 0.5], [3, 0.28]]) {
      if (Math.abs(1200 * Math.log2((freq * k) / 440)) < 35) forkE = Math.min(1, forkE + gain * 0.9 * w);
    }
    for (let i = 0; i < HARP_N; i++) {
      const c = 1200 * Math.log2(freq / harpPitch[i]);
      let g = 0;
      if (Math.abs(c) < 35) g = 1;                   // unison
      else if (Math.abs(c - 1200) < 35) g = 0.45;    // the note is this string's 2nd harmonic
      else if (Math.abs(c + 1200) < 35) g = 0.3;     // this string is the note's 2nd harmonic
      else if (Math.abs(c - 1902) < 35) g = 0.25;    // 3rd harmonic
      if (g) harpRing[i] = Math.min(1, harpRing[i] + g * w);
    }
    tablaHeads[freq < 330 ? 1 : 0].s.v += 7 * w;
    airPush.v += 3.2 * w;
    noteGlow = Math.min(1, noteGlow + 0.5 * w);
  }

  // ── Rosin dust: a few specks shaken off the hair while the bow moves ──
  const ROSIN_N = 72;
  const rosinPos = new Float32Array(ROSIN_N * 3);
  const rosinCol = new Float32Array(ROSIN_N * 3);
  const rosinVel = new Float32Array(ROSIN_N * 3);
  const rosinLife = new Float32Array(ROSIN_N);
  const rosinGeo = new THREE.BufferGeometry();
  rosinGeo.setAttribute("position", new THREE.BufferAttribute(rosinPos, 3));
  rosinGeo.setAttribute("color", new THREE.BufferAttribute(rosinCol, 3));
  const rosin = new THREE.Points(rosinGeo, new THREE.PointsMaterial({
    size: 0.2, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true,
  }));
  rosin.frustumCulled = false;
  violin.add(rosin);
  let rosinNext = 0, rosinAcc = 0, rosinAlive = 0;
  function emitRosin(x, y, z, rate, dt) {
    rosinAcc += rate * dt;
    while (rosinAcc >= 1) {
      rosinAcc -= 1;
      const k = rosinNext; rosinNext = (rosinNext + 1) % ROSIN_N;
      rosinPos[k * 3] = x + (Math.random() - 0.5) * 0.6;
      rosinPos[k * 3 + 1] = y + (Math.random() - 0.5) * 0.4;
      rosinPos[k * 3 + 2] = z;
      rosinVel[k * 3] = (Math.random() - 0.5) * 2.4;
      rosinVel[k * 3 + 1] = 0.4 + Math.random() * 1.6;
      rosinVel[k * 3 + 2] = 0.8 + Math.random() * 1.6;
      rosinLife[k] = 0.9 + Math.random() * 0.9;
      rosinAlive = Math.max(rosinAlive, 1);
    }
  }
  function updateRosin(dt) {
    if (rosinAlive === 0 && rosinAcc < 1) return;
    rosinAlive = 0;
    const drag = Math.exp(-2.4 * dt);
    for (let k = 0; k < ROSIN_N; k++) {
      if (rosinLife[k] <= 0) continue;
      rosinLife[k] -= dt;
      const i = k * 3;
      rosinVel[i] *= drag;
      rosinVel[i + 1] = rosinVel[i + 1] * drag - 3.0 * dt;   // settles like dust
      rosinVel[i + 2] *= drag;
      rosinPos[i] += rosinVel[i] * dt;
      rosinPos[i + 1] += rosinVel[i + 1] * dt;
      rosinPos[i + 2] += rosinVel[i + 2] * dt;
      const a = rosinLife[k] > 0 ? Math.min(1, rosinLife[k] / 0.8) * 0.9 : 0;
      rosinCol[i] = a; rosinCol[i + 1] = a * 0.93; rosinCol[i + 2] = a * 0.8;
      if (rosinLife[k] > 0) rosinAlive++;
    }
    rosinGeo.attributes.position.needsUpdate = true;
    rosinGeo.attributes.color.needsUpdate = true;
  }

  // ── Air: dust motes drifting through the stage light ──
  // Entirely in the vertex shader (one draw call, no per-frame JS loop).
  // Notes push the motes outward from the violin — a visible pressure wave.
  const MOTE_N = 200;
  const motePos = new Float32Array(MOTE_N * 3);
  const moteSeed = new Float32Array(MOTE_N * 4);
  for (let i = 0; i < MOTE_N; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 180;
    motePos[i * 3 + 1] = Math.random() * 120 - 50;
    motePos[i * 3 + 2] = Math.random() * 110 - 70;
    for (let k = 0; k < 4; k++) moteSeed[i * 4 + k] = Math.random();
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute("aSeed", new THREE.BufferAttribute(moteSeed, 4));
  const moteMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPush: { value: 0 },
      uSize: { value: 1.6 * renderer.getPixelRatio() },
      uColor: { value: new THREE.Color(0xffc88a) },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uPush;
      uniform float uSize;
      attribute vec4 aSeed;
      varying float vA;
      void main() {
        vec3 p = position;
        p.y = mod(p.y + uTime * (0.8 + aSeed.w * 1.4) + 50.0, 120.0) - 50.0;  // slow convection
        p.x += sin(uTime * 0.19 + aSeed.x * 6.2832) * 3.2;
        p.z += cos(uTime * 0.15 + aSeed.y * 6.2832) * 2.6;
        vec3 away = p - vec3(0.0, 6.0, 0.0);
        float dist = length(away) + 0.001;
        p += (away / dist) * uPush * 10.0 * exp(-dist / 30.0);               // sound pushes air
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float edge = smoothstep(-50.0, -36.0, p.y) * (1.0 - smoothstep(56.0, 70.0, p.y));
        float tw = 0.5 + 0.5 * sin(uTime * (0.6 + aSeed.z * 1.4) + aSeed.w * 40.0);
        vA = edge * (0.35 + 0.65 * tw);
        gl_PointSize = uSize * (0.6 + aSeed.z * 1.1) * (140.0 / -mv.z);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vA;
      void main() {
        float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(uColor, a * vA * uOpacity);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  scene.add(motes);

  // ── Stage light: a soft warm pool behind the orchestra (one quad) ──
  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = glowCanvas.height = 128;
  {
    const g = glowCanvas.getContext("2d");
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.4, "rgba(255,255,255,0.42)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  const stageGlowMat = new THREE.MeshBasicMaterial({
    map: glowTex, color: 0xff9a4a, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const stageGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), stageGlowMat);
  stageGlow.scale.set(300, 240, 1);
  stageGlow.position.set(0, 4, -120);
  scene.add(stageGlow);
  let glowBase = 0.12;
  // Theme colours for the air (called from __setStringStyle).
  function applyAirPalette(palette) {
    const hex = { saber: 0x7fb8ff, neon: 0x3fd2ff, gold: 0xffc870, ivory: 0xffd9a8 }[palette] ?? 0xff9a4a;
    stageGlowMat.color.setHex(hex);
    moteMat.uniforms.uColor.value.setHex(palette === "default" ? 0xffc88a : hex);
    glowBase = palette === "saber" || palette === "neon" ? 0.1 : 0.12;
  }

  // For the test harness: tune the main materials live.
  host.__materials = { ebony: ebonyMat, neck: neckMat, body: bodyMat, lacquer: blackLacquer, flute: fluteSilver, bloom: bloomPass, arch: archUniform.value };
  // For the test harness: the live physics state.
  host.__motionState = () => ({
    strings: strings.map((s) => +Math.max(s.pluckU.x, s.bowU.x).toFixed(3)),
    glow: strings.map((s) => +s.glow.toFixed(3)),
    bow: { x: +bowS.px.x.toFixed(2), y: +bowS.py.x.toFixed(2), z: +bowS.pz.x.toFixed(2), rz: +bowS.rz.x.toFixed(3), stroking: !!bowStroke },
    rot: { x: +rot.x.x.toFixed(3), y: +rot.y.x.toFixed(3), vy: +rot.y.v.toFixed(3) },
    fork: +forkE.toFixed(3),
    harp: +harpRing.reduce((a, b) => a + b, 0).toFixed(3),
    air: +airPush.x.toFixed(3),
    rosin: rosinAlive,
    sink: +violinSink.x.toFixed(2),
    ensemble: ensembleBodies.map((b) => +b.sy.x.toFixed(2)),
  });

  const clock = new THREE.Timer();
  // Entrance (camera dolly + ensemble fade) starts at entranceT0 on the
  // violin's clock. Infinity holds it at the opening pose.
  let entranceT0 = opts.holdEntrance ? Infinity : 0;
  // A held violin also sleeps (no frames, no GPU) until __wake(): it sits
  // under the intro, so drawing it there would only slow the intro down.
  let awake = !opts.holdEntrance;
  let compiled = false;
  let stopLoop = () => {};
  let loopStarted = false;
  const startLoop = () => {
    if (loopStarted || !awake || !compiled) return;
    loopStarted = true;
    stopLoop = runWhenVisible(host, step);
  };
  host.__wake = () => { awake = true; startLoop(); };
  host.__beginEntrance = () => {
    host.__wake();
    if (entranceT0 === Infinity) entranceT0 = clock.getElapsed();
  };
  // Where the violin is right now — the intro morphs its particles onto this.
  host.__getPose = () => ({
    cam: camera.position.toArray(),
    fov: camera.fov,
    quat: violin.quaternion.toArray(),
    pos: violin.position.toArray(),
  });
  // Loop state.
  let lastNow = nowS();
  let ensembleFaded = false;
  let lastPendSign = 1;
  let tickSide = 0;
  const strokeTarget = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 };

  // Per-frame cost readout (draw calls include the bloom passes).
  renderer.info.autoReset = false;
  let frameMs = 0;
  host.__renderInfo = () => ({
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    programs: renderer.info.programs ? renderer.info.programs.length : 0,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    frameMs,
  });
  function step() {
    const stepStart = performance.now();
    renderer.info.reset();
    clock.update();
    const t = clock.getElapsed();
    const te = Math.max(0, t - entranceT0);

    const now = nowS();
    const dtAll = Math.min(0.1, Math.max(0, now - lastNow));
    lastNow = now;
    // Stiff springs stay stable on slow frames by taking two half steps.
    const sub = dtAll > 1 / 50 ? 2 : 1;
    const dt = dtAll / sub;

    // ── Violin body: springs toward a slow, uneven sway, with inertia ──
    const swayY = REDUCE_MOTION ? 0 : 0.36 * Math.sin(t * 0.2) + 0.07 * Math.sin(t * 0.53 + 1.3);
    const breathX = REDUCE_MOTION ? 0 : 0.022 * Math.sin(t * 0.37 + 0.4);
    if (!dragging) {
      let ty = swayY + targetRotY;
      // after a fling, settle on the nearest equivalent pose — never unwind turns
      ty += Math.PI * 2 * Math.round((rot.y.x - ty) / (Math.PI * 2));
      const tx = targetRotX + breathX;
      for (let k = 0; k < sub; k++) {
        if (spinFree > 0) {
          // free spin: mostly friction, the pull back to the pose eases in
          spinFree = Math.max(0, spinFree - dt);
          const ease = 1 - spinFree / SPIN_FREE;
          springStep(rot.y, ty, 0.5 + 2.9 * ease * ease, 0.5 + 0.22 * ease, dt);
        } else {
          springStep(rot.y, ty, 3.4, 0.72, dt);
        }
        springStep(rot.x, tx, 3.8, 0.75, dt);
      }
    }
    violin.rotation.x = rot.x.x;
    violin.rotation.y = rot.y.x;

    // ── Bow ──
    let bowTarget = BOW_REST, bw = 5.0, bz = 0.8;
    let strokeStr = -1, strokeDrive = 1;
    if (bowStroke) {
      const u = (now - bowStroke.t0) / bowStroke.dur;
      if (u >= 1) {
        bowStroke = null;
      } else {
        // A real stroke: the bow accelerates, travels, decelerates — position
        // is the integral of a (1 − cos) speed curve. Speed drives loudness.
        const travel = u - Math.sin(2 * Math.PI * u) / (2 * Math.PI);
        strokeTarget.px = -bowStroke.dir * 9 + bowStroke.dir * 18 * travel;
        strokeTarget.py = SOUND_Y;
        strokeTarget.pz = stringZAt(SOUND_Y) + 0.12 - 0.07 * Math.sin(Math.PI * u); // hair presses in mid-stroke
        strokeTarget.rx = -0.18;
        strokeTarget.ry = BOW_TILT[bowStroke.str];
        strokeTarget.rz = 0;
        bowTarget = strokeTarget; bw = 30; bz = 0.92;
        strokeStr = bowStroke.str;
        strokeDrive = 0.35 + 0.65 * (1 - Math.cos(2 * Math.PI * u)) / 2;
      }
    }
    if (strokeStr < 0 && interactiveBow) { bowTarget = interactiveBowTarget; bw = 13; bz = 0.7; }
    // In a stroke the bow is set on the string first (rotation lands in
    // ~0.07 s), then drawn — it used to swing into place mid-stroke.
    const bwRot = strokeStr >= 0 ? 55 : bw, bzRot = strokeStr >= 0 ? 1 : bz;
    for (let k = 0; k < sub; k++) {
      for (const key in bowS) {
        const rotCh = key.charCodeAt(0) === 114; // 'r' channels
        springStep(bowS[key], bowTarget[key], rotCh ? bwRot : bw, rotCh ? bzRot : bz, dt);
      }
    }
    // the stick trails its own motion a little, like a held, weighted bow
    const bowLean = Math.max(-0.06, Math.min(0.06, bowS.px.v * 0.0018));
    bow.position.set(bowS.px.x, bowS.py.x, bowS.pz.x);
    bow.rotation.set(bowS.rx.x, bowS.ry.x, bowS.rz.x + bowLean);

    // Bow → strings: stroke loudness follows bow speed; air-bowing with the
    // pointer makes the string under the hair answer the bow's speed.
    for (const st of strings) st.bowDrive = 1;
    const bowSpeed = Math.abs(bowS.px.v);
    if (strokeStr >= 0) {
      strings[strokeStr].bowDrive = strokeDrive;
      emitRosin(STRING_X[strokeStr], bowS.py.x, stringZAt(bowS.py.x) + 0.15, 28 * strokeDrive, dtAll);
    } else if (interactiveBow && bowSpeed > 5) {
      const st = strings[interactiveBowTarget.str];
      st.bowA = Math.max(st.bowU.x > 0 ? st.bowA * 0.97 : 0, Math.min(0.3, bowSpeed / 90));
      st.bowT0 = now - 0.08; st.bowDur = 0.04;
      if (bowSpeed > 9) emitRosin(STRING_X[interactiveBowTarget.str], bowS.py.x, stringZAt(bowS.py.x) + 0.15, Math.min(26, bowSpeed * 0.3), dtAll);
    }
    updateRosin(dtAll);
    const stringEnergy = updateStrings(now, dtAll);

    // ── Scroll: the orchestra sinks, each piece on its own spring ──
    const vh = window.innerHeight || 1;
    const rawScroll = Math.min(1, Math.max(0, ((window.scrollY || 0) - vh * 0.04) / (vh * 0.9)));
    const scrollT = rawScroll * rawScroll * (3 - 2 * rawScroll);
    for (let k = 0; k < sub; k++) {
      springStep(violinSink, -scrollT * 72, 6.0, 0.9, dt);
      for (const b of ensembleBodies) {
        springStep(b.sy, -scrollT * 84 * b.drop, b.w, 0.62, dt);
        springStep(b.sz, -scrollT * 8, b.w, 0.8, dt);
      }
    }

    const intro = Math.min(1, te / 3.1);
    const introE = 1 - (1 - intro) ** 3;
    // Camera stays on the title. The orchestra itself drops, so the
    // scroll reads as a downward exit instead of a tilt that lifts them.
    camera.position.set(0, 14 - introE * 10, 172 - introE * 34);
    camera.lookAt(0, 0, 0);
    violin.position.y = violinSink.x;

    const introFade = Math.min(1, te / 1.4);
    if (!ensembleFaded) {
      for (const mat of ensembleMats) {
        if (mat.userData.baseOpacity >= 0.999) mat.transparent = introFade < 0.999;
        mat.opacity = mat.userData.baseOpacity * introFade;
      }
      ensembleFaded = introFade >= 1;
    }

    // Weighted idle (a few millimetres of breath) + scroll spring + lean.
    for (const b of ensembleBodies) {
      b.o.position.set(
        b.rest.x,
        b.rest.y + Math.sin(t * b.bf + b.bp) * b.ba + b.sy.x,
        b.rest.z + b.sz.x,
      );
      b.lean = Math.max(-0.16, Math.min(0.16, b.sy.v * 0.0009 * b.side));
    }
    piano.rotation.y = 0.62 + Math.sin(t * 0.22) * 0.015;
    piano.rotation.z = bodyOf.get(piano).lean;
    guitar.rotation.z = Math.sin(t * 0.33) * 0.012 + bodyOf.get(guitar).lean;
    forkGrp.rotation.y = 0.2 + Math.sin(t * 0.4) * 0.04;
    forkGrp.rotation.z = bodyOf.get(forkGrp).lean;
    eguitar.rotation.z = 0.08 + Math.sin(t * 0.36) * 0.012 + bodyOf.get(eguitar).lean;
    standGrp.rotation.z = bodyOf.get(standGrp).lean;
    sheet.rotation.x = -0.35 + Math.sin(t * 1.4) * 0.012;
    harp.rotation.z = Math.sin(t * 0.27) * 0.01 + bodyOf.get(harp).lean;
    fluteGrp.rotation.x = 0.08 + Math.sin(t * 0.3) * 0.03;
    fluteGrp.rotation.z = Math.PI / 2 + bodyOf.get(fluteGrp).lean;
    metro.rotation.z = bodyOf.get(metro).lean;
    tablaGrp.rotation.z = bodyOf.get(tablaGrp).lean;

    // Metronome: each end of the swing is a tick — the tabla answers softly.
    mRod.rotation.z = Math.sin(t * 2.45) * 0.42;
    const pendSign = Math.cos(t * 2.45) >= 0 ? 1 : -1;
    if (pendSign !== lastPendSign && introFade >= 1 && !REDUCE_MOTION) {
      tablaHeads[tickSide].s.v += 2.6;
      tickSide ^= 1;
    }
    lastPendSign = pendSign;
    for (const d of tablaHeads) {
      for (let k = 0; k < sub; k++) springStep(d.s, 0, 24, 0.16, dt);  // a taut membrane
      d.head.position.y = d.y + d.s.x * 3;
      d.head.scale.y = 1 + Math.max(0, d.s.x) * 8;
      d.patch.position.y = d.py + d.s.x * 3 + Math.max(0, d.s.x) * 0.72;
    }

    // Tuning fork: the tines swing in antiphase, as a real fork's do.
    forkE = forkE > 0.002 ? forkE * Math.exp(-dtAll / 2.8) : 0;
    const tine = forkE * 0.05 * Math.sin(now * 2 * Math.PI * 9);
    for (const f of forkTines) f.rotation.z = tine * f.userData.side;
    forkSteel.emissiveIntensity = forkE * 0.85;

    // Harp: ringing strings fade over ~2 s.
    const harpDecay = Math.exp(-dtAll / 1.9);
    for (let i = 0; i < HARP_N; i++) harpRing[i] = harpRing[i] > 0.002 ? harpRing[i] * harpDecay : 0;
    harpUniforms.uTime.value = t;

    // Air and light.
    for (let k = 0; k < sub; k++) springStep(airPush, 0, 4.2, 0.3, dt);
    moteMat.uniforms.uPush.value = airPush.x;
    moteMat.uniforms.uTime.value = REDUCE_MOTION ? 0 : t;
    moteMat.uniforms.uOpacity.value = 0.55 * introFade;
    noteGlow = Math.max(0, noteGlow - dtAll * 0.9);
    stageGlowMat.opacity = (glowBase + noteGlow * 0.07 + Math.min(1, stringEnergy) * 0.03) * introFade;

    composer.render();
    frameMs = frameMs * 0.9 + (performance.now() - stepStart) * 0.1;
  }

  // Compile every shader before the first frame. compileAsync uses the
  // browser's parallel shader compile, so the page does not freeze for the
  // half second a first synchronous render of this scene costs.
  const markCompiled = () => { compiled = true; startLoop(); };
  if (typeof renderer.compileAsync === 'function') {
    renderer.compileAsync(scene, camera).then(markCompiled, markCompiled);
  } else {
    markCompiled();
  }

  // Update camera aspect on resize
  const obs = new ResizeObserver(() => {
    camera.aspect = aspect(host);
    camera.updateProjectionMatrix();
    const r = host.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      composer.setSize(r.width, r.height);
    }
    if (updateMinStringRadius()) refreshStringGeometry();
  });
  obs.observe(host);

  host.__disposeViolin = () => {
    stopLoop();
    try { obs.disconnect(); } catch (e) {}
    try { hostRo.disconnect(); } catch (e) {}
    try { composer.dispose(); } catch (e) {}
    try { renderer.dispose(); } catch (e) {}
    const canvas = renderer.domElement;
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    for (const key of [
      '__pluck', '__playMelody', '__playSignature', '__setMute',
      '__isMuted', '__pluckMidi', '__setStringStyle', '__disposeViolin',
      '__unlockAudio', '__beginEntrance', '__getPose', '__wake',
    ]) {
      try { delete host[key]; } catch (e) {}
    }
  };
}

// The six card scenes (plate, Bloch sphere, fork, neural net, vision, quantum
// field) live in cardScenes.js: loaded only when the first card nears the
// viewport, and drawn through one shared WebGL renderer.
