import { useEffect, useRef, useState } from 'react';
import SwitchArcade, { paintGlass } from './SwitchArcade.jsx';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// A handheld, built to be looked at.
// Frame: front face is +z, blue controller is −x, red is +x, up is +y.
// The camera sits on +z. A tap on the glass opens the fragments.
//
// Sizes follow a real handheld at 1 unit ≈ 50 mm: 102 mm tall, 14 mm thick,
// 36 mm controllers with a large arc on the outer corners, a 7" 16:9 panel.

const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const PHONE = window.matchMedia('(max-width: 767px)').matches;
const SHADOWS = !PHONE;  // one 2k shadow map; skipped on phones

const H = 2.02;          // body height
const TABLET_W = 3.46;   // black tablet
const JOY_W = 0.72;      // one controller
const JOY_R = 0.31;      // the controller's outer corner arc
const GAP = 0.012;       // seam when the controllers are home
const D = 0.28;          // thickness
const BLUE = 0x0fbcec;
const RED = 0xff3b28;

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function paintScreen(ctx, w, h, wake) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  roundRect(ctx, 1, 1, w - 2, h - 2, 14);
  ctx.clip();

  // Asleep: the cool gray glass from a powered-down panel.
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#d5d8dc');
  g.addColorStop(0.45, '#aeb4bb');
  g.addColorStop(1, '#8e949c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const sheen = ctx.createLinearGradient(0, 0, w * 0.7, h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.45)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  if (wake <= 0.001) {
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.globalAlpha = wake;
  paintGlass(ctx, w, h);
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.2, w * 0.5, h * 0.5, w * 0.68);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
  ctx.restore();
}

function roundRect(ctx, x, y, rw, rh, r) {
  const rr = Math.min(r, rw / 2, rh / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + rw, y, x + rw, y + rh, rr);
  ctx.arcTo(x + rw, y + rh, x, y + rh, rr);
  ctx.arcTo(x, y + rh, x, y, rr);
  ctx.arcTo(x, y, x + rw, y, rr);
  ctx.closePath();
}

// Pad-printed legend: light gray, plain sans, like the ink on a real cap.
function glyphTex(ch) {
  return canvasTex(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = '#d4d4d6';
    g.font = '500 70px "Helvetica Neue", Helvetica, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, 64, 68);
  });
}

// Direction arrow: molded, so only a shade lighter than the cap.
function arrowTex() {
  return canvasTex(96, 96, (g) => {
    g.clearRect(0, 0, 96, 96);
    g.fillStyle = '#5c5c62';
    g.beginPath();
    g.moveTo(48, 30);
    g.lineTo(66, 60);
    g.lineTo(30, 60);
    g.closePath();
    g.fill();
  });
}

function ringTex() {
  return canvasTex(96, 96, (g) => {
    g.clearRect(0, 0, 96, 96);
    g.fillStyle = '#060607';
    g.beginPath();
    g.arc(48, 48, 26, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#3a3a3f';
    g.lineWidth = 3;
    g.stroke();
  });
}

function houseTex() {
  return canvasTex(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = '#b9babd';
    g.beginPath();
    g.moveTo(64, 30);
    g.lineTo(100, 62);
    g.lineTo(90, 62);
    g.lineTo(90, 96);
    g.lineTo(72, 96);
    g.lineTo(72, 74);
    g.lineTo(56, 74);
    g.lineTo(56, 96);
    g.lineTo(38, 96);
    g.lineTo(38, 62);
    g.lineTo(28, 62);
    g.closePath();
    g.fill();
  });
}

// Exhaust slots on the top edge.
function ventTex() {
  return canvasTex(512, 48, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#040405';
    const n = 15;
    const pitch = w / n;
    for (let i = 0; i < n; i++) {
      roundRect(g, i * pitch + pitch * 0.2, h * 0.14, pitch * 0.6, h * 0.72, 6);
      g.fill();
    }
  });
}

// The table: a faint pool of light, and the contact shadow inside it.
function floorTex() {
  return canvasTex(1024, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.save();
    g.translate(w / 2, h / 2);
    g.scale(1, h / w);
    const pool = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.5);
    pool.addColorStop(0, 'rgba(255,236,214,0.085)');
    pool.addColorStop(0.5, 'rgba(255,236,214,0.035)');
    pool.addColorStop(1, 'rgba(255,236,214,0)');
    g.fillStyle = pool;
    g.fillRect(-w / 2, -w / 2, w, w);
    const dark = g.createRadialGradient(0, 0, w * 0.03, 0, 0, w * 0.37);
    dark.addColorStop(0, 'rgba(0,0,0,0.82)');
    dark.addColorStop(0.5, 'rgba(0,0,0,0.42)');
    dark.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = dark;
    g.fillRect(-w / 2, -w / 2, w, w);
    g.restore();
  });
}

function sweepTex() {
  return canvasTex(128, 512, (g, w, h) => {
    const rad = g.createLinearGradient(0, 0, w, 0);
    rad.addColorStop(0, 'rgba(255,255,255,0)');
    rad.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    rad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, w, h);
  });
}

