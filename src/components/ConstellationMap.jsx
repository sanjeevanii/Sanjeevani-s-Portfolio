import { useEffect, useRef, useState } from 'react';
import { PROJECTS, PROJECT_EDGES } from '../projects.js';
import { ProjectSummary } from './ProjectGrid.jsx';

// Interactive star map of the projects. The same projects are listed as plain
// cards below it (ProjectGrid); hovering or focusing a card lights its star
// here through a 'project-focus' window event.

const TAU = Math.PI * 2;
// Star colours (white, cyan, gold) × 4 brightness levels. Stars are batched
// into these 12 groups and filled once per group per frame — the old loop set
// a new colour string and filled every one of 1,500 stars separately.
const STAR_RGB = ['255, 255, 255', '0, 229, 255', '201, 162, 39'];
const STAR_LEVELS = [0.15, 0.4, 0.65, 0.9];
const STAR_STYLES = STAR_RGB.flatMap((rgb) => STAR_LEVELS.map((a) => `rgba(${rgb}, ${a})`));
const SQRT_PI = Math.sqrt(Math.PI);

// A radial gradient rendered once into a sprite (drawn scaled every frame
// instead of building a fresh gradient per object per frame). Faint gradients
// stretched this far show 8-bit steps as bands, so a little noise dithers them.
function radialSprite(size, inner, stops, dither = 0) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: dither > 0 });
  const h = size / 2;
  const grd = g.createRadialGradient(h, h, inner * h, h, h, h);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  if (dither > 0) {
    const img = g.getImageData(0, 0, size, size);
    const d = img.data;
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] > 0) d[i] = Math.max(0, Math.min(255, d[i] + (Math.random() - 0.5) * dither));
    }
    g.putImageData(img, 0, 0);
  }
  return c;
}

