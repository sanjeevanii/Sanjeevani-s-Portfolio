import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import IntroGate from './IntroGate.jsx';
import { createIntroClock, useIntroControls } from './introControls.js';
import {
  violinConstellation, strideSample, introTint, hexToRgb, rgba, VIOLIN_BOUNDS,
  clamp01, easeInOutCubic, easeOutQuart,
} from './introShared.js';

// ─── Constellation intro · 2-D canvas (phones and software-rendered GPUs) ────
// Zero WebGL. ~80 constellation stars + up to ~700 text particles.
// Timeline (virtual seconds):
// 0.2 – 1.2  Big-bang flash · background stars
// 1.5 – 3.5  Particles gather into the violin constellation
// 2.5 – 4.0  Constellation lines draw in
// 4.6 – 6.4  Stars re-form into her name
// 6.4 – 7.0  Subtitle · underline
// 7.2        Gate — holds until the visitor chooses
// exit       Stars drift apart and the overlay dissolves into the hero
const FULL_NAME = 'Sanjeevani Shrivastava';
const SUBTITLE  = 'Data Science · ML · Computer Vision · Violin';
const CONST_AT = 1.5;
const LINES_AT = 2.5;
const TEXT_AT = 4.6;
const SUB_AT = 6.4;
const PREWARM_AT = 6.6;
const GATE_AT = 7.2;
const SHORT_START = 1.6;
const SHORT_EXIT_AT = 6.8;
const EXIT_FADE_AT = 0.45;
const FADE_MS = 800;
const FADE_MS_QUICK = 500;
const FONT_WAIT_MAX = 1.5; // real seconds to hold before the name for the web font

const NAME_FONT = (px) => `italic 400 ${px}px "Cormorant Garamond", "EB Garamond", Georgia, serif`;

// Name layout: two lines on narrow screens, so the letters stay large enough
// to read when they are drawn in particles.
function nameLayout(w, h) {
  const twoLines = w < 640;
  const lines = twoLines ? ['Sanjeevani', 'Shrivastava'] : [FULL_NAME];
  const fontSize = Math.round(twoLines ? Math.min(w * 0.135, 64) : Math.min(w * 0.06, 76));
  const lineH = fontSize * 1.1;
  const cy = h * (h < 520 ? 0.36 : twoLines ? 0.42 : 0.45);
  const blockH = lineH * lines.length;
  return { lines, fontSize, lineH, cy, top: cy - blockH / 2, bottom: cy + blockH / 2 };
}

// Rasterise the name and return particle targets spread evenly over every
// letter (a top-to-bottom scan cut short would leave the lower halves empty).
function sampleName(layout, w, count) {
  const scale = Math.min(1, 720 / w);
  const sw = Math.max(1, Math.round(w * scale));
  const pad = layout.fontSize * 0.5;
  const sh = Math.max(1, Math.round((layout.bottom - layout.top + pad * 2) * scale));
  const c = document.createElement('canvas');
  c.width = sw; c.height = sh;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.font = NAME_FONT(layout.fontSize * scale);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  layout.lines.forEach((line, i) => {
    g.fillText(line, sw / 2, (pad + layout.lineH * (i + 0.5)) * scale);
  });
  const data = g.getImageData(0, 0, sw, sh).data;
  const pts = [];
  const step = 2;
  for (let y = 0; y < sh; y += step) {
    for (let x = 0; x < sw; x += step) {
      if (data[(y * sw + x) * 4 + 3] > 128) {
        pts.push({ x: x / scale, y: layout.top - pad + y / scale });
      }
    }
  }
  return strideSample(pts, count);
}