// A photo studio to reflect: a dim room with softboxes. The glass and the
// glossy caps pick these up as long, clean highlights that move as it turns.
function studioEnvironment(renderer) {
  const env = new THREE.Scene();
  const unit = new THREE.PlaneGeometry(1, 1);
  const roomGeo = new THREE.BoxGeometry(40, 40, 40);
  const made = [];
  const basic = (color, power, side) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side });
    made.push(m);
    return m;
  };
  env.add(new THREE.Mesh(roomGeo, basic(0x15151a, 1, THREE.BackSide)));
  // Each softbox faces the product. `along` turns its long (w) side to a
  // chosen direction, for strips that must fall across the glass at an angle.
  const softbox = (w, h, x, y, z, color, power, along) => {
    const p = new THREE.Mesh(unit, basic(color, power, THREE.DoubleSide));
    p.scale.set(w, h, 1);
    p.position.set(x, y, z);
    p.lookAt(0, 0, 0);
    if (along) {
      const zAxis = p.position.clone().normalize().negate();
      const xAxis = along.clone().addScaledVector(zAxis, -along.dot(zAxis)).normalize();
      const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis);
      p.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
    }
    env.add(p);
  };
  softbox(10, 6, -2, 10, 3, 0xfff3e4, 4.2);     // overhead
  softbox(4, 8, -10, 3, 6, 0xffffff, 6.5);      // key, camera left
  softbox(1.6, 9, 10, 1.5, 5, 0xcfe2ff, 4.5);   // cool strip, camera right
  softbox(2.4, 8, 6, 3.5, -10, 0xffffff, 7);    // rim, behind right
  softbox(2.4, 8, -7, 3.5, -10, 0xffffff, 4.5); // rim, behind left
  // The streak in the glass. At the resting angle the screen mirrors the
  // lower left of the room; this strip sits where only the top-left corner
  // of the glass catches it, and the idle drift slides it in and out.
  softbox(9, 0.75, -8.0, -3.55, 4.7, 0xe6eeff, 2.0, new THREE.Vector3(0.44, 0.33, 0.83));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.02).texture;
  pmrem.dispose();
  unit.dispose();
  roomGeo.dispose();
  made.forEach((m) => m.dispose());
  return tex;
}

// Outline of a rectangle with its own radius on each corner, counter-clockwise.
// radii = [topRight, topLeft, bottomLeft, bottomRight]
function outline(w, h, radii, seg = 16) {
  const pts = [];
  const corner = (cx, cy, r, a0) => {
    const n = r < 0.03 ? 3 : seg;
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * Math.PI / 2;
      pts.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  };
  const [tr, tl, bl, br] = radii;
  corner(w / 2 - tr, h / 2 - tr, tr, 0);
  corner(-w / 2 + tl, h / 2 - tl, tl, Math.PI / 2);
  corner(-w / 2 + bl, -h / 2 + bl, bl, Math.PI);
  corner(w / 2 - br, -h / 2 + br, br, Math.PI * 1.5);
  return pts;
}