export default function ConstellationMap({ onDemoClick }) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [hoveredNode, setHoveredNode] = useState(null);
  const [activeCardId, setActiveCardId] = useState(null);

  useEffect(() => {
    if (!activeCardId) return;
    const onKey = (e) => { if (e.key === 'Escape') setActiveCardId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeCardId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w, h, cx, cy;

    // Panning state
    let panX = 0, panY = 0;
    let isDragging = false;
    let dragStartX = 0, dragStartY = 0;

    // Physics / Animation state
    let rafId = 0;
    let time = 0;
    let mouseX = -9999, mouseY = -9999;
    let currentHover = null;
    let externalFocus = null;   // a project card being hovered/focused below

    // Phones draw a sparse field. The full 1500-star pass, with lensing,
    // was enough to stall a screenshot while this canvas ran off-screen.
    const phone = window.matchMedia('(max-width: 767px)').matches;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const STAR_COUNT = phone ? 180 : 1500;
    const bgStars = Array.from({ length: STAR_COUNT }, () => ({
      x: (Math.random() - 0.5) * 4000,
      y: (Math.random() - 0.5) * 4000,
      z: Math.random() * 0.5 + 0.1, // parallax depth factor (0.1 = very far, 0.6 = closer)
      size: Math.random() * 1.5 + 0.2,
      alpha: Math.random() * 0.7 + 0.1,
      twinkleSpeed: Math.random() * 0.05 + 0.01,
      color: Math.random() > 0.85 ? 1 : (Math.random() > 0.85 ? 2 : 0), // cyan / gold / white
    }));

    // Deep-space nebulas — two pre-rendered colours
    const NEBULA_SPRITES = [
      radialSprite(256, 0, [[0, 'rgba(10, 80, 150, 0.15)'], [1, 'rgba(10, 80, 150, 0)']], 3),
      radialSprite(256, 0, [[0, 'rgba(100, 20, 120, 0.15)'], [1, 'rgba(100, 20, 120, 0)']], 3),
    ];
    const NEBULAS = Array.from({ length: 8 }, () => ({
      x: (Math.random() - 0.5) * 3000,
      y: (Math.random() - 0.5) * 3000,
      r: Math.random() * 500 + 300,
      sprite: NEBULA_SPRITES[Math.random() > 0.5 ? 0 : 1],
    }));

    // Blackholes, each with its accretion disk pre-rendered
    const BLACKHOLES = [
      { x: -700, y: -400, mass: 180, r: 12 },
      { x: 800, y: 500, mass: 220, r: 16 },
    ].map((bh) => ({
      ...bh,
      disk: radialSprite(256, bh.r / bh.mass, [
        [0, 'rgba(255, 230, 150, 0.8)'],
        [0.2, 'rgba(201, 162, 39, 0.4)'],
        [0.5, 'rgba(0, 229, 255, 0.1)'],
        [1, 'rgba(0, 0, 0, 0)'],
      ]),
    }));

    const resize = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      w = rect.width;
      h = Math.max(rect.height, 500); // Minimum height
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx = w / 2;
      cy = h / 2;
      kick();
    };

    // Map screen coordinates to world coordinates
    // Node coordinates were drawn for a wide map. Scale them down so every
    // project stays on screen when the canvas is a phone width.
    const layoutScale = () => Math.min(1, Math.max(0.42, (w - 72) / 400), Math.max(0.42, (h - 64) / 300));
    const toWorld = (sx, sy) => {
      const s = layoutScale();
      return { x: (sx - cx - panX) / s, y: (sy - cy - panY) / s };
    };
    const toScreen = (wx, wy) => {
      const s = layoutScale();
      return { x: wx * s + cx + panX, y: wy * s + cy + panY };
    };

    const handlePointerDown = (e) => {
      isDragging = true;
      dragStartX = e.clientX - panX;
      dragStartY = e.clientY - panY;
      canvas.style.cursor = 'grabbing';
    };

    const handlePointerMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      mouseX = e.clientX - rect.left;
      mouseY = e.clientY - rect.top;

      if (isDragging) {
        panX = e.clientX - dragStartX;
        panY = e.clientY - dragStartY;
      } else {
        // Check hover
        const worldMouse = toWorld(mouseX, mouseY);
        let found = null;
        for (const p of PROJECTS) {
          // Add a breathing wobble to the hit target
          const wobble = Math.sin(time * 2 + p.map.x) * 5;
          const dist = Math.hypot(worldMouse.x - p.map.x, worldMouse.y - (p.map.y + wobble));
          if (dist < 40) { // Hit radius
            found = p;
            break;
          }
        }
        if (found !== currentHover) {
          currentHover = found;
          setHoveredNode(found || externalFocus);
          canvas.style.cursor = found ? 'pointer' : 'grab';
        }
      }
      if (reduceMotion) kick(); // no loop under reduced motion: draw on input
    };

    const handlePointerUp = (e) => {
      if (isDragging) {
        isDragging = false;
        canvas.style.cursor = currentHover ? 'pointer' : 'grab';

        // If it was a click (didn't drag much), trigger project
        const dx = e.clientX - dragStartX - panX;
        const dy = e.clientY - dragStartY - panY;
        if (Math.hypot(dx, dy) < 5 && currentHover) {
          setActiveCardId(currentHover.id);
        }
      }
    };

    const handlePointerLeave = () => {
      isDragging = false;
      mouseX = -9999;
      mouseY = -9999;
      currentHover = null;
      setHoveredNode(externalFocus);
      canvas.style.cursor = 'grab';
    };

    // A card in the project grid is hovered / focused → light its star.
    const handleProjectFocus = (e) => {
      externalFocus = PROJECTS.find((p) => p.id === e.detail) || null;
      if (!currentHover) setHoveredNode(externalFocus);
      kick();
    };

    canvas.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('pointerleave', handlePointerLeave);
    window.addEventListener('project-focus', handleProjectFocus);

    const render = () => {
      time += 0.016; // Approx 60fps
      ctx.clearRect(0, 0, w, h);

      // Nebulas (deep background, very slow parallax)
      ctx.globalCompositeOperation = 'screen';
      for (const neb of NEBULAS) {
        const sx = cx + (neb.x + panX) * 0.15;
        const sy = cy + (neb.y + panY) * 0.15;
        if (sx < -neb.r || sx > w + neb.r || sy < -neb.r || sy > h + neb.r) continue;
        ctx.drawImage(neb.sprite, sx - neb.r, sy - neb.r, neb.r * 2, neb.r * 2);
      }
      ctx.globalCompositeOperation = 'source-over';

      // Galaxy background stars, batched by colour × brightness
      const paths = [];
      const bhScreen = BLACKHOLES.map((bh) => ({ bh, x: cx + (bh.x + panX) * 0.4, y: cy + (bh.y + panY) * 0.4 }));
      const mouseIn = mouseX !== -9999 && mouseY !== -9999;
      for (const star of bgStars) {
        let sx = cx + (star.x + panX) * star.z;
        let sy = cy + (star.y + panY) * star.z;

        // Gravitational lensing from blackholes
        for (const { bh, x: bhSx, y: bhSy } of bhScreen) {
          const dx = sx - bhSx;
          const dy = sy - bhSy;
          const dist = Math.hypot(dx, dy);
          if (dist > bh.r && dist < bh.mass * 1.5) {
            // Pull stars slightly around the blackhole to simulate lensing
            const pull = Math.pow((bh.mass * 1.5 - dist) / (bh.mass * 1.5), 2) * 0.3;
            // Twist effect around blackhole
            const angle = Math.atan2(dy, dx) + pull * 0.5;
            sx = bhSx + Math.cos(angle) * (dist * (1 - pull * 0.2));
            sy = bhSy + Math.sin(angle) * (dist * (1 - pull * 0.2));
          }
        }

        // Interactive gravitational repulsion from mouse
        if (mouseIn) {
          const dx = sx - mouseX;
          const dy = sy - mouseY;
          const dist = Math.hypot(dx, dy);
          if (dist < 150 && dist > 0) {
            const push = Math.pow((150 - dist) / 150, 2) * 20;
            sx += (dx / dist) * push;
            sy += (dy / dist) * push;
          }
        }

        // Frustum culling (don't draw offscreen stars)
        if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue;

        const a = star.alpha + Math.sin(time * star.twinkleSpeed * 100) * 0.3;
        if (a <= 0.03) continue;
        const level = a < 0.27 ? 0 : a < 0.52 ? 1 : a < 0.77 ? 2 : 3;
        const b = star.color * 4 + level;
        const path = paths[b] || (paths[b] = new Path2D());
        const r = star.size;
        if (r < 1.1) {
          const side = r * SQRT_PI; // same area as the circle it replaces
          path.rect(sx - side / 2, sy - side / 2, side, side);
        } else {
          path.moveTo(sx + r, sy);
          path.arc(sx, sy, r, 0, TAU);
        }
      }
      for (let b = 0; b < STAR_STYLES.length; b++) {
        if (!paths[b]) continue;
        ctx.fillStyle = STAR_STYLES[b];
        ctx.fill(paths[b]);
      }

      // Blackholes
      for (const { bh, x: sx, y: sy } of bhScreen) {
        if (sx < -bh.mass || sx > w + bh.mass || sy < -bh.mass || sy > h + bh.mass) continue;

        // Accretion disk (spinning and tilted)
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(time * 0.3 + bh.x);
        ctx.scale(1, 0.4);
        ctx.globalCompositeOperation = 'screen';
        ctx.drawImage(bh.disk, -bh.mass, -bh.mass, bh.mass * 2, bh.mass * 2);
        ctx.restore();

        // Event horizon (pure black, drawn over the disk center)
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#050200';
        ctx.beginPath();
        ctx.arc(sx, sy, bh.r, 0, TAU);
        ctx.fill();

        // Photon ring (intense inner glow)
        ctx.strokeStyle = 'rgba(255, 240, 200, 0.9)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, bh.r, 0, TAU);
        ctx.stroke();

        // Inner blur for photon ring
        ctx.strokeStyle = 'rgba(201, 162, 39, 0.5)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sx, sy, bh.r + 2, 0, TAU);
        ctx.stroke();
      }

      // Edges
      ctx.lineWidth = 1.5;
      for (const [a, b] of PROJECT_EDGES) {
        const p1 = PROJECTS[a].map;
        const p2 = PROJECTS[b].map;
        const s1 = toScreen(p1.x, p1.y + Math.sin(time * 2 + p1.x) * 5);
        const s2 = toScreen(p2.x, p2.y + Math.sin(time * 2 + p2.x) * 5);

        const grad = ctx.createLinearGradient(s1.x, s1.y, s2.x, s2.y);
        grad.addColorStop(0, 'rgba(201, 162, 39, 0.4)');
        grad.addColorStop(0.5, 'rgba(0, 229, 255, 0.2)');
        grad.addColorStop(1, 'rgba(201, 162, 39, 0.4)');
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.stroke();
      }

      // Nodes
      for (const p of PROJECTS) {
        const isHovered = currentHover === p || externalFocus === p;
        const wobble = Math.sin(time * 2 + p.map.x) * 5;
        const s = toScreen(p.map.x, p.map.y + wobble);

        // Glow
        const pulse = Math.sin(time * 3 + p.map.x) * 0.5 + 0.5;
        const glowRadius = isHovered ? 25 + pulse * 10 : 15 + pulse * 5;
        ctx.fillStyle = isHovered ? 'rgba(0, 229, 255, 0.3)' : 'rgba(201, 162, 39, 0.15)';
        ctx.beginPath();
        ctx.arc(s.x, s.y, glowRadius, 0, TAU);
        ctx.fill();

        // Core star
        ctx.fillStyle = isHovered ? '#00e5ff' : '#f2e8d5';
        ctx.beginPath();
        ctx.arc(s.x, s.y, isHovered ? 4 : 2.5, 0, TAU);
        ctx.fill();

        // Label
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.font = isHovered ? 'bold 16px "Space Mono", monospace' : '13px "Space Mono", monospace';
        ctx.fillStyle = isHovered ? '#00e5ff' : 'rgba(242, 232, 213, 0.7)';
        ctx.fillText(p.title, s.x, s.y + 12);
      }

      if (!reduceMotion && onScreen && document.visibilityState !== 'hidden') {
        rafId = requestAnimationFrame(render);
      } else {
        rafId = 0;
      }
    };

    let onScreen = false;
    function kick() {
      if (!rafId && onScreen && document.visibilityState !== 'hidden') {
        rafId = requestAnimationFrame(render);
      }
    }
    window.addEventListener('resize', resize);
    resize();
    const io = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      if (onScreen) kick();
      else if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    }, { rootMargin: '200px 0px', threshold: 0 });
    if (containerRef.current) io.observe(containerRef.current);
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
      } else kick();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('project-focus', handleProjectFocus);
      if (canvas) {
        canvas.removeEventListener('pointerdown', handlePointerDown);
        canvas.removeEventListener('pointerleave', handlePointerLeave);
      }
    };
  }, []);

  const activeIndex = PROJECTS.findIndex((p) => p.id === activeCardId);
  const active = activeIndex >= 0 ? PROJECTS[activeIndex] : null;

  return (
    <div
      ref={containerRef}
      className="constellation-container"
      style={{
        width: '100%',
        height: '70vh',
        minHeight: '500px',
        position: 'relative',
        borderRadius: '8px',
        overflow: 'hidden',
        border: '1px solid var(--card-edge-gold)',
        background: 'rgba(10, 5, 2, 0.5)',
        backdropFilter: 'blur(10px)',
        cursor: 'grab'
      }}
    >
      <canvas ref={canvasRef} style={{ display: 'block' }} aria-hidden="true" />

      {/* HUD Overlay */}
      <div style={{ position: 'absolute', top: '20px', left: '20px', pointerEvents: 'none' }}>
        <p className="lab dim" style={{ margin: 0, color: 'var(--gold)' }}>✦ INTERACTIVE MAP</p>
        <p className="display" style={{ margin: '5px 0 0 0', fontSize: '1.2rem' }}>Drag to explore works</p>
        <p className="sr-only">An interactive star map of the projects. The same projects are listed below.</p>
      </div>

      {hoveredNode && (
        <div style={{
          position: 'absolute',
          bottom: '20px',
          right: '20px',
          textAlign: 'right',
          pointerEvents: 'none',
          animation: 'fadeIn 0.2s ease-out'
        }}>
          <p className="lab" style={{ color: 'var(--cyan)', margin: 0 }}>SELECTED TARGET</p>
          <h3 className="display" style={{ margin: '5px 0 0 0', fontSize: '1.8rem', color: 'var(--parchment)' }}>
            {hoveredNode.title}
          </h3>
          <p style={{ margin: '5px 0 0 0', color: 'var(--parch-d)' }}>{hoveredNode.tagline}</p>
          <p className="lab" style={{ margin: '10px 0 0 0', color: 'var(--gold)' }}>CLICK TO INITIATE ↗</p>
        </div>
      )}

      {/* Active Card Overlay */}
      {active && (
        <div style={{
          position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
          background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 10, cursor: 'default', animation: 'fadeIn 0.2s ease-out'
        }} onClick={(e) => { if (e.target === e.currentTarget) setActiveCardId(null); }}>
          <style>{`
            .project-card {
              padding: 2.5rem;
              border: 1px solid rgba(255,255,255,0.08);
              background: rgba(26,14,5,0.85);
              border-radius: 6px;
              text-decoration: none;
              color: inherit;
              display: flex;
              flex-direction: column;
              position: relative;
              overflow: hidden;
              width: 90%;
              max-width: 500px;
              box-shadow: 0 12px 40px rgba(0,0,0,0.5);
              text-align: left;
            }
            .project-card .icon {
              position: absolute;
              top: 2.5rem;
              right: 2.5rem;
              opacity: 0.8;
              font-size: 1.2rem;
              color: var(--gold);
              text-decoration: none;
            }
            .project-card::before {
              content: '';
              position: absolute;
              top: 0; left: 0; right: 0;
              height: 1px;
              background: linear-gradient(90deg, transparent, rgba(201,162,39,0.5), transparent);
            }
          `}</style>

          <button
            type="button"
            aria-label="Close project"
            onClick={() => setActiveCardId(null)}
            style={{ position: 'absolute', top: '20px', right: '30px', background: 'none', border: 'none', color: 'var(--parch-d)', fontSize: '2rem', cursor: 'pointer', zIndex: 11 }}
          >×</button>

          <div className="work project-card audio-reactive-glow" aria-labelledby="cm-card-title">
            <div className="top"><span className="lab num">project · {activeIndex + 1}</span></div>
            {active.repo && (
              <a className="icon" href={active.repo} target="_blank" rel="noopener noreferrer" aria-label={`${active.title} code on GitHub (opens in a new tab)`}>↗</a>
            )}
            <h3 id="cm-card-title" className="display md" style={{ fontSize: '1.7rem', marginTop: '1rem' }}>{active.heading}.</h3>
            <p className="lab body" style={{ flexGrow: 1 }}><ProjectSummary project={active} /></p>
            <div className="stack">{active.stack.map((t) => <span key={t} className="t lab">{t}</span>)}</div>
            {(active.site || active.repo || active.demo) && (
              <div className="work-actions">
                {active.site && (
                  <a className="work-link" href={active.site} target="_blank" rel="noopener noreferrer">
                    open site <span aria-hidden="true">↗</span>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
                {active.repo && (
                  <a className="work-link" href={active.repo} target="_blank" rel="noopener noreferrer">
                    view code <span aria-hidden="true">↗</span>
                  </a>
                )}
                {active.demo && (
                  <button type="button" className="try-pill" onClick={() => onDemoClick(active.demo.id)}>
                    <span className="try-pill-dot" aria-hidden="true" /> {active.demo.label}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