export default function QuantumIntroLite({ onComplete, onEnter, onPrewarm, short = false }) {
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const gateVisibleRef = useRef(false);
  const prewarmedRef = useRef(false);
  const cbRef = useRef({});
  const tint = useMemo(() => introTint(), []);
  const [clock] = useState(() => createIntroClock({
    nameAt: TEXT_AT, gateAt: GATE_AT, startAt: short ? SHORT_START : 0, short,
  }));
  const [gateVisible, setGateVisible] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [fading, setFading] = useState(false);
  const [quickFade, setQuickFade] = useState(false);

  useEffect(() => { cbRef.current = { onComplete, onEnter, onPrewarm }; });

  const prewarm = useCallback(() => {
    if (prewarmedRef.current) return;
    prewarmedRef.current = true;
    try { cbRef.current.onPrewarm?.(); } catch (e) { console.error('intro prewarm failed:', e); }
  }, []);

  const choose = useCallback((sound, quick) => {
    if (!clock.beginExit({ sound, quick })) return;
    prewarm();
    gateVisibleRef.current = false;
    setExiting(true);
    setQuickFade(quick);
    try { cbRef.current.onEnter?.(sound); } catch (e) { console.error('intro enter failed:', e); }
  }, [clock, prewarm]);

  useIntroControls({ clock, gateVisibleRef, stageRef, choose });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0, h = 0, cx = 0;
    let layout = null;
    let bgGrad = null;

    const { nodes, edges } = violinConstellation();
    const NODE_COUNT = nodes.length;
    const TEXT_COUNT = window.innerWidth < 768 ? 640 : 900;
    const TOTAL = Math.max(NODE_COUNT, TEXT_COUNT);

    const particles = Array.from({ length: TOTAL }, (_, i) => ({
      node: i < NODE_COUNT ? i : -1,
      // fillers sit loosely around the violin until they join the name
      fx: (Math.random() - 0.5) * 2, fy: (Math.random() - 0.5) * 2,
      sx: 0, sy: 0, constX: 0, constY: 0, textX: 0, textY: 0, x: 0, y: 0,
      size: i < NODE_COUNT ? 1.2 + Math.random() * 1.5 : 0.8 + Math.random(),
      twinklePhase: Math.random() * Math.PI * 2,
      twinkleSpeed: 1.5 + Math.random() * 2,
      drift: Math.random() * Math.PI * 2,
      spawnU: Math.random(), spawnV: Math.random(),
    }));
    const bgStars = Array.from({ length: 80 }, () => ({
      u: Math.random(), v: Math.random(), size: 0.4 + Math.random() * 1.2,
      twinklePhase: Math.random() * Math.PI * 2, twinkleSpeed: 0.8 + Math.random() * 1.5,
    }));

    let textReady = false;
    const placeText = () => {
      const pts = sampleName(layout, w, TEXT_COUNT);
      if (!pts.length) return;
      particles.forEach((p, i) => {
        const tt = pts[i % pts.length];
        p.textX = tt.x; p.textY = tt.y;
      });
      textReady = true;
    };

    // Lay everything out for the current viewport (also on rotate / resize).
    const layoutAll = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx = w / 2;
      layout = nameLayout(w, h);
      const spanY = VIOLIN_BOUNDS.maxY - VIOLIN_BOUNDS.minY;
      const violinH = Math.min(h * 0.64, w * 1.5);
      const sc = violinH / spanY;
      const midY = (VIOLIN_BOUNDS.maxY + VIOLIN_BOUNDS.minY) / 2;
      const vcy = h * 0.47;
      for (const p of particles) {
        p.sx = p.spawnU * w; p.sy = p.spawnV * h;
        if (p.node >= 0) {
          p.constX = cx + nodes[p.node].x * sc;
          p.constY = vcy - (nodes[p.node].y - midY) * sc;
        } else {
          p.constX = cx + p.fx * 13 * sc;
          p.constY = vcy - p.fy * spanY * 0.5 * sc;
        }
        if (!textReady) { p.textX = p.constX; p.textY = p.constY; }
      }
      if (textReady) placeText();
      bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, tint.bgLite[0]);
      bgGrad.addColorStop(0.5, tint.bgLite[1]);
      bgGrad.addColorStop(1, tint.bgLite[2]);
    };
    layoutAll();

    // The name is drawn from a canvas raster, which silently falls back to
    // Georgia if Cormorant Garamond has not loaded yet. Wait for it.
    let fontsDone = false;
    const fontsReady = (document.fonts && document.fonts.load)
      ? Promise.all([
          document.fonts.load(NAME_FONT(48)),
          document.fonts.load('400 14px "Space Mono"'),
        ]).catch(() => {})
      : Promise.resolve();
    fontsReady.then(() => { fontsDone = true; });
    let fontWait = 0;

    const soft = hexToRgb(tint.soft).map((v) => v * 255);
    const prim = hexToRgb(tint.primary).map((v) => v * 255);
    const lineCol = (a) => rgba(tint.primary, a.toFixed(3));

    let rafId = 0, last = performance.now();
    let gateShown = false, fadeStarted = false, fadeTimer = 0;

    const render = (now = performance.now()) => {
      rafId = requestAnimationFrame(render);
      const dt = clock.tick((now - last) / 1000);
      last = now;
      const s = clock.s;
      const ex = s.exit;

      // Hold just before the name until the font is in (or we give up waiting).
      if (!textReady && s.vt > TEXT_AT - 0.05) {
        if (!fontsDone && fontWait < FONT_WAIT_MAX && !ex) {
          fontWait += dt;
          s.vt = TEXT_AT - 0.05;
        } else {
          placeText();
        }
      }
      const vt = s.vt;
      if (vt >= PREWARM_AT) prewarm();
      if (!ex && s.atGate && !gateShown && !short) {
        gateShown = true;
        gateVisibleRef.current = true;
        setGateVisible(true);
      }
      if (short && !ex && vt >= SHORT_EXIT_AT) choose(false, true);

      const e = ex ? ex.t : 0;
      const scatter = ex ? easeInOutCubic(clamp01(e / 1.1)) : 0;
      const exitAlpha = 1 - scatter;

      ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, w, h);
      const cy = h * 0.47;

      // Big-bang flash
      if (vt > 0.2 && vt < 1.2) {
        const fp = (vt - 0.2) / 1.0;
        const fr = easeOutQuart(fp) * Math.max(w, h) * 0.4;
        const fa = fp < 0.2 ? fp / 0.2 : Math.pow(1 - (fp - 0.2) / 0.8, 2);
        ctx.globalAlpha = fa * 0.6; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(cx, cy, fr * 0.05, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = fa * 0.15; ctx.fillStyle = tint.primary;
        ctx.beginPath(); ctx.arc(cx, cy, fr, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = fa * 0.4; ctx.fillStyle = tint.soft;
        ctx.fillRect(cx - fr * 1.5, cy - 0.5, fr * 3, 1);
        ctx.globalAlpha = 1;
      }

      // Background stars
      const bgAlpha = Math.min(1, vt / 1.5) * exitAlpha;
      for (const st of bgStars) {
        const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(s.ta * st.twinkleSpeed + st.twinklePhase));
        const a = tw * bgAlpha * 0.6;
        if (a < 0.02) continue;
        ctx.fillStyle = `rgba(${soft[0] | 0},${soft[1] | 0},${soft[2] | 0},${a.toFixed(2)})`;
        ctx.beginPath(); ctx.arc(st.u * w, st.v * h, st.size, 0, Math.PI * 2); ctx.fill();
      }

      const appear = Math.min(1, vt / 2.0);
      const constP = easeInOutCubic(clamp01((vt - CONST_AT) / 2.0));
      const lineP = easeOutQuart(clamp01((vt - LINES_AT) / 1.5));
      const textP = textReady ? easeInOutCubic(clamp01((vt - TEXT_AT) / 1.8)) : 0;
      const subP = clamp01((vt - SUB_AT) / 0.6);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const stagger = i / particles.length;
        p.alpha = clamp01((appear - stagger * 0.6) / 0.4);
        if (textP > 0) { p.x = p.constX + (p.textX - p.constX) * textP; p.y = p.constY + (p.textY - p.constY) * textP; }
        else if (constP > 0) { p.x = p.sx + (p.constX - p.sx) * constP; p.y = p.sy + (p.constY - p.sy) * constP; }
        else { p.x = p.sx; p.y = p.sy; }
        if (scatter > 0) {
          // drift outward and upward, like dust lifting off a plate
          p.x += (p.x - cx) * scatter * 0.35 + Math.cos(p.drift) * scatter * 40;
          p.y += (p.y - layout.cy) * scatter * 0.35 - scatter * (60 + 60 * Math.sin(p.drift));
        }
      }

      // Constellation lines
      if (lineP > 0 && textP < 1) {
        const la = lineP * (1 - textP) * exitAlpha;
        for (const [width, alpha] of [[3, 0.12], [0.6, 0.55]]) {
          ctx.lineWidth = width; ctx.strokeStyle = lineCol(la * alpha);
          ctx.beginPath();
          const count = Math.floor(edges.length * lineP);
          for (let i = 0; i < count; i++) {
            const pa = particles[edges[i][0]], pb = particles[edges[i][1]];
            ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
          }
          ctx.stroke();
        }
      }

      // Particles: soft at first, settling into the theme colour as the name forms
      for (const p of particles) {
        if (p.alpha <= 0) continue;
        const tw = 0.6 + 0.4 * Math.sin(s.ta * p.twinkleSpeed + p.twinklePhase);
        const a = p.alpha * tw * exitAlpha;
        if (a < 0.02) continue;
        const r = soft[0] + (prim[0] - soft[0]) * textP;
        const g = soft[1] + (prim[1] - soft[1]) * textP;
        const b = soft[2] + (prim[2] - soft[2]) * textP;
        const shrink = 1 - textP * 0.55;
        ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${(a * 0.15).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 4 * (1 - textP * 0.5), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${a.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.8 + 0.2 * tw) * shrink, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(255,255,245,${(a * 0.85).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.3 * shrink, 0, Math.PI * 2); ctx.fill();
      }

      // Underline + subtitle under the name block
      if (textP > 0.8) {
        const ulP = easeOutQuart((textP - 0.8) / 0.2);
        const ulW = Math.min(w * 0.6, 380) * ulP;
        const ulY = layout.bottom + 6;
        const ulG = ctx.createLinearGradient(cx - ulW / 2, 0, cx + ulW / 2, 0);
        ulG.addColorStop(0, 'transparent');
        ulG.addColorStop(0.15, rgba(tint.accent, 0.5 * exitAlpha));
        ulG.addColorStop(0.5, rgba(tint.primary, 0.9 * exitAlpha));
        ulG.addColorStop(0.85, rgba(tint.accent, 0.5 * exitAlpha));
        ulG.addColorStop(1, 'transparent');
        ctx.fillStyle = ulG; ctx.fillRect(cx - ulW / 2, ulY, ulW, 1.5);
      }
      if (subP > 0) {
        const fs = Math.max(9, Math.min(w * 0.028, 14));
        ctx.globalAlpha = subP * exitAlpha;
        ctx.font = `${fs}px "Space Mono", monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = rgba(tint.accent, 0.8);
        // Narrow screens: split the subtitle so it never runs off the edge.
        const parts = ctx.measureText(SUBTITLE).width > w - 32
          ? ['Data Science · ML', 'Computer Vision · Violin'] : [SUBTITLE];
        parts.forEach((line, i) => ctx.fillText(line, cx, layout.bottom + 30 + i * fs * 1.6));
        ctx.globalAlpha = 1;
      }

      // Watermarks
      if (vt > 0.4) {
        const wmA = Math.min(1, vt - 0.4) * 0.4 * exitAlpha;
        ctx.globalAlpha = wmA;
        ctx.font = `${Math.max(10, w * 0.009)}px "Space Mono", monospace`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillStyle = tint.accent; ctx.fillText('⟨ψ|ψ⟩ = 1', w * 0.04, h * 0.05);
        ctx.textBaseline = 'bottom'; ctx.fillStyle = tint.bright;
        ctx.fillText('∇²u = (1/c²) ∂²u/∂t²', w * 0.04, h * 0.95);
        ctx.globalAlpha = 1;
      }

      if (ex && !fadeStarted && e >= EXIT_FADE_AT) {
        fadeStarted = true;
        setFading(true);
        fadeTimer = setTimeout(() => {
          cancelAnimationFrame(rafId);
          try { cbRef.current.onComplete?.(); } catch (err) { console.error(err); }
        }, ex.quick ? FADE_MS_QUICK : FADE_MS);
      }
    };
    rafId = requestAnimationFrame(render);

    window.addEventListener('resize', layoutAll);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(fadeTimer);
      window.removeEventListener('resize', layoutAll);
    };
  }, [clock, tint, prewarm, choose, short]);

  return (
    <div
      ref={stageRef}
      className={`ri-stage${exiting ? ' exiting' : ''}${fading ? ' fading' : ''}${fading && quickFade ? ' quick' : ''}`}
      style={{ background: tint.bgLite[0] }}
      role="dialog"
      aria-modal="true"
      aria-label="Intro — Sanjeevani Shrivastava"
    >
      <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden="true" />
      {!short && (
        <div className="ri-bottom">
          <IntroGate visible={gateVisible && !exiting} tint={tint} onChoose={choose} />
        </div>
      )}
      {!gateVisible && !exiting && (
        <button type="button" className="qi-skip" onClick={() => choose(false, true)} aria-label="Skip intro">
          skip <span aria-hidden="true">›</span><span className="qi-skip-hint">esc</span>
        </button>
      )}
    </div>
  );
}