export default function NintendoSwitch() {
  const hostRef = useRef(null);
  const [arcade, setArcade] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const open = () => setArcade(true);
    host.addEventListener('switch-screen', open);
    return () => host.removeEventListener('switch-screen', open);
  }, []);

  useEffect(() => {
    hostRef.current?.__setPaused?.(arcade);
  }, [arcade]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const geos = [];
    const mats = [];
    const textures = [];

    const trackG = (g) => { geos.push(g); return g; };
    const trackM = (m) => { mats.push(m); return m; };
    const trackT = (t) => { textures.push(t); return t; };
    const phys = (opts) => trackM(new THREE.MeshPhysicalMaterial(opts));
    const flat = (opts) => trackM(new THREE.MeshBasicMaterial(opts));
    // Opaque plastic and rubber cast and catch shadows; decals and glass do not.
    const solid = (mesh) => { mesh.castShadow = SHADOWS; mesh.receiveShadow = SHADOWS; return mesh; };

    const rbox = (w, h, d, r) => {
      const rad = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
      return trackG(new RoundedBoxGeometry(w, h, d, 4, Math.max(0.001, rad)));
    };
    // Extrusions come out faceted (one normal per face). Welding the vertices
    // gives area-weighted normals: flat faces stay flat, arcs and bevels blend.
    const smooth = (raw) => {
      raw.deleteAttribute('uv');
      raw.deleteAttribute('normal');
      const g = mergeVertices(raw, 1e-4);
      g.computeVertexNormals();
      raw.dispose();
      return trackG(g);
    };
    // A plate with rounded corners and rounded front and back edges, centred.
    const slab = (w, h, d, radii, bevel) => {
      const pts = outline(w - 2 * bevel, h - 2 * bevel, radii.map((r) => Math.max(0.006, r - bevel)));
      const raw = new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
        depth: d - 2 * bevel,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 5,
      });
      raw.translate(0, 0, -(d - 2 * bevel) / 2);
      return smooth(raw);
    };
    // A solid of revolution about +z. profile: [radius, height] pairs running
    // up the outside and then in across the top.
    const lathe = (profile, seg = 40) => {
      const g = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), seg);
      g.rotateX(Math.PI / 2);
      return trackG(g);
    };
    const disc = (r, seg = 28) => trackG(new THREE.CircleGeometry(r, seg));
    const quad = (w, h) => trackG(new THREE.PlaneGeometry(w, h));

    // The stage sits on the opaque section colour, so the canvas can be solid.
    // A transparent framebuffer costs a full composite on every frame.
    const renderer = new THREE.WebGLRenderer({ antialias: !PHONE, alpha: false });
    renderer.setClearColor(0x0d0603, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PHONE ? 1 : 1.25));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral keeps the controller colours saturated where they are lit and
    // still rolls the highlights off, so the plastic can be shaded for real.
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = SHADOWS;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = PHONE ? 'pan-y' : 'none';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d0603);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 40);

    const envTex = studioEnvironment(renderer);
    scene.environment = envTex;
    scene.environmentIntensity = 0.85;

    const key = new THREE.DirectionalLight(0xfff4e8, 2.05);
    key.position.set(-3.6, 5.2, 6.4);
    if (SHADOWS) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      const sc = key.shadow.camera;
      sc.left = -3.6; sc.right = 3.6; sc.top = 2.4; sc.bottom = -2.4; sc.near = 2; sc.far = 18;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.012;
      key.shadow.radius = 3.5;
      key.shadow.autoUpdate = false;
      key.shadow.needsUpdate = true;
    }
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xbcd8ff, 0.32);
    fill.position.set(5.2, 1.4, 3.4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffffff, 1.1);
    rim.position.set(1.6, 3.4, -5.5);
    scene.add(rim);

    const floor = new THREE.Mesh(
      quad(8.6, 3.5),
      flat({ map: trackT(floorTex()), transparent: true, depthWrite: false }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.42;
    scene.add(floor);

    const pivot = new THREE.Group();
    // Beauty angle: enough top to show the shoulder buttons, enough turn
    // to show the red controller's thickness. Front stays readable.
    pivot.rotation.set(0.28, -0.4, 0);
    scene.add(pivot);

    // ── materials ──
    const shell = phys({ color: 0x1b1c1f, roughness: 0.56, metalness: 0 });
    const standMat = phys({ color: 0x212226, roughness: 0.7, metalness: 0 });
    // Soft-touch controller plastic: matte, with a pale sheen at glancing angles.
    const blueMat = phys({
      color: BLUE, roughness: 0.47, metalness: 0,
      sheen: 0.4, sheenRoughness: 0.5, sheenColor: 0x8fdcff,
    });
    const redMat = phys({
      color: RED, roughness: 0.47, metalness: 0,
      sheen: 0.4, sheenRoughness: 0.5, sheenColor: 0xffb0a2,
    });
    const btnMat = phys({
      color: 0x101012, roughness: 0.27, metalness: 0,
      clearcoat: 0.55, clearcoatRoughness: 0.22,
    });
    const triggerMat = phys({ color: 0x131315, roughness: 0.42, metalness: 0 });
    const rubber = phys({
      color: 0x232326, roughness: 0.8, metalness: 0,
      sheen: 0.55, sheenRoughness: 0.65, sheenColor: 0x5a5a5e,
    });
    const recess = trackM(new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 1, metalness: 0 }));
    const railMat = phys({ color: 0x0d0d0f, roughness: 0.5, metalness: 0.25 });
    const metal = phys({ color: 0x8b8e94, roughness: 0.36, metalness: 0.92 });
    const railBtn = phys({ color: 0x2b2c30, roughness: 0.45, metalness: 0 });
    // The front is one sheet of glass over black ink and the panel. The ink is
    // matte; the gloss is a second, additive sheet that only adds reflections,
    // so they run unbroken across the bezel and the lit screen.
    const inkMat = trackM(new THREE.MeshStandardMaterial({ color: 0x030304, roughness: 0.95, metalness: 0 }));
    const glossMat = phys({
      color: 0x000000, roughness: 0.03, metalness: 0,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const ledOn = flat({ color: 0xa4ff7a, toneMapped: false });
    const ledOff = flat({ color: 0x1f2a1c });
    const grabMat = flat({ transparent: true, opacity: 0, depthWrite: false });

    // ── tablet ──
    const tablet = new THREE.Group();
    pivot.add(tablet);
    tablet.add(solid(new THREE.Mesh(slab(TABLET_W, H, D, [0.075, 0.075, 0.075, 0.075], 0.024), shell)));

    const FRONT = D / 2;
    const glassGeo = trackG(new THREE.ShapeGeometry(
      new THREE.Shape(outline(TABLET_W - 0.085, H - 0.085, [0.05, 0.05, 0.05, 0.05])),
    ));
    const ink = new THREE.Mesh(glassGeo, inkMat);
    ink.position.z = FRONT + 0.0015;
    ink.receiveShadow = SHADOWS;
    tablet.add(ink);

    const screenW = 3.04;
    const screenH = screenW * 9 / 16;
    const screenMap = trackT(canvasTex(1280, 720, (ctx, w, h) => paintScreen(ctx, w, h, 1)));
    const screenMat = flat({ map: screenMap, transparent: true, toneMapped: false });
    const screen = new THREE.Mesh(quad(screenW, screenH), screenMat);
    screen.position.z = FRONT + 0.003;
    screen.renderOrder = 1;
    screen.userData.role = 'screen';
    tablet.add(screen);

    // Speaker slits in the lower bezel.
    const slitMat = flat({ color: 0x18191b });
    [-1, 1].forEach((s) => {
      const slit = new THREE.Mesh(quad(0.2, 0.011), slitMat);
      slit.position.set(s * 1.22, -H / 2 + 0.094, FRONT + 0.0024);
      tablet.add(slit);
    });

    const sweepMat = flat({
      map: trackT(sweepTex()),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.0,
      toneMapped: false,
    });
    const sweep = new THREE.Mesh(quad(0.3, screenH * 0.96), sweepMat);
    sweep.position.z = FRONT + 0.0045;
    sweep.renderOrder = 2;
    sweep.userData.role = 'screen';
    tablet.add(sweep);

    const gloss = new THREE.Mesh(glassGeo, glossMat);
    gloss.position.z = FRONT + 0.006;
    gloss.renderOrder = 3;
    gloss.raycast = () => {};   // a tap goes through to the screen or the bezel
    tablet.add(gloss);

    // Rails the controllers ride on.
    [-1, 1].forEach((s) => {
      const r = solid(new THREE.Mesh(rbox(0.022, H * 0.93, D * 0.46, 0.006), metal));
      r.position.set(s * (TABLET_W / 2 - 0.006), 0, 0);
      tablet.add(r);
    });

    // Every cap, shoulder, and stick is a group that can travel.
    // kind 'z' sinks into the face, 'y' into the top edge, 'stick' tilts.
    const controls = [];
    function bind(group, spec) {
      group.traverse((o) => { o.userData.controlId = spec.id; });
      controls.push({
        id: spec.id,
        group,
        kind: spec.kind,
        sign: spec.sign ?? -1,
        travel: spec.travel ?? 0.026,
        rest: group.position.clone(),
        press: 0,
        vel: 0,
        held: false,
        tiltX: 0,
        tiltY: 0,
        vX: 0,
        vY: 0,
        wantX: 0,
        wantY: 0,
        tone: spec.tone ?? 230,
      });
      return group;
    }

    // Top edge, left to right: power, volume rocker, exhaust, headphone jack, card flap.
    const TOP = H / 2;
    const topBtn = (x, geo, id) => {
      const g = new THREE.Group();
      g.position.set(x, TOP + 0.006, -0.012);
      g.add(solid(new THREE.Mesh(geo, railMat)));
      tablet.add(g);
      return bind(g, { id, kind: 'y', travel: 0.014, tone: 170 });
    };
    const powerGeo = trackG(new THREE.CylinderGeometry(0.05, 0.05, 0.036, 28));
    topBtn(-1.3, powerGeo, 'power');
    topBtn(-1.0, rbox(0.2, 0.036, 0.074, 0.016), 'vol-down');
    topBtn(-0.79, rbox(0.2, 0.036, 0.074, 0.016), 'vol-up');

    const vent = new THREE.Mesh(quad(0.92, 0.08), flat({ map: trackT(ventTex()), transparent: true, depthWrite: false }));
    vent.rotation.x = -Math.PI / 2;
    vent.position.set(0.2, TOP + 0.0012, -0.012);
    tablet.add(vent);
    const jackRing = new THREE.Mesh(disc(0.04), metal);
    jackRing.rotation.x = -Math.PI / 2;
    jackRing.position.set(0.98, TOP + 0.0012, -0.012);
    tablet.add(jackRing);
    const jack = new THREE.Mesh(disc(0.03), recess);
    jack.rotation.x = -Math.PI / 2;
    jack.position.set(0.98, TOP + 0.002, -0.012);
    tablet.add(jack);
    const flap = solid(new THREE.Mesh(rbox(0.46, 0.008, 0.11, 0.003), standMat));
    flap.position.set(1.36, TOP + 0.001, -0.012);
    tablet.add(flap);

    // Charge port on the bottom edge.
    const port = new THREE.Mesh(rbox(0.17, 0.006, 0.05, 0.002), recess);
    port.position.set(0, -TOP - 0.001, 0);
    tablet.add(port);

    // Kickstand, folded flat across the lower back.
    const stand = solid(new THREE.Mesh(rbox(TABLET_W * 0.9, 0.74, 0.012, 0.004), standMat));
    stand.position.set(0, -H / 2 + 0.43, -FRONT - 0.003);
    tablet.add(stand);

    // ── controller parts ──
    // The strip that hugs a controller's top outer corner (bumper or trigger).
    // sgn +1: outer edge on +x. It starts on the flat top at xStart and runs
    // round the arc to the angle aEnd; `out` is how proud it sits.
    const cornerBand = (sgn, xStart, aEnd, out, inn, z0, z1, b = 0.006) => {
      const cx = JOY_W / 2 - JOY_R;
      const cy = H / 2 - JOY_R;
      const path = [{ x: xStart, y: H / 2, nx: 0, ny: 1 }];
      const n = 16;
      for (let i = 0; i <= n; i++) {
        const a = Math.PI / 2 - (i / n) * (Math.PI / 2 - aEnd);
        path.push({ x: cx + Math.cos(a) * JOY_R, y: cy + Math.sin(a) * JOY_R, nx: Math.cos(a), ny: Math.sin(a) });
      }
      const outer = path.map((p) => new THREE.Vector2(sgn * (p.x + p.nx * out), p.y + p.ny * out));
      const inner = path.map((p) => new THREE.Vector2(sgn * (p.x - p.nx * inn), p.y - p.ny * inn)).reverse();
      const raw = new THREE.ExtrudeGeometry(new THREE.Shape([...outer, ...inner]), {
        depth: (z1 - z0) - 2 * b,
        bevelEnabled: true,
        bevelThickness: b,
        bevelSize: b,
        bevelSegments: 3,
      });
      raw.translate(0, 0, z0 + b);
      return smooth(raw);
    };

    function shoulders(parent, sgn, bumperId, triggerId) {
      // Bumper: a slim strip along the front half of the top edge.
      const bumper = new THREE.Group();
      bumper.add(solid(new THREE.Mesh(cornerBand(sgn, -0.16, 0.14, 0.002, 0.03, -0.012, 0.096, 0.005), triggerMat)));
      parent.add(bumper);
      bind(bumper, { id: bumperId, kind: 'y', travel: 0.02, tone: 150 });
      // Trigger: taller, behind it, with its hump on the back of the shell.
      const trigger = new THREE.Group();
      trigger.add(solid(new THREE.Mesh(cornerBand(sgn, -0.2, 0.3, 0.008, 0.05, -0.202, -0.028, 0.008), triggerMat)));
      const hump = solid(new THREE.Mesh(rbox(0.44, 0.36, 0.11, 0.054), triggerMat));
      hump.position.set(sgn * 0.035, H / 2 - 0.25, -FRONT - 0.006);
      trigger.add(hump);
      parent.add(trigger);
      bind(trigger, { id: triggerId, kind: 'y', travel: 0.026, tone: 140 });
      // Release catch: a small round key on the back, by the rail.
      const release = solid(new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 24)), triggerMat));
      release.rotation.x = Math.PI / 2;
      release.position.set(-sgn * 0.2, H / 2 - 0.2, -FRONT - 0.004);
      parent.add(release);
    }

    const grabber = (r, z) => {
      const m = new THREE.Mesh(disc(r, 16), grabMat);
      m.position.z = z;
      return m;
    };
    const decal = (size, tex, z, turn = 0) => {
      const m = new THREE.Mesh(
        quad(size, size),
        flat({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
      );
      m.position.z = z;
      m.rotation.z = turn;
      m.renderOrder = 4;
      return m;
    };

    // A round cap: straight skirt, rounded shoulder, slightly domed top.
    const capGeos = new Map();
    const capGeo = (r) => {
      if (!capGeos.has(r)) {
        capGeos.set(r, lathe([
          [r, -0.03], [r, 0.024], [r * 0.985, 0.034], [r * 0.94, 0.042],
          [r * 0.8, 0.047], [r * 0.45, 0.0505], [0, 0.052],
        ], 36));
      }
      return capGeos.get(r);
    };
    const CAP_TOP = 0.052;

    function faceButton(parent, x, y, r, id, legend) {
      const well = new THREE.Mesh(disc(r * 1.13), recess);
      well.position.set(x, y, FRONT + 0.0015);
      parent.add(well);

      const g = new THREE.Group();
      g.position.set(x, y, FRONT);
      g.add(solid(new THREE.Mesh(capGeo(r), btnMat)));
      if (legend) g.add(decal(r * 1.75, legend.tex, CAP_TOP + 0.002, legend.turn));
      g.add(grabber(r * 1.5, CAP_TOP + 0.02));
      parent.add(g);
      return bind(g, { id, kind: 'z', travel: 0.026, tone: legend?.tone ?? 190 });
    }

    function stick(parent, x, y, id) {
      // Socket: a dark well with a low collar round it.
      const well = new THREE.Mesh(disc(0.176, 36), recess);
      well.position.set(x, y, FRONT + 0.0015);
      parent.add(well);
      const collar = solid(new THREE.Mesh(lathe([
        [0.192, 0], [0.188, 0.008], [0.174, 0.019], [0.154, 0.023], [0.138, 0.016], [0.13, 0.002],
      ], 48), btnMat));
      collar.position.set(x, y, FRONT);
      parent.add(collar);

      const g = new THREE.Group();
      // The pivot is the socket, so a drag swings the cap instead of orbiting the shell.
      g.position.set(x, y, FRONT);
      const ball = solid(new THREE.Mesh(trackG(new THREE.SphereGeometry(0.118, 28, 14)), rubber));
      ball.scale.z = 0.42;
      g.add(ball);
      // Stem and cap in one turned profile: a flared underside, a ridged rim,
      // and a shallow dish for the thumb.
      g.add(solid(new THREE.Mesh(lathe([
        [0.07, 0], [0.066, 0.058], [0.076, 0.078], [0.108, 0.09], [0.14, 0.097],
        [0.151, 0.106], [0.153, 0.118], [0.149, 0.129], [0.139, 0.136],
        [0.127, 0.134], [0.116, 0.124], [0.095, 0.116], [0.06, 0.111], [0.025, 0.1088], [0, 0.1085],
      ], 48), rubber)));
      g.add(grabber(0.2, 0.15));
      parent.add(g);
      return bind(g, { id, kind: 'stick', travel: 0.018, tone: 120 });
    }

    // Minus and plus are their own shapes, not prints on a round cap.
    function markButton(parent, x, y, id, plus) {
      const g = new THREE.Group();
      g.position.set(x, y, FRONT);
      const bar = () => rbox(0.12, 0.036, 0.07, 0.014);
      const h = solid(new THREE.Mesh(bar(), btnMat));
      h.position.z = -0.003;
      g.add(h);
      if (plus) {
        const v = solid(new THREE.Mesh(bar(), btnMat));
        v.rotation.z = Math.PI / 2;
        v.position.z = -0.003;
        g.add(v);
      }
      g.add(grabber(0.1, 0.05));
      parent.add(g);
      return bind(g, { id, kind: 'z', travel: 0.016, tone: 260 });
    }

    function railParts(parent, side, ids) {
      // side +1: the inner face is +x (left controller). Rail, its two buttons
      // and the sync dot hide in the seam until the controller eases out.
      const rail = solid(new THREE.Mesh(rbox(0.05, H * 0.9, D * 0.46, 0.012), railMat));
      rail.position.set(side * (JOY_W / 2 - 0.004), 0, 0);
      parent.add(rail);
      ids.forEach((id, i) => {
        const g = new THREE.Group();
        g.position.set(side * (JOY_W / 2 + 0.024), i === 0 ? 0.32 : -0.32, 0);
        g.add(solid(new THREE.Mesh(rbox(0.03, 0.21, 0.085, 0.012), railBtn)));
        parent.add(g);
        bind(g, { id, kind: 'x', sign: -side, travel: 0.012, tone: 160 });
      });
    }

    const leftHomeX = -(TABLET_W / 2 + GAP + JOY_W / 2);
    const rightHomeX = -leftHomeX;
    const arrow = trackT(arrowTex());

    // ── left controller: outer edge on −x ──
    const left = new THREE.Group();
    left.position.x = leftHomeX;
    pivot.add(left);
    left.add(solid(new THREE.Mesh(slab(JOY_W, H, D, [0.035, JOY_R, JOY_R, 0.035], 0.05), blueMat)));
    shoulders(left, -1, 'l', 'zl');
    markButton(left, 0.18, 0.81, 'minus', false);
    stick(left, -0.02, 0.42, 'stick-l');
    // Direction buttons: four separate caps in a cross.
    const padC = { x: 0.03, y: -0.18 };
    const padD = 0.145;
    faceButton(left, padC.x, padC.y + padD, 0.07, 'up', { tex: arrow, turn: 0 });
    faceButton(left, padC.x, padC.y - padD, 0.07, 'down', { tex: arrow, turn: Math.PI });
    faceButton(left, padC.x - padD, padC.y, 0.07, 'dleft', { tex: arrow, turn: Math.PI / 2 });
    faceButton(left, padC.x + padD, padC.y, 0.07, 'dright', { tex: arrow, turn: -Math.PI / 2 });
    // Capture: a square key with a round dimple.
    const capG = new THREE.Group();
    capG.position.set(0.13, -0.63, FRONT);
    const capKey = solid(new THREE.Mesh(rbox(0.108, 0.108, 0.07, 0.022), btnMat));
    capKey.position.z = -0.006;
    capG.add(capKey);
    capG.add(decal(0.1, trackT(ringTex()), 0.0298));
    capG.add(grabber(0.09, 0.05));
    left.add(capG);
    bind(capG, { id: 'capture', kind: 'z', travel: 0.016, tone: 190 });
    railParts(left, +1, ['sl-top', 'sl-bot']);

    // ── right controller: outer edge on +x ──
    const right = new THREE.Group();
    right.position.x = rightHomeX;
    pivot.add(right);
    right.add(solid(new THREE.Mesh(slab(JOY_W, H, D, [JOY_R, 0.035, 0.035, JOY_R], 0.05), redMat)));
    shoulders(right, +1, 'r', 'zr');
    markButton(right, -0.18, 0.81, 'plus', true);
    const diamond = { x: 0.02, y: 0.42 };
    const dd = 0.145;
    const letter = (ch) => ({ tex: trackT(glyphTex(ch)), turn: 0, tone: 210 + ch.charCodeAt(0) });
    faceButton(right, diamond.x, diamond.y + dd, 0.07, 'x', letter('X'));
    faceButton(right, diamond.x, diamond.y - dd, 0.07, 'b', letter('B'));
    faceButton(right, diamond.x - dd, diamond.y, 0.07, 'y', letter('Y'));
    faceButton(right, diamond.x + dd, diamond.y, 0.07, 'a', letter('A'));
    stick(right, -0.03, -0.18, 'stick-r');

    // Home: a cap inside a light ring. The ring glows when it is pressed.
    const homeAt = { x: -0.13, y: -0.63 };
    const ringMat = trackM(new THREE.MeshStandardMaterial({
      color: 0x4a4c50, roughness: 0.35, metalness: 0,
      emissive: 0x46c8ff, emissiveIntensity: 0,
    }));
    const homeRing = new THREE.Mesh(lathe([
      [0.08, 0], [0.079, 0.006], [0.074, 0.01], [0.062, 0.01], [0.058, 0.004],
    ], 40), ringMat);
    homeRing.position.set(homeAt.x, homeAt.y, FRONT);
    homeRing.receiveShadow = SHADOWS;
    right.add(homeRing);
    const homeG = new THREE.Group();
    homeG.position.set(homeAt.x, homeAt.y, FRONT);
    homeG.add(solid(new THREE.Mesh(lathe([
      [0.055, -0.03], [0.055, 0.012], [0.052, 0.02], [0.044, 0.025], [0.02, 0.0268], [0, 0.027],
    ], 32), btnMat)));
    homeG.add(decal(0.086, trackT(houseTex()), 0.029));
    homeG.add(grabber(0.1, 0.05));
    right.add(homeG);
    bind(homeG, { id: 'home', kind: 'z', travel: 0.014, tone: 300 });

    railParts(right, -1, ['sr-top', 'sr-bot']);
    // Player lamps live on the rail, between its two buttons. Home walks the lit one.
    const lamps = [];
    let lampOn = 0;
    for (let i = 0; i < 4; i++) {
      const lamp = new THREE.Mesh(disc(0.014, 12), i === 0 ? ledOn : ledOff);
      lamp.rotation.y = -Math.PI / 2;
      lamp.position.set(-(JOY_W / 2 + 0.0225), 0.105 - i * 0.07, 0);
      right.add(lamp);
      lamps.push(lamp);
    }
    let homeGlow = 0;
    const cycleLamp = () => {
      lampOn = (lampOn + 1) % lamps.length;
      lamps.forEach((lamp, i) => { lamp.material = i === lampOn ? ledOn : ledOff; });
      homeGlow = 1;
    };

    // ── motion ──
    let yaw = pivot.rotation.y;
    let pitch = pivot.rotation.x;
    let yawV = 0;
    let pitchV = 0;
    let targetYaw = yaw;
    let targetPitch = pitch;
    const homeYaw = yaw;
    const homePitch = pitch;
    let gesture = null;
    let active = null;
    let hover = 0;
    let flash = 0;
    let sway = REDUCE ? 0 : 1;
    let viewLock = false;
    let pointerX = 0;
    let pointerY = 0;
    let moved = 0;
    let alive = true;

    const spring = (x, v, target, omega, dt, zeta = 0.86) => {
      const a = omega * omega * (target - x) - 2 * zeta * omega * v;
      v += a * dt;
      x += v * dt;
      return [x, v];
    };

    // A short plastic tick. Silent while the page is muted.
    let clickCtx = null;
    const plastic = (freq, down) => {
      if (window.__psan_muted) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!clickCtx) clickCtx = new AC();
      if (clickCtx.state === 'suspended') clickCtx.resume();
      const now = clickCtx.currentTime;
      const len = Math.floor(clickCtx.sampleRate * 0.028);
      const buffer = clickCtx.createBuffer(1, len, clickCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * (down ? 0.12 : 0.22)));
      }
      const src = clickCtx.createBufferSource();
      src.buffer = buffer;
      const filter = clickCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq;
      filter.Q.value = 0.7;
      const gain = clickCtx.createGain();
      gain.gain.setValueAtTime(down ? 0.09 : 0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(clickCtx.destination);
      src.start(now);
      src.stop(now + 0.04);
    };

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const camRight = new THREE.Vector3();
    const camUp = new THREE.Vector3();
    const axisX = new THREE.Vector3();
    const axisY = new THREE.Vector3();

    function pick(cx, cy) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return null;
      ndc.set(
        ((cx - rect.left) / rect.width) * 2 - 1,
        -((cy - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      pivot.updateWorldMatrix(true, true);
      const hits = raycaster.intersectObject(pivot, true);
      // Nearest surface wins: a cap on the far side must not answer a tap on the front.
      for (const h of hits) {
        let o = h.object;
        while (o && o !== pivot) {
          if (o.userData.controlId) {
            return controls.find((c) => c.id === o.userData.controlId) || null;
          }
          if (o.userData.role === 'screen') return 'screen';
          o = o.parent;
        }
        return null;
      }
      return null;
    }

    // Finger travel on the stick, in the controller's own face plane.
    // A pixel of screen motion becomes a small slide so the cap follows the thumb.
    function stickDelta(dx, dy, parent) {
      parent.updateWorldMatrix(true, false);
      camera.updateMatrixWorld();
      camRight.setFromMatrixColumn(camera.matrixWorld, 0);
      camUp.setFromMatrixColumn(camera.matrixWorld, 1);
      axisX.set(1, 0, 0).transformDirection(parent.matrixWorld);
      axisY.set(0, 1, 0).transformDirection(parent.matrixWorld);
      const xOnRight = axisX.dot(camRight);
      const xOnUp = axisX.dot(camUp);
      const yOnRight = axisY.dot(camRight);
      const yOnUp = axisY.dot(camUp);
      const det = xOnRight * yOnUp - yOnRight * xOnUp;
      const upPx = -dy;
      const gain = 0.0022;
      if (Math.abs(det) < 1e-4) return { x: dx * gain, y: upPx * gain };
      const lx = (dx * yOnUp - upPx * yOnRight) / det;
      const ly = (xOnRight * upPx - xOnUp * dx) / det;
      return { x: lx * gain, y: ly * gain };
    }

    const fit = () => {
      const rect = host.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      renderer.setSize(rect.width, rect.height, false);
      const aspect = rect.width / rect.height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      const vFov = (camera.fov * Math.PI) / 180;
      const dist = 7.35;
      const visibleH = 2 * Math.tan(vFov / 2) * dist;
      const visibleW = visibleH * aspect;
      const pull = Math.max(5.6 / visibleW, 3.1 / visibleH, 1);
      camera.position.set(0.02, 0.28, dist * pull);
      camera.lookAt(0, -0.06, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);

    const el = renderer.domElement;
    const onDown = (e) => {
      moved = 0;
      pointerX = e.clientX;
      pointerY = e.clientY;
      if (!(PHONE && e.pointerType === 'touch')) el.setPointerCapture?.(e.pointerId);
      const hit = pick(e.clientX, e.clientY);
      if (hit && hit.kind) {
        active = hit;
        gesture = hit.kind === 'stick' ? 'stick' : 'press';
        hit.held = true;
        plastic(hit.tone, true);
        if (hit.id === 'home') cycleLamp();
      } else if (hit === 'screen') {
        gesture = 'screen';
      } else {
        gesture = 'orbit';
        viewLock = false;
      }
    };
    const onMove = (e) => {
      if (!gesture) return;
      const dx = e.clientX - pointerX;
      const dy = e.clientY - pointerY;
      pointerX = e.clientX;
      pointerY = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (gesture === 'orbit') {
        // Drag right: the face follows the finger (screen-right is world +x,
        // and +yaw swings the face toward world −x, so yaw decreases).
        targetYaw -= dx * 0.007;
        targetPitch += dy * 0.005;
        targetPitch = Math.max(-0.15, Math.min(0.85, targetPitch));
      } else if (gesture === 'stick' && active && active.group.parent) {
        const d = stickDelta(dx, dy, active.group.parent);
        const limit = 0.036;
        active.wantX = Math.max(-limit, Math.min(limit, active.wantX + d.x));
        active.wantY = Math.max(-limit, Math.min(limit, active.wantY + d.y));
      }
    };
    const onUp = () => {
      if (gesture === 'screen' && moved < 7) pressScreen();
      if (active) {
        plastic(active.tone * 1.35, false);
        active.held = false;
        active.wantX = 0;
        active.wantY = 0;
        active = null;
      }
      gesture = null;
    };
    const pressScreen = () => {
      flash = 1;
      host.dispatchEvent(new CustomEvent('switch-screen', { bubbles: true }));
    };
    const onEnter = () => { hover = 1; };
    const onLeave = () => { hover = 0; };

    const onCancel = () => {
      if (active) {
        plastic(active.tone * 1.35, false);
        active.held = false;
        active.wantX = 0;
        active.wantY = 0;
        active = null;
      }
      moved = 99;
      gesture = null;
    };
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointerleave', onLeave);

    // Test hook: hold a viewing angle (yaw, pitch); null lets it settle home.
    host.__view = (y, p) => {
      if (y == null) { viewLock = false; return; }
      viewLock = true;
      targetYaw = y;
      if (p != null) targetPitch = p;
    };
    host.__renderInfo = () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, frames, paused });
    // Test hook: where each control is on the page, and how far it has moved.
    const probe = new THREE.Vector3();
    host.__state = () => {
      const rect = el.getBoundingClientRect();
      pivot.updateWorldMatrix(true, true);
      return {
        yaw, pitch, open, lamp: lampOn, homeGlow, flash,
        controls: controls.map((c) => {
          probe.set(0, 0, c.kind === 'z' || c.kind === 'stick' ? 0.06 : 0);
          c.group.localToWorld(probe).project(camera);
          return {
            id: c.id, press: c.press, tiltX: c.tiltX, tiltY: c.tiltY,
            x: rect.left + (probe.x * 0.5 + 0.5) * rect.width,
            y: rect.top + (-probe.y * 0.5 + 0.5) * rect.height,
          };
        }),
      };
    };

    let open = 0;
    let raf = 0;
    let onScreen = false;
    let paused = false;
    let lastDraw = 0;
    let shadowYaw = 0;
    let shadowPitch = 0;
    let shadowY = 0;
    let shadowReady = false;
    let frames = 0;
    const clock = new THREE.Clock();

    // True once nothing a person did is still moving. Idle drift is not "busy".
    const handsOff = () => {
      const sliding = open > 0.004 && open < 0.996;
      if (gesture || flash > 0 || homeGlow > 0 || sliding) return false;
      for (const c of controls) {
        if (c.held || Math.abs(c.press) > 0.012 || Math.abs(c.vel) > 0.05) return false;
        if (Math.abs(c.tiltX) > 0.002 || Math.abs(c.tiltY) > 0.002) return false;
      }
      return true;
    };

    const step = () => {
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.elapsedTime;
      const orbiting = gesture === 'orbit';
      const follow = orbiting ? 16 : 7;
      [yaw, yawV] = spring(yaw, yawV, targetYaw, follow, dt);
      [pitch, pitchV] = spring(pitch, pitchV, targetPitch, follow, dt);
      if (!orbiting && !viewLock) {
        // Settle back to the portrait angle once the hand leaves the body.
        targetYaw += (homeYaw - targetYaw) * (1 - Math.exp(-dt * 0.85));
        targetPitch += (homePitch - targetPitch) * (1 - Math.exp(-dt * 0.85));
      }
      // At rest it drifts a few degrees, so the studio lights slide over the
      // glass. The drift stands down while a hand is on it.
      const calm = REDUCE || orbiting || viewLock || gesture === 'press' || gesture === 'stick';
      sway += ((calm ? 0 : 1) - sway) * (1 - Math.exp(-dt * 2.2));
      const bob = REDUCE ? 0 : Math.sin(t * 0.9) * 0.03;
      pivot.position.y = bob;
      pivot.rotation.y = yaw + sway * Math.sin(t * 0.42) * 0.055;
      pivot.rotation.x = pitch + sway * Math.sin(t * 0.31 + 1.3) * 0.018;

      const holding = gesture === 'press' || gesture === 'stick';
      const want = holding ? open : (hover && !REDUCE ? 1 : 0);
      open += (want - open) * (1 - Math.exp(-dt * 4.5));
      left.position.x = leftHomeX - open * 0.22;
      right.position.x = rightHomeX + open * 0.22;
      // +yaw brings the left controller's outer edge (−x) toward the camera.
      left.rotation.y = open * 0.22;
      right.rotation.y = -open * 0.22;

      // A tap on the glass sends one glint across the panel.
      if (flash > 0) flash = Math.max(0, flash - dt * 1.7);
      sweepMat.opacity = flash * (1 - flash) * 1.5;
      sweep.position.x = (0.5 - flash) * screenW * 0.9;

      if (homeGlow > 0) homeGlow = Math.max(0, homeGlow - dt * 0.9);
      ringMat.emissiveIntensity = homeGlow * homeGlow * 2.4;

      // Caps and sticks sit still until a hand is on them. Integrating every
      // spring at 120Hz while the console only sways does not move a pixel.
      const busy = !handsOff();
      if (busy) {
        for (const c of controls) {
          const omega = c.held ? 26 : 14;
          const zeta = c.held ? 0.95 : 0.55;
          // Substep. A single 50ms frame at this stiffness flings the cap off.
          let rest = dt;
          while (rest > 0) {
            const h = Math.min(rest, 1 / 120);
            [c.press, c.vel] = spring(c.press, c.vel, c.held ? 1 : 0, omega, h, zeta);
            rest -= h;
          }
          c.press = Math.max(-0.06, Math.min(1.08, c.press));
          if (c.kind === 'z') {
            c.group.position.z = c.rest.z - c.press * c.travel;
          } else if (c.kind === 'y') {
            c.group.position.y = c.rest.y - c.press * c.travel;
          } else if (c.kind === 'x') {
            c.group.position.x = c.rest.x + c.sign * c.press * c.travel;
          } else if (c.kind === 'stick') {
            const tx = c.held ? c.wantX : 0;
            const ty = c.held ? c.wantY : 0;
            let tiltLeft = dt;
            while (tiltLeft > 0) {
              const h = Math.min(tiltLeft, 1 / 120);
              [c.tiltX, c.vX] = spring(c.tiltX, c.vX, tx, 18, h, 0.62);
              [c.tiltY, c.vY] = spring(c.tiltY, c.vY, ty, 18, h, 0.62);
              tiltLeft -= h;
            }
            // Slide across the face, and lean the same way. The socket stays put in z.
            c.group.position.x = c.rest.x + c.tiltX;
            c.group.position.y = c.rest.y + c.tiltY;
            c.group.position.z = c.rest.z - c.press * c.travel;
            c.group.rotation.y = c.tiltX / 0.11;
            c.group.rotation.x = -c.tiltY / 0.11;
          }
        }
      }

      // While someone is moving it, the shadow follows every frame. At rest the
      // sway is slow, so the map updates only once the pose has moved about a pixel.
      if (SHADOWS) {
        const dy = Math.abs(pivot.rotation.y - shadowYaw);
        const dx = Math.abs(pivot.rotation.x - shadowPitch);
        const dpos = Math.abs(pivot.position.y - shadowY);
        if (!shadowReady || busy || dy > 0.004 || dx > 0.004 || dpos > 0.008) {
          key.shadow.needsUpdate = true;
          shadowYaw = pivot.rotation.y;
          shadowPitch = pivot.rotation.x;
          shadowY = pivot.position.y;
          shadowReady = true;
        }
      }

      renderer.render(scene, camera);
    };

    const frame = (now) => {
      raf = 0;
      if (!alive || !onScreen || paused || document.visibilityState === 'hidden') return;
      // At rest the drift is slow. Half rate keeps the light moving and skips
      // the expensive frame. A hand, a glint, or the arcade closing runs full rate.
      if (handsOff() && lastDraw && now - lastDraw < 32) {
        raf = requestAnimationFrame(frame);
        return;
      }
      lastDraw = now;
      step();
      frames += 1;
      if (alive && onScreen && !paused && document.visibilityState !== 'hidden') {
        raf = requestAnimationFrame(frame);
      }
    };
    const kick = () => {
      if (!raf && alive && onScreen && !paused && document.visibilityState !== 'hidden') {
        raf = requestAnimationFrame(frame);
      }
    };
    // The arcade covers the console. Leave the WebGL loop off until it closes.
    host.__setPaused = (v) => {
      paused = !!v;
      if (paused) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else kick();
    };
    const io = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      if (onScreen) kick();
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }, { rootMargin: '40px 0px', threshold: 0 });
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
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('pointerenter', onEnter);
      el.removeEventListener('pointerleave', onLeave);
      delete host.__view;
      delete host.__renderInfo;
      delete host.__state;
      delete host.__setPaused;
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTex.dispose();
      if (SHADOWS) key.shadow.map?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="switch-exhibit-inner">
      <div
        className="switch-stage"
        ref={hostRef}
        aria-label="A handheld console. Tap the glass to play. Press the buttons, drag a stick, or drag the body to turn it."
      />
      <p className="switch-hint lab">
        <span>tap the glass</span>
        <span className="switch-hint-dot" aria-hidden="true">·</span>
        <span>press a button</span>
        <span className="switch-hint-dot" aria-hidden="true">·</span>
        <span>drag a stick</span>
      </p>
      {arcade && <SwitchArcade onClose={() => setArcade(false)} />}
    </div>
  );
}
