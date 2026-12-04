import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Original fragments on a handheld home screen. No wordmark, no commercial
// characters, logos, or music. Each one is three short levels of a single idea.

const LW = 960;
const LH = 540;
const GRAV = 1700;
const JUMP = -620;
const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const BEST_KEY = 'psan-arcade-v1';

// ── sound ──
function audio() {
  if (window.__psan_muted) return null;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = audio.ctx || (audio.ctx = new AC());
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch { return null; /* audio is optional */ }
}

// One short tone with a soft attack. `slide` bends the pitch by that ratio.
function blip(freq, dur = 0.07, type = 'triangle', vol = 0.05, slide = 0, when = 0) {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), now + dur);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(vol, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.03);
}

const SFX = {
  move: () => blip(1250, 0.035, 'sine', 0.03),
  select: () => { blip(880, 0.07, 'triangle', 0.05); blip(1320, 0.09, 'triangle', 0.045, 0, 0.055); },
  back: () => blip(620, 0.08, 'triangle', 0.04, 0.6),
  coin: () => { blip(988, 0.05, 'square', 0.025); blip(1319, 0.13, 'square', 0.025, 0, 0.05); },
  good: () => blip(760, 0.08, 'triangle', 0.05, 1.25),
  bad: () => blip(170, 0.12, 'square', 0.03, 0.7),
  clear: () => [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.15, 'triangle', 0.05, 0, i * 0.07)),
  win: () => [523, 659, 784, 1047, 784, 1319].forEach((f, i) => blip(f, i === 5 ? 0.4 : 0.16, 'triangle', 0.05, 0, i * 0.09)),
  lose: () => { blip(392, 0.16, 'triangle', 0.05, 0.75); blip(262, 0.28, 'triangle', 0.05, 0.75, 0.14); },
  pause: () => blip(660, 0.06, 'sine', 0.04),
};

// ── effects: particles, pop-up text, shake, flash, hit-pause ──
// Coordinates are world coordinates; a game with a scrolling camera sets camX.
const FX = {
  parts: [], pops: [], shakeT: 0, shakeA: 0, flashT: 0, flashMax: 1, flashC: '#fff', freezeT: 0, camX: 0,
  reset() {
    this.parts.length = 0;
    this.pops.length = 0;
    this.shakeT = 0; this.flashT = 0; this.freezeT = 0; this.camX = 0;
  },
  burst(x, y, color, n = 12, speed = 220, size = 4, gravity = 600) {
    const count = REDUCE ? Math.min(n, 4) : n;
    for (let i = 0; i < count && this.parts.length < 420; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      const life = 0.45 + Math.random() * 0.45;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, life, max: life, size: size * (0.6 + Math.random() * 0.8), color, g: gravity });
    }
  },
  pop(x, y, text, color = '#fff', size = 26) {
    this.pops.push({ x, y, text, color, size, life: 0.9 });
  },
  shake(a = 8, t = 0.25) {
    if (REDUCE) return;
    this.shakeA = Math.max(this.shakeT > 0 ? this.shakeA : 0, a);
    this.shakeT = Math.max(this.shakeT, t);
  },
  flash(c = '#fff', t = 0.14) {
    if (REDUCE) return;
    this.flashC = c; this.flashT = t; this.flashMax = t;
  },
  freeze(t = 0.06) { this.freezeT = Math.max(this.freezeT, t); },
  update(dt) {
    for (const p of this.parts) {
      p.life -= dt;
      p.vy += p.g * dt;
      p.vx *= Math.exp(-dt * 1.5);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const p of this.pops) { p.life -= dt; p.y -= 46 * dt; }
    this.pops = this.pops.filter((p) => p.life > 0);
    if (this.shakeT > 0) this.shakeT -= dt;
    if (this.flashT > 0) this.flashT -= dt;
  },
  offset() {
    if (this.shakeT <= 0) return [0, 0];
    const a = this.shakeA * Math.min(1, this.shakeT / 0.15);
    return [(Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * 2 * a];
  },
  draw(ctx) {
    ctx.save();
    ctx.translate(-this.camX, 0);
    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * p.life / p.max), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of this.pops) {
      const k = p.life / 0.9;
      ctx.globalAlpha = Math.min(1, k * 2.4);
      const sc = 1 + Math.max(0, k - 0.75) * 2;
      ctx.font = `800 ${Math.round(p.size * sc)}px ${FONT}`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'alphabetic';
    if (this.flashT > 0) {
      ctx.globalAlpha = 0.55 * (this.flashT / this.flashMax);
      ctx.fillStyle = this.flashC;
      ctx.fillRect(0, 0, LW, LH);
      ctx.globalAlpha = 1;
    }
  },
};

// Small deterministic hash, so scenery looks the same every frame.
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const ease = (t) => 1 - (1 - t) ** 3;

function hit(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function roundPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function resolve(s, axis, prevBottom) {
  const box = { x: s.x, y: s.y, w: s.w, h: s.h };
  for (const sol of s.solids) {
    if (axis === 'x' && sol.oneway) continue;
    if (!hit(box, sol)) continue;
    if (axis === 'x') {
      if (s.vx > 0) s.x = sol.x - s.w;
      else if (s.vx < 0) s.x = sol.x + sol.w;
      s.vx = 0;
    } else if (sol.oneway) {
      const bottom = s.y + s.h;
      if (s.vy >= 0 && prevBottom <= sol.y + 2 && bottom >= sol.y) {
        s.y = sol.y - s.h;
        s.vy = 0;
        s.grounded = true;
      }
    } else if (s.vy > 0 || prevBottom <= sol.y + 2) {
      s.y = sol.y - s.h;
      s.vy = 0;
      s.grounded = true;
    } else if (s.vy < 0) {
      s.y = sol.y + sol.h;
      s.vy = 0;
    }
    box.x = s.x;
    box.y = s.y;
  }
}

// Run and jump with some give: the run speeds up and slows down, a jump
// pressed just before landing still happens, letting go of A early cuts
// the jump short, and a landing squashes the body for a moment.
function platformer(s, input, dt) {
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir) {
    s.vx += dir * (s.grounded ? 2600 : 1600) * dt;
    s.face = dir;
  } else {
    const f = (s.grounded ? 2600 : 800) * dt;
    s.vx = Math.abs(s.vx) <= f ? 0 : s.vx - Math.sign(s.vx) * f;
  }
  s.vx = Math.max(-s.speed, Math.min(s.speed, s.vx));
  if (s.grounded) s.coyote = 0.1;
  else s.coyote = (s.coyote || 0) - dt;
  s.buffer = input.justA ? 0.13 : Math.max(0, (s.buffer || 0) - dt);
  if (s.buffer > 0 && (s.grounded || s.coyote > 0)) {
    s.vy = JUMP;
    s.grounded = false;
    s.coyote = 0;
    s.buffer = 0;
    s.squash = -0.2;
    blip(420, 0.09, 'square', 0.022, 1.7);
  }
  // springs and stomps launch at full height whether or not A is held
  if (s.vy >= 0) s.boosted = false;
  if (!input.a && s.vy < -240 && !s.boosted) s.vy += GRAV * 1.4 * dt;
  s.vy = Math.min(1100, s.vy + GRAV * dt);
  s.x += s.vx * dt;
  resolve(s, 'x');
  const wasAir = !s.grounded;
  const fall = s.vy;
  const prevBottom = s.y + s.h;
  s.y += s.vy * dt;
  s.grounded = false;
  resolve(s, 'y', prevBottom);
  if (s.grounded && wasAir && fall > 300) {
    s.squash = Math.min(0.3, fall / 2200);
    FX.burst(s.x + s.w / 2, s.y + s.h, 'rgba(255,255,255,0.75)', 7, 130, 3, 250);
  }
  s.squash = (s.squash || 0) * Math.exp(-dt * 11);
  s.phase = (s.phase || 0) + Math.abs(s.vx) * dt * 0.045;
}

// The little person most fragments use. `face` is ±1; `squash` > 0 flattens.
function actor(ctx, x, y, w, h, cloth, phase, grounded, face = 1, squash = 0) {
  const cx = x + w / 2;
  const foot = y + h;
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(cx, foot + 2, w * 0.44 * (1 + squash), 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(cx, foot);
  ctx.scale(1 + squash * 0.75, 1 - squash);
  ctx.translate(-cx, -foot);
  const step = Math.sin(phase);
  const bob = grounded ? -Math.abs(step) * 1.8 : 0;
  const hip = foot - 15 + bob;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2b2520';
  ctx.lineWidth = 6;
  ctx.beginPath();
  if (grounded) {
    ctx.moveTo(cx - 4, hip); ctx.lineTo(cx - 4 + step * 6, foot - 3);
    ctx.moveTo(cx + 4, hip); ctx.lineTo(cx + 4 - step * 6, foot - 3);
  } else {
    ctx.moveTo(cx - 4, hip); ctx.lineTo(cx - 8 * face, foot - 7);
    ctx.moveTo(cx + 4, hip); ctx.lineTo(cx + 6 * face, foot - 4);
  }
  ctx.stroke();
  // body
  const top = y + 19 + bob;
  ctx.fillStyle = cloth;
  roundPath(ctx, x + 4, top, w - 8, hip - top + 3, 8);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  roundPath(ctx, cx + face * 2, top, (w - 8) / 2 - 2, hip - top + 3, 7);
  ctx.fill();
  // arm, swinging against the step
  ctx.strokeStyle = cloth;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(cx, top + 6);
  ctx.lineTo(cx + (grounded ? -step * 7 : 9 * face), top + (grounded ? 15 : 2));
  ctx.stroke();
  // head, hair, eyes
  const hy = y + 10 + bob;
  ctx.fillStyle = '#f7e6cf';
  ctx.beginPath();
  ctx.arc(cx, hy, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2a22';
  ctx.beginPath();
  ctx.arc(cx - face * 1.5, hy - 2.5, 10.5, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  ctx.fillStyle = '#1d1815';
  ctx.beginPath();
  ctx.arc(cx + face * 3.5 - 2.6, hy + 1.5, 1.7, 0, Math.PI * 2);
  ctx.arc(cx + face * 3.5 + 2.6, hy + 1.5, 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(236,120,110,0.45)';
  ctx.beginPath();
  ctx.arc(cx + face * 6, hy + 5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function sky(ctx, top, bottom) {
  const g = ctx.createLinearGradient(0, 0, 0, LH);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, LW, LH);
}

function vignette(ctx, strength = 0.45) {
  const g = ctx.createRadialGradient(LW / 2, LH / 2, LH * 0.35, LW / 2, LH / 2, LW * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, LW, LH);
}

// HUD chip: a dark pill with white text, and an optional coloured dot.
function label(ctx, text, x, y, align, dot) {
  ctx.font = `700 19px ${FONT}`;
  ctx.textBaseline = 'alphabetic';
  const tw = ctx.measureText(text).width;
  const pad = 14;
  const w = tw + pad * 2 + (dot ? 18 : 0);
  const h = 34;
  const bx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x - pad;
  const by = y - 24;
  ctx.fillStyle = 'rgba(8,8,12,0.55)';
  roundPath(ctx, bx, by, w, h, h / 2);
  ctx.fill();
  let tx = bx + pad;
  if (dot) {
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(tx + 6, by + h / 2, 6, 0, Math.PI * 2);
    ctx.fill();
    tx += 18;
  }
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.fillText(text, tx, y);
}

// Level progress, top right: a pill with one dot per level.
function levelPill(ctx, i, n, color) {
  const gap = 18;
  const w = 26 + (n - 1) * gap;
  const x0 = LW - 18 - w;
  ctx.fillStyle = 'rgba(8,8,12,0.55)';
  roundPath(ctx, x0, 14, w, 26, 13);
  ctx.fill();
  for (let k = 0; k < n; k++) {
    ctx.beginPath();
    ctx.fillStyle = k < i ? color : k === i ? '#fff' : 'rgba(255,255,255,0.3)';
    ctx.arc(x0 + 13 + k * gap, 27, k === i ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function star(ctx, x, y, r, fill) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// A message card over the game. t is 0..1, how far it has come in.
function card(ctx, { kicker, title, sub, foot, accent, t = 1, stars = -1, starT = 1 }) {
  const k = ease(Math.max(0, Math.min(1, t)));
  ctx.fillStyle = `rgba(4,4,8,${0.5 * k})`;
  ctx.fillRect(0, 0, LW, LH);
  const w = 520;
  const h = stars >= 0 ? 286 : 196;
  const x = (LW - w) / 2;
  const y = (LH - h) / 2 + (1 - k) * 46;
  ctx.globalAlpha = k;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundPath(ctx, x, y + 10, w, h, 22);
  ctx.fill();
  ctx.fillStyle = '#1b1c21';
  roundPath(ctx, x, y, w, h, 22);
  ctx.fill();
  ctx.save();
  roundPath(ctx, x, y, w, h, 22);
  ctx.clip();
  ctx.fillStyle = accent || '#e10612';
  ctx.fillRect(x, y, w, 6);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  let cy = y + 52;
  if (kicker) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText(kicker.toUpperCase().split('').join(' '), LW / 2, cy);
    cy += 46;
  }
  ctx.fillStyle = '#fff';
  ctx.font = `800 40px ${FONT}`;
  ctx.fillText(title, LW / 2, cy);
  cy += 36;
  if (sub) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `500 18px ${FONT}`;
    ctx.fillText(sub, LW / 2, cy);
    cy += 24;
  }
  if (stars >= 0) {
    for (let i = 0; i < 3; i++) {
      const on = i < stars;
      const appear = Math.max(0, Math.min(1, starT * 3 - i));
      const r = 26 * (on ? 0.6 + 0.4 * ease(appear) + Math.sin(appear * Math.PI) * 0.25 : 1);
      star(ctx, LW / 2 + (i - 1) * 72, cy + 40, r, on && appear > 0 ? '#ffd23f' : 'rgba(255,255,255,0.16)');
    }
  }
  if (foot) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText(foot, LW / 2, y + h - 22);
  }
  ctx.globalAlpha = 1;
}

// ── saved results ──
function loadBest() {
  try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}') || {}; } catch { return {}; }
}
function saveBest(id, stars, time) {
  const all = loadBest();
  const old = all[id];
  if (!old || stars > old.stars || (stars === old.stars && time < old.time)) {
    all[id] = { stars, time: Math.round(time * 10) / 10 };
    try { localStorage.setItem(BEST_KEY, JSON.stringify(all)); } catch { /* private mode */ }
  }
  return all[id];
}

// Three levels of one idea, with the cards between them. A clean run is
// three stars; a retry or two is two; more is one.
function campaign(meta, levels, api) {
  const INTRO = REDUCE ? 0.2 : 1.35;
  const boot = (i) => { FX.camX = 0; return api.boot(levels[i], i); };
  const goal = (i) => (meta.goals ? meta.goals[i] : meta.hint);
  return {
    id: meta.id,
    name: meta.name,
    line: meta.line,
    hint: meta.hint,
    swatch: meta.swatch,
    levels: levels.length,
    create() {
      return {
        li: 0, sub: boot(0), intro: INTRO, introMax: INTRO, hold: 0, mode: 'play',
        won: false, over: false, time: 0, retries: 0, stars: 0, best: null, endT: 0, lostT: 0,
      };
    },
    step(s, input, dt) {
      const press = input.justA || input.justPointer;
      if (s.over) {
        s.endT += dt;
        if (s.endT > 0.8 && press) { SFX.select(); return this.create(); }
        return s;
      }
      if (s.intro > 0) {
        s.intro -= dt;
        if (press && s.intro > 0.25 && s.introMax - s.intro > 0.3) s.intro = 0.22;
        return s;
      }
      if (s.mode === 'clear') {
        s.hold -= dt;
        if (s.hold <= 0) {
          if (s.li >= levels.length - 1) {
            s.won = true;
            s.over = true;
            s.endT = 0;
            s.stars = s.retries === 0 ? 3 : s.retries <= 2 ? 2 : 1;
            s.best = saveBest(meta.id, s.stars, s.time);
            SFX.win();
            FX.burst(LW / 2 + FX.camX, LH / 2 - 40, '#ffd23f', 30, 420, 5);
            FX.burst(LW / 2 + FX.camX, LH / 2 - 40, meta.swatch, 24, 360, 5);
          } else {
            s.li += 1;
            s.sub = boot(s.li);
            s.mode = 'play';
            s.intro = INTRO;
            s.introMax = INTRO;
          }
        }
        return s;
      }
      if (s.mode === 'lost') {
        s.lostT += dt;
        if (s.lostT > 0.4 && press) {
          s.sub = boot(s.li);
          s.mode = 'play';
          s.retries += 1;
          s.intro = REDUCE ? 0.15 : 0.6;
          s.introMax = s.intro;
        }
        return s;
      }
      s.time += dt;
      s.sub = api.tick(s.sub, input, dt, levels[s.li]);
      if (s.sub.won) {
        s.mode = 'clear';
        s.hold = REDUCE ? 0.35 : 1.15;
        SFX.clear();
        FX.burst(LW / 2 + FX.camX, LH / 2, meta.swatch, 26, 380, 6);
        FX.burst(LW / 2 + FX.camX, LH / 2, '#ffffff', 14, 300, 4);
      } else if (s.sub.lost) {
        s.mode = 'lost';
        s.lostT = 0;
        SFX.lose();
        FX.shake(9, 0.3);
      }
      return s;
    },
    draw(ctx, s) {
      api.draw(ctx, s.sub, levels[s.li]);
      levelPill(ctx, s.over ? levels.length : s.li, levels.length, meta.swatch);
      if (s.over && s.won) {
        const b = s.best;
        card(ctx, {
          kicker: meta.name, title: s.stars === 3 ? 'Perfect run!' : 'All clear!',
          sub: `time ${fmtTime(s.time)} · ${s.retries === 0 ? 'no retries' : `${s.retries} ${s.retries === 1 ? 'retry' : 'retries'}`}${b ? `  ·  best ${'★'.repeat(b.stars)}${'☆'.repeat(3 - b.stars)}` : ''}`,
          foot: 'A  play again        B  home', accent: meta.swatch, t: s.endT / 0.35, stars: s.stars, starT: (s.endT - 0.25) / 0.9,
        });
      } else if (s.mode === 'clear') {
        const t = 1 - s.hold / (REDUCE ? 0.35 : 1.15);
        const k = ease(Math.min(1, t * 4));
        ctx.save();
        ctx.translate(LW / 2, LH / 2);
        ctx.scale(0.6 + 0.4 * k + Math.sin(Math.min(1, t * 4) * Math.PI) * 0.12, 0.6 + 0.4 * k + Math.sin(Math.min(1, t * 4) * Math.PI) * 0.12);
        ctx.globalAlpha = Math.min(1, t * 6) * Math.min(1, (1 - t) * 5);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 84px ${FONT}`;
        ctx.lineWidth = 12;
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.strokeText('Clear!', 0, 0);
        ctx.fillStyle = '#fff';
        ctx.fillText('Clear!', 0, 0);
        ctx.restore();
        ctx.globalAlpha = 1;
        ctx.textBaseline = 'alphabetic';
      } else if (s.mode === 'lost') {
        card(ctx, { kicker: `level ${s.li + 1} of ${levels.length}`, title: 'Once more.', sub: goal(s.li), foot: 'A  retry        B  home', accent: '#e25b5b', t: s.lostT / 0.3 });
      } else if (s.intro > 0) {
        const t = Math.min((s.introMax - s.intro) / 0.28, s.intro / 0.22);
        card(ctx, { kicker: `level ${s.li + 1} of ${levels.length}`, title: meta.name, sub: goal(s.li), foot: s.introMax > 1 ? 'A  start' : '', accent: meta.swatch, t });
      }
    },
  };
}

// ── Coin Run: a small side-scrolling platformer in three worlds ──
// Levels are tile maps built with a few helpers. Tiles are 40 px; the map
// is 13 rows tall and sits on the bottom of the 960×540 screen.
const T = 40;
const ROWS = 13;
const TOP = LH - ROWS * T;
const SOLID = new Set(['#', 'b', '?']);
const STAND = new Set(['#', 'b', '?', '-']);
const WALL = new Set(['#', 'b', '?', 'S']);

function makeLevel(W, theme, build) {
  const g = Array.from({ length: ROWS }, () => new Array(W).fill(' '));
  const movers = [];
  const set = (x, r, ch) => { if (x >= 0 && x < W && r >= 0 && r < ROWS) g[r][x] = ch; };
  build({
    ground(x0, x1, top = 11) { for (let x = x0; x <= x1; x++) for (let r = top; r < ROWS; r++) set(x, r, '#'); },
    put: set,
    row(x0, x1, r, ch) { for (let x = x0; x <= x1; x++) set(x, r, ch); },
    // a platform `len` tiles wide that slides `range` tiles to the right and back
    mover(x, r, len, range, speed = 0.9) { movers.push({ x0: x * T, y: TOP + r * T, w: len * T, range: range * T, speed }); },
  });
  return { W, theme, g, movers };
}

const RUN_THEMES = {
  meadow: {
    sky: ['#4aa8f0', '#d4f0ff'], top: '#4fb447', topHi: '#8be36a', dirt: '#c8743f', dirtLo: '#8a4527',
    speck: 'rgba(70,30,14,0.3)', plank: '#d79a55', plankLo: '#a8682e', blob: '#8e5bd6', blobLo: '#6a3fb0',
  },
  canyon: {
    sky: ['#ef6a4c', '#ffd79c'], top: '#e8a943', topHi: '#ffd889', dirt: '#cf6a3c', dirtLo: '#9a4126',
    speck: 'rgba(90,30,10,0.28)', plank: '#b98352', plankLo: '#7f5430', blob: '#3f9e6a', blobLo: '#2b7a4f',
  },
  night: {
    sky: ['#070c2c', '#2c3874'], top: '#8e9ae4', topHi: '#dfe4ff', dirt: '#3b3e7c', dirtLo: '#25275a',
    speck: 'rgba(200,210,255,0.12)', plank: '#e8ecff', plankLo: '#b6bde8', blob: '#e0566a', blobLo: '#b33a4d',
  },
};

const runLevels = [
  // 1 · Meadow: learn to jump, stomp and bump
  makeLevel(132, 'meadow', (m) => {
    m.ground(0, 22);
    m.put(2, 10, 'P');
    m.row(6, 9, 8, 'o');
    m.put(10, 7, '?'); m.put(11, 7, 'b'); m.put(12, 7, '?'); m.put(13, 7, 'b'); m.put(14, 7, '?');
    m.row(11, 13, 5, 'o');
    m.put(19, 10, 'e');
    m.put(23, 8, 'o'); m.put(24, 7, 'o'); m.put(25, 8, 'o');
    m.ground(26, 46);
    m.ground(32, 36, 9); m.ground(37, 39, 10);
    m.put(34, 6, 'g');
    m.put(30, 10, 'e'); m.put(43, 10, 'e');
    m.row(40, 44, 8, 'o');
    m.row(49, 52, 9, '-');
    m.row(49, 52, 7, 'o');
    m.ground(55, 82);
    m.put(57, 10, 'C');
    m.put(62, 7, 'f');
    m.put(67, 10, 'S');
    m.put(67, 8, 'o'); m.put(67, 6, 'o'); m.put(67, 4, 'o'); m.put(67, 3, 'g');
    m.put(71, 10, 'e'); m.put(77, 10, 'e');
    m.put(73, 7, '?'); m.put(74, 7, '?'); m.put(75, 7, '?');
    m.ground(86, 105);
    m.row(83, 85, 8, 'o');
    m.ground(98, 99, 10); m.ground(100, 101, 9); m.ground(102, 103, 8);
    m.put(105, 7, 'g');
    m.ground(108, 131);
    m.put(112, 10, 'e'); m.put(116, 10, 'e');
    m.row(110, 118, 8, 'o');
    m.put(124, 10, 'G');
  }),
  // 2 · Canyon: moving platforms, springs, spikes, and something you cannot stomp
  makeLevel(150, 'canyon', (m) => {
    m.ground(0, 18);
    m.put(2, 10, 'P');
    m.put(12, 10, 'e');
    m.put(15, 10, '^'); m.put(16, 10, '^');
    m.row(14, 17, 7, 'o');
    m.mover(19.4, 9, 3, 5.2);
    m.row(21, 25, 6, 'o');
    m.ground(28, 47);
    m.put(29, 10, 'C');
    m.ground(34, 38, 9);
    m.put(30, 7, '?'); m.put(31, 7, '?'); m.put(32, 7, 'b');
    m.put(41, 10, 'h');
    m.put(45, 10, 'S');
    m.ground(48, 53, 5);
    m.put(51, 3, 'g');
    m.row(48, 53, 4, 'o');
    m.mover(54.4, 7, 3, 4.6, 0.75);
    m.ground(62, 86);
    m.put(64, 10, 'C');
    m.put(68, 10, 'e'); m.put(80, 10, 'e');
    m.put(73, 10, 'h');
    m.put(76, 10, '^'); m.put(77, 10, '^');
    m.row(70, 73, 9, '-');
    m.row(70, 73, 7, 'o');
    m.put(86, 10, 'S');
    m.row(88, 91, 5, 'o');
    m.ground(93, 149);
    m.put(97, 7, '?'); m.put(98, 7, 'b'); m.put(99, 7, '?');
    m.row(101, 104, 10, '^');
    m.put(102, 7, 'g');
    m.put(108, 10, 'h'); m.put(118, 10, 'e');
    m.row(112, 114, 9, '-'); m.row(116, 118, 7, '-');
    m.put(117, 5, 'g');
    m.put(124, 10, 'h');
    m.ground(128, 129, 10); m.ground(130, 131, 9);
    m.row(132, 136, 8, 'o');
    m.put(142, 10, 'G');
  }),
  // 3 · Night clouds: mostly sky, birds, and the long way home
  makeLevel(160, 'night', (m) => {
    m.ground(0, 14);
    m.put(2, 10, 'P');
    m.put(10, 7, 'f');
    m.row(16, 18, 9, '-');
    m.row(16, 18, 7, 'o');
    m.ground(21, 32);
    m.put(26, 10, '^'); m.put(27, 10, '^');
    m.put(30, 10, 'e');
    m.mover(33.4, 9, 3, 5.2, 0.8);
    m.row(34, 39, 6, 'o');
    m.ground(42, 60);
    m.put(44, 10, 'C');
    m.put(48, 10, 'e'); m.put(56, 10, 'e');
    m.put(53, 6, 'f');
    m.put(50, 7, '?'); m.put(51, 7, '?'); m.put(52, 7, '?');
    m.put(51, 4, 'g');
    m.row(62, 64, 9, '-'); m.row(66, 68, 8, '-'); m.row(70, 72, 7, '-'); m.row(74, 76, 8, '-'); m.row(78, 80, 9, '-');
    m.row(70, 72, 5, 'o');
    m.put(68, 4, 'f'); m.put(76, 5, 'f');
    m.put(71, 3, 'g');
    m.ground(82, 100);
    m.put(84, 10, 'S');
    m.put(84, 6, 'o'); m.put(84, 4, 'o');
    m.put(84, 3, 'g');
    m.put(90, 10, 'h'); m.put(96, 10, 'h');
    m.mover(101.4, 9, 3, 2.8, 0.85);
    m.mover(107.6, 8, 3, 2.6, 0.95);
    m.ground(114, 159);
    m.put(116, 10, 'C');
    m.put(121, 10, '^'); m.put(122, 10, '^');
    m.put(126, 10, 'e'); m.put(132, 10, 'e');
    m.put(129, 7, 'f');
    m.ground(136, 137, 10); m.ground(138, 139, 9); m.ground(140, 141, 8);
    m.row(136, 141, 6, 'o');
    m.put(152, 10, 'G');
  }),
];

function heart(ctx, x, y, r, full) {
  ctx.beginPath();
  ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.7, y - r * 1.2, x, y - r * 0.45);
  ctx.bezierCurveTo(x + r * 0.7, y - r * 1.2, x + r * 1.4, y - r * 0.1, x, y + r * 0.9);
  ctx.closePath();
  ctx.fillStyle = full ? '#ff4d5e' : 'rgba(255,255,255,0.18)';
  ctx.fill();
  if (full) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(x - r * 0.42, y - r * 0.28, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function gemShape(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.8, y - r * 0.25);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.8, y - r * 0.25);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// ── scenery ──
function runBackdrop(ctx, theme, cam, age) {
  const th = RUN_THEMES[theme];
  sky(ctx, th.sky[0], th.sky[1]);
  const par = (k, span) => ((cam * k) % span + span) % span;
  if (theme === 'meadow') {
    const sun = ctx.createRadialGradient(780, 96, 10, 780, 96, 150);
    sun.addColorStop(0, 'rgba(255,250,220,1)');
    sun.addColorStop(0.2, 'rgba(255,240,180,0.7)');
    sun.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(600, 0, 360, 280);
    // far peaks with snow caps
    const o1 = par(0.08, 300);
    for (let i = -1; i < 5; i++) {
      const bx = i * 300 - o1;
      const n = i + Math.floor(cam * 0.08 / 300);
      const h = 150 + hash(n) * 70;
      ctx.fillStyle = '#9cc9e6';
      ctx.beginPath();
      ctx.moveTo(bx - 40, 380); ctx.lineTo(bx + 150, 380 - h); ctx.lineTo(bx + 340, 380);
      ctx.fill();
      ctx.fillStyle = '#eef7ff';
      ctx.beginPath();
      ctx.moveTo(bx + 150, 380 - h); ctx.lineTo(bx + 118, 380 - h + 38); ctx.lineTo(bx + 138, 380 - h + 30);
      ctx.lineTo(bx + 152, 380 - h + 42); ctx.lineTo(bx + 166, 380 - h + 30); ctx.lineTo(bx + 184, 380 - h + 40);
      ctx.fill();
    }
    // clouds
    for (let i = 0; i < 6; i++) {
      const span = LW + 320;
      const cx = ((i * 230 - cam * 0.18 + age * 9) % span + span) % span - 160;
      const cy = 60 + hash(i * 3) * 110;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 54, 20, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 34, cy + 4, 38, 16, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 32, cy + 6, 30, 13, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 6, cy - 13, 32, 19, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // rolling hills with round trees
    const o2 = par(0.32, 280);
    for (let i = -1; i < 6; i++) {
      const n = i + Math.floor(cam * 0.32 / 280);
      const hx = i * 280 - o2;
      ctx.fillStyle = n % 2 ? '#8fd47a' : '#7cc66a';
      ctx.beginPath();
      ctx.ellipse(hx + 140, 480, 230, 140 + hash(n) * 50, 0, Math.PI, 0);
      ctx.fill();
      if (hash(n * 3.1) > 0.3) {
        const tx = hx + 60 + hash(n * 7) * 150;
        const ty = 400 - hash(n) * 46;
        ctx.fillStyle = '#6b4a2e';
        ctx.fillRect(tx - 4, ty, 8, 28);
        ctx.fillStyle = '#45a552';
        ctx.beginPath();
        ctx.arc(tx, ty - 8, 22, 0, Math.PI * 2);
        ctx.arc(tx - 15, ty + 3, 15, 0, Math.PI * 2);
        ctx.arc(tx + 15, ty + 3, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.arc(tx - 7, ty - 15, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // bushes just behind the ground
    const o3 = par(0.6, 200);
    for (let i = -1; i < 7; i++) {
      const n = i + Math.floor(cam * 0.6 / 200);
      if (hash(n * 5.3) < 0.45) continue;
      const bx = i * 200 - o3 + hash(n) * 80;
      ctx.fillStyle = '#3f9a45';
      ctx.beginPath();
      ctx.arc(bx, 470, 26, Math.PI, 0);
      ctx.arc(bx + 30, 470, 34, Math.PI, 0);
      ctx.arc(bx + 62, 470, 24, Math.PI, 0);
      ctx.fill();
    }
  } else if (theme === 'canyon') {
    const sun = ctx.createRadialGradient(600, 250, 20, 600, 250, 260);
    sun.addColorStop(0, 'rgba(255,240,190,1)');
    sun.addColorStop(0.3, 'rgba(255,200,130,0.55)');
    sun.addColorStop(1, 'rgba(255,200,130,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(300, 0, 600, 520);
    ctx.fillStyle = '#ffe9b8';
    ctx.beginPath();
    ctx.arc(600, 250, 70, 0, Math.PI * 2);
    ctx.fill();
    // mesas in three depths
    [[0.08, '#c96a5c', 250, 120], [0.2, '#b2504a', 300, 160], [0.38, '#8f3c3c', 360, 120]].forEach(([k, col, base, var_], d) => {
      const span = 340;
      const o = par(k, span);
      ctx.fillStyle = col;
      for (let i = -1; i < 5; i++) {
        const n = i + Math.floor(cam * k / span) + d * 31;
        const mx = i * span - o + hash(n) * 60;
        const h = var_ * (0.5 + hash(n * 2.3) * 0.7);
        const w = 140 + hash(n * 4.1) * 120;
        ctx.beginPath();
        ctx.moveTo(mx, 540);
        ctx.lineTo(mx + 18, base + 80 - h);
        ctx.lineTo(mx + w - 18, base + 80 - h);
        ctx.lineTo(mx + w, 540);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,220,170,0.12)';
        ctx.fillRect(mx + 18, base + 80 - h, w - 36, 6);
        ctx.fillStyle = col;
      }
    });
    // cacti
    const o4 = par(0.6, 230);
    ctx.fillStyle = '#5c3a2c';
    for (let i = -1; i < 7; i++) {
      const n = i + Math.floor(cam * 0.6 / 230);
      if (hash(n * 2.7) < 0.4) continue;
      const cx = i * 230 - o4 + hash(n) * 90;
      roundPath(ctx, cx, 400, 16, 80, 8); ctx.fill();
      roundPath(ctx, cx - 18, 420, 12, 34, 6); ctx.fill();
      roundPath(ctx, cx - 18, 444, 26, 10, 5); ctx.fill();
      roundPath(ctx, cx + 22, 412, 12, 30, 6); ctx.fill();
      roundPath(ctx, cx + 8, 432, 26, 10, 5); ctx.fill();
    }
  } else {
    // stars, twinkling
    for (let i = 0; i < 90; i++) {
      const sx = ((hash(i) * 1400 - cam * 0.04) % 1400 + 1400) % 1400 - 200;
      const sy = hash(i + 90) * 380;
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(age * (0.6 + hash(i + 7)) + i));
      ctx.fillStyle = '#fff';
      ctx.fillRect(sx, sy, hash(i + 3) > 0.85 ? 3 : 2, hash(i + 3) > 0.85 ? 3 : 2);
    }
    ctx.globalAlpha = 1;
    const moon = ctx.createRadialGradient(760, 110, 10, 760, 110, 170);
    moon.addColorStop(0, 'rgba(230,236,255,0.6)');
    moon.addColorStop(1, 'rgba(230,236,255,0)');
    ctx.fillStyle = moon;
    ctx.fillRect(560, 0, 400, 300);
    ctx.fillStyle = '#f3f2e6';
    ctx.beginPath();
    ctx.arc(760, 110, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(180,180,170,0.4)';
    ctx.beginPath();
    ctx.arc(748, 100, 9, 0, Math.PI * 2);
    ctx.arc(774, 124, 6, 0, Math.PI * 2);
    ctx.fill();
    // floating islands
    const o1 = par(0.14, 360);
    for (let i = -1; i < 5; i++) {
      const n = i + Math.floor(cam * 0.14 / 360);
      const ix = i * 360 - o1 + hash(n) * 120;
      const iy = 200 + hash(n * 3) * 140;
      const w = 90 + hash(n * 5) * 80;
      ctx.fillStyle = '#1e2557';
      ctx.beginPath();
      ctx.moveTo(ix, iy);
      ctx.lineTo(ix + w, iy);
      ctx.lineTo(ix + w * 0.6, iy + 50);
      ctx.lineTo(ix + w * 0.45, iy + 70);
      ctx.lineTo(ix + w * 0.3, iy + 40);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2f3a7c';
      ctx.fillRect(ix, iy - 4, w, 6);
    }
    // soft night clouds
    for (let i = 0; i < 5; i++) {
      const span = LW + 360;
      const cx = ((i * 260 - cam * 0.3 + age * 6) % span + span) % span - 180;
      const cy = 300 + hash(i * 5) * 120;
      ctx.fillStyle = 'rgba(120,130,200,0.28)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 90, 22, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 50, cy - 10, 50, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // fireflies
    for (let i = 0; i < 12; i++) {
      const fx = ((hash(i * 7) * 1200 - cam * 0.5 + Math.sin(age * 0.7 + i) * 30) % 1200 + 1200) % 1200 - 120;
      const fy = 300 + hash(i * 11) * 180 + Math.sin(age * 1.3 + i) * 12;
      ctx.globalAlpha = 0.4 + 0.6 * Math.max(0, Math.sin(age * 2 + i * 1.7));
      ctx.fillStyle = '#fff6a8';
      ctx.beginPath();
      ctx.arc(fx, fy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function runTiles(ctx, s, cfg) {
  const th = RUN_THEMES[cfg.theme];
  const g = cfg.g;
  const c0 = Math.max(0, Math.floor(s.cam / T) - 1);
  const c1 = Math.min(cfg.W - 1, Math.ceil((s.cam + LW) / T) + 1);
  const at = (x, r) => (r < 0 || r >= ROWS || x < 0 || x >= cfg.W ? ' ' : g[r][x]);
  for (let r = 0; r < ROWS; r++) {
    for (let x = c0; x <= c1; x++) {
      const ch = g[r][x];
      const px = x * T;
      const py = TOP + r * T;
      if (ch === '#') {
        const top = !SOLID.has(at(x, r - 1));
        ctx.fillStyle = th.dirt;
        ctx.fillRect(px, py, T, T);
        if (cfg.theme === 'canyon') {
          ctx.fillStyle = r % 2 ? 'rgba(255,200,140,0.12)' : 'rgba(80,20,10,0.12)';
          ctx.fillRect(px, py + 14, T, 10);
        }
        const v = hash(x * 13.1 + r * 7.7);
        ctx.fillStyle = th.speck;
        ctx.beginPath();
        ctx.ellipse(px + 8 + v * 22, py + 12 + hash(v * 9) * 18, 5 + v * 3, 3 + v * 2, 0, 0, Math.PI * 2);
        ctx.fill();
        if (!SOLID.has(at(x - 1, r))) { ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(px, py, 5, T); }
        if (!SOLID.has(at(x + 1, r))) { ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(px + T - 5, py, 5, T); }
        if (r > 0 && top) {
          ctx.fillStyle = th.top;
          ctx.fillRect(px, py - 4, T, 16);
          ctx.beginPath();
          for (let k = 0; k < 3; k++) ctx.arc(px + 7 + k * 13, py + 12, 7, 0, Math.PI);
          ctx.fill();
          ctx.fillStyle = th.topHi;
          ctx.fillRect(px, py - 4, T, 5);
          if (cfg.theme === 'meadow' && hash(x * 3.3) > 0.7) {
            ctx.strokeStyle = '#3d8f3a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(px + 12, py - 4); ctx.lineTo(px + 10, py - 11);
            ctx.moveTo(px + 15, py - 4); ctx.lineTo(px + 17, py - 12);
            ctx.stroke();
            if (hash(x * 9.1) > 0.6) {
              ctx.fillStyle = ['#fff', '#ffd23f', '#ff8fb0'][Math.floor(hash(x) * 3)];
              ctx.beginPath();
              ctx.arc(px + 28, py - 8, 3, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          if (cfg.theme === 'night') {
            ctx.fillStyle = 'rgba(255,255,255,0.7)';
            ctx.fillRect(px + 6 + hash(x) * 24, py - 2, 3, 2);
          }
        }
      } else if (ch === 'b') {
        ctx.fillStyle = cfg.theme === 'night' ? '#5b5f9e' : '#a9a2a0';
        ctx.fillRect(px, py, T, T);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(px, py, T, 4);
        ctx.fillRect(px, py, 4, T);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(px, py + T - 4, T, 4);
        ctx.fillRect(px + T - 4, py, 4, T);
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px + 4, py + T / 2); ctx.lineTo(px + T - 4, py + T / 2);
        ctx.moveTo(px + T / 2, py + 4); ctx.lineTo(px + T / 2, py + T / 2);
        ctx.stroke();
      } else if (ch === '-') {
        if (cfg.theme === 'night') {
          ctx.fillStyle = 'rgba(40,50,110,0.5)';
          ctx.beginPath();
          ctx.ellipse(px + T / 2, py + 14, T * 0.62, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = th.plank;
          ctx.beginPath();
          ctx.ellipse(px + T / 2, py + 6, T * 0.6, 10, 0, 0, Math.PI * 2);
          ctx.arc(px + 12, py + 1, 9, 0, Math.PI * 2);
          ctx.arc(px + 28, py - 1, 11, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const first = at(x - 1, r) !== '-';
          const last = at(x + 1, r) !== '-';
          ctx.fillStyle = th.plankLo;
          if (first) ctx.fillRect(px + 8, py + 10, 7, 60);
          if (last) ctx.fillRect(px + T - 15, py + 10, 7, 60);
          ctx.fillStyle = th.plank;
          roundPath(ctx, px - (first ? 0 : 2), py, T + (first ? 0 : 2) + (last ? 0 : 2), 14, first || last ? 5 : 0);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.25)';
          ctx.fillRect(px + 2, py + 2, T - 4, 3);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fillRect(px + T - 1, py + 1, 1.5, 12);
        }
      } else if (ch === '^') {
        ctx.fillStyle = '#c9ced8';
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(px + 2 + k * 12, py + T);
          ctx.lineTo(px + 8 + k * 12, py + 20);
          ctx.lineTo(px + 14 + k * 12, py + T);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        for (let k = 0; k < 3; k++) ctx.fillRect(px + 7 + k * 12, py + 22, 2, 8);
      }
    }
  }
}

function drawCrate(ctx, c, age) {
  const y = c.y - Math.sin(Math.min(1, c.bump) * Math.PI) * 10;
  ctx.fillStyle = c.used ? '#6b4a32' : '#c88a3e';
  roundPath(ctx, c.x + 1, y + 1, T - 2, T - 2, 5);
  ctx.fill();
  ctx.strokeStyle = c.used ? '#4a3220' : '#8a5524';
  ctx.lineWidth = 3;
  roundPath(ctx, c.x + 4, y + 4, T - 8, T - 8, 3);
  ctx.stroke();
  if (!c.used) {
    const pulse = 0.75 + 0.25 * Math.sin(age * 4 + c.x);
    ctx.globalAlpha = pulse;
    star(ctx, c.x + T / 2, y + T / 2 + 1, 11, '#ffd23f');
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(c.x + 4, y + 3, T - 8, 3);
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(c.x + 10, y + 18, T - 20, 4);
  }
}

function drawEnemy(ctx, e, age, th) {
  const cx = e.x + e.w / 2;
  const foot = e.y + e.h;
  if (!e.alive) {
    const k = Math.max(0, 1 - e.squish / 0.5);
    ctx.globalAlpha = k;
    ctx.fillStyle = e.kind === 'f' ? '#f2c14e' : th.blob;
    ctx.beginPath();
    ctx.ellipse(cx, foot - 4, e.w * 0.6, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    return;
  }
  const look = e.dir || 1;
  if (e.kind === 'e') {
    const step = Math.sin(age * 12 + e.x);
    ctx.fillStyle = '#2b2018';
    ctx.beginPath();
    ctx.ellipse(cx - 8, foot - 3 + Math.max(0, step) * -2, 7, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 8, foot - 3 + Math.max(0, -step) * -2, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    const body = ctx.createLinearGradient(0, e.y, 0, foot);
    body.addColorStop(0, th.blob);
    body.addColorStop(1, th.blobLo);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(cx, foot - 15, 18, 16 + Math.sin(age * 10 + e.x) * 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(cx - 6, foot - 24, 6, 4, -0.4, 0, Math.PI * 2);
    ctx.fill();
    for (const ex of [-6, 6]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(cx + ex + look * 2, foot - 18, 5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1b1420';
      ctx.beginPath();
      ctx.arc(cx + ex + look * 4, foot - 17, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#1b1420';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 11 + look * 2, foot - 27); ctx.lineTo(cx - 3 + look * 2, foot - 24);
    ctx.moveTo(cx + 11 + look * 2, foot - 27); ctx.lineTo(cx + 3 + look * 2, foot - 24);
    ctx.stroke();
  } else if (e.kind === 'h') {
    const by = foot - 15;
    ctx.fillStyle = '#4a3a66';
    for (let k = 0; k < 9; k++) {
      const a = Math.PI + (k / 8) * Math.PI;
      const wob = Math.sin(age * 8 + k) * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a - 0.22) * 14, by + Math.sin(a - 0.22) * 14);
      ctx.lineTo(cx + Math.cos(a) * (27 + wob), by + Math.sin(a) * (27 + wob));
      ctx.lineTo(cx + Math.cos(a + 0.22) * 14, by + Math.sin(a + 0.22) * 14);
      ctx.fill();
    }
    ctx.fillStyle = '#7a62a8';
    ctx.beginPath();
    ctx.ellipse(cx, by, 18, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2d6b0';
    ctx.beginPath();
    ctx.ellipse(cx + look * 10, by + 3, 9, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1420';
    ctx.beginPath();
    ctx.arc(cx + look * 8, by - 1, 2.4, 0, Math.PI * 2);
    ctx.arc(cx + look * 17, by + 3, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b2018';
    ctx.beginPath();
    ctx.ellipse(cx - 7, foot - 2, 5, 3, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 7, foot - 2, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // flyer: a round bird
    const flap = Math.sin(age * 16 + e.t);
    const by = e.y + e.h / 2;
    ctx.fillStyle = '#e8a92e';
    ctx.beginPath();
    ctx.ellipse(cx - look * 4, by - 2 - flap * 8, 13, 6 + flap * 3, -look * 0.5 - flap * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f6c83e';
    ctx.beginPath();
    ctx.arc(cx, by, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff2c6';
    ctx.beginPath();
    ctx.ellipse(cx - look * 2, by + 5, 8, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff8a3a';
    ctx.beginPath();
    ctx.moveTo(cx + look * 12, by - 2);
    ctx.lineTo(cx + look * 21, by + 1);
    ctx.lineTo(cx + look * 12, by + 4);
    ctx.fill();
    ctx.fillStyle = '#1b1420';
    ctx.beginPath();
    ctx.arc(cx + look * 6, by - 4, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function runHero(ctx, s) {
  if (s.inv > 0 && Math.floor(s.inv * 12) % 2 === 0) return;
  // the scarf trails behind, and streams out when running
  const cx = s.x + s.w / 2;
  const ny = s.y + 21;
  const trail = -s.face;
  const speed = Math.min(1, Math.abs(s.vx) / 260);
  ctx.strokeStyle = '#ffcf3a';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, ny);
  for (let k = 1; k <= 4; k++) {
    ctx.lineTo(cx + trail * k * (4 + speed * 5), ny + k * (3 - speed * 2) + Math.sin(s.age * 14 - k) * (1 + speed * 2.5) - (s.vy < 0 ? k * 1.5 : 0));
  }
  ctx.stroke();
  actor(ctx, s.x, s.y, s.w, s.h, '#1499a0', s.phase, s.grounded, s.face, s.squash);
  ctx.strokeStyle = '#ffcf3a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - 7, ny);
  ctx.lineTo(cx + 7, ny);
  ctx.stroke();
}

const coinRun = campaign(
  {
    id: 'run',
    name: 'Coin Run',
    line: 'Meadow, canyon, night sky. Stomp, bump and bounce to the flag.',
    hint: 'Arrows run. A jumps — hold it to jump higher. Jump on enemies, bump crates from below.',
    goals: [
      'The Meadow. Stomp the blobs, bump the star crates, find 3 gems.',
      'The Canyon. Ride the platforms. Spiky ones cannot be stomped.',
      'The Night Sky. Hop the clouds, mind the birds, reach the last flag.',
    ],
    swatch: '#3aa0ff',
  },
  runLevels,
  {
    boot(cfg) {
      const g = cfg.g;
      const solids = [];
      const crates = [];
      const coins = [];
      const gems = [];
      const enemies = [];
      const springs = [];
      const spikes = [];
      const checks = [];
      let goal = { x: (cfg.W - 6) * T, base: TOP + 11 * T };
      let start = { x: 2 * T, y: TOP + 10 * T };
      for (let r = 0; r < ROWS; r++) {
        let run = null;
        let plank = null;
        for (let x = 0; x <= cfg.W; x++) {
          const ch = x < cfg.W ? g[r][x] : ' ';
          const py = TOP + r * T;
          if (ch === '#' || ch === 'b') { if (!run) run = { x: x * T, y: py, w: 0, h: T }; run.w += T; } else if (run) { solids.push(run); run = null; }
          if (ch === '-') { if (!plank) plank = { x: x * T, y: py, w: 0, h: 14, oneway: true }; plank.w += T; } else if (plank) { solids.push(plank); plank = null; }
          if (x >= cfg.W) continue;
          const px = x * T;
          if (ch === '?') { const c = { x: px, y: py, w: T, h: T, used: false, bump: 0 }; crates.push(c); solids.push(c); }
          else if (ch === 'o') coins.push({ x: px + T / 2, y: py + T / 2, got: false });
          else if (ch === 'g') gems.push({ x: px + T / 2, y: py + T / 2, got: false });
          else if (ch === 'e') enemies.push({ kind: 'e', x: px + 3, y: py + T - 32, w: 34, h: 32, dir: -1, speed: 60, alive: true, squish: 0 });
          else if (ch === 'h') enemies.push({ kind: 'h', x: px + 3, y: py + T - 30, w: 34, h: 30, dir: -1, speed: 44, alive: true, squish: 0 });
          else if (ch === 'f') enemies.push({ kind: 'f', x: px + 4, y: py + 6, w: 32, h: 28, x0: px + 4, y0: py + 6, t: hash(px) * 6, dir: -1, alive: true, squish: 0 });
          else if (ch === 'S') { const sp = { x: px + 4, y: py + 22, w: 32, h: 18, squash: 0 }; springs.push(sp); solids.push(sp); }
          else if (ch === '^') spikes.push({ x: px + 4, y: py + 22, w: 32, h: 18 });
          else if (ch === 'C') checks.push({ x: px + 18, base: py + T, on: false, rise: 0 });
          else if (ch === 'G') goal = { x: px + 16, base: py + T };
          else if (ch === 'P') start = { x: px + 6, y: py };
        }
      }
      const movers = cfg.movers.map((m) => ({ ...m, x: m.x0, y: m.y, h: 16, oneway: true, mover: true, dx: 0 }));
      movers.forEach((m) => solids.push(m));
      return {
        x: start.x, y: start.y, w: 26, h: 40, vx: 0, vy: 0, face: 1, squash: 0,
        grounded: true, speed: 260, phase: 0, coyote: 0.1,
        solids, crates, coins, gems, enemies, springs, spikes, checks, goal, movers,
        respawn: { ...start }, hearts: 3, inv: 0, got: 0, gemsGot: 0, cam: 0, age: 0, clock: 0,
        won: false, lost: false, end: 0,
      };
    },
    tick(s, input, dt, cfg) {
      s.age += dt;
      s.clock += dt;
      if (s.inv > 0) s.inv -= dt;
      const tile = (px, py) => {
        const c = Math.floor(px / T);
        const r = Math.floor((py - TOP) / T);
        return r < 0 || r >= ROWS || c < 0 || c >= cfg.W ? ' ' : cfg.g[r][c];
      };
      // platforms move first, and carry whoever stands on them
      for (const m of s.movers) {
        const nx = m.x0 + (1 - Math.cos(s.age * m.speed)) * 0.5 * m.range;
        m.dx = nx - m.x;
        m.x = nx;
      }
      if (s.on && s.grounded) s.x += s.on.dx;
      const vyBefore = s.vy;
      const pb = s.y + s.h;
      platformer(s, input, dt);
      s.on = null;
      if (s.grounded) {
        for (const m of s.movers) {
          if (Math.abs(s.y + s.h - m.y) < 1.5 && s.x + s.w > m.x && s.x < m.x + m.w) s.on = m;
        }
      }
      s.x = Math.max(0, Math.min(cfg.W * T - s.w, s.x));
      // head bump: a crate pops a coin
      if (vyBefore < 0 && s.vy === 0 && !s.grounded) {
        let best = null;
        let bestD = 1e9;
        for (const c of s.crates) {
          if (s.x + s.w > c.x + 2 && s.x < c.x + c.w - 2 && Math.abs(s.y - (c.y + c.h)) < 6) {
            const d = Math.abs(s.x + s.w / 2 - (c.x + c.w / 2));
            if (d < bestD) { bestD = d; best = c; }
          }
        }
        if (best) {
          best.bump = 0.001;
          if (!best.used) {
            best.used = true;
            s.got += 1;
            SFX.coin();
            FX.burst(best.x + T / 2, best.y - 10, '#ffd75a', 12, 220, 4, 600);
            FX.pop(best.x + T / 2, best.y - 30, '+1', '#ffe27a', 26);
            for (const e of s.enemies) {
              if (e.alive && e.kind !== 'f' && e.x + e.w > best.x && e.x < best.x + T && Math.abs(e.y + e.h - best.y) < 4) {
                e.alive = false;
                FX.pop(e.x + e.w / 2, e.y - 10, 'bonk!', '#fff', 22);
              }
            }
          } else blip(160, 0.06, 'square', 0.03);
        } else blip(140, 0.05, 'square', 0.02);
      }
      for (const c of s.crates) if (c.bump > 0) c.bump = c.bump >= 1 ? 0 : c.bump + dt * 6;
      // springs
      for (const sp of s.springs) {
        sp.squash = Math.max(0, sp.squash - dt * 4);
        if (s.grounded && Math.abs(s.y + s.h - sp.y) < 1.5 && s.x + s.w > sp.x + 2 && s.x < sp.x + sp.w - 2) {
          s.y = sp.y - s.h;
          s.vy = input.a ? -1080 : -960;
          s.boosted = true;
          s.grounded = false;
          s.squash = -0.3;
          sp.squash = 1;
          blip(260, 0.24, 'triangle', 0.05, 3);
          FX.burst(sp.x + sp.w / 2, sp.y, 'rgba(255,255,255,0.8)', 8, 160, 3, 300);
        }
      }
      // enemies
      for (const e of s.enemies) {
        if (!e.alive) { e.squish += dt; continue; }
        if (e.kind === 'f') {
          e.t += dt;
          const nx = e.x0 + Math.sin(e.t * 0.9) * 70;
          e.dir = nx >= e.x ? 1 : -1;
          e.x = nx;
          e.y = e.y0 + Math.sin(e.t * 2.3) * 18;
        } else if (Math.abs(e.x - s.x) < LW * 1.2) {
          e.x += e.dir * e.speed * dt;
          const front = e.dir > 0 ? e.x + e.w + 1 : e.x - 1;
          if (WALL.has(tile(front, e.y + e.h / 2)) || !STAND.has(tile(front, e.y + e.h + 4))) e.dir *= -1;
        }
        const box = { x: e.x + 4, y: e.y + 4, w: e.w - 8, h: e.h - 4 };
        if (!hit(s, box)) continue;
        if (e.kind !== 'h' && vyBefore > 0 && pb <= e.y + 16) {
          e.alive = false;
          e.squish = 0;
          s.vy = input.a ? -720 : -470;
          s.boosted = true;
          s.grounded = false;
          blip(330, 0.09, 'square', 0.04, 0.5);
          FX.burst(e.x + e.w / 2, e.y + e.h / 2, '#ffffff', 10, 220, 3.5, 300);
          FX.pop(e.x + e.w / 2, e.y - 16, 'stomp!', '#fff', 24);
          FX.freeze(0.04);
        } else if (s.inv <= 0) {
          hurtHero(s, e.x + e.w / 2);
        }
      }
      for (const sp of s.spikes) {
        if (s.inv <= 0 && hit(s, sp)) hurtHero(s, sp.x + sp.w / 2);
      }
      // pickups
      const hx = s.x + s.w / 2;
      const hy = s.y + s.h / 2;
      for (const c of s.coins) {
        if (!c.got && Math.hypot(hx - c.x, hy - c.y) < 28) {
          c.got = true;
          s.got += 1;
          SFX.coin();
          FX.burst(c.x, c.y, '#ffd75a', 8, 180, 3, 400);
        }
      }
      for (const gm of s.gems) {
        if (!gm.got && Math.hypot(hx - gm.x, hy - gm.y) < 32) {
          gm.got = true;
          s.gemsGot += 1;
          [784, 988, 1175, 1568].forEach((f, i) => blip(f, 0.12, 'triangle', 0.05, 0, i * 0.06));
          FX.burst(gm.x, gm.y, '#7fe0ff', 18, 260, 4, 200);
          FX.pop(gm.x, gm.y - 30, `gem ${s.gemsGot}/3`, '#bff1ff', 26);
        }
      }
      for (const c of s.checks) {
        if (c.on) { c.rise = Math.min(1, c.rise + dt * 2.5); continue; }
        if (s.x + s.w / 2 > c.x) {
          c.on = true;
          s.respawn = { x: c.x - 13, y: c.base - s.h };
          SFX.good();
          FX.burst(c.x, c.base - 70, '#7fdc63', 14, 200, 4, 300);
          FX.pop(c.x, c.base - 100, 'checkpoint', '#d6ffb0', 22);
        }
      }
      // falling into a pit costs a heart
      if (s.y > LH + 40) {
        s.hearts -= 1;
        FX.shake(8, 0.25);
        SFX.bad();
        if (s.hearts <= 0) { s.lost = true; return s; }
        s.x = s.respawn.x;
        s.y = s.respawn.y;
        s.vx = 0;
        s.vy = 0;
        s.inv = 1.4;
      }
      if (s.hearts <= 0) { s.lost = true; return s; }
      if (s.x + s.w > s.goal.x && !s.won) {
        s.won = true;
        FX.burst(s.goal.x, s.goal.base - 150, '#ffd23f', 24, 300, 5, 300);
        if (s.gemsGot === 3) FX.pop(s.goal.x, s.goal.base - 200, 'all 3 gems!', '#bff1ff', 30);
      }
      const maxCam = Math.max(0, cfg.W * T - LW);
      const target = Math.max(0, Math.min(s.x - 330 + s.face * 70, maxCam));
      s.cam += (target - s.cam) * (1 - Math.exp(-dt * 5));
      FX.camX = s.cam;
      return s;
    },
    draw(ctx, s, cfg) {
      const th = RUN_THEMES[cfg.theme];
      runBackdrop(ctx, cfg.theme, s.cam, s.age);
      ctx.save();
      ctx.translate(-s.cam, 0);
      runTiles(ctx, s, cfg);
      // moving platforms
      for (const m of s.movers) {
        if (cfg.theme === 'night') {
          ctx.fillStyle = 'rgba(40,50,110,0.5)';
          roundPath(ctx, m.x, m.y + 8, m.w, 14, 7);
          ctx.fill();
          ctx.fillStyle = '#eef0ff';
          roundPath(ctx, m.x, m.y, m.w, 14, 7);
          ctx.fill();
          for (let k = 0; k < m.w / 26; k++) {
            ctx.beginPath();
            ctx.arc(m.x + 13 + k * 26, m.y + 2, 10, Math.PI, 0);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = '#5a5f6b';
          roundPath(ctx, m.x, m.y, m.w, 16, 5);
          ctx.fill();
          ctx.fillStyle = '#f2c14e';
          for (let k = 0; k < m.w; k += 24) {
            ctx.beginPath();
            ctx.moveTo(m.x + k + 4, m.y + 3); ctx.lineTo(m.x + k + 14, m.y + 3); ctx.lineTo(m.x + k + 8, m.y + 13); ctx.lineTo(m.x + k - 2, m.y + 13);
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(255,255,255,0.3)';
          ctx.fillRect(m.x + 3, m.y + 1, m.w - 6, 2);
        }
      }
      for (const c of s.crates) if (c.x + T > s.cam - 10 && c.x < s.cam + LW + 10) drawCrate(ctx, c, s.age);
      // springs
      for (const sp of s.springs) {
        const sq = sp.squash;
        const top = sp.y + sq * 8 - (sq > 0.5 ? 0 : Math.sin(sq * Math.PI * 2) * 4);
        ctx.strokeStyle = '#9aa0aa';
        ctx.lineWidth = 3;
        ctx.beginPath();
        const coils = 4;
        for (let k = 0; k <= coils * 2; k++) {
          const yy = top + 6 + ((sp.y + sp.h - top - 6) * k) / (coils * 2);
          ctx.lineTo(sp.x + (k % 2 ? 6 : sp.w - 6), yy);
        }
        ctx.stroke();
        ctx.fillStyle = '#e8463a';
        roundPath(ctx, sp.x, top, sp.w, 7, 3);
        ctx.fill();
        ctx.fillStyle = '#5a5f6b';
        ctx.fillRect(sp.x + 2, sp.y + sp.h - 4, sp.w - 4, 4);
      }
      // checkpoints
      for (const c of s.checks) {
        ctx.fillStyle = '#e6e9ee';
        ctx.fillRect(c.x - 2, c.base - 90, 4, 90);
        ctx.fillStyle = c.on ? '#7fdc63' : '#9aa0aa';
        const fy = c.base - 26 - c.rise * 58;
        ctx.beginPath();
        ctx.moveTo(c.x + 2, fy);
        ctx.lineTo(c.x + 30, fy + 9 + Math.sin(s.age * 6) * 2);
        ctx.lineTo(c.x + 2, fy + 18);
        ctx.fill();
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath();
        ctx.arc(c.x, c.base - 92, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      // goal: a tall pole with a big flag and a star on top
      const gx = s.goal.x;
      const gb = s.goal.base;
      ctx.fillStyle = '#6d6f76';
      roundPath(ctx, gx - 14, gb - 16, 32, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#eef1f5';
      ctx.fillRect(gx - 3, gb - 250, 7, 236);
      star(ctx, gx + 0.5, gb - 262, 15 + Math.sin(s.age * 4) * 1.5, '#ffd23f');
      ctx.fillStyle = '#e8463a';
      ctx.beginPath();
      ctx.moveTo(gx + 4, gb - 240);
      for (let k = 0; k <= 10; k++) ctx.lineTo(gx + 4 + k * 8, gb - 240 + Math.sin(s.age * 6 - k * 0.6) * 4 * (k / 10));
      for (let k = 10; k >= 0; k--) ctx.lineTo(gx + 4 + k * 8, gb - 184 - k * 2.4 + Math.sin(s.age * 6 - k * 0.6) * 4 * (k / 10));
      ctx.fill();
      star(ctx, gx + 40, gb - 212, 10, '#fff');
      // coins and gems
      for (const c of s.coins) {
        if (c.got || c.x < s.cam - 20 || c.x > s.cam + LW + 20) continue;
        const spin = Math.cos(s.age * 3.4 + c.x * 0.02);
        const w = 11 * Math.max(0.2, Math.abs(spin));
        const cg = ctx.createLinearGradient(c.x - w, c.y - 14, c.x + w, c.y + 14);
        cg.addColorStop(0, '#fff2a8');
        cg.addColorStop(0.5, '#f6c330');
        cg.addColorStop(1, '#c98b10');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, w, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#b07a0c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, w * 0.6, 9, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const gm of s.gems) {
        if (gm.got) continue;
        const by = gm.y + Math.sin(s.age * 2.5 + gm.x) * 5;
        const glow = ctx.createRadialGradient(gm.x, by, 2, gm.x, by, 40);
        glow.addColorStop(0, 'rgba(127,224,255,0.55)');
        glow.addColorStop(1, 'rgba(127,224,255,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(gm.x - 40, by - 40, 80, 80);
        gemShape(ctx, gm.x, by, 16, '#4fc3f7');
        gemShape(ctx, gm.x - 3, by - 2, 9, '#c8f3ff');
        if (Math.sin(s.age * 3 + gm.x) > 0.8) star(ctx, gm.x + 12, by - 12, 5, '#fff');
      }
      for (const e of s.enemies) if (e.x > s.cam - 60 && e.x < s.cam + LW + 60) drawEnemy(ctx, e, s.age, th);
      runHero(ctx, s);
      ctx.restore();
      // HUD
      ctx.fillStyle = 'rgba(8,8,12,0.5)';
      roundPath(ctx, 14, 14, 340, 40, 20);
      ctx.fill();
      for (let k = 0; k < 3; k++) heart(ctx, 38 + k * 30, 34, 10, k < s.hearts);
      ctx.fillStyle = '#f6c330';
      ctx.beginPath();
      ctx.ellipse(146, 34, 8, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `800 19px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(`× ${s.got}`, 160, 41);
      for (let k = 0; k < 3; k++) gemShape(ctx, 236 + k * 22, 34, 9, k < s.gemsGot ? '#4fc3f7' : 'rgba(255,255,255,0.2)');
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = `700 15px ${FONT}`;
      ctx.fillText(fmtTime(s.clock), 304, 40);
    },
  },
);

function hurtHero(s, fromX) {
  s.hearts -= 1;
  s.inv = 1.4;
  s.vy = -380;
  s.vx = (s.x + s.w / 2 < fromX ? -1 : 1) * 260;
  s.grounded = false;
  SFX.bad();
  FX.shake(8, 0.25);
  FX.flash('#ff4d4d', 0.16);
  FX.burst(s.x + s.w / 2, s.y + s.h / 2, '#ff8a8a', 10, 220, 3.5, 400);
}

const lapLevels = [
  { laps: 1, limit: 50 },
  { laps: 2, limit: 40 },
  { laps: 2, limit: 30 },
];

const oneLap = campaign(
  {
    id: 'lap',
    name: 'One Lap',
    line: 'Drift the oval. Come back to the line.',
    hint: 'Hold A or up to go. Left and right steer. Stay off the grass.',
    goals: ['One lap. The grass slows you down.', 'Two laps on a narrower track.', 'Two laps. Tight track — stay between the kerbs.'],
    swatch: '#e24b3a',
  },
  lapLevels,
  {
    boot(cfg) {
      return { pos: 0, travel: 0, lane: 0, speed: 0.4, laps: cfg.laps, limit: cfg.limit, clock: 0, lapShown: 1, steer: 0, won: false, lost: false };
    },
    tick(s, input, dt) {
      s.clock += dt;
      const turn = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      s.steer += (turn - s.steer) * Math.min(1, dt * 8);
      s.lane = Math.max(-68, Math.min(68, s.lane + turn * 110 * dt));
      const grass = Math.abs(s.lane) > s.limit;
      const gas = input.a || input.up;
      const target = grass ? 0.42 : (gas ? 1.85 : 0.95);
      s.speed += (target - s.speed) * Math.min(1, dt * 2.4);
      s.travel += s.speed * dt;
      s.pos = s.travel;
      const lap = Math.min(s.laps, Math.floor(s.travel / (Math.PI * 2)) + 1);
      if (lap > s.lapShown) {
        s.lapShown = lap;
        FX.pop(LW / 2, LH / 2 - 10, 'final lap', '#ffd23f', 34);
        SFX.good();
      }
      const ang = s.pos;
      const x = 480 + Math.cos(ang) * (330 + s.lane);
      const y = 286 + Math.sin(ang) * (176 + s.lane * 0.55);
      if (grass && Math.random() < dt * 30) FX.burst(x, y, 'rgba(120,90,50,0.8)', 2, 60, 3, 0);
      else if (gas && !grass && Math.random() < dt * 20) FX.burst(x, y, 'rgba(255,255,255,0.35)', 1, 30, 4, 0);
      if (s.travel >= Math.PI * 2 * s.laps) s.won = true;
      return s;
    },
    draw(ctx, s) {
      // mown grass in stripes
      ctx.fillStyle = '#2f7d3e';
      ctx.fillRect(0, 0, LW, LH);
      ctx.fillStyle = '#358a45';
      for (let i = -6; i < 20; i += 2) {
        ctx.beginPath();
        ctx.moveTo(i * 70, 0);
        ctx.lineTo(i * 70 + 70, 0);
        ctx.lineTo(i * 70 + 70 + 260, LH);
        ctx.lineTo(i * 70 + 260, LH);
        ctx.fill();
      }
      const cx = 480;
      const cy = 286;
      const rx = 330;
      const ry = 176;
      const half = s.limit + 14;
      // grandstand along the top
      ctx.fillStyle = '#2b2f38';
      roundPath(ctx, 250, 8, 460, 46, 8);
      ctx.fill();
      for (let i = 0; i < 52; i++) {
        ctx.fillStyle = ['#f2c14e', '#e2533f', '#7eb6ff', '#f4efe6', '#57c47a'][Math.floor(hash(i) * 5)];
        ctx.beginPath();
        ctx.arc(262 + (i % 26) * 17.4, 22 + Math.floor(i / 26) * 16 + Math.sin(s.clock * 6 + i) * 1.2, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      // trees in the infield and corners
      [[480, 286, 34], [410, 300, 22], [550, 270, 24], [70, 70, 30], [890, 470, 32], [60, 480, 26], [900, 80, 24]].forEach(([tx, ty, r]) => {
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.beginPath();
        ctx.ellipse(tx + 6, ty + 8, r, r * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1f6a33';
        ctx.beginPath();
        ctx.arc(tx, ty, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath();
        ctx.arc(tx - r * 0.3, ty - r * 0.3, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      });
      // run-off, kerbs, asphalt
      ctx.lineWidth = half * 2 + 30;
      ctx.strokeStyle = '#c7b38a';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = half * 2 + 12;
      ctx.strokeStyle = '#f4f1ea';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([18, 18]);
      ctx.strokeStyle = '#d8342b';
      ctx.stroke();
      ctx.setLineDash([]);
      const asphalt = ctx.createLinearGradient(0, 0, 0, LH);
      asphalt.addColorStop(0, '#4a4f58');
      asphalt.addColorStop(1, '#383c44');
      ctx.lineWidth = half * 2;
      ctx.strokeStyle = asphalt;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.setLineDash([16, 20]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // chequered start line
      const sq = 9;
      for (let r = 0; r < 2; r++) {
        for (let k = 0; k * sq < half * 2; k++) {
          ctx.fillStyle = (k + r) % 2 ? '#111' : '#fff';
          ctx.fillRect(cx + rx - half + k * sq, cy - sq + r * sq, sq, sq);
        }
      }
      // the car
      const ang = s.pos;
      const nx = Math.cos(ang);
      const ny = Math.sin(ang);
      const x = cx + nx * rx + nx * s.lane;
      const y = cy + ny * ry + ny * s.lane * 0.55;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(Math.cos(ang) * (ry / rx), -Math.sin(ang)) + s.steer * 0.22);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      roundPath(ctx, -19, -9, 42, 26, 8);
      ctx.fill();
      ctx.fillStyle = '#16171a';
      [[-12, -13], [-12, 8], [9, -13], [9, 8]].forEach(([wx, wy]) => { roundPath(ctx, wx, wy, 10, 5, 2); ctx.fill(); });
      const off = Math.abs(s.lane) > s.limit;
      ctx.fillStyle = off ? '#f2a03a' : '#e8392b';
      ctx.beginPath();
      ctx.moveTo(-18, -9);
      ctx.lineTo(10, -9);
      ctx.quadraticCurveTo(24, -6, 24, 0);
      ctx.quadraticCurveTo(24, 6, 10, 9);
      ctx.lineTo(-18, 9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f4f1ea';
      ctx.fillRect(-10, -2, 30, 4);
      ctx.fillStyle = '#1b1b1f';
      roundPath(ctx, -22, -11, 6, 22, 2);
      ctx.fill();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.arc(-2, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      const lap = Math.min(s.laps, Math.floor(s.travel / (Math.PI * 2)) + 1);
      label(ctx, `lap ${lap} / ${s.laps}`, 28, 42, 'left', '#e8392b');
      label(ctx, fmtTime(s.clock) + '.' + Math.floor((s.clock % 1) * 10), 28, 86);
      if (Math.abs(s.lane) > s.limit) label(ctx, 'off track', LW / 2, LH - 30, 'center', '#f2a03a');
    },
  },
);

const doorLevels = [
  {
    key: [760, 150],
    door: { x: 800, y: 240, w: 72, h: 120 },
    guards: [{ x: 460, y: 300, min: 300, max: 640, speed: 75, dir: 1 }],
  },
  {
    key: [170, 130],
    door: { x: 800, y: 340, w: 72, h: 110 },
    guards: [
      { x: 360, y: 180, min: 200, max: 700, speed: 100, dir: 1 },
      { x: 620, y: 360, min: 240, max: 740, speed: 120, dir: -1 },
    ],
  },
  {
    key: [470, 120],
    door: { x: 820, y: 190, w: 68, h: 108 },
    guards: [
      { x: 240, y: 200, min: 150, max: 520, speed: 130, dir: 1 },
      { x: 680, y: 250, min: 420, max: 780, speed: 145, dir: -1 },
      { x: 400, y: 400, min: 180, max: 760, speed: 150, dir: 1 },
    ],
  },
];

const oneDoor = campaign(
  {
    id: 'door',
    name: 'One Door',
    line: 'A key, a swing, a door.',
    hint: 'Arrows walk (or drag). A swings to stun a guard. Take the key to the door.',
    goals: ['Take the key past one guard to the door.', 'Two guards. Swing to stun them.', 'Three guards, faster. Stun and slip by.'],
    swatch: '#d7a441',
  },
  doorLevels,
  {
    boot(cfg) {
      return {
        x: 130, y: 400, w: 30, h: 42, face: 1, moving: false,
        key: false, swing: 0, age: 0,
        kx: cfg.key[0], ky: cfg.key[1],
        door: cfg.door,
        guards: cfg.guards.map((g) => ({ ...g, w: 34, h: 46, stun: 0 })),
        won: false, lost: false,
      };
    },
    tick(s, input, dt) {
      s.age += dt;
      const sp = 220;
      const x0 = s.x;
      const y0 = s.y;
      s.x += ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * sp * dt;
      s.y += ((input.down ? 1 : 0) - (input.up ? 1 : 0)) * sp * dt;
      if (input.pointer) {
        s.x += Math.max(-1, Math.min(1, (input.px - s.x) / 70)) * sp * dt;
        s.y += Math.max(-1, Math.min(1, (input.py - s.y) / 70)) * sp * dt;
      }
      if (Math.abs(s.x - x0) > 0.01) s.face = s.x > x0 ? 1 : -1;
      s.moving = Math.hypot(s.x - x0, s.y - y0) > 0.01;
      s.x = Math.max(78, Math.min(870, s.x));
      s.y = Math.max(90, Math.min(450, s.y));
      if (input.justA) {
        s.swing = 0.18;
        blip(320, 0.05, 'sawtooth');
      }
      if (s.swing > 0) s.swing -= dt;
      for (const g of s.guards) {
        if (g.stun > 0) g.stun -= dt;
        else {
          g.x += g.dir * g.speed * dt;
          if (g.x < g.min || g.x > g.max) g.dir *= -1;
        }
        const near = Math.hypot(s.x - g.x, s.y - g.y) < 50;
        if (s.swing > 0 && near && g.stun <= 0) {
          g.stun = 1.25;
          blip(180, 0.08, 'square');
          FX.burst(g.x + 17, g.y + 10, '#fff4c2', 10, 220, 3.5, 300);
          FX.shake(5, 0.15);
          FX.freeze(0.05);
        } else if (g.stun <= 0 && near) {
          FX.shake(7, 0.2);
          blip(140, 0.1, 'square', 0.03, 0.7);
          const ang = Math.atan2(s.y - g.y, s.x - g.x);
          s.x += Math.cos(ang) * 56;
          s.y += Math.sin(ang) * 40;
          s.x = Math.max(78, Math.min(870, s.x));
          s.y = Math.max(90, Math.min(450, s.y));
        }
      }
      if (!s.key && Math.hypot(s.x + 14 - s.kx, s.y + 16 - s.ky) < 34) {
        s.key = true;
        SFX.coin();
        FX.burst(s.kx, s.ky, '#ffd75a', 14, 230, 4, 300);
        FX.pop(s.kx, s.ky - 26, 'key!', '#ffe27a', 26);
      }
      const d = s.door;
      if (s.key && s.x + s.w > d.x && s.x < d.x + d.w && s.y + s.h > d.y && s.y < d.y + d.h) {
        s.won = true;
        blip(560, 0.12);
      }
      return s;
    },
    draw(ctx, s) {
      ctx.fillStyle = '#120d0a';
      ctx.fillRect(0, 0, LW, LH);
      // back wall, in bricks
      ctx.fillStyle = '#3b2e25';
      ctx.fillRect(48, 20, 864, 70);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      for (let row = 0; row < 3; row++) {
        for (let x = 48 + (row % 2) * 24; x < 912; x += 48) ctx.strokeRect(x, 20 + row * 23, 48, 23);
      }
      // floor: worn stone flags, each a slightly different shade
      ctx.save();
      roundPath(ctx, 48, 86, 864, 408, 16);
      ctx.clip();
      for (let y = 86; y < 494; y += 46) {
        for (let x = 48; x < 912; x += 46) {
          const v = hash(x * 0.13 + y * 0.71);
          ctx.fillStyle = `rgb(${Math.round(70 + v * 18)},${Math.round(60 + v * 14)},${Math.round(50 + v * 12)})`;
          roundPath(ctx, x + 2, y + 2, 42, 42, 5);
          ctx.fill();
          if (v > 0.8) {
            ctx.strokeStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.moveTo(x + 10, y + 12);
            ctx.lineTo(x + 22, y + 24);
            ctx.lineTo(x + 30, y + 22);
            ctx.stroke();
          }
        }
      }
      // shade under the back wall
      const wallShade = ctx.createLinearGradient(0, 86, 0, 140);
      wallShade.addColorStop(0, 'rgba(0,0,0,0.5)');
      wallShade.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wallShade;
      ctx.fillRect(48, 86, 864, 60);
      ctx.restore();
      // torches and their light
      [[150, 50], [480, 50]].forEach(([tx, ty], i) => {
        const flick = 0.8 + Math.sin(s.age * 13 + i * 2) * 0.1 + Math.sin(s.age * 31 + i) * 0.06;
        const glow = ctx.createRadialGradient(tx, ty + 40, 6, tx, ty + 40, 230);
        glow.addColorStop(0, `rgba(255,170,70,${0.32 * flick})`);
        glow.addColorStop(1, 'rgba(255,170,70,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(tx - 240, ty - 40, 480, 400);
        ctx.fillStyle = '#5a3f28';
        ctx.fillRect(tx - 4, ty, 8, 26);
        ctx.fillStyle = '#ffb347';
        ctx.beginPath();
        ctx.ellipse(tx, ty - 6, 7 * flick, 13 * flick, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff2c4';
        ctx.beginPath();
        ctx.ellipse(tx, ty - 3, 3, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      });
      // the door: stone arch, planks, iron bands
      const d = s.door;
      ctx.fillStyle = '#5c544c';
      roundPath(ctx, d.x - 12, d.y - 30, d.w + 24, d.h + 34, 30);
      ctx.fill();
      ctx.fillStyle = s.key ? '#a8723c' : '#6a4526';
      roundPath(ctx, d.x, d.y - 16, d.w, d.h + 16, 26);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 2;
      for (let k = 1; k < 4; k++) {
        ctx.beginPath();
        ctx.moveTo(d.x + (d.w * k) / 4, d.y - 10);
        ctx.lineTo(d.x + (d.w * k) / 4, d.y + d.h);
        ctx.stroke();
      }
      ctx.fillStyle = '#2b2622';
      ctx.fillRect(d.x, d.y + 14, d.w, 6);
      ctx.fillRect(d.x, d.y + d.h - 26, d.w, 6);
      ctx.fillStyle = '#e7c56a';
      ctx.beginPath();
      ctx.arc(d.x + d.w - 16, d.y + d.h * 0.5, 5, 0, Math.PI * 2);
      ctx.fill();
      if (s.key) {
        const g = ctx.createRadialGradient(d.x + d.w / 2, d.y + d.h / 2, 10, d.x + d.w / 2, d.y + d.h / 2, 110);
        g.addColorStop(0, `rgba(255,214,110,${0.35 + Math.sin(s.age * 5) * 0.1})`);
        g.addColorStop(1, 'rgba(255,214,110,0)');
        ctx.fillStyle = g;
        ctx.fillRect(d.x - 110, d.y - 90, d.w + 220, d.h + 200);
      }
      // the key
      if (!s.key) {
        const ky = s.ky + Math.sin(s.age * 3) * 5;
        const g = ctx.createRadialGradient(s.kx, ky, 2, s.kx, ky, 46);
        g.addColorStop(0, 'rgba(255,220,120,0.55)');
        g.addColorStop(1, 'rgba(255,220,120,0)');
        ctx.fillStyle = g;
        ctx.fillRect(s.kx - 50, ky - 50, 100, 100);
        ctx.save();
        ctx.translate(s.kx, ky);
        ctx.rotate(Math.sin(s.age * 2) * 0.2);
        ctx.strokeStyle = '#f6c330';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(-6, 0, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#f6c330';
        ctx.fillRect(2, -2.5, 22, 5);
        ctx.fillRect(16, 2, 4, 8);
        ctx.fillRect(22, 2, 3, 6);
        ctx.restore();
        if (Math.sin(s.age * 4) > 0.9) star(ctx, s.kx + 14, ky - 14, 5, '#fff');
      }
      // guards: helmet and spear; stunned ones see stars
      for (const g of s.guards) {
        const stunned = g.stun > 0;
        actor(ctx, g.x, g.y, g.w, g.h, stunned ? '#7f8796' : '#45568a', s.age * 6, true, g.dir);
        ctx.fillStyle = stunned ? '#9aa3b2' : '#b8bec8';
        ctx.beginPath();
        ctx.arc(g.x + g.w / 2, g.y + 7, 11.5, Math.PI, 0);
        ctx.fill();
        ctx.fillRect(g.x + g.w / 2 - 13, g.y + 6, 26, 3);
        if (!stunned) {
          ctx.strokeStyle = '#6b4a2e';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(g.x + g.w / 2 + g.dir * 14, g.y + 44);
          ctx.lineTo(g.x + g.w / 2 + g.dir * 14, g.y - 10);
          ctx.stroke();
          ctx.fillStyle = '#c9ced6';
          ctx.beginPath();
          ctx.moveTo(g.x + g.w / 2 + g.dir * 14, g.y - 20);
          ctx.lineTo(g.x + g.w / 2 + g.dir * 14 - 4, g.y - 8);
          ctx.lineTo(g.x + g.w / 2 + g.dir * 14 + 4, g.y - 8);
          ctx.fill();
        } else {
          for (let k = 0; k < 3; k++) {
            const a = s.age * 5 + (k * Math.PI * 2) / 3;
            star(ctx, g.x + g.w / 2 + Math.cos(a) * 16, g.y - 8 + Math.sin(a) * 5, 4.5, '#ffe27a');
          }
        }
      }
      // the swing
      if (s.swing > 0) {
        const k = s.swing / 0.18;
        ctx.save();
        ctx.translate(s.x + 15, s.y + 22);
        ctx.scale(s.face, 1);
        ctx.globalAlpha = k;
        ctx.strokeStyle = '#fff4d6';
        ctx.lineWidth = 7 * k + 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, 50, -1.1 + (1 - k) * 0.6, 1.0);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.restore();
      }
      actor(ctx, s.x, s.y, s.w, s.h, '#e0a04a', s.moving ? s.age * 10 : 0, true, s.face);
      if (s.key) {
        ctx.fillStyle = '#f6c330';
        ctx.beginPath();
        ctx.arc(s.x + s.w / 2, s.y - 14 + Math.sin(s.age * 6) * 2, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      vignette(ctx, 0.55);
      label(ctx, s.key ? 'to the door' : 'find the key', 72, 128, 'left', s.key ? '#7fdc63' : '#f6c330');
    },
  },
);

const noteLevels = [
  { song: [0, 2, 1] },
  { song: [0, 1, 2, 1] },
  { song: [1, 0, 2, 1, 2] },
];
const TONES = [392, 494, 587];
const STONES = [250, 480, 710];

const threeNotes = campaign(
  {
    id: 'notes',
    name: 'Three Notes',
    line: 'Hear the phrase. Play it back.',
    hint: 'Left, A, and right are the three tones. Or tap a stone.',
    goals: ['Listen to three notes, then play them back.', 'Four notes this time.', 'Five notes. Take your time.'],
    swatch: '#f2c14e',
  },
  noteLevels,
  {
    boot() {
      return { phase: 'show', t: -0.4, heard: [], flash: -1, miss: false, ring: [0, 0, 0], age: 0, won: false, lost: false };
    },
    tick(s, input, dt, cfg) {
      const song = cfg.song;
      s.age += dt;
      for (let i = 0; i < 3; i++) s.ring[i] = Math.max(0, s.ring[i] - dt * 1.8);
      if (s.phase === 'show') {
        s.t += dt;
        const stepT = 0.48;
        const idx = Math.floor(s.t / stepT);
        const prev = s.flash;
        s.flash = idx < song.length && (s.t % stepT) < 0.32 ? song[idx] : -1;
        if (s.flash !== prev && s.flash >= 0) { blip(TONES[s.flash], 0.22, 'sine', 0.07); s.ring[s.flash] = 1; }
        if (s.t > song.length * stepT + 0.28) {
          s.phase = 'play';
          s.heard = [];
          s.flash = -1;
          s.miss = false;
        }
        return s;
      }
      let note = -1;
      if (input.justPointer) {
        for (let i = 0; i < 3; i++) {
          if (Math.hypot(input.px - STONES[i], input.py - 310) < 64) note = i;
        }
      }
      if (input.justLeft) note = 0;
      if (input.justA) note = 1;
      if (input.justRight) note = 2;
      if (note < 0) return s;
      blip(TONES[note], 0.22, 'sine', 0.07);
      s.flash = note;
      s.ring[note] = 1;
      s.heard.push(note);
      const i = s.heard.length - 1;
      if (s.heard[i] !== song[i]) {
        s.miss = true;
        s.phase = 'show';
        s.t = -0.5;
        s.heard = [];
        blip(160, 0.1, 'sawtooth');
        FX.shake(7, 0.25);
        return s;
      }
      FX.burst(STONES[note], 310, ['#f2c14e', '#3ec6b6', '#e36a8c'][note], 8, 200, 3.5, 0);
      if (s.heard.length === song.length) s.won = true;
      return s;
    },
    draw(ctx, s, cfg) {
      sky(ctx, '#120c1e', '#2c1838');
      for (let i = 0; i < 40; i++) {
        ctx.globalAlpha = 0.25 + 0.25 * Math.sin(s.age * 1.5 + i);
        ctx.fillStyle = '#fff';
        ctx.fillRect(hash(i) * LW, hash(i + 40) * 230, 2, 2);
      }
      ctx.globalAlpha = 1;
      const song = cfg.song;
      const colors = ['#f2c14e', '#3ec6b6', '#e36a8c'];
      // the phrase on a staff: one note head per step, higher tone sits higher
      const staffX = LW / 2 - 230;
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.5;
      for (let l = 0; l < 5; l++) {
        ctx.beginPath();
        ctx.moveTo(staffX, 120 + l * 14);
        ctx.lineTo(staffX + 460, 120 + l * 14);
        ctx.stroke();
      }
      const stepW = 460 / (song.length + 1);
      const showing = s.phase === 'show' ? Math.floor(s.t / 0.48) : -1;
      song.forEach((n, i) => {
        const played = s.phase === 'play' && i < s.heard.length;
        const lit = played || (s.phase === 'show' && i <= showing && s.t >= 0);
        const nx = staffX + stepW * (i + 1);
        const ny = 162 - n * 21;
        ctx.fillStyle = lit ? colors[n] : 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.ellipse(nx, ny, 10, 7.5, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(nx + 9, ny);
        ctx.lineTo(nx + 9, ny - 34);
        ctx.stroke();
      });
      // three stones on pedestals, glowing and ringing when they sound
      STONES.forEach((x, i) => {
        const lit = s.flash === i;
        const r = s.ring[i];
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(x, 392, 70, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        if (r > 0) {
          ctx.strokeStyle = colors[i];
          ctx.globalAlpha = r;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, 310, 56 + (1 - r) * 60, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const glow = ctx.createRadialGradient(x, 310, 10, x, 310, 120);
        glow.addColorStop(0, lit ? colors[i] + 'aa' : colors[i] + '22');
        glow.addColorStop(1, colors[i] + '00');
        ctx.fillStyle = glow;
        ctx.fillRect(x - 120, 190, 240, 240);
        const body = ctx.createRadialGradient(x - 16, 290, 6, x, 310, 58);
        body.addColorStop(0, lit ? '#ffffff' : colors[i] + '66');
        body.addColorStop(0.4, lit ? colors[i] : colors[i] + '33');
        body.addColorStop(1, lit ? colors[i] : 'rgba(30,20,40,0.9)');
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.arc(x, 310, 54, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = colors[i];
        ctx.stroke();
        ctx.fillStyle = lit ? '#1a1208' : colors[i];
        ctx.font = `800 28px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(['←', 'A', '→'][i], x, 320);
      });
      const text = s.miss && s.phase === 'show' ? 'not quite — listen again' : s.phase === 'show' ? 'listen…' : `your turn  ${s.heard.length} / ${song.length}`;
      label(ctx, text, LW / 2, 470, 'center', s.phase === 'show' ? '#7eb6ff' : '#7fdc63');
    },
  },
);

const grassLevels = [
  { need: 1, flee: 2.8 },
  { need: 2, flee: 2.05 },
  { need: 3, flee: 1.55 },
];

const tallGrass = campaign(
  {
    id: 'grass',
    name: 'Tall Grass',
    line: 'Something is moving. Get close, then catch it.',
    hint: 'Walk to the rustling grass. A catches.',
    goals: ['Find the rustle and catch the critter once.', 'Twice — it hides faster now.', 'Three times. Be quick.'],
    swatch: '#3d8f4a',
  },
  grassLevels,
  {
    boot(cfg) {
      const tufts = [];
      for (let i = 0; i < 18; i++) {
        tufts.push({
          x: 90 + (i % 6) * 145 + ((i * 17) % 26),
          y: 140 + Math.floor(i / 6) * 120 + ((i * 13) % 22),
        });
      }
      return {
        x: 480, y: 300, face: 1, moving: false, tufts, hide: 4, show: false, flee: 0,
        got: 0, need: cfg.need, fleeMax: cfg.flee, age: 0, won: false, lost: false,
      };
    },
    tick(s, input, dt) {
      s.age += dt;
      const sp = 220;
      let mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      let my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      if (input.pointer) {
        mx += Math.max(-1, Math.min(1, (input.px - s.x) / 80));
        my += Math.max(-1, Math.min(1, (input.py - s.y) / 80));
      }
      if (Math.abs(mx) > 0.05) s.face = mx > 0 ? 1 : -1;
      s.moving = Math.abs(mx) + Math.abs(my) > 0.05;
      s.x = Math.max(40, Math.min(LW - 40, s.x + mx * sp * dt));
      s.y = Math.max(80, Math.min(LH - 36, s.y + my * sp * dt));
      const spot = s.tufts[s.hide];
      const d = Math.hypot(s.x - spot.x, s.y - spot.y);
      if (d < 86 && !s.show) { s.show = true; FX.pop(spot.x, spot.y - 50, '!', '#ffe27a', 34); blip(880, 0.06, 'sine', 0.04); }
      if (!s.show && Math.random() < dt * 6) FX.burst(spot.x, spot.y, 'rgba(170,230,120,0.9)', 1, 70, 3, 120);
      if (s.show) {
        s.flee += dt;
        if ((input.justA || input.justPointer) && d < 72) {
          s.got += 1;
          SFX.good();
          FX.burst(spot.x, spot.y - 6, '#9be8c2', 16, 240, 4, 300);
          FX.pop(spot.x, spot.y - 46, 'caught!', '#d6ffb0', 26);
          if (s.got >= s.need) s.won = true;
          else {
            s.show = false;
            s.flee = 0;
            s.hide = (s.hide + 5) % s.tufts.length;
          }
        } else if (s.flee > s.fleeMax) {
          FX.burst(spot.x, spot.y, 'rgba(170,230,120,0.9)', 8, 160, 3, 200);
          blip(300, 0.1, 'triangle', 0.03, 0.6);
          s.show = false;
          s.flee = 0;
          s.hide = (s.hide + 5) % s.tufts.length;
        }
      }
      return s;
    },
    draw(ctx, s) {
      sky(ctx, '#173a1c', '#2b6a33');
      // a carpet of fine blades, then the tufts that can hide something
      for (let i = 0; i < 260; i++) {
        const bx = hash(i) * LW;
        const by = 90 + hash(i + 300) * 440;
        const sway = Math.sin(s.age * 2 + bx * 0.02) * 3;
        ctx.strokeStyle = i % 3 ? 'rgba(90,170,80,0.55)' : 'rgba(140,210,110,0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + sway, by - 8, bx + sway * 1.6, by - 14);
        ctx.stroke();
      }
      const spot = s.tufts[s.hide];
      for (const t of s.tufts) {
        const loud = t === spot && !s.show;
        const shake = loud ? Math.sin(s.age * 38) * 5 : 0;
        const wind = Math.sin(s.age * 2.2 + t.x * 0.05) * 3;
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.beginPath();
        ctx.ellipse(t.x + 2, t.y + 22, 26, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let b = 0; b < 9; b++) {
          const ox = (b - 4) * 5;
          const hgt = 30 + hash(t.x + b) * 18;
          ctx.strokeStyle = b % 2 ? '#5fbf56' : '#8be06f';
          if (loud) ctx.strokeStyle = b % 2 ? '#a6ef86' : '#d6ffb0';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(t.x + ox, t.y + 22);
          ctx.quadraticCurveTo(t.x + ox * 1.3 + wind + shake, t.y + 22 - hgt * 0.6, t.x + ox * 1.8 + wind * 1.5 + shake * 1.4, t.y + 22 - hgt);
          ctx.stroke();
        }
      }
      if (s.show) {
        const k = Math.min(1, s.flee / 0.2);
        const by = spot.y - 4 - k * 14 + Math.sin(s.age * 9) * 2;
        // how long until it hides again
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(spot.x, by, 32, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - s.flee / s.fleeMax));
        ctx.stroke();
        ctx.fillStyle = '#86d9b3';
        ctx.beginPath();
        ctx.ellipse(spot.x, by, 18, 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(spot.x - 11, by - 18, 5, 11, -0.4, 0, Math.PI * 2);
        ctx.ellipse(spot.x + 11, by - 18, 5, 11, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f7a8b8';
        ctx.beginPath();
        ctx.ellipse(spot.x - 11, by - 17, 2, 6, -0.4, 0, Math.PI * 2);
        ctx.ellipse(spot.x + 11, by - 17, 2, 6, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#16302a';
        ctx.beginPath();
        ctx.arc(spot.x - 6, by - 2, 3, 0, Math.PI * 2);
        ctx.arc(spot.x + 6, by - 2, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(spot.x - 5, by - 3, 1, 0, Math.PI * 2);
        ctx.arc(spot.x + 7, by - 3, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(240,120,130,0.5)';
        ctx.beginPath();
        ctx.arc(spot.x - 11, by + 5, 3, 0, Math.PI * 2);
        ctx.arc(spot.x + 11, by + 5, 3, 0, Math.PI * 2);
        ctx.fill();
        // grass in front of it
        for (let b = 0; b < 7; b++) {
          const ox = (b - 3) * 6;
          ctx.strokeStyle = b % 2 ? '#5fbf56' : '#8be06f';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(spot.x + ox, spot.y + 22);
          ctx.lineTo(spot.x + ox * 1.5, spot.y + 2 - hash(b) * 8);
          ctx.stroke();
        }
      }
      actor(ctx, s.x - 14, s.y - 40, 28, 44, '#e7c46a', s.moving ? s.age * 10 : 0, true, s.face);
      vignette(ctx, 0.5);
      label(ctx, `${s.show ? 'catch it!' : 'listen for the rustle'}   ${s.got} / ${s.need}`, 28, 42, 'left', s.show ? '#ffe27a' : '#8be06f');
    },
  },
);

const inkLevels = [
  { goal: 0.55, time: 12, blocks: [] },
  { goal: 0.68, time: 11, blocks: [[3, 2], [4, 2], [12, 6], [12, 7], [7, 4], [8, 4]] },
  { goal: 0.78, time: 13, blocks: [[2, 1], [3, 1], [4, 1], [8, 3], [8, 4], [8, 5], [13, 2], [13, 3], [5, 7], [6, 7], [10, 6]] },
];

const inkFloor = campaign(
  {
    id: 'ink',
    name: 'Ink Floor',
    line: 'Cover the floor before the time goes.',
    hint: 'Drag, or hold a direction. Paint the open tiles.',
    goals: ['Paint more than half the floor in 12 seconds.', 'Two thirds, around the pillars.', 'Most of the floor. Plan a route.'],
    swatch: '#e23b8f',
  },
  inkLevels,
  {
    boot(cfg) {
      const cols = 16;
      const rows = 9;
      const block = new Uint8Array(cols * rows);
      cfg.blocks.forEach(([x, y]) => { block[y * cols + x] = 1; });
      const open = cols * rows - cfg.blocks.length;
      return {
        paint: new Uint8Array(cols * rows), block, cols, rows,
        x: 8, y: 4.5, time: cfg.time, max: cfg.time, n: 0, age: 0, painted: new Float32Array(cols * rows),
        goal: Math.ceil(open * cfg.goal), won: false, lost: false,
      };
    },
    tick(s, input, dt) {
      s.time -= dt;
      s.age += dt;
      const sp = 7.4;
      s.x += ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * sp * dt;
      s.y += ((input.down ? 1 : 0) - (input.up ? 1 : 0)) * sp * dt;
      if (input.pointer) {
        s.x = (input.px / LW) * s.cols;
        s.y = (input.py / LH) * s.rows;
      }
      s.x = Math.max(0, Math.min(s.cols - 0.01, s.x));
      s.y = Math.max(0, Math.min(s.rows - 0.01, s.y));
      const ix = Math.floor(s.x);
      const iy = Math.floor(s.y);
      const k = iy * s.cols + ix;
      if (!s.block[k] && !s.paint[k]) {
        s.paint[k] = 1;
        s.painted[k] = s.age;
        s.n += 1;
        const cw = LW / s.cols;
        const ch = LH / s.rows;
        FX.burst((ix + 0.5) * cw, (iy + 0.5) * ch, '#ff5aa8', 4, 140, 3.5, 0);
        if (s.n % 4 === 0) blip(500 + Math.min(1, s.n / s.goal) * 600, 0.04, 'sine', 0.025);
      }
      if (s.n >= s.goal) s.won = true;
      else if (s.time <= 0) s.lost = true;
      return s;
    },
    draw(ctx, s) {
      ctx.fillStyle = '#100d16';
      ctx.fillRect(0, 0, LW, LH);
      const cw = LW / s.cols;
      const ch = LH / s.rows;
      for (let y = 0; y < s.rows; y++) {
        for (let x = 0; x < s.cols; x++) {
          const k = y * s.cols + x;
          const px = x * cw;
          const py = y * ch;
          if (s.block[k]) {
            // raised pillar
            ctx.fillStyle = 'rgba(0,0,0,0.5)';
            roundPath(ctx, px + 6, py + 10, cw - 8, ch - 8, 9);
            ctx.fill();
            ctx.fillStyle = '#3b3846';
            roundPath(ctx, px + 3, py + 3, cw - 6, ch - 10, 9);
            ctx.fill();
            ctx.fillStyle = '#4c4858';
            roundPath(ctx, px + 3, py + 3, cw - 6, 10, 6);
            ctx.fill();
          } else if (s.paint[k]) {
            // a splat: it swells in, then settles, with a couple of droplets
            const age = s.age - s.painted[k];
            const pop = Math.min(1, age / 0.14);
            const grow = 0.6 + 0.4 * pop + Math.sin(pop * Math.PI) * 0.12;
            const cx = px + cw / 2;
            const cy = py + ch / 2;
            ctx.fillStyle = '#e23b8f';
            ctx.beginPath();
            for (let a = 0; a < 12; a++) {
              const ang = (a / 12) * Math.PI * 2;
              const rr = (cw * 0.5 + hash(k * 13 + a) * 8) * grow;
              const xx = cx + Math.cos(ang) * Math.min(rr, cw * 0.62);
              const yy = cy + Math.sin(ang) * Math.min(rr, ch * 0.62);
              if (a === 0) ctx.moveTo(xx, yy);
              else ctx.lineTo(xx, yy);
            }
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#ff6fb3';
            ctx.beginPath();
            ctx.ellipse(cx - 6, cy - 7, cw * 0.18 * grow, ch * 0.12 * grow, -0.5, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = (x + y) % 2 ? '#221b2e' : '#251e33';
            roundPath(ctx, px + 4, py + 4, cw - 8, ch - 8, 8);
            ctx.fill();
          }
        }
      }
      // the roller
      const bx = (s.x + 0.5) * cw;
      const by = (s.y + 0.5) * ch;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(bx + 3, by + 18, 26, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d8d3cb';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(bx + 22, by);
      ctx.lineTo(bx + 30, by - 18);
      ctx.lineTo(bx + 38, by - 34);
      ctx.stroke();
      ctx.fillStyle = '#f6f1e7';
      roundPath(ctx, bx - 24, by - 9, 48, 20, 9);
      ctx.fill();
      ctx.fillStyle = '#e23b8f';
      roundPath(ctx, bx - 24, by + 3, 48, 8, 4);
      ctx.fill();
      // progress toward the goal, and the clock
      const pct = Math.min(1, s.n / s.goal);
      ctx.fillStyle = 'rgba(8,8,12,0.6)';
      roundPath(ctx, 18, 14, 280, 34, 17);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      roundPath(ctx, 32, 26, 190, 10, 5);
      ctx.fill();
      ctx.fillStyle = pct >= 1 ? '#7fdc63' : '#ff5aa8';
      roundPath(ctx, 32, 26, Math.max(10, 190 * pct), 10, 5);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `700 17px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(`${Math.round(pct * 100)}%`, 234, 37);
      const low = s.time < 3;
      label(ctx, `${Math.max(0, s.time).toFixed(1)}s`, LW - 120, 42, 'right', low && Math.sin(s.age * 18) > 0 ? '#ff4d4d' : '#f2c14e');
    },
  },
);

const ringLevels = [
  { xs: [-0.4, 0.32, 0.05, -0.28, 0.42, -0.12, 0.22, -0.36], speed: 1.4, need: 6, drift: 0 },
  { xs: [-0.5, 0.4, -0.15, 0.32, -0.42, 0.1, 0.48, -0.2, 0.28, -0.38], speed: 1.7, need: 8, drift: 0 },
  { xs: [-0.42, 0.36, -0.2, 0.28, -0.48, 0.16, 0.4, -0.1, 0.22, -0.34, 0.46, -0.18], speed: 1.85, need: 9, drift: 0.16 },
];

const theRings = campaign(
  {
    id: 'rings',
    name: 'The Rings',
    line: 'Thread the rings. Most of them is enough.',
    hint: 'Steer with left and right, or drag across the glass.',
    goals: ['Fly through at least 6 of the 8 rings.', '8 of 10, a little faster.', '9 of 12. These ones drift.'],
    swatch: '#7eb6ff',
  },
  ringLevels,
  {
    boot(cfg) {
      const rings = cfg.xs.map((x, i) => ({ z: 6.5 + i * 1.4, base: x, hit: 0 }));
      return { x: 0, steer: 0, rings, hits: 0, passed: 0, need: cfg.need, speed: cfg.speed, drift: cfg.drift, won: false, lost: false, age: 0 };
    },
    tick(s, input, dt) {
      s.age += dt;
      const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const before = s.x;
      s.x += steer * 1.45 * dt;
      if (input.pointer) s.x += (((input.px / LW) * 2 - 1) - s.x) * Math.min(1, dt * 8);
      s.steer += ((s.x - before) / Math.max(dt, 1e-3) / 1.45 - s.steer) * Math.min(1, dt * 10);
      s.x = Math.max(-1, Math.min(1, s.x));
      for (const ring of s.rings) {
        ring.z -= dt * s.speed;
        ring.x = ring.base + Math.sin(ring.z * 1.7 + s.age) * s.drift;
        if (ring.hit === 0 && ring.z < 0.8) {
          ring.hit = Math.abs(ring.x - s.x) < 0.32 ? 1 : -1;
          s.passed += 1;
          const sx = LW / 2 + (ring.x - s.x * 0.2) * 350 * 1.1;
          if (ring.hit === 1) {
            s.hits += 1;
            SFX.good();
            FX.burst(sx, LH * 0.46, '#ffd23f', 14, 260, 4, 0);
          } else {
            blip(200, 0.1, 'triangle', 0.03, 0.7);
            FX.shake(4, 0.15);
          }
        }
      }
      if (s.passed >= s.rings.length) {
        s.won = s.hits >= s.need;
        s.lost = !s.won;
      }
      return s;
    },
    draw(ctx, s) {
      sky(ctx, '#050a18', '#18294a');
      const neb = ctx.createRadialGradient(300, 160, 10, 300, 160, 340);
      neb.addColorStop(0, 'rgba(120,80,200,0.28)');
      neb.addColorStop(1, 'rgba(120,80,200,0)');
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, LW, LH);
      const neb2 = ctx.createRadialGradient(760, 300, 10, 760, 300, 300);
      neb2.addColorStop(0, 'rgba(60,160,220,0.2)');
      neb2.addColorStop(1, 'rgba(60,160,220,0)');
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, LW, LH);
      // stars streaming past from the centre
      const vx = LW / 2 - s.x * 40;
      const vy = LH * 0.46;
      for (let i = 0; i < 90; i++) {
        const a = hash(i) * Math.PI * 2;
        const z = ((hash(i + 90) - s.age * s.speed * 0.18) % 1 + 1) % 1;
        const d = 30 / Math.max(0.04, z);
        if (d > 700) continue;
        const x1 = vx + Math.cos(a) * d;
        const y1 = vy + Math.sin(a) * d * 0.62;
        const d2 = d * 0.86;
        ctx.strokeStyle = `rgba(220,235,255,${Math.min(0.85, (1 - z) * 0.9)})`;
        ctx.lineWidth = Math.max(1, (1 - z) * 2.4);
        ctx.beginPath();
        ctx.moveTo(vx + Math.cos(a) * d2, vy + Math.sin(a) * d2 * 0.62);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      const ordered = [...s.rings].sort((a, b) => b.z - a.z);
      for (const ring of ordered) {
        if (ring.z < 0.28) continue;
        const sc = 280 / Math.max(0.35, ring.z);
        const sx = LW / 2 + (ring.x - s.x * 0.2) * sc * 1.1;
        const sy = LH * 0.46 + sc * 0.02;
        const fade = Math.min(1, (9 - ring.z) / 3) * Math.min(1, (ring.z - 0.28) / 0.4);
        const col = ring.hit === 1 ? '255,210,63' : ring.hit === -1 ? '230,90,90' : '150,205,255';
        ctx.globalAlpha = Math.max(0, fade);
        ctx.strokeStyle = `rgba(${col},0.25)`;
        ctx.lineWidth = Math.max(8, sc * 0.16);
        ctx.beginPath();
        ctx.ellipse(sx, sy, sc * 0.46, sc * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgb(${col})`;
        ctx.lineWidth = Math.max(3, sc * 0.05);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = Math.max(1, sc * 0.012);
        ctx.beginPath();
        ctx.ellipse(sx, sy, sc * 0.46, sc * 0.28, 0, Math.PI * 1.1, Math.PI * 1.6);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // the ship, banking into the turn
      const px = LW / 2 + s.x * 80;
      ctx.save();
      ctx.translate(px, 424);
      ctx.rotate(Math.max(-0.5, Math.min(0.5, s.steer * 0.35)));
      const flame = 14 + Math.random() * 8;
      const fl = ctx.createLinearGradient(0, 22, 0, 22 + flame);
      fl.addColorStop(0, 'rgba(140,220,255,0.95)');
      fl.addColorStop(1, 'rgba(140,220,255,0)');
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.moveTo(-7, 20);
      ctx.lineTo(7, 20);
      ctx.lineTo(0, 22 + flame);
      ctx.fill();
      ctx.fillStyle = '#c9d6e8';
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(30, 18);
      ctx.lineTo(8, 12);
      ctx.lineTo(0, 22);
      ctx.lineTo(-8, 12);
      ctx.lineTo(-30, 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f4f7fb';
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(10, 10);
      ctx.lineTo(0, 18);
      ctx.lineTo(-10, 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#4fa8f0';
      ctx.beginPath();
      ctx.ellipse(0, -4, 4.5, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8463a';
      ctx.fillRect(-29, 15, 6, 4);
      ctx.fillRect(23, 15, 6, 4);
      ctx.restore();
      label(ctx, `${s.hits} / ${s.need}`, 28, 42, 'left', '#ffd23f');
      label(ctx, `${s.rings.length - s.passed} left`, 28, 86);
    },
  },
);

function beam(y, x, w) {
  return { x, y, w, h: 18, oneway: true };
}

const girderLevels = [
  {
    solids: [beam(470, 50, 860), beam(390, 50, 860), beam(310, 140, 680)],
    barrels: [{ beam: 1, x: 680, dir: -1, speed: 100 }],
  },
  {
    solids: [beam(482, 40, 880), beam(400, 40, 880), beam(318, 90, 780), beam(236, 170, 620)],
    barrels: [
      { beam: 1, x: 180, dir: 1, speed: 130 },
      { beam: 2, x: 700, dir: -1, speed: 150 },
    ],
  },
  {
    solids: [beam(488, 30, 900), beam(402, 50, 860), beam(316, 100, 760), beam(230, 190, 540)],
    barrels: [
      { beam: 1, x: 160, dir: 1, speed: 155 },
      { beam: 1, x: 640, dir: -1, speed: 140 },
      { beam: 2, x: 420, dir: 1, speed: 165 },
    ],
  },
];

const threeGirders = campaign(
  {
    id: 'girders',
    name: 'Three Girders',
    line: 'Climb. Let the barrel pass.',
    hint: 'Arrows walk, A jumps. Jump over the barrels. Reach the gold beam.',
    goals: ['Jump the barrel and climb to the gold beam.', 'Two barrels on two floors.', 'Three barrels. Time your jumps.'],
    swatch: '#e07a3d',
  },
  girderLevels,
  {
    boot(cfg) {
      const floor = cfg.solids[0];
      return {
        x: 96, y: floor.y - 42, w: 28, h: 42, vx: 0, vy: 0, face: 1, squash: 0,
        grounded: true, speed: 230, phase: 0, coyote: 0.1, age: 0,
        solids: cfg.solids,
        barrels: cfg.barrels.map((b) => ({ ...b })),
        won: false, lost: false,
      };
    },
    tick(s, input, dt, cfg) {
      s.age += dt;
      platformer(s, input, dt);
      const homeY = cfg.solids[0].y - 42;
      for (const b of s.barrels) {
        const solid = cfg.solids[b.beam];
        b.x += b.dir * b.speed * dt;
        if (b.x < solid.x + 8) { b.x = solid.x + 8; b.dir = 1; }
        if (b.x > solid.x + solid.w - 36) { b.x = solid.x + solid.w - 36; b.dir = -1; }
        b.roll = (b.roll || 0) + b.dir * b.speed * dt / 14;
        const box = { x: b.x + 3, y: solid.y - 24, w: 20, h: 22 };
        if (hit(s, box)) {
          FX.burst(s.x + 14, s.y + 20, '#ffb37a', 14, 260, 4, 500);
          FX.pop(s.x + 14, s.y - 10, 'bonk', '#ffd0a8', 26);
          FX.shake(10, 0.3);
          FX.flash('#ff6a4a', 0.16);
          s.x = 96;
          s.y = homeY;
          s.vx = 0;
          s.vy = 0;
          blip(140, 0.14, 'square', 0.04, 0.6);
        }
      }
      if (s.y > LH + 20) {
        s.x = 96;
        s.y = homeY;
        s.vx = 0;
        s.vy = 0;
      }
      const top = cfg.solids[cfg.solids.length - 1];
      if (s.grounded && Math.abs(s.y + s.h - top.y) < 4 && s.x > top.x + 6 && s.x + s.w < top.x + top.w - 6) {
        s.won = true;
      }
      return s;
    },
    draw(ctx, s, cfg) {
      sky(ctx, '#f59a6b', '#fcd9a8');
      const sun = ctx.createRadialGradient(760, 150, 20, 760, 150, 220);
      sun.addColorStop(0, 'rgba(255,240,200,0.95)');
      sun.addColorStop(0.2, 'rgba(255,220,160,0.6)');
      sun.addColorStop(1, 'rgba(255,220,160,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(520, 0, 440, 400);
      // skyline in two depths
      [['#e58a6a', 0.55, 7], ['#c76552', 1, 11]].forEach(([col, k, seed]) => {
        ctx.fillStyle = col;
        let x = 0;
        let n = 0;
        while (x < LW) {
          const w = 44 + hash(n * seed) * 60;
          const h = (90 + hash(n * seed + 1) * 160) * k;
          ctx.fillRect(x, LH - 40 - h, w - 4, h + 40);
          x += w;
          n += 1;
        }
      });
      // the crane holding the top beam
      ctx.strokeStyle = '#5a3328';
      ctx.lineWidth = 3;
      const top = cfg.solids[cfg.solids.length - 1];
      ctx.beginPath();
      ctx.moveTo(top.x + top.w / 2, 0);
      ctx.lineTo(top.x + top.w / 2, top.y - 40);
      ctx.moveTo(top.x + top.w / 2, top.y - 40);
      ctx.lineTo(top.x + 30, top.y);
      ctx.moveTo(top.x + top.w / 2, top.y - 40);
      ctx.lineTo(top.x + top.w - 30, top.y);
      ctx.stroke();
      ctx.fillStyle = '#5a3328';
      ctx.fillRect(0, 500, LW, 40);
      // girders: I-beams with lightening holes and rivets
      cfg.solids.forEach((sol, i) => {
        const gold = i === cfg.solids.length - 1;
        const face = gold ? '#f2c14e' : '#c8452f';
        const lip = gold ? '#ffe08a' : '#e3674e';
        const dark = gold ? '#b8862a' : '#8e2c1f';
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(sol.x + 6, sol.y + 8, sol.w, sol.h + 6);
        ctx.fillStyle = face;
        ctx.fillRect(sol.x, sol.y, sol.w, sol.h + 6);
        ctx.fillStyle = lip;
        ctx.fillRect(sol.x, sol.y, sol.w, 4);
        ctx.fillStyle = dark;
        ctx.fillRect(sol.x, sol.y + sol.h + 2, sol.w, 4);
        for (let x = sol.x + 22; x < sol.x + sol.w - 14; x += 38) {
          ctx.fillStyle = dark;
          ctx.beginPath();
          ctx.arc(x, sol.y + 12, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(x + 14, sol.y + 6, 2.5, 2.5);
        }
        if (gold) {
          const shine = ((s.age * 260) % (sol.w + 200)) - 100;
          const g = ctx.createLinearGradient(sol.x + shine - 40, 0, sol.x + shine + 40, 0);
          g.addColorStop(0, 'rgba(255,255,255,0)');
          g.addColorStop(0.5, 'rgba(255,255,255,0.6)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(sol.x, sol.y, sol.w, sol.h + 6);
          // little flag at the far end
          ctx.fillStyle = '#5a3328';
          ctx.fillRect(sol.x + sol.w - 18, sol.y - 46, 3, 46);
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.moveTo(sol.x + sol.w - 15, sol.y - 46);
          ctx.lineTo(sol.x + sol.w + 12, sol.y - 38 + Math.sin(s.age * 6) * 3);
          ctx.lineTo(sol.x + sol.w - 15, sol.y - 30);
          ctx.fill();
        }
      });
      // barrels, rolling
      for (const b of s.barrels) {
        const sol = cfg.solids[b.beam];
        const bx = b.x + 13;
        const by = sol.y - 13;
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.beginPath();
        ctx.ellipse(bx, sol.y - 1, 14, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(b.roll || 0);
        ctx.fillStyle = '#9a5b2e';
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4a2a16';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-12, -5); ctx.lineTo(12, -5);
        ctx.moveTo(-12, 5); ctx.lineTo(12, 5);
        ctx.stroke();
        ctx.fillStyle = '#d99a5e';
        ctx.beginPath();
        ctx.arc(-5, -8, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      actor(ctx, s.x, s.y, s.w, s.h, '#2f7fd8', s.phase, s.grounded, s.face, s.squash);
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.arc(s.x + s.w / 2, s.y + 5, 11.5, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(s.x + s.w / 2 - 14 + s.face * 2, s.y + 4, 28, 3);
      label(ctx, 'climb to the gold beam', 28, 42, 'left', '#f2c14e');
    },
  },
);

const flashLevels = [
  { need: 1, speed: 80, radius: 84 },
  { need: 2, speed: 120, radius: 72 },
  { need: 3, speed: 155, radius: 62 },
];

const theFlash = campaign(
  {
    id: 'flash',
    name: 'The Flash',
    line: 'The room is dark. Find what moves, then catch it.',
    hint: 'Move the light with the arrows or drag. Press A when it is in the circle.',
    goals: ['Something drifts in the dark. Catch it once.', 'Twice. It is quicker now.', 'Three times, with a smaller light.'],
    swatch: '#f4e2b0',
  },
  flashLevels,
  {
    boot(cfg) {
      return {
        gx: 720, gy: 160, vx: cfg.speed, vy: cfg.speed * 0.7,
        lx: 280, ly: 320, got: 0, need: cfg.need, radius: cfg.radius,
        arm: 0, age: 0, won: false, lost: false,
      };
    },
    tick(s, input, dt) {
      if (s.arm > 0) s.arm -= dt;
      s.age += dt;
      s.gx += s.vx * dt;
      s.gy += s.vy * dt;
      if (s.gx < 70 || s.gx > LW - 70) s.vx *= -1;
      if (s.gy < 70 || s.gy > LH - 70) s.vy *= -1;
      if (input.pointer) {
        s.lx = input.px;
        s.ly = input.py;
      } else {
        s.lx += ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * 300 * dt;
        s.ly += ((input.down ? 1 : 0) - (input.up ? 1 : 0)) * 300 * dt;
      }
      s.lx = Math.max(40, Math.min(LW - 40, s.lx));
      s.ly = Math.max(40, Math.min(LH - 40, s.ly));
      const d = Math.hypot(s.lx - s.gx, s.ly - s.gy);
      if (s.arm <= 0 && (input.justA || input.justPointer) && d >= s.radius) {
        blip(260, 0.08, 'triangle', 0.03, 0.8);
        FX.burst(s.lx, s.ly, 'rgba(255,240,210,0.6)', 5, 120, 3, 0);
      }
      if (s.arm <= 0 && d < s.radius && (input.justA || input.justPointer)) {
        s.got += 1;
        SFX.good();
        FX.flash('#fff6e0', 0.18);
        FX.burst(s.gx, s.gy, '#f4efe6', 16, 260, 4, 0);
        FX.pop(s.gx, s.gy - 46, 'got it!', '#fff2c4', 28);
        if (s.got >= s.need) s.won = true;
        else {
          s.arm = 0.45;
          s.gx = s.lx > LW / 2 ? 120 : LW - 120;
          s.gy = 110;
          s.vx *= 1.12;
          s.vy *= 1.12;
        }
      }
      return s;
    },
    draw(ctx, s) {
      // the room, drawn fully lit; darkness goes over it below
      sky(ctx, '#3b3550', '#2a2433');
      ctx.fillStyle = '#463d36';
      ctx.fillRect(0, 410, LW, 130);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      for (let x = 0; x < LW; x += 64) ctx.fillRect(x, 410, 2, 130);
      // window with a moon
      ctx.fillStyle = '#1d2a4a';
      roundPath(ctx, 620, 70, 150, 170, 8);
      ctx.fill();
      ctx.fillStyle = '#f4efd8';
      ctx.beginPath();
      ctx.arc(720, 120, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b5a48';
      ctx.lineWidth = 8;
      ctx.strokeRect(620, 70, 150, 170);
      ctx.beginPath();
      ctx.moveTo(695, 70); ctx.lineTo(695, 240);
      ctx.moveTo(620, 155); ctx.lineTo(770, 155);
      ctx.stroke();
      // bookshelf
      ctx.fillStyle = '#5a3d28';
      ctx.fillRect(90, 120, 190, 290);
      for (let row = 0; row < 4; row++) {
        ctx.fillStyle = '#3a2718';
        ctx.fillRect(100, 132 + row * 70, 170, 58);
        for (let b = 0; b < 9; b++) {
          ctx.fillStyle = ['#a8453a', '#3f6e8c', '#c9a227', '#5c8a4a', '#7a4a8c'][Math.floor(hash(row * 9 + b) * 5)];
          const bh = 40 + hash(row * 17 + b) * 16;
          ctx.fillRect(104 + b * 18, 190 + row * 70 - bh, 15, bh);
        }
      }
      // armchair, clock, picture frame, rug
      ctx.fillStyle = '#7a3b3b';
      roundPath(ctx, 410, 300, 150, 120, 20);
      ctx.fill();
      ctx.fillStyle = '#8f4646';
      roundPath(ctx, 430, 340, 110, 60, 12);
      ctx.fill();
      ctx.fillStyle = '#6a5040';
      ctx.fillRect(850, 140, 40, 270);
      ctx.fillStyle = '#e8dcc0';
      ctx.beginPath();
      ctx.arc(870, 175, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c9a227';
      ctx.lineWidth = 6;
      ctx.strokeRect(370, 110, 110, 80);
      ctx.fillStyle = '#5c6e4a';
      ctx.fillRect(373, 113, 104, 74);
      ctx.fillStyle = '#7a2f3f';
      ctx.beginPath();
      ctx.ellipse(480, 470, 300, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      // the ghost: a sheet with a wavy hem
      const gy = s.gy + Math.sin(s.age * 3) * 6;
      ctx.fillStyle = 'rgba(244,239,230,0.95)';
      ctx.beginPath();
      ctx.arc(s.gx, gy - 8, 24, Math.PI, 0);
      ctx.lineTo(s.gx + 24, gy + 22);
      for (let k = 0; k <= 4; k++) ctx.quadraticCurveTo(s.gx + 24 - k * 12 + 6, gy + 30 + Math.sin(s.age * 8 + k) * 4, s.gx + 24 - (k + 1) * 12, gy + 22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath();
      ctx.ellipse(s.gx - 8, gy - 8, 3.5, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(s.gx + 8, gy - 8, 3.5, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(s.gx, gy + 4, 4, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      // darkness, with a soft hole where the torch points
      const r = s.radius;
      const dark = ctx.createRadialGradient(s.lx, s.ly, r * 0.7, s.lx, s.ly, r + 70);
      dark.addColorStop(0, 'rgba(4,4,10,0)');
      dark.addColorStop(1, 'rgba(4,4,10,0.97)');
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, LW, LH);
      // warm light and dust in the beam
      const warm = ctx.createRadialGradient(s.lx, s.ly, 4, s.lx, s.ly, r + 20);
      warm.addColorStop(0, 'rgba(255,226,170,0.22)');
      warm.addColorStop(1, 'rgba(255,226,170,0)');
      ctx.fillStyle = warm;
      ctx.fillRect(s.lx - r - 30, s.ly - r - 30, r * 2 + 60, r * 2 + 60);
      for (let i = 0; i < 14; i++) {
        const a = hash(i) * Math.PI * 2 + s.age * 0.3;
        const rr = hash(i + 14) * r;
        ctx.fillStyle = 'rgba(255,240,210,0.5)';
        ctx.fillRect(s.lx + Math.cos(a) * rr, s.ly + Math.sin(a) * rr + Math.sin(s.age * 2 + i) * 4, 2, 2);
      }
      ctx.strokeStyle = s.arm > 0 ? 'rgba(255,236,196,0.3)' : 'rgba(255,236,196,0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(s.lx, s.ly, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // the ghost's eyes glint faintly even in the dark
      const far = Math.hypot(s.lx - s.gx, s.ly - s.gy) > r + 40;
      if (far && Math.sin(s.age * 1.7) > 0.6) {
        ctx.fillStyle = 'rgba(200,220,255,0.35)';
        ctx.beginPath();
        ctx.arc(s.gx - 8, gy - 8, 2, 0, Math.PI * 2);
        ctx.arc(s.gx + 8, gy - 8, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      label(ctx, `${s.got} / ${s.need}`, 28, 42, 'left', '#fff2c4');
    },
  },
);

const punchLevels = [
  { need: 3, tell: 0.7, open: 0.72 },
  { need: 4, tell: 0.48, open: 0.55 },
  { need: 5, tell: 0.36, open: 0.46 },
];

const threePunches = campaign(
  {
    id: 'punches',
    name: 'Three Punches',
    line: 'Match the side, then hit.',
    hint: 'When the arrow shows, press that arrow to slip the punch, then A to counter.',
    goals: ['Slip and counter three times.', 'Four counters. Faster tells.', 'Five counters. Blink and it is gone.'],
    swatch: '#e10600',
  },
  punchLevels,
  {
    boot(cfg) {
      return {
        phase: 'tell', t: 0, side: Math.random() < 0.5 ? -1 : 1,
        dodge: 0, score: 0, need: cfg.need, tell: cfg.tell, open: cfg.open,
        age: 0, punch: 0, hurt: 0, ouch: 0, won: false, lost: false,
      };
    },
    tick(s, input, dt) {
      s.t += dt;
      s.age += dt;
      s.punch = Math.max(0, s.punch - dt * 5);
      s.hurt = Math.max(0, s.hurt - dt * 3);
      s.ouch = Math.max(0, s.ouch - dt * 3);
      if (s.phase === 'tell' && s.t > s.tell) {
        s.phase = 'open';
        s.t = 0;
        s.dodge = 0;
      } else if (s.phase === 'open') {
        if (input.justLeft) s.dodge = s.side < 0 ? 1 : -1;
        if (input.justRight) s.dodge = s.side > 0 ? 1 : -1;
        if (s.dodge === 1 && input.justA) {
          s.score += 1;
          s.phase = 'recover';
          s.t = 0;
          s.punch = 1;
          s.hurt = 1;
          blip(240, 0.08, 'square', 0.05, 0.5);
          FX.freeze(0.08);
          FX.shake(10, 0.22);
          FX.flash('#fff', 0.12);
          FX.burst(LW / 2 - s.side * 30, 190, '#ffe27a', 16, 320, 4, 200);
          FX.pop(LW / 2, 130, ['pow!', 'bam!', 'nice!'][s.score % 3], '#ffe27a', 40);
          if (s.score >= s.need) s.won = true;
        } else if (s.t > s.open || s.dodge < 0) {
          s.phase = 'recover';
          s.t = 0;
          s.dodge = 0;
          s.ouch = 1;
          blip(90, 0.12, 'sawtooth', 0.04);
          FX.shake(6, 0.2);
          FX.flash('#ff2a2a', 0.15);
        }
      } else if (s.phase === 'recover' && s.t > 0.32 && !s.won) {
        s.phase = 'tell';
        s.t = 0;
        s.side = Math.random() < 0.5 ? -1 : 1;
        s.dodge = 0;
      }
      return s;
    },
    draw(ctx, s) {
      // arena in the dark, a spotlight on the ring
      ctx.fillStyle = '#0d0a10';
      ctx.fillRect(0, 0, LW, LH);
      for (let i = 0; i < 60; i++) {
        const x = (i / 60) * LW + hash(i) * 10;
        const y = 120 + hash(i + 7) * 20;
        ctx.fillStyle = '#1d1822';
        ctx.beginPath();
        ctx.arc(x, y, 14, Math.PI, 0);
        ctx.fill();
        ctx.fillRect(x - 14, y, 28, 30);
        if (Math.sin(s.age * 0.9 + i * 13.7) > 0.995) {
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.beginPath();
          ctx.arc(x, y - 4, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const spot = ctx.createRadialGradient(LW / 2, 300, 40, LW / 2, 300, 420);
      spot.addColorStop(0, 'rgba(255,250,235,0.18)');
      spot.addColorStop(1, 'rgba(255,250,235,0)');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, LW, LH);
      // the ring floor in perspective, ropes, posts
      ctx.fillStyle = '#2c5aa0';
      ctx.beginPath();
      ctx.moveTo(250, 250); ctx.lineTo(710, 250); ctx.lineTo(900, 540); ctx.lineTo(60, 540);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(250, 250); ctx.lineTo(710, 250); ctx.lineTo(760, 330); ctx.lineTo(200, 330);
      ctx.fill();
      [['#e8e8e8', 168], ['#d63a3a', 198], ['#e8e8e8', 228]].forEach(([c, y]) => {
        ctx.strokeStyle = c;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(240, y); ctx.lineTo(720, y);
        ctx.stroke();
      });
      ctx.fillStyle = '#c9cdd4';
      ctx.fillRect(232, 150, 12, 104);
      ctx.fillRect(716, 150, 12, 104);
      // the opponent: telegraphs the punch by drawing back that glove
      const side = s.side;
      const tell = s.phase === 'tell' ? Math.min(1, s.t / s.tell) : s.phase === 'open' ? 1 : 0;
      const recoil = s.hurt;
      const ox = LW / 2 + (s.phase === 'open' ? side * 18 : 0) - (recoil ? side * 20 * recoil : 0);
      const oy = 210 - recoil * 6;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(ox, 330, 70, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a2a24';
      roundPath(ctx, ox - 42, oy + 10, 84, 110, 30);
      ctx.fill();
      ctx.fillStyle = '#1e5f3a';
      roundPath(ctx, ox - 40, oy + 92, 80, 34, 10);
      ctx.fill();
      ctx.fillStyle = recoil > 0.3 ? '#e8b4a0' : '#c98a6a';
      ctx.beginPath();
      ctx.arc(ox + (recoil ? -side * 8 * recoil : 0), oy - 14, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e1a16';
      ctx.fillRect(ox - 30, oy - 32, 60, 9);
      ctx.beginPath();
      if (recoil > 0.3) {
        ctx.font = `800 16px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('x  x', ox, oy - 8);
      } else {
        ctx.arc(ox - 10, oy - 14, 3, 0, Math.PI * 2);
        ctx.arc(ox + 10, oy - 14, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const g of [-1, 1]) {
        const winding = g === side ? tell : 0;
        const punching = s.ouch > 0 && g === side ? s.ouch : 0;
        const gx = ox + g * (48 + winding * 18) - punching * g * 30;
        const gy = oy + 40 - winding * 30 + punching * 120;
        const gr = 24 + punching * 22;
        ctx.fillStyle = '#d32020';
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.arc(gx - gr * 0.35, gy - gr * 0.35, gr * 0.3, 0, Math.PI * 2);
        ctx.fill();
        if (winding > 0.5) {
          ctx.strokeStyle = `rgba(255,220,120,${winding})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(gx, gy, gr + 8, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      // your gloves, at the bottom of the screen
      const slip = s.dodge === 1 ? -side * 70 : 0;
      for (const g of [-1, 1]) {
        const jab = s.punch > 0 && g === -side ? s.punch : 0;
        const gx = LW / 2 + g * 170 + slip + jab * (-g * 110);
        const gy = 470 - jab * 180;
        const gr = 54 - jab * 16;
        ctx.fillStyle = '#2f6fd8';
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4b8bf0';
        ctx.beginPath();
        ctx.arc(gx - gr * 0.25, gy - gr * 0.3, gr * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f4f1ea';
        ctx.fillRect(gx - gr * 0.6, gy + gr * 0.55, gr * 1.2, 16);
      }
      // the prompt
      if (s.phase === 'tell' || s.phase === 'open') {
        const big = s.dodge === 1 ? 'A' : side < 0 ? '←' : '→';
        const k = s.phase === 'open' ? 1 - s.t / s.open : 1;
        ctx.save();
        ctx.translate(LW / 2, 96);
        ctx.fillStyle = s.dodge === 1 ? '#e10612' : 'rgba(10,10,14,0.75)';
        ctx.beginPath();
        ctx.arc(0, 0, 44, 0, Math.PI * 2);
        ctx.fill();
        if (s.phase === 'open') {
          ctx.strokeStyle = '#ffe27a';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(0, 0, 50, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
          ctx.stroke();
        }
        ctx.fillStyle = '#fff';
        ctx.font = `800 46px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(big, 0, 3);
        ctx.restore();
        ctx.textBaseline = 'alphabetic';
      }
      label(ctx, `${s.score} / ${s.need}`, 28, 42, 'left', '#e10612');
    },
  },
);

const beatLevels = [
  { bpm: 92, count: 8, need: 6 },
  { bpm: 112, count: 12, need: 9 },
  { bpm: 128, count: 16, need: 12 },
];

const onTheBeat = campaign(
  {
    id: 'beat',
    name: 'On the Beat',
    line: 'Hit the line. Most notes is enough.',
    hint: 'Press A, or tap, as each note meets the line. Follow the click.',
    goals: ['Hit 6 of 8 notes on the line.', '9 of 12, a little faster.', '12 of 16. Keep the beat.'],
    swatch: '#c9a227',
  },
  beatLevels,
  {
    boot(cfg) {
      const interval = 60 / cfg.bpm;
      const notes = [];
      const start = 1.2 + interval * 2;
      for (let i = 0; i < cfg.count; i++) notes.push({ t: start + i * interval, hit: 0 });
      // a click on every beat, starting with a two-beat count-in
      const clicks = [];
      for (let i = -2; i < cfg.count; i++) clicks.push(start + i * interval);
      return { age: 0, notes, clicks, ci: 0, interval, hits: 0, combo: 0, need: cfg.need, flash: '', flashT: 0, won: false, lost: false };
    },
    tick(s, input, dt) {
      s.age += dt;
      s.flashT = Math.max(0, s.flashT - dt);
      while (s.ci < s.clicks.length && s.age >= s.clicks[s.ci]) {
        blip(s.ci < 2 ? 1400 : 1000, 0.03, 'sine', s.ci < 2 ? 0.05 : 0.025);
        s.ci += 1;
      }
      for (const n of s.notes) {
        if (!n.hit && !n.missed && s.age > n.t + 0.13) { n.missed = true; s.combo = 0; }
      }
      if (input.justA || input.justPointer) {
        let best = null;
        let bestAbs = 0.13;
        for (const n of s.notes) {
          if (n.hit) continue;
          const d = Math.abs(n.t - s.age);
          if (d < bestAbs) { best = n; bestAbs = d; }
        }
        if (best) {
          best.hit = bestAbs < 0.07 ? 2 : 1;
          s.hits += 1;
          s.combo += 1;
          s.flash = best.hit === 2 ? 'perfect' : 'good';
          s.flashT = 0.5;
          blip(best.hit === 2 ? 880 : 660, 0.08, 'triangle', 0.05);
          FX.burst(480, 430, best.hit === 2 ? '#ffffff' : '#f2c14e', best.hit === 2 ? 14 : 8, 240, 4, 0);
        } else {
          s.flash = 'miss';
          s.flashT = 0.5;
          s.combo = 0;
          blip(170, 0.04, 'square');
        }
      }
      const done = s.notes.every((n) => n.hit || s.age > n.t + 0.18);
      if (done) {
        s.won = s.hits >= s.need;
        s.lost = !s.won;
      }
      return s;
    },
    draw(ctx, s) {
      // the room breathes with the beat
      const beatPhase = ((s.age - s.clicks[0]) / s.interval) % 1;
      const pulse = s.age > s.clicks[0] ? Math.max(0, 1 - beatPhase * 3) : 0;
      sky(ctx, '#140e1a', '#2a1834');
      const glow = ctx.createRadialGradient(480, 430, 10, 480, 430, 420);
      glow.addColorStop(0, `rgba(242,193,78,${0.1 + pulse * 0.12})`);
      glow.addColorStop(1, 'rgba(242,193,78,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, LW, LH);
      // speaker bars either side
      for (const side of [-1, 1]) {
        for (let i = 0; i < 10; i++) {
          const h = (0.25 + 0.75 * Math.abs(Math.sin(s.age * 3 + i * 0.7 + side))) * (0.4 + pulse * 0.6) * 120;
          ctx.fillStyle = `rgba(242,193,78,${0.12 + 0.1 * (i % 2)})`;
          roundPath(ctx, 480 + side * (200 + i * 22) - 7, 440 - h, 14, h, 4);
          ctx.fill();
        }
      }
      // the lane
      const lane = ctx.createLinearGradient(0, 40, 0, 500);
      lane.addColorStop(0, 'rgba(255,255,255,0)');
      lane.addColorStop(1, 'rgba(255,255,255,0.09)');
      ctx.fillStyle = lane;
      roundPath(ctx, 430, 40, 100, 470, 20);
      ctx.fill();
      const hitY = 430;
      for (const n of s.notes) {
        const until = n.t - s.age;
        if (until > 1.35 || until < -0.3) continue;
        const y = hitY - until * 320;
        if (n.hit) {
          ctx.globalAlpha = Math.max(0, 1 + until * 4);
          ctx.strokeStyle = n.hit === 2 ? '#fff' : '#f2c14e';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(480, hitY, 20 + (-until) * 120, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
          continue;
        }
        ctx.fillStyle = n.missed ? 'rgba(226,91,91,0.5)' : 'rgba(242,193,78,0.25)';
        ctx.beginPath();
        ctx.ellipse(480, y - 22, 9, 26, 0, 0, Math.PI * 2);
        ctx.fill();
        const gem = ctx.createRadialGradient(474, y - 6, 2, 480, y, 20);
        gem.addColorStop(0, '#fff8d8');
        gem.addColorStop(0.5, n.missed ? '#e25b5b' : '#f2c14e');
        gem.addColorStop(1, n.missed ? '#8a2f2f' : '#b5841a');
        ctx.fillStyle = gem;
        ctx.beginPath();
        ctx.arc(480, y, 18, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 5 + pulse * 3;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#f2c14e';
      ctx.shadowBlur = 12 + pulse * 18;
      ctx.beginPath();
      ctx.moveTo(410, hitY);
      ctx.lineTo(550, hitY);
      ctx.stroke();
      ctx.shadowBlur = 0;
      if (s.flashT > 0) {
        const k = s.flashT / 0.5;
        ctx.globalAlpha = Math.min(1, k * 2);
        ctx.fillStyle = s.flash === 'miss' ? '#e25b5b' : s.flash === 'perfect' ? '#fff' : '#f2c14e';
        ctx.font = `800 ${Math.round(26 + (1 - k) * 6)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(s.flash, 480, 380 - (1 - k) * 16);
        ctx.globalAlpha = 1;
      }
      if (s.combo >= 3) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = `800 22px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${s.combo} combo`, 480, 490);
      }
      if (s.age >= s.clicks[0] && s.age < s.clicks[2]) {
        ctx.globalAlpha = 0.4 + pulse * 0.6;
        ctx.fillStyle = '#fff';
        ctx.font = `800 72px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(s.age < s.clicks[1] ? '2' : '1', 480, 250);
        ctx.globalAlpha = 1;
      }
      label(ctx, `${s.hits} / ${s.need}`, 28, 42, 'left', '#f2c14e');
    },
  },
);

function coinDisc(ctx, x, y, r) {
  const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  g.addColorStop(0, '#fff2a8');
  g.addColorStop(0.5, '#f6c330');
  g.addColorStop(1, '#c98b10');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b07a0c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.68, 0, Math.PI * 2);
  ctx.stroke();
}

const PROMPTS = [
  {
    name: 'Tap the coin!',
    create: () => ({ x: 240 + Math.random() * 480, y: 190 + Math.random() * 200 }),
    step(p, input) {
      if ((input.justPointer && Math.hypot(input.px - p.x, input.py - p.y) < 50) || (input.justA && Math.hypot(480 - p.x, 300 - p.y) < 90)) return 'ok';
      if (input.justPointer) blip(220, 0.05, 'triangle', 0.03);
      return 'wait';
    },
    draw(ctx, p, age) {
      coinDisc(ctx, p.x, p.y + Math.sin(age * 5) * 4, 34);
    },
  },
  {
    name: 'Hold A!',
    create: () => ({ held: 0 }),
    step(p, input, dt) {
      p.held = input.a || input.pointer ? p.held + dt : Math.max(0, p.held - dt * 0.5);
      return p.held > 0.55 ? 'ok' : 'wait';
    },
    draw(ctx, p) {
      const k = Math.min(1, p.held / 0.55);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(480, 300, 86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(480, 300, 86, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#e10612';
      ctx.beginPath();
      ctx.arc(480, 300 + (k > 0 ? 4 : 0), 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `800 44px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('A', 480, 316 + (k > 0 ? 4 : 0));
    },
  },
  {
    name: 'Step aside!',
    create: () => ({ px: 700, sy: -30 }),
    step(p, input, dt) {
      p.px += ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * 340 * dt;
      if (input.pointer) p.px = input.px;
      p.px = Math.max(80, Math.min(880, p.px));
      p.sy += 260 * dt;
      if (p.sy > 420) return Math.abs(p.px - 700) > 80 ? 'ok' : 'fail';
      return 'wait';
    },
    draw(ctx, p) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(700, 446, 20 + (p.sy / 420) * 30, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(0, 444, LW, 4);
      actor(ctx, p.px - 14, 400, 28, 44, '#2f7fd8', 0, true, p.px < 700 ? -1 : 1);
      ctx.fillStyle = '#b8743a';
      roundPath(ctx, 668, p.sy, 64, 52, 6);
      ctx.fill();
      ctx.strokeStyle = '#7a4a22';
      ctx.lineWidth = 4;
      ctx.strokeRect(672, p.sy + 4, 56, 44);
      ctx.beginPath();
      ctx.moveTo(672, p.sy + 4); ctx.lineTo(728, p.sy + 48);
      ctx.stroke();
    },
  },
  {
    name: 'Swipe up!',
    create: () => ({ y0: null }),
    step(p, input) {
      if (input.justUp) return 'ok';
      if (input.justPointer) p.y0 = input.py;
      if (p.y0 != null && input.pointer && input.py < p.y0 - 80) return 'ok';
      return 'wait';
    },
    draw(ctx, p, age) {
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < 3; i++) {
        const k = ((age * 1.6 + i / 3) % 1);
        ctx.strokeStyle = `rgba(255,255,255,${Math.sin(k * Math.PI)})`;
        const y = 400 - k * 200;
        ctx.beginPath();
        ctx.moveTo(430, y + 40);
        ctx.lineTo(480, y);
        ctx.lineTo(530, y + 40);
        ctx.stroke();
      }
    },
  },
  {
    name: 'A on the ring!',
    create: () => ({ t: 0 }),
    step(p, input, dt) {
      p.t += dt;
      const phase = (p.t % 1.3) / 1.3;
      const close = phase > 0.72 && phase < 0.9;
      if (input.justA || input.justPointer) return close ? 'ok' : 'fail';
      return 'wait';
    },
    draw(ctx, p) {
      const phase = (p.t % 1.3) / 1.3;
      const close = phase > 0.72 && phase < 0.9;
      ctx.strokeStyle = close ? '#7fdc63' : 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(480, 300, 64, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#7ec8ff';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(480, 300, 64 + (1 - phase) * 110, 0, Math.PI * 2);
      ctx.stroke();
    },
  },
];

const promptLevels = [
  { time: 2.7, need: 4, order: [0, 1, 2, 3, 4] },
  { time: 2.05, need: 4, order: [2, 4, 0, 3, 1] },
  { time: 1.7, need: 5, order: [1, 3, 0, 4, 2] },
];

const fivePrompts = campaign(
  {
    id: 'prompts',
    name: 'Five Prompts',
    line: 'Five tiny tasks. Miss one and keep going.',
    hint: 'Read the line. You have a moment for each.',
    swatch: '#f08a24',
  },
  promptLevels,
  {
    boot(cfg) {
      return {
        i: 0, time: cfg.time, max: cfg.time, ok: 0, order: cfg.order, need: cfg.need, age: 0, results: [], swap: 0,
        sub: PROMPTS[cfg.order[0]].create(), won: false, lost: false,
      };
    },
    tick(s, input, dt) {
      if (s.won || s.lost) return s;
      s.age += dt;
      s.swap = Math.max(0, s.swap - dt * 4);
      s.time -= dt;
      const kind = PROMPTS[s.order[s.i]];
      let result = kind.step(s.sub, input, dt);
      if (result === 'wait' && s.time <= 0) result = 'fail';
      if (result === 'wait') return s;
      s.results.push(result);
      if (result === 'ok') {
        s.ok += 1;
        SFX.good();
        FX.pop(LW / 2, 160, '✓', '#7fdc63', 64);
        FX.burst(LW / 2, 300, '#fff6ea', 12, 300, 4, 300);
      } else {
        blip(150, 0.1, 'square', 0.04, 0.7);
        FX.pop(LW / 2, 160, '✗', '#ff6b5b', 64);
        FX.shake(7, 0.2);
      }
      s.swap = 1;
      s.i += 1;
      if (s.i >= s.order.length) {
        s.won = s.ok >= s.need;
        s.lost = !s.won;
        return s;
      }
      s.sub = PROMPTS[s.order[s.i]].create();
      s.time = s.max;
      return s;
    },
    draw(ctx, s) {
      // warm stage with radiating stripes, like a quick-fire show
      ctx.fillStyle = '#e8741c';
      ctx.fillRect(0, 0, LW, LH);
      ctx.save();
      ctx.translate(LW / 2, 300);
      ctx.rotate(s.age * 0.15);
      ctx.fillStyle = '#f08a24';
      for (let i = 0; i < 12; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 900, (i * Math.PI) / 6, (i * Math.PI) / 6 + Math.PI / 12);
        ctx.fill();
      }
      ctx.restore();
      vignette(ctx, 0.35);
      if (s.i < s.order.length) {
        const k = 1 - s.swap;
        ctx.save();
        ctx.translate(LW / 2, 300);
        ctx.scale(0.8 + 0.2 * ease(k), 0.8 + 0.2 * ease(k));
        ctx.translate(-LW / 2, -300);
        ctx.globalAlpha = k;
        PROMPTS[s.order[s.i]].draw(ctx, s.sub, s.age);
        ctx.restore();
        ctx.globalAlpha = 1;
        // the instruction, big
        const name = PROMPTS[s.order[s.i]].name;
        ctx.font = `900 46px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 10;
        ctx.strokeStyle = '#7a2e05';
        ctx.lineJoin = 'round';
        ctx.strokeText(name, LW / 2, 112);
        ctx.fillStyle = '#fff';
        ctx.fillText(name, LW / 2, 112);
        // the fuse
        const f = Math.max(0, s.time / s.max);
        ctx.fillStyle = 'rgba(60,20,0,0.4)';
        roundPath(ctx, LW / 2 - 200, 136, 400, 12, 6);
        ctx.fill();
        ctx.fillStyle = f < 0.3 ? '#ff4d3a' : '#fff6ea';
        roundPath(ctx, LW / 2 - 200, 136, 400 * f, 12, 6);
        ctx.fill();
        if (f > 0) {
          for (let i = 0; i < 3; i++) star(ctx, LW / 2 - 200 + 400 * f + (Math.random() - 0.5) * 8, 142 + (Math.random() - 0.5) * 8, 6 + Math.random() * 4, i ? '#ffd23f' : '#fff');
        }
      }
      // one dot per prompt: green done, red missed
      for (let i = 0; i < s.order.length; i++) {
        const r = s.results[i];
        ctx.fillStyle = r === 'ok' ? '#7fdc63' : r === 'fail' ? '#ff6b5b' : i === s.i ? '#fff' : 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(LW / 2 + (i - (s.order.length - 1) / 2) * 30, 500, i === s.i ? 9 : 7, 0, Math.PI * 2);
        ctx.fill();
      }
      label(ctx, `${s.ok} / ${s.need}`, 28, 42, 'left', '#7fdc63');
    },
  },
);

const hillLevels = [
  { wind: 0, padW: 140, move: 0 },
  { wind: 0, padW: 110, move: 90 },
  { wind: 50, padW: 84, move: 60 },
];

const theHill = campaign(
  {
    id: 'hill',
    name: 'The Hill',
    line: 'Climb, then glide to the pad.',
    hint: 'Hold up (or press the top of the glass) to climb. At the top, A glides.',
    goals: ['Climb, then glide down onto the pad.', 'The pad moves. Pick your moment.', 'Small pad, moving, and a tail wind.'],
    swatch: '#8fd18a',
  },
  hillLevels,
  {
    boot(cfg) {
      return { t: 0, phase: 'climb', x: 120, y: 400, vy: 0, age: 0, padX: 800, wind: cfg.wind, padW: cfg.padW, move: cfg.move, won: false, lost: false };
    },
    tick(s, input, dt) {
      s.age += dt;
      s.padX = 800 + Math.sin(s.age * 1.4) * s.move;
      if (s.phase === 'climb') {
        const hold = input.up || (input.pointer && input.py < LH * 0.42);
        s.t += (hold ? 0.42 : -0.28) * dt;
        s.t = Math.max(0, Math.min(1, s.t));
        if (s.t >= 1) { s.phase = 'top'; blip(660, 0.1, 'triangle', 0.04, 1.3); }
      } else if (s.phase === 'top') {
        if (input.justA || input.justPointer) {
          s.phase = 'glide';
          s.x = 650;
          s.y = 150;
          s.vy = -20;
          blip(500, 0.06);
        }
      } else {
        s.x += (210 + s.wind) * dt;
        s.vy += 540 * dt;
        s.y += s.vy * dt;
        if (s.y > 400 && s.x > s.padX && s.x < s.padX + s.padW) {
          s.won = true;
          FX.burst(s.x, 430, '#fff', 16, 240, 4, 400);
        } else if (s.y > 520 || s.x > LW + 20) {
          FX.pop(Math.min(LW - 80, s.x), 440, 'missed', '#fff', 28);
          FX.shake(5, 0.2);
          blip(200, 0.15, 'triangle', 0.04, 0.6);
          s.phase = 'climb';
          s.t = 0.62;
        }
      }
      return s;
    },
    draw(ctx, s) {
      sky(ctx, '#8ccdf2', '#eef7e2');
      const sun = ctx.createRadialGradient(140, 90, 10, 140, 90, 140);
      sun.addColorStop(0, 'rgba(255,252,230,1)');
      sun.addColorStop(0.25, 'rgba(255,245,200,0.6)');
      sun.addColorStop(1, 'rgba(255,245,200,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, 300, 260);
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 290 + s.age * (12 + s.wind * 0.4)) % (LW + 200)) - 100;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.ellipse(cx, 70 + i * 26, 60, 18, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + 36, 64 + i * 26, 36, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // far hills
      ctx.fillStyle = '#b6dba0';
      ctx.beginPath();
      ctx.moveTo(0, 470);
      ctx.quadraticCurveTo(200, 330, 420, 440);
      ctx.quadraticCurveTo(640, 360, 960, 430);
      ctx.lineTo(960, 540);
      ctx.lineTo(0, 540);
      ctx.fill();
      // the big hill
      const hill = ctx.createLinearGradient(0, 150, 0, 490);
      hill.addColorStop(0, '#7fc06a');
      hill.addColorStop(1, '#4f9547');
      ctx.fillStyle = hill;
      ctx.beginPath();
      ctx.moveTo(40, 490);
      ctx.lineTo(70, 450);
      ctx.quadraticCurveTo(400, 300, 660, 160);
      ctx.quadraticCurveTo(700, 140, 720, 170);
      ctx.lineTo(760, 490);
      ctx.fill();
      // a path up the slope, flowers along it
      ctx.strokeStyle = 'rgba(240,226,180,0.8)';
      ctx.lineWidth = 6;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.moveTo(80, 432);
      ctx.lineTo(680, 162);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 14; i++) {
        const t = hash(i);
        const fx = 110 + t * 540;
        const fy = 445 - t * 270 + 16 + hash(i + 3) * 30;
        ctx.fillStyle = ['#fff', '#ffd23f', '#f7a8b8'][i % 3];
        ctx.beginPath();
        ctx.arc(fx, fy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#5ea34f';
      ctx.fillRect(0, 488, LW, 52);
      // landing pad with a target and a windsock
      const px = s.padX;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.ellipse(px + s.padW / 2, 450, s.padW / 2 + 6, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e9dcb2';
      roundPath(ctx, px, 430, s.padW, 18, 8);
      ctx.fill();
      ctx.fillStyle = '#e8463a';
      ctx.beginPath();
      ctx.ellipse(px + s.padW / 2, 436, s.padW * 0.28, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(px + s.padW / 2, 436, s.padW * 0.12, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6b6f76';
      ctx.fillRect(px + s.padW - 6, 380, 3, 52);
      ctx.fillStyle = '#ff7a2f';
      const sock = 0.5 + Math.min(1, s.wind / 50) * 0.5;
      ctx.beginPath();
      ctx.moveTo(px + s.padW - 3, 382);
      ctx.lineTo(px + s.padW - 3 + 30 * sock, 386 + Math.sin(s.age * 5) * 2 + (1 - sock) * 10);
      ctx.lineTo(px + s.padW - 3, 394);
      ctx.fill();
      // wind streaks
      if (s.wind > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const wx = ((s.age * 260 + i * 170) % (LW + 100)) - 50;
          const wy = 140 + hash(i) * 220;
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.lineTo(wx + 40, wy);
          ctx.stroke();
        }
      }
      // the climber
      let x = 80 + s.t * 600;
      let y = 430 - s.t * 270 - 40;
      if (s.phase !== 'climb') { x = s.x; y = s.y; }
      if (s.phase === 'glide' || s.phase === 'top') {
        const tilt = s.phase === 'glide' ? Math.max(-0.3, Math.min(0.4, s.vy / 600)) : 0;
        ctx.save();
        ctx.translate(x + 13, y - 4);
        ctx.rotate(tilt);
        ctx.fillStyle = '#e8463a';
        ctx.beginPath();
        ctx.moveTo(-44, 6);
        ctx.quadraticCurveTo(0, -26, 44, 6);
        ctx.quadraticCurveTo(0, -10, -44, 6);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(-14, -6);
        ctx.quadraticCurveTo(0, -15, 14, -6);
        ctx.quadraticCurveTo(0, -10, -14, -6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(40,40,40,0.6)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-30, 4); ctx.lineTo(0, 22);
        ctx.moveTo(30, 4); ctx.lineTo(0, 22);
        ctx.stroke();
        ctx.restore();
      }
      actor(ctx, x, y, 26, 42, '#2f7fd8', s.age * (s.phase === 'climb' && s.t > 0 ? 9 : 0), s.phase !== 'glide', 1);
      if (s.phase === 'climb') {
        ctx.fillStyle = 'rgba(8,8,12,0.55)';
        roundPath(ctx, 24, 66, 180, 10, 5);
        ctx.fill();
        ctx.fillStyle = '#7fdc63';
        roundPath(ctx, 24, 66, Math.max(10, 180 * s.t), 10, 5);
        ctx.fill();
      }
      if (s.phase === 'top') {
        const k = 0.5 + 0.5 * Math.sin(s.age * 8);
        ctx.fillStyle = `rgba(225,6,18,${0.8 + 0.2 * k})`;
        ctx.beginPath();
        ctx.arc(x + 13, y - 50, 18 + k * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `800 20px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('A', x + 13, y - 43);
      }
      const word = s.phase === 'top' ? 'press A to glide' : s.phase === 'glide' ? 'aim for the pad' : 'hold up to climb';
      label(ctx, word, 28, 42, 'left', '#7fdc63');
    },
  },
);

const boostLevels = [
  { count: 7, gap: 0.34, amp: 0, rate: 1.15 },
  { count: 9, gap: 0.27, amp: 0, rate: 1.25 },
  { count: 11, gap: 0.23, amp: 0.08, rate: 1.35 },
];

const muteBoost = campaign(
  {
    id: 'boost',
    name: 'Mute Boost',
    line: 'One straight. Hold the boost. Miss the walls.',
    hint: 'Left and right steer through the gaps. Hold A to boost. Drag to aim.',
    goals: ['Seven walls. Slip through every gap.', 'Nine walls, narrower gaps.', 'Eleven walls, and the gaps slide.'],
    swatch: '#21c5c5',
  },
  boostLevels,
  {
    boot(cfg) {
      const gates = [];
      let z = 3.2;
      let x = 0;
      for (let i = 0; i < cfg.count; i++) {
        x = Math.max(-0.55, Math.min(0.55, x + (i % 2 === 0 ? 0.36 : -0.36)));
        gates.push({ z, x, base: x, hit: 0, phase: i * 0.7 });
        z += 1.55;
      }
      return { x: 0, steer: 0, boost: 0, dist: 0, gates, gap: cfg.gap, amp: cfg.amp, rate: cfg.rate, shake: 0, crash: 0, age: 0, won: false, lost: false };
    },
    tick(s, input, dt) {
      s.age += dt;
      if (s.crash > 0) {
        s.crash -= dt;
        s.shake = Math.max(0, s.shake - dt);
        if (s.crash <= 0) s.lost = true;
        return s;
      }
      s.boost += ((input.a ? 1 : 0) - s.boost) * Math.min(1, dt * 6);
      const rate = (1 + 0.75 * s.boost) * s.rate;
      s.dist += rate * dt;
      const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const before = s.x;
      s.x += steer * 1.25 * dt;
      if (input.pointer) s.x += (((input.px / LW) * 2 - 1) - s.x) * Math.min(1, dt * 6);
      s.steer += ((s.x - before) / Math.max(dt, 1e-3) / 1.25 - s.steer) * Math.min(1, dt * 10);
      s.x = Math.max(-0.9, Math.min(0.9, s.x));
      if (s.shake > 0) s.shake -= dt;
      for (const g of s.gates) {
        g.x = g.base + Math.sin(s.age * 1.6 + g.phase) * s.amp;
        const dz = g.z - s.dist;
        if (g.hit === 0 && dz < 0.18) {
          g.hit = Math.abs(g.x - s.x) < s.gap ? 1 : -1;
          if (g.hit < 0) {
            s.shake = 0.35;
            s.crash = 0.4;
            blip(110, 0.2, 'sawtooth', 0.05, 0.5);
            FX.shake(12, 0.35);
            FX.flash('#ff4d3a', 0.2);
            FX.burst(LW / 2 + s.x * 110, 420, '#9ffff4', 22, 340, 4, 500);
          } else {
            blip(680 + s.gates.indexOf(g) * 40, 0.06, 'triangle', 0.04);
            FX.burst(LW / 2 + s.x * 110, 380, 'rgba(160,255,240,0.9)', 8, 220, 3, 0);
          }
        }
      }
      const last = s.gates[s.gates.length - 1];
      if (s.dist > last.z + 0.7) {
        s.won = s.gates.every((g) => g.hit === 1);
        s.lost = !s.won;
      }
      return s;
    },
    draw(ctx, s) {
      // Perspective that tells the truth: a wall's gap, projected at the
      // depth where the ship meets it, is exactly the gap the ship must hit.
      const HOR = 176;
      const D0 = 0.18;
      const camX = s.x * 0.75;
      const scale = (dz) => 260 / (dz + 0.35);
      const groundY = (dz) => HOR + 150 / (dz + 0.35);
      const sxOf = (u, dz) => LW / 2 + (u - camX) * scale(dz);
      sky(ctx, '#04161b', '#0b3a42');
      const hor = ctx.createLinearGradient(0, HOR - 90, 0, HOR + 20);
      hor.addColorStop(0, 'rgba(33,197,197,0)');
      hor.addColorStop(1, 'rgba(33,197,197,0.35)');
      ctx.fillStyle = hor;
      ctx.fillRect(0, HOR - 90, LW, 110);
      ctx.fillStyle = '#062a30';
      ctx.fillRect(0, HOR, LW, LH - HOR);
      // ground grid, streaming toward us
      ctx.strokeStyle = 'rgba(120,255,240,0.22)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 16; i++) {
        const dz = ((i * 0.5 - (s.dist % 0.5)) + 0.5);
        const y = groundY(dz);
        if (y > LH) continue;
        ctx.globalAlpha = Math.min(1, (8 - dz) / 4);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(LW, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (let u = -3; u <= 3; u += 0.5) {
        ctx.beginPath();
        ctx.moveTo(sxOf(u, 40), HOR + 2);
        ctx.lineTo(sxOf(u, 0), groundY(0));
        ctx.stroke();
      }
      // walls, far to near; each fades out as it passes the ship
      const ordered = [...s.gates].sort((a, b) => b.z - a.z);
      for (const g of ordered) {
        const dz = g.z - s.dist;
        if (dz < 0.04 || dz > 9) continue;
        const sc = scale(dz);
        const left = sxOf(g.x - s.gap, dz);
        const right = sxOf(g.x + s.gap, dz);
        const base = groundY(dz);
        const top = base - sc * 0.9;
        const fog = Math.min(1, (9 - dz) / 4);
        const near = dz < 0.5 ? Math.max(0, (dz - 0.04) / 0.46) : 1;
        ctx.globalAlpha = fog * near;
        const col = g.hit === 1 ? '242,193,78' : g.hit === -1 ? '255,90,70' : '33,197,197';
        ctx.fillStyle = `rgba(${col},0.42)`;
        ctx.fillRect(-10, top, left + 10, base - top);
        ctx.fillRect(right, top, LW - right + 10, base - top);
        ctx.strokeStyle = `rgba(${col},0.95)`;
        ctx.lineWidth = Math.max(1.5, sc * 0.012);
        ctx.strokeRect(-10, top, left + 10, base - top);
        ctx.strokeRect(right, top, LW - right + 10, base - top);
        // panel lines on the walls
        ctx.strokeStyle = `rgba(${col},0.35)`;
        for (let k = 1; k < 4; k++) {
          const yy = top + ((base - top) * k) / 4;
          ctx.beginPath();
          ctx.moveTo(0, yy); ctx.lineTo(left, yy);
          ctx.moveTo(right, yy); ctx.lineTo(LW, yy);
          ctx.stroke();
        }
        // the opening glows
        const gl = ctx.createLinearGradient(left, 0, right, 0);
        gl.addColorStop(0, `rgba(${col},0.5)`);
        gl.addColorStop(0.15, `rgba(${col},0)`);
        gl.addColorStop(0.85, `rgba(${col},0)`);
        gl.addColorStop(1, `rgba(${col},0.5)`);
        ctx.fillStyle = gl;
        ctx.fillRect(left, top, right - left, base - top);
        ctx.globalAlpha = 1;
      }
      // speed lines while boosting
      if (s.boost > 0.2) {
        ctx.strokeStyle = `rgba(200,255,250,${0.35 * s.boost})`;
        ctx.lineWidth = 2;
        for (let i = 0; i < 14; i++) {
          const a = hash(i) * Math.PI * 2;
          const r0 = 160 + ((s.age * 900 + hash(i + 9) * 400) % 400);
          ctx.beginPath();
          ctx.moveTo(LW / 2 + Math.cos(a) * r0, HOR + 120 + Math.sin(a) * r0 * 0.6);
          ctx.lineTo(LW / 2 + Math.cos(a) * (r0 + 60), HOR + 120 + Math.sin(a) * (r0 + 60) * 0.6);
          ctx.stroke();
        }
      }
      // the craft, where it meets the walls
      const shipX = sxOf(s.x, D0);
      const shipY = groundY(D0) - 34;
      ctx.save();
      if (s.crash > 0) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6);
      ctx.translate(shipX, shipY);
      ctx.rotate(Math.max(-0.45, Math.min(0.45, s.steer * 0.3)));
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 40, 46, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      const flame = 16 + s.boost * 26 + Math.random() * 8;
      const fl = ctx.createLinearGradient(0, 16, 0, 16 + flame);
      fl.addColorStop(0, 'rgba(160,255,245,0.95)');
      fl.addColorStop(1, 'rgba(160,255,245,0)');
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.moveTo(-12, 14); ctx.lineTo(12, 14); ctx.lineTo(0, 16 + flame);
      ctx.fill();
      ctx.fillStyle = '#d7f6f3';
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(40, 14);
      ctx.lineTo(0, 20);
      ctx.lineTo(-40, 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#21c5c5';
      ctx.beginPath();
      ctx.moveTo(0, -20); ctx.lineTo(13, 10); ctx.lineTo(-13, 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0b3a42';
      ctx.beginPath();
      ctx.ellipse(0, -2, 5, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      const passed = s.gates.filter((g) => g.hit === 1).length;
      label(ctx, `${passed} / ${s.gates.length}`, 28, 42, 'left', '#21c5c5');
      ctx.fillStyle = 'rgba(8,8,12,0.55)';
      roundPath(ctx, 24, 66, 150, 10, 5);
      ctx.fill();
      ctx.fillStyle = '#9ffff4';
      roundPath(ctx, 24, 66, Math.max(10, 150 * s.boost), 10, 5);
      ctx.fill();
    },
  },
);

export const FRAGMENTS = [
  coinRun, oneLap, oneDoor, threeNotes, tallGrass, inkFloor, theRings,
  threeGirders, theFlash, threePunches, onTheBeat, fivePrompts, theHill, muteBoost,
];

// ── tile art: one small illustrated scene per fragment ──
function tileBg(ctx, x, y, s, top, bottom) {
  const g = ctx.createLinearGradient(x, y, x, y + s);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, s, s);
}

const MOTIFS = {
  run(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#3fa2ee', '#cdeeff');
    // sun, peak, clouds
    const sun = ctx.createRadialGradient(x + s * 0.8, y + s * 0.16, 1, x + s * 0.8, y + s * 0.16, s * 0.3);
    sun.addColorStop(0, 'rgba(255,250,220,1)');
    sun.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = '#9cc9e6';
    ctx.beginPath();
    ctx.moveTo(x - s * 0.1, y + s * 0.62); ctx.lineTo(x + s * 0.3, y + s * 0.26); ctx.lineTo(x + s * 0.72, y + s * 0.62);
    ctx.fill();
    ctx.fillStyle = '#eef7ff';
    ctx.beginPath();
    ctx.moveTo(x + s * 0.3, y + s * 0.26); ctx.lineTo(x + s * 0.24, y + s * 0.33); ctx.lineTo(x + s * 0.3, y + s * 0.31); ctx.lineTo(x + s * 0.36, y + s * 0.34);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(x + s * 0.62, y + s * 0.14, s * 0.12, s * 0.045, 0, 0, Math.PI * 2);
    ctx.ellipse(x + s * 0.68, y + s * 0.11, s * 0.07, s * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7cc66a';
    ctx.beginPath();
    ctx.ellipse(x + s * 0.8, y + s * 0.74, s * 0.4, s * 0.2, 0, Math.PI, 0);
    ctx.fill();
    // ground with a grass lip
    ctx.fillStyle = '#c8743f';
    ctx.fillRect(x, y + s * 0.74, s, s * 0.26);
    ctx.fillStyle = '#4fb447';
    ctx.fillRect(x, y + s * 0.71, s, s * 0.05);
    ctx.fillStyle = '#8be36a';
    ctx.fillRect(x, y + s * 0.71, s, s * 0.015);
    // star crate and coins
    const cx = x + s * 0.44;
    const cy = y + s * 0.3;
    const cs = s * 0.13;
    ctx.fillStyle = '#c88a3e';
    ctx.fillRect(cx, cy, cs, cs);
    ctx.strokeStyle = '#8a5524';
    ctx.lineWidth = s * 0.012;
    ctx.strokeRect(cx + s * 0.012, cy + s * 0.012, cs - s * 0.024, cs - s * 0.024);
    star(ctx, cx + cs / 2, cy + cs / 2, cs * 0.3, '#ffd23f');
    [[0.38, 0.22], [0.66, 0.22], [0.72, 0.46]].forEach(([px, py]) => {
      const g = ctx.createLinearGradient(x + s * px, y + s * py - s * 0.04, x + s * px, y + s * py + s * 0.04);
      g.addColorStop(0, '#fff2a8');
      g.addColorStop(1, '#d9a017');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x + s * px, y + s * py, s * 0.022, s * 0.034, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    // a blob
    ctx.fillStyle = '#8e5bd6';
    ctx.beginPath();
    ctx.ellipse(x + s * 0.8, y + s * 0.66, s * 0.065, s * 0.058, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x + s * 0.775, y + s * 0.65, s * 0.017, 0, Math.PI * 2);
    ctx.arc(x + s * 0.815, y + s * 0.65, s * 0.017, 0, Math.PI * 2);
    ctx.fill();
    // the hero mid-jump, scarf streaming
    const hx = x + s * 0.27;
    const hy = y + s * 0.47;
    ctx.strokeStyle = '#ffcf3a';
    ctx.lineWidth = s * 0.025;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy + s * 0.02);
    ctx.quadraticCurveTo(hx - s * 0.08, hy + s * 0.0, hx - s * 0.14, hy + s * 0.05);
    ctx.stroke();
    ctx.fillStyle = '#1499a0';
    roundPath(ctx, hx - s * 0.04, hy + s * 0.02, s * 0.08, s * 0.1, s * 0.025);
    ctx.fill();
    ctx.strokeStyle = '#2b2520';
    ctx.lineWidth = s * 0.024;
    ctx.beginPath();
    ctx.moveTo(hx - s * 0.02, hy + s * 0.12); ctx.lineTo(hx - s * 0.05, hy + s * 0.16);
    ctx.moveTo(hx + s * 0.02, hy + s * 0.12); ctx.lineTo(hx + s * 0.05, hy + s * 0.14);
    ctx.stroke();
    ctx.strokeStyle = '#1499a0';
    ctx.beginPath();
    ctx.moveTo(hx + s * 0.02, hy + s * 0.04); ctx.lineTo(hx + s * 0.07, hy - s * 0.01);
    ctx.stroke();
    ctx.fillStyle = '#f7e6cf';
    ctx.beginPath();
    ctx.arc(hx, hy - s * 0.02, s * 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2a22';
    ctx.beginPath();
    ctx.arc(hx - s * 0.005, hy - s * 0.03, s * 0.045, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();
    ctx.fillStyle = '#1d1815';
    ctx.beginPath();
    ctx.arc(hx + s * 0.02, hy - s * 0.015, s * 0.007, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffcf3a';
    ctx.lineWidth = s * 0.022;
    ctx.beginPath();
    ctx.moveTo(hx - s * 0.03, hy + s * 0.025); ctx.lineTo(hx + s * 0.03, hy + s * 0.025);
    ctx.stroke();
  },
  lap(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#2f7d3e', '#245f30');
    ctx.lineWidth = s * 0.2;
    ctx.strokeStyle = '#f4f1ea';
    ctx.beginPath();
    ctx.ellipse(x + s * 0.5, y + s * 0.52, s * 0.32, s * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([s * 0.05, s * 0.05]);
    ctx.strokeStyle = '#d8342b';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = s * 0.16;
    ctx.strokeStyle = '#454a53';
    ctx.stroke();
    ctx.save();
    ctx.translate(x + s * 0.5, y + s * 0.74);
    ctx.fillStyle = '#e8392b';
    ctx.beginPath();
    ctx.moveTo(-s * 0.1, -s * 0.04);
    ctx.lineTo(s * 0.06, -s * 0.04);
    ctx.quadraticCurveTo(s * 0.12, 0, s * 0.06, s * 0.04);
    ctx.lineTo(-s * 0.1, s * 0.04);
    ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.arc(-s * 0.01, 0, s * 0.022, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = k % 2 ? '#111' : '#fff';
      ctx.fillRect(x + s * 0.74 + k * s * 0.03, y + s * 0.47, s * 0.03, s * 0.03);
    }
  },
  door(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#3a2c22', '#1a120c');
    const g = ctx.createRadialGradient(x + s * 0.5, y + s * 0.55, 2, x + s * 0.5, y + s * 0.55, s * 0.45);
    g.addColorStop(0, 'rgba(255,200,110,0.45)');
    g.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = '#5c544c';
    roundPath(ctx, x + s * 0.3, y + s * 0.2, s * 0.4, s * 0.66, s * 0.2);
    ctx.fill();
    ctx.fillStyle = '#8a5a30';
    roundPath(ctx, x + s * 0.35, y + s * 0.25, s * 0.3, s * 0.61, s * 0.15);
    ctx.fill();
    ctx.fillStyle = '#2b2622';
    ctx.fillRect(x + s * 0.35, y + s * 0.4, s * 0.3, s * 0.03);
    ctx.fillRect(x + s * 0.35, y + s * 0.7, s * 0.3, s * 0.03);
    ctx.strokeStyle = '#f6c330';
    ctx.lineWidth = s * 0.03;
    ctx.beginPath();
    ctx.arc(x + s * 0.2, y + s * 0.28, s * 0.045, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f6c330';
    ctx.fillRect(x + s * 0.24, y + s * 0.27, s * 0.11, s * 0.025);
  },
  notes(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#2a1838', '#120c1e');
    ['#f2c14e', '#3ec6b6', '#e36a8c'].forEach((c, i) => {
      const cx = x + s * (0.24 + i * 0.26);
      const g = ctx.createRadialGradient(cx - s * 0.03, y + s * 0.56, 1, cx, y + s * 0.6, s * 0.12);
      g.addColorStop(0, '#fff');
      g.addColorStop(0.4, c);
      g.addColorStop(1, c);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, y + s * 0.6, s * 0.1, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = s * 0.008;
    for (let l = 0; l < 4; l++) {
      ctx.beginPath();
      ctx.moveTo(x + s * 0.12, y + s * (0.18 + l * 0.05));
      ctx.lineTo(x + s * 0.88, y + s * (0.18 + l * 0.05));
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    [[0.32, 0.28], [0.5, 0.2], [0.68, 0.25]].forEach(([nx, ny]) => {
      ctx.beginPath();
      ctx.ellipse(x + s * nx, y + s * ny, s * 0.03, s * 0.022, -0.35, 0, Math.PI * 2);
      ctx.fill();
    });
  },
  grass(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#2b6a33', '#173a1c');
    ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const px = x + s * (0.12 + i * 0.07);
      ctx.strokeStyle = i % 2 ? '#5fbf56' : '#8be06f';
      ctx.lineWidth = s * 0.025;
      ctx.beginPath();
      ctx.moveTo(px, y + s * 0.9);
      ctx.quadraticCurveTo(px + s * 0.03, y + s * 0.65, px + s * 0.05, y + s * (0.5 + hash(i) * 0.12));
      ctx.stroke();
    }
    ctx.fillStyle = '#86d9b3';
    ctx.beginPath();
    ctx.ellipse(x + s * 0.5, y + s * 0.5, s * 0.13, s * 0.12, 0, 0, Math.PI * 2);
    ctx.ellipse(x + s * 0.42, y + s * 0.36, s * 0.035, s * 0.08, -0.4, 0, Math.PI * 2);
    ctx.ellipse(x + s * 0.58, y + s * 0.36, s * 0.035, s * 0.08, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#16302a';
    ctx.beginPath();
    ctx.arc(x + s * 0.455, y + s * 0.5, s * 0.02, 0, Math.PI * 2);
    ctx.arc(x + s * 0.545, y + s * 0.5, s * 0.02, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8be06f';
    for (let i = 0; i < 6; i++) {
      const px = x + s * (0.38 + i * 0.05);
      ctx.beginPath();
      ctx.moveTo(px, y + s * 0.8);
      ctx.lineTo(px + s * 0.02, y + s * 0.58);
      ctx.stroke();
    }
  },
  ink(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#251e33', '#100d16');
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        ctx.fillStyle = (i + j) % 2 ? '#221b2e' : '#2b2238';
        roundPath(ctx, x + s * (0.06 + i * 0.22), y + s * (0.06 + j * 0.22), s * 0.2, s * 0.2, s * 0.03);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#e23b8f';
    ctx.beginPath();
    ctx.arc(x + s * 0.38, y + s * 0.44, s * 0.2, 0, Math.PI * 2);
    ctx.arc(x + s * 0.6, y + s * 0.58, s * 0.16, 0, Math.PI * 2);
    ctx.arc(x + s * 0.24, y + s * 0.66, s * 0.08, 0, Math.PI * 2);
    ctx.arc(x + s * 0.74, y + s * 0.34, s * 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff6fb3';
    ctx.beginPath();
    ctx.ellipse(x + s * 0.32, y + s * 0.36, s * 0.06, s * 0.035, -0.5, 0, Math.PI * 2);
    ctx.fill();
  },
  rings(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#18294a', '#050a18');
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 14; i++) ctx.fillRect(x + hash(i) * s, y + hash(i + 14) * s, 1.5, 1.5);
    [[0.24, 0.12, 0.55], [0.17, 0.08, 0.8], [0.1, 0.05, 1]].forEach(([rx, ry, a]) => {
      ctx.strokeStyle = `rgba(150,205,255,${a})`;
      ctx.lineWidth = s * 0.03;
      ctx.beginPath();
      ctx.ellipse(x + s * 0.5, y + s * 0.42, s * rx, s * ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.fillStyle = '#e9f0f8';
    ctx.beginPath();
    ctx.moveTo(x + s * 0.5, y + s * 0.62);
    ctx.lineTo(x + s * 0.64, y + s * 0.82);
    ctx.lineTo(x + s * 0.5, y + s * 0.78);
    ctx.lineTo(x + s * 0.36, y + s * 0.82);
    ctx.fill();
  },
  girders(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#f59a6b', '#fcd9a8');
    ctx.fillStyle = '#c76552';
    for (let i = 0; i < 6; i++) ctx.fillRect(x + i * s * 0.17, y + s * (0.6 - hash(i) * 0.2), s * 0.15, s);
    [['#c8452f', 0.78, 0.08], ['#c8452f', 0.58, 0.16], ['#f2c14e', 0.38, 0.26]].forEach(([c, gy, gx]) => {
      ctx.fillStyle = c;
      ctx.fillRect(x + s * gx, y + s * gy, s * (0.84 - gx), s * 0.06);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x + s * gx, y + s * gy, s * (0.84 - gx), s * 0.015);
    });
    ctx.fillStyle = '#9a5b2e';
    ctx.beginPath();
    ctx.arc(x + s * 0.55, y + s * 0.53, s * 0.05, 0, Math.PI * 2);
    ctx.fill();
  },
  flash(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#0d0c16', '#04040a');
    const g = ctx.createRadialGradient(x + s * 0.55, y + s * 0.45, 2, x + s * 0.55, y + s * 0.45, s * 0.32);
    g.addColorStop(0, 'rgba(255,230,180,0.7)');
    g.addColorStop(1, 'rgba(255,230,180,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = '#f4efe6';
    ctx.beginPath();
    ctx.arc(x + s * 0.55, y + s * 0.42, s * 0.12, Math.PI, 0);
    ctx.lineTo(x + s * 0.67, y + s * 0.6);
    ctx.lineTo(x + s * 0.43, y + s * 0.6);
    ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(x + s * 0.51, y + s * 0.42, s * 0.02, 0, Math.PI * 2);
    ctx.arc(x + s * 0.59, y + s * 0.42, s * 0.02, 0, Math.PI * 2);
    ctx.fill();
  },
  punches(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#2a1a28', '#0d0a10');
    ctx.fillStyle = '#2c5aa0';
    ctx.beginPath();
    ctx.moveTo(x + s * 0.2, y + s * 0.55); ctx.lineTo(x + s * 0.8, y + s * 0.55); ctx.lineTo(x + s, y + s); ctx.lineTo(x, y + s);
    ctx.fill();
    ctx.strokeStyle = '#d63a3a';
    ctx.lineWidth = s * 0.02;
    ctx.beginPath();
    ctx.moveTo(x + s * 0.18, y + s * 0.48); ctx.lineTo(x + s * 0.82, y + s * 0.48);
    ctx.stroke();
    ctx.fillStyle = '#d32020';
    ctx.beginPath();
    ctx.arc(x + s * 0.34, y + s * 0.36, s * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f6fd8';
    ctx.beginPath();
    ctx.arc(x + s * 0.64, y + s * 0.72, s * 0.15, 0, Math.PI * 2);
    ctx.fill();
    star(ctx, x + s * 0.52, y + s * 0.5, s * 0.08, '#ffe27a');
  },
  beat(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#2a1834', '#140e1a');
    ctx.fillStyle = 'rgba(242,193,78,0.25)';
    for (let i = 0; i < 5; i++) {
      const h = s * (0.15 + hash(i) * 0.3);
      ctx.fillRect(x + s * (0.08 + i * 0.05), y + s * 0.8 - h, s * 0.03, h);
      ctx.fillRect(x + s * (0.68 + i * 0.05), y + s * 0.8 - h, s * 0.03, h);
    }
    ctx.fillStyle = '#f2c14e';
    [0.22, 0.42].forEach((ny) => {
      ctx.beginPath();
      ctx.arc(x + s * 0.5, y + s * ny, s * 0.07, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = s * 0.035;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + s * 0.34, y + s * 0.66); ctx.lineTo(x + s * 0.66, y + s * 0.66);
    ctx.stroke();
  },
  prompts(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#f08a24', '#d7650f');
    ctx.save();
    ctx.translate(x + s / 2, y + s * 0.55);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, s, (i * Math.PI) / 4, (i * Math.PI) / 4 + Math.PI / 8);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = `900 ${Math.round(s * 0.36)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', x + s * 0.5, y + s * 0.5);
    ctx.textBaseline = 'alphabetic';
  },
  hill(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#8ccdf2', '#eef7e2');
    ctx.fillStyle = '#5f9f4f';
    ctx.beginPath();
    ctx.moveTo(x, y + s);
    ctx.lineTo(x, y + s * 0.85);
    ctx.quadraticCurveTo(x + s * 0.4, y + s * 0.6, x + s * 0.66, y + s * 0.3);
    ctx.lineTo(x + s * 0.74, y + s);
    ctx.fill();
    ctx.fillStyle = '#e8463a';
    ctx.beginPath();
    ctx.moveTo(x + s * 0.6, y + s * 0.28);
    ctx.quadraticCurveTo(x + s * 0.74, y + s * 0.14, x + s * 0.88, y + s * 0.28);
    ctx.quadraticCurveTo(x + s * 0.74, y + s * 0.22, x + s * 0.6, y + s * 0.28);
    ctx.fill();
    ctx.fillStyle = '#e9dcb2';
    ctx.fillRect(x + s * 0.78, y + s * 0.84, s * 0.18, s * 0.04);
  },
  boost(ctx, x, y, s) {
    tileBg(ctx, x, y, s, '#0b3a42', '#04161b');
    ctx.fillStyle = 'rgba(33,197,197,0.45)';
    ctx.fillRect(x, y + s * 0.2, s * 0.36, s * 0.45);
    ctx.fillRect(x + s * 0.64, y + s * 0.2, s * 0.36, s * 0.45);
    ctx.strokeStyle = '#21c5c5';
    ctx.lineWidth = s * 0.015;
    ctx.strokeRect(x, y + s * 0.2, s * 0.36, s * 0.45);
    ctx.strokeRect(x + s * 0.64, y + s * 0.2, s * 0.36, s * 0.45);
    ctx.fillStyle = '#d7f6f3';
    ctx.beginPath();
    ctx.moveTo(x + s * 0.5, y + s * 0.6);
    ctx.lineTo(x + s * 0.66, y + s * 0.8);
    ctx.lineTo(x + s * 0.34, y + s * 0.8);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,255,245,0.8)';
    ctx.beginPath();
    ctx.moveTo(x + s * 0.46, y + s * 0.8);
    ctx.lineTo(x + s * 0.54, y + s * 0.8);
    ctx.lineTo(x + s * 0.5, y + s * 0.95);
    ctx.fill();
  },
};

export function paintTile(ctx, id, x, y, size, title = false) {
  ctx.save();
  roundPath(ctx, x, y, size, size, size * 0.06);
  ctx.clip();
  (MOTIFS[id] || MOTIFS.run)(ctx, x, y, size);
  if (title) {
    // box-art title along the bottom
    const game = FRAGMENTS.find((g) => g.id === id);
    if (game) {
      const band = ctx.createLinearGradient(x, y + size * 0.62, x, y + size);
      band.addColorStop(0, 'rgba(0,0,0,0)');
      band.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = band;
      ctx.fillRect(x, y + size * 0.62, size, size * 0.38);
      const words = game.name.toUpperCase();
      let fs = size * 0.13;
      ctx.font = `900 ${fs}px ${FONT}`;
      while (ctx.measureText(words).width > size * 0.86 && fs > 8) {
        fs -= 1;
        ctx.font = `900 ${fs}px ${FONT}`;
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.lineJoin = 'round';
      ctx.lineWidth = fs * 0.28;
      ctx.strokeStyle = game.swatch;
      ctx.strokeText(words, x + size * 0.07, y + size * 0.91);
      ctx.lineWidth = fs * 0.12;
      ctx.strokeStyle = '#111';
      ctx.strokeText(words, x + size * 0.07, y + size * 0.91);
      ctx.fillStyle = '#fff';
      ctx.fillText(words, x + size * 0.07, y + size * 0.91);
    }
  }
  const gloss = ctx.createLinearGradient(x, y, x, y + size * 0.5);
  gloss.addColorStop(0, 'rgba(255,255,255,0.18)');
  gloss.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(x, y, size, size * 0.5);
  ctx.restore();
}

function batteryPath(ctx, x, y, h) {
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = h * 0.12;
  roundPath(ctx, x, y, h * 2, h, h * 0.18);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.fillRect(x + h * 2.1, y + h * 0.3, h * 0.16, h * 0.4);
  ctx.fillRect(x + h * 0.22, y + h * 0.22, h * 1.3, h * 0.56);
}

// The picture on the glass: the same home screen the tap opens. No wordmark.
export function paintGlass(ctx, w, h) {
  const bg = ctx.createRadialGradient(w / 2, h * 0.35, 10, w / 2, h * 0.35, w * 0.7);
  bg.addColorStop(0, '#36363a');
  bg.addColorStop(1, '#262629');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const u = h / 100;
  // avatars
  [['#ff5a3c', 'S'], ['#2a1b3d', ''], ['#14324a', '']].forEach(([c, t], i) => {
    const ax = w * 0.045 + i * 6.2 * u;
    const ay = 9 * u;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ax, ay, 2.9 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(ax, ay, 2.5 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (t) {
      ctx.font = `800 ${Math.round(2.6 * u)}px ${FONT}`;
      ctx.fillText(t, ax, ay + 0.2 * u);
    } else if (i === 1) {
      ctx.fillStyle = '#c9752e';
      ctx.beginPath();
      ctx.ellipse(ax, ay + 0.6 * u, 1.1 * u, 1.4 * u, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#9fe6ff';
      roundPath(ctx, ax - 1.3 * u, ay - 1 * u, 2.6 * u, 2.2 * u, 0.5 * u);
      ctx.fill();
    }
  });
  // clock and battery
  const now = new Date();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'right';
  ctx.font = `500 ${Math.round(4.2 * u)}px ${FONT}`;
  ctx.fillText(`${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`, w * 0.88, 9.4 * u);
  batteryPath(ctx, w * 0.905, 7.6 * u, 3.4 * u);
  // the row of tiles, from the left; the first is selected
  const size = 30 * u;
  const gap = 1.8 * u;
  const y = 30 * u;
  for (let i = 0; i < 5; i++) {
    const tx = w * 0.06 + i * (size + gap);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundPath(ctx, tx + 0.6 * u, y + 1.4 * u, size, size, 0.8 * u);
    ctx.fill();
    paintTile(ctx, FRAGMENTS[i].id, tx, y, size, true);
    if (i === 0) {
      ctx.strokeStyle = '#2fd4ff';
      ctx.lineWidth = 1.2 * u;
      ctx.shadowColor = '#2fd4ff';
      ctx.shadowBlur = 2.5 * u;
      roundPath(ctx, tx - 1.3 * u, y - 1.3 * u, size + 2.6 * u, size + 2.6 * u, 1.4 * u);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#2fd4ff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `500 ${Math.round(3.6 * u)}px ${FONT}`;
      ctx.fillText(FRAGMENTS[0].name, tx + size / 2 + 2 * u, y - 4.2 * u);
      ctx.fillRect(tx + size / 2 - ctx.measureText(FRAGMENTS[0].name).width / 2 - 1.8 * u, y - 7.3 * u, 2 * u, 2.8 * u);
    }
  }
  // the dock
  const dw = 62 * u;
  const dx = (w - dw) / 2;
  const dy = 72 * u;
  ctx.fillStyle = '#3a3a3e';
  roundPath(ctx, dx, dy, dw, 11 * u, 5.5 * u);
  ctx.fill();
  ['#e60012', '#ff8a3d', '#3ddc84', '#ff5a6a', '#3fa9ff', '#ffffff'].forEach((c, i) => {
    const cx = dx + 7 * u + i * 9.6 * u;
    const cy = dy + 5.5 * u;
    if (i === 0) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.6 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
    } else ctx.strokeStyle = c;
    ctx.lineWidth = 0.55 * u;
    roundPath(ctx, cx - 1.6 * u, cy - 1.6 * u, 3.2 * u, 3.2 * u, 0.5 * u);
    ctx.stroke();
  });
  // controller glyph and button hints
  ctx.fillStyle = '#3ddc84';
  ctx.fillRect(w * 0.04, 88 * u, 1.1 * u, 1.1 * u);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (let k = 1; k < 4; k++) ctx.fillRect(w * 0.04 + k * 1.7 * u, 88 * u, 1.1 * u, 1.1 * u);
  ctx.fillStyle = '#fff';
  roundPath(ctx, w * 0.04, 90.5 * u, 7 * u, 4.4 * u, 2 * u);
  ctx.fill();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `500 ${Math.round(3.6 * u)}px ${FONT}`;
  [['A', 'Start'], ['+', 'Records']].forEach(([key, word], i) => {
    const bx = w * 0.95 - i * w * 0.15;
    ctx.fillStyle = '#fff';
    ctx.fillText(word, bx, 94.5 * u);
    const cx = bx - ctx.measureText(word).width - 3 * u;
    ctx.beginPath();
    ctx.arc(cx, 93.3 * u, 2.4 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#262629';
    ctx.textAlign = 'center';
    ctx.font = `800 ${Math.round(2.8 * u)}px ${FONT}`;
    ctx.fillText(key, cx, 94.4 * u);
    ctx.textAlign = 'right';
    ctx.font = `500 ${Math.round(3.6 * u)}px ${FONT}`;
  });
}

function iconMetric() {
  const w = window.innerWidth;
  if (w <= 760) return { icon: 150, gap: 12, pad: 20 };
  if (w <= 1100) return { icon: 200, gap: 14, pad: 36 };
  return { icon: 232, gap: 16, pad: 52 };
}

function Tile({ id, size }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(2, Math.round(size * dpr));
    canvas.height = Math.max(2, Math.round(size * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintTile(ctx, id, 0, 0, size, true);
  }, [id, size]);
  return <canvas ref={ref} className="home-tile" aria-hidden="true" />;
}

const STAR_PATH = 'M0 -11 L3.2 -3.6 L11 -3.4 L5 1.8 L6.8 9.6 L0 5.4 L-6.8 9.6 L-5 1.8 L-11 -3.4 L-3.2 -3.6 Z';

function Stars({ n, size = 14 }) {
  return (
    <span className="arc-stars" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <svg key={i} viewBox="-12 -12 24 24" width={size} height={size} className={i < n ? 'on' : ''} aria-hidden="true">
          <path d={STAR_PATH} />
        </svg>
      ))}
    </span>
  );
}

function Key({ k }) {
  return <span className={`arc-kbd arc-kbd-${k.toLowerCase()}`}>{k}</span>;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(id);
  }, []);
  return `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
}

// Profile pictures: three small original illustrations.
function Avatar({ kind }) {
  return (
    <span className={`home-avatar home-avatar-${kind}`} aria-hidden="true">
      <svg viewBox="0 0 40 40">
        {kind === 's' && (
          <>
            <circle cx="20" cy="20" r="20" fill="url(#avS)" />
            <defs><linearGradient id="avS" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff5a3c" /><stop offset="1" stopColor="#f2a03a" /></linearGradient></defs>
            <text x="20" y="27" textAnchor="middle" fontSize="20" fontWeight="800" fill="#fff" fontFamily="Segoe UI, Arial, sans-serif">S</text>
          </>
        )}
        {kind === 'violin' && (
          <>
            <circle cx="20" cy="20" r="20" fill="#2a1b3d" />
            <ellipse cx="20" cy="24" rx="7" ry="8" fill="#c9752e" />
            <ellipse cx="20" cy="16" rx="5" ry="5.5" fill="#d98a3a" />
            <rect x="19" y="5" width="2" height="12" fill="#3a2414" />
            <path d="M13 31 L29 9" stroke="#f4efe6" strokeWidth="1.6" />
          </>
        )}
        {kind === 'bot' && (
          <>
            <circle cx="20" cy="20" r="20" fill="#14324a" />
            <rect x="11" y="13" width="18" height="15" rx="4" fill="#9fe6ff" />
            <circle cx="16.5" cy="20" r="2.2" fill="#14324a" />
            <circle cx="23.5" cy="20" r="2.2" fill="#14324a" />
            <rect x="19" y="7" width="2" height="6" fill="#9fe6ff" />
            <circle cx="20" cy="7" r="2" fill="#ff5a5a" />
          </>
        )}
      </svg>
    </span>
  );
}

const DOCK = [
  { id: 'shuffle', label: 'Surprise me' },
  { id: 'records', label: 'Records' },
  { id: 'controls', label: 'Controls' },
  { id: 'sound', label: 'Sound' },
  { id: 'theme', label: 'Light / dark' },
  { id: 'power', label: 'Close' },
];

function DockIcon({ id, muted, light }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (id === 'shuffle') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path {...p} d="M3 7h3.5c2 0 3 1 4.2 3l1.6 3c1.1 2 2.2 3 4.2 3H21 M18 13l3 3-3 3 M3 17h3.5c1.4 0 2.3-.5 3.1-1.5 M14.4 8.5c.8-1 1.7-1.5 3.1-1.5H21 M18 4l3 3-3 3" />
      </svg>
    );
  }
  if (id === 'records') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path {...p} d="M8 4h8v5a4 4 0 0 1-8 0z M8 6H5v1.5A3 3 0 0 0 8 10.5 M16 6h3v1.5a3 3 0 0 1-3 3 M12 13v4 M8.5 20h7 M10 17h4v3h-4z" />
      </svg>
    );
  }
  if (id === 'controls') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path {...p} d="M7 8h10a4.5 4.5 0 0 1 4.4 5.4l-.8 3.6a2 2 0 0 1-3.5.8L15.5 16h-7l-1.6 1.8a2 2 0 0 1-3.5-.8l-.8-3.6A4.5 4.5 0 0 1 7 8z M7.5 11v3 M6 12.5h3" />
        <circle cx="16" cy="11.5" r="1" fill="currentColor" />
        <circle cx="17.8" cy="13.6" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (id === 'sound') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path {...p} d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
        {muted ? <path {...p} d="M16 9.5l5 5 M21 9.5l-5 5" /> : <path {...p} d="M15.5 9a4.2 4.2 0 0 1 0 6 M18.2 6.5a8 8 0 0 1 0 11" />}
      </svg>
    );
  }
  if (id === 'theme') {
    return light ? (
      <svg viewBox="0 0 24 24" aria-hidden="true"><path {...p} d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
    ) : (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle {...p} cx="12" cy="12" r="4" />
        <path {...p} d="M12 2.5v2.5 M12 19v2.5 M2.5 12H5 M19 12h2.5 M5.3 5.3l1.8 1.8 M16.9 16.9l1.8 1.8 M5.3 18.7l1.8-1.8 M16.9 7.1l1.8-1.8" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path {...p} d="M12 3v8 M7.2 6.2a7.5 7.5 0 1 0 9.6 0" />
    </svg>
  );
}

function Sheet({ title, onClose, children }) {
  return (
    <div className="home-sheet" role="dialog" aria-label={title} onClick={onClose}>
      <div className="home-sheet-card" onClick={(e) => e.stopPropagation()}>
        <div className="home-sheet-head">
          <h3>{title}</h3>
          <button type="button" className="home-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Home({ index, setIndex, onStart, onClose, best, lastPlayed, light, setLight }) {
  const [metric, setMetric] = useState(iconMetric);
  const [muted, setMuted] = useState(() => !!window.__psan_muted);
  const [zone, setZone] = useState('row');
  const [dockI, setDockI] = useState(0);
  const [sheet, setSheet] = useState(null);
  const drag = useRef(null);
  const skipClick = useRef(false);
  const wheel = useRef(0);
  const clock = useClock();
  const item = FRAGMENTS[index];
  const mine = best[item.id];
  const cleared = FRAGMENTS.filter((g) => best[g.id]).length;
  const starsAll = FRAGMENTS.reduce((n, g) => n + (best[g.id]?.stars || 0), 0);

  useEffect(() => {
    const onResize = () => setMetric(iconMetric());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const go = (d) => {
    setIndex((i) => {
      const n = Math.max(0, Math.min(FRAGMENTS.length - 1, i + d));
      if (n !== i) SFX.move();
      return n;
    });
  };
  const start = (g) => { SFX.select(); onStart(g); };
  const close = () => { SFX.back(); onClose(); };
  const act = (id) => {
    if (id === 'shuffle') {
      let n = index;
      while (n === index) n = Math.floor(Math.random() * FRAGMENTS.length);
      SFX.move();
      setIndex(n);
      setZone('row');
      setTimeout(() => start(FRAGMENTS[n]), 450);
    } else if (id === 'records' || id === 'controls') {
      SFX.select();
      setSheet(id);
    } else if (id === 'sound') {
      window.__psan_muted = !window.__psan_muted;
      setMuted(!!window.__psan_muted);
      if (!window.__psan_muted) SFX.select();
    } else if (id === 'theme') {
      SFX.move();
      setLight(!light);
    } else close();
  };

  // Keys: left/right move along the row (or the dock), down/up switch between them.
  const keys = useRef(null);
  const onKey = (e) => {
    const k = e.key.toLowerCase();
    const back = k === 'escape' || k === 'x' || k === 'b' || k === 'backspace' || k === 'k';
    const ok = k === 'enter' || k === ' ' || k === 'a' || k === 'z';
    if (sheet) {
      if (back || ok) { e.preventDefault(); SFX.back(); setSheet(null); }
      return;
    }
    if (back) { e.preventDefault(); close(); return; }
    if (e.repeat && !k.startsWith('arrow')) return;
    if (k === 'arrowdown' && zone === 'row') { e.preventDefault(); SFX.move(); setZone('dock'); return; }
    if (k === 'arrowup' && zone === 'dock') { e.preventDefault(); SFX.move(); setZone('row'); return; }
    if (k === 'arrowleft' || k === 'arrowright') {
      e.preventDefault();
      const d = k === 'arrowleft' ? -1 : 1;
      if (zone === 'row') go(d);
      else setDockI((i) => { const n = Math.max(0, Math.min(DOCK.length - 1, i + d)); if (n !== i) SFX.move(); return n; });
      return;
    }
    if (ok) {
      e.preventDefault();
      if (zone === 'row') start(item);
      else act(DOCK[dockI].id);
    }
  };
  useEffect(() => { keys.current = onKey; });
  useEffect(() => {
    const on = (e) => keys.current?.(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const step = metric.icon + metric.gap;
  // The selected tile sits second from the left once the row starts to scroll.
  const shift = Math.max(0, Math.min(index - 1, FRAGMENTS.length - 3)) * step;

  return (
    <div className={`arc-home${light ? ' is-light' : ''}`}>
      <header className="home-top">
        <div className="home-users">
          <Avatar kind="s" />
          <Avatar kind="violin" />
          <Avatar kind="bot" />
        </div>
        <div className="home-status">
          <span className="home-clock">{clock}</span>
          <svg className="home-wifi" viewBox="0 0 24 18" aria-hidden="true">
            <path d="M12 16.5 l-2.4 -2.6 a3.4 3.4 0 0 1 4.8 0z M5.6 9.6 a9 9 0 0 1 12.8 0 l-1.8 2 a6.4 6.4 0 0 0 -9.2 0z M1.5 5.4 a15 15 0 0 1 21 0 l-1.8 2 a12.4 12.4 0 0 0 -17.4 0z" fill="currentColor" />
          </svg>
          <svg className="home-battery" viewBox="0 0 30 14" aria-hidden="true">
            <rect x="1" y="1" width="25" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <rect x="27" y="4.5" width="2" height="5" rx="1" fill="currentColor" />
            <rect x="3.2" y="3.2" width="12" height="7.6" rx="1.2" fill="currentColor" />
          </svg>
        </div>
      </header>

      <div
        className="home-stage"
        onPointerDown={(e) => { drag.current = e.clientX; }}
        onPointerUp={(e) => {
          if (drag.current == null) return;
          const dx = e.clientX - drag.current;
          drag.current = null;
          if (Math.abs(dx) > 48) {
            skipClick.current = true;
            const n = Math.max(1, Math.round(Math.abs(dx) / step));
            go(dx > 0 ? -n : n);
          }
        }}
        onPointerCancel={() => { drag.current = null; }}
        onWheel={(e) => {
          wheel.current += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          if (Math.abs(wheel.current) > 60) {
            go(wheel.current > 0 ? 1 : -1);
            wheel.current = 0;
          }
        }}
      >
        <div className="home-row" style={{ transform: `translateX(${metric.pad - shift}px)`, gap: `${metric.gap}px` }}>
          {FRAGMENTS.map((game, idx) => {
            const b = best[game.id];
            const on = idx === index;
            return (
              <button
                type="button"
                key={game.id}
                className={`home-slot${on ? ' is-on' : ''}${on && zone === 'row' ? ' is-focus' : ''}`}
                style={{ width: metric.icon, height: metric.icon }}
                onClick={() => {
                  if (skipClick.current) { skipClick.current = false; return; }
                  setZone('row');
                  if (on) start(game); else { SFX.move(); setIndex(idx); }
                }}
                aria-label={`${game.name}${b ? `, best ${b.stars} of 3 stars` : ''}`}
                aria-current={on ? 'true' : undefined}
              >
                {on && (
                  <span className="home-name">
                    <span className="home-name-icon" style={{ background: game.swatch }} aria-hidden="true" />
                    {game.name}
                  </span>
                )}
                <Tile id={game.id} size={metric.icon} />
                {lastPlayed === game.id && <span className="home-playing">Playing</span>}
                {b && <span className="home-badge"><Stars n={b.stars} size={12} /></span>}
              </button>
            );
          })}
        </div>
      </div>

      <p className={`home-line${zone === 'dock' ? ' is-hidden' : ''}`}>
        {item.line}
        {mine ? <span className="home-best"><Stars n={mine.stars} size={13} /> {fmtTime(mine.time)}</span> : null}
      </p>

      <nav className="home-dock" aria-label="Menu">
        {DOCK.map((d, i) => (
          <button
            type="button"
            key={d.id}
            className={`home-dock-btn home-dock-${d.id}${zone === 'dock' && i === dockI ? ' is-focus' : ''}`}
            onClick={() => { setZone('dock'); setDockI(i); act(d.id); }}
            onMouseEnter={() => setDockI(i)}
            aria-label={d.id === 'sound' ? (muted ? 'Sound on' : 'Sound off') : d.label}
            aria-pressed={d.id === 'sound' ? !muted : d.id === 'theme' ? light : undefined}
          >
            <DockIcon id={d.id} muted={muted} light={light} />
            <span className="home-dock-tip" aria-hidden="true">{d.id === 'sound' ? (muted ? 'Sound off' : 'Sound on') : d.label}</span>
          </button>
        ))}
      </nav>

      <footer className="home-foot">
        <div className="home-pad" aria-hidden="true">
          <span className="home-lamps"><i className="on" /><i /><i /><i /></span>
          <svg viewBox="0 0 36 24">
            <path d="M9 3h18a8 8 0 0 1 7.8 9.6l-1.4 6.2a3.4 3.4 0 0 1-6 1.4L24.6 17H11.4l-2.8 3.2a3.4 3.4 0 0 1-6-1.4L1.2 12.6A8 8 0 0 1 9 3z" fill="currentColor" />
            <path d="M9 8v6 M6 11h6" stroke="var(--home-bg, #2b2b2e)" strokeWidth="2" strokeLinecap="round" />
            <circle cx="25.5" cy="9.5" r="1.7" fill="var(--home-bg, #2b2b2e)" />
            <circle cx="28.8" cy="12.8" r="1.7" fill="var(--home-bg, #2b2b2e)" />
          </svg>
        </div>
        <div className="home-legend">
          <button type="button" className="home-legend-btn" onClick={() => { SFX.select(); setSheet('records'); }}>
            <Key k="+" /> Records
          </button>
          <button type="button" className="home-legend-btn" onClick={close}><Key k="B" /> Close</button>
          <button type="button" className="home-legend-btn" onClick={() => (zone === 'dock' ? act(DOCK[dockI].id) : start(item))}><Key k="A" /> Start</button>
        </div>
      </footer>

      {sheet === 'records' && (
        <Sheet title="Records" onClose={() => { SFX.back(); setSheet(null); }}>
          <p className="home-sheet-sub">{cleared} of {FRAGMENTS.length} cleared · {starsAll} of {FRAGMENTS.length * 3} stars</p>
          <div className="home-progress-bar"><span style={{ width: `${(starsAll / (FRAGMENTS.length * 3)) * 100}%` }} /></div>
          <ul className="home-records">
            {FRAGMENTS.map((g) => {
              const b = best[g.id];
              return (
                <li key={g.id}>
                  <span className="home-rec-dot" style={{ background: g.swatch }} aria-hidden="true" />
                  <span className="home-rec-name">{g.name}</span>
                  {b ? <><Stars n={b.stars} size={13} /><span className="home-rec-time">{fmtTime(b.time)}</span></> : <span className="home-rec-none">not played</span>}
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}
      {sheet === 'controls' && (
        <Sheet title="Controls" onClose={() => { SFX.back(); setSheet(null); }}>
          <ul className="home-controls">
            <li><span><Key k="←" /><Key k="→" /><Key k="↑" /><Key k="↓" /></span>move, steer, choose</li>
            <li><span><Key k="A" /></span>Space, Z, Enter — jump, act, confirm</li>
            <li><span><Key k="B" /></span>X or Backspace — back, pause</li>
            <li><span><Key k="Esc" /></span>pause a game</li>
            <li><span><Key k="↓" /></span>on this screen, the menu below the games</li>
          </ul>
          <p className="home-sheet-sub">On a phone or tablet the controllers appear on screen. Many games also take a tap or drag on the picture.</p>
        </Sheet>
      )}
    </div>
  );
}

function blankInput() {
  return {
    left: false, right: false, up: false, down: false, a: false, b: false,
    pointer: false, px: LW / 2, py: LH / 2,
    justLeft: false, justRight: false, justUp: false, justDown: false,
    justA: false, justB: false, justPointer: false,
    _left: false, _right: false, _up: false, _down: false, _a: false, _b: false, _p: false,
    key: { left: false, right: false, up: false, down: false, a: false, b: false },
    pad: { left: false, right: false, up: false, down: false, a: false, b: false },
  };
}

function sync(inp) {
  inp.left = inp.key.left || inp.pad.left;
  inp.right = inp.key.right || inp.pad.right;
  inp.up = inp.key.up || inp.pad.up;
  inp.down = inp.key.down || inp.pad.down;
  inp.a = inp.key.a || inp.pad.a;
  inp.b = inp.key.b || inp.pad.b;
}

function edge(inp) {
  sync(inp);
  inp.justLeft = inp.left && !inp._left;
  inp.justRight = inp.right && !inp._right;
  inp.justUp = inp.up && !inp._up;
  inp.justDown = inp.down && !inp._down;
  inp.justA = inp.a && !inp._a;
  inp.justB = inp.b && !inp._b;
  inp.justPointer = inp.pointer && !inp._p;
  inp._left = inp.left;
  inp._right = inp.right;
  inp._up = inp.up;
  inp._down = inp.down;
  inp._a = inp.a;
  inp._b = inp.b;
  inp._p = inp.pointer;
}

const KEYMAP = {
  arrowleft: 'left', arrowright: 'right', d: 'right',
  arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down',
  ' ': 'a', a: 'a', z: 'a', j: 'a', enter: 'a',
  x: 'b', k: 'b', b: 'b', backspace: 'b',
};

const TOUCH = () => window.matchMedia('(hover: none) and (pointer: coarse), (max-width: 760px)').matches;

function Play({ game, onBack }) {
  const canvasRef = useRef(null);
  const input = useRef(blankInput());
  const stateRef = useRef(null);
  const view = useRef({ s: 1, ox: 0, oy: 0, dpr: 1 });
  const pausedRef = useRef(false);
  const restart = useRef(false);
  const [paused, setPaused] = useState(false);
  const [touch] = useState(TOUCH);

  const setPause = (v) => {
    pausedRef.current = v;
    setPaused(v);
    SFX.pause();
    // drop held keys so nothing sticks across the pause
    Object.keys(input.current.key).forEach((k) => { input.current.key[k] = false; });
    Object.keys(input.current.pad).forEach((k) => { input.current.pad[k] = false; });
    input.current.pointer = false;
  };
  const leave = () => { SFX.back(); onBack(); };
  // B: home from a card or the pause menu, otherwise pause.
  const pressB = () => {
    const st = stateRef.current;
    if (pausedRef.current || (st && (st.over || st.mode === 'lost'))) leave();
    else setPause(true);
  };
  const pressB_ = useRef(null);
  useEffect(() => { pressB_.current = pressB; });

  useEffect(() => {
    const down = (e) => {
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') {
        e.preventDefault();
        setPause(!pausedRef.current);
        return;
      }
      const btn = KEYMAP[k];
      if (!btn) return;
      if (btn === 'b') {
        e.preventDefault();
        if (!e.repeat) pressB_.current?.();
        return;
      }
      if (pausedRef.current) {
        if (btn === 'a' && !e.repeat) { e.preventDefault(); setPause(false); }
        return;
      }
      input.current.key[btn] = true;
      if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    };
    const up = (e) => {
      const btn = KEYMAP[e.key.toLowerCase()];
      if (btn) input.current.key[btn] = false;
    };
    const blur = () => { if (!pausedRef.current) setPause(true); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    FX.reset();
    let state = game.create();
    stateRef.current = state;
    let raf = 0;
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.034, (now - last) / 1000);
      last = now;
      if (restart.current) {
        restart.current = false;
        FX.reset();
        state = game.create();
      }
      edge(input.current);
      if (!pausedRef.current) {
        if (FX.freezeT > 0) FX.freezeT -= dt;
        else state = game.step(state, input.current, dt);
        FX.update(dt);
      }
      stateRef.current = state;
      // Letterbox: one uniform scale, centred, so nothing is stretched.
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const bw = Math.max(2, Math.round(rect.width * dpr));
      const bh = Math.max(2, Math.round(rect.height * dpr));
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      const sc = Math.min(bw / LW, bh / LH);
      const ox = (bw - LW * sc) / 2;
      const oy = (bh - LH * sc) / 2;
      view.current = { s: sc, ox, oy, dpr };
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, bw, bh);
      ctx.setTransform(sc, 0, 0, sc, ox, oy);
      ctx.save();
      roundPath(ctx, 0, 0, LW, LH, 14);
      ctx.clip();
      const [sx, sy] = pausedRef.current ? [0, 0] : FX.offset();
      ctx.save();
      ctx.translate(sx, sy);
      game.draw(ctx, state);
      FX.draw(ctx);
      ctx.restore();
      ctx.restore();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [game]);

  const toLogical = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const v = view.current;
    input.current.px = (((e.clientX - rect.left) * v.dpr) - v.ox) / v.s;
    input.current.py = (((e.clientY - rect.top) * v.dpr) - v.oy) / v.s;
  };

  return (
    <div className="arc-play">
      <div className="arc-play-top">
        <button type="button" className="arc-back" onClick={leave}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 L8 12 L15 19" /></svg> Home
        </button>
        <div className="arc-play-title">
          <span className="arc-play-dot" style={{ background: game.swatch }} aria-hidden="true" />
          {game.name}
        </div>
        <button type="button" className="arc-pause-btn" onClick={() => setPause(!paused)} aria-label={paused ? 'Resume' : 'Pause'}>
          {paused
            ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5 L19 12 L8 19 Z" fill="currentColor" stroke="none" /></svg>
            : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5 v14 M16 5 v14" /></svg>}
        </button>
      </div>
      <div className="arc-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="arc-canvas"
          aria-label={`${game.name}. ${game.hint}`}
          onPointerDown={(e) => {
            if (pausedRef.current) return;
            toLogical(e);
            input.current.pointer = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={toLogical}
          onPointerUp={() => { input.current.pointer = false; }}
          onPointerCancel={() => { input.current.pointer = false; }}
        />
        {paused && (
          <div className="arc-pause" role="dialog" aria-label="Paused">
            <div className="arc-pause-card">
              <h3>Paused</h3>
              <p>{game.hint}</p>
              <button type="button" className="arc-pause-main" onClick={() => setPause(false)} autoFocus>Resume</button>
              <button type="button" onClick={() => { restart.current = true; setPause(false); }}>Restart</button>
              <button type="button" onClick={leave}>Home</button>
            </div>
          </div>
        )}
      </div>
      {touch ? (
        <Pad input={input} onB={() => pressB_.current?.()} />
      ) : (
        <div className="arc-legend" aria-hidden="true">
          <span><Key k="←" /><Key k="→" /> move</span>
          <span><Key k="A" /> space / Z</span>
          <span><Key k="B" /> X · home</span>
          <span><Key k="Esc" /> pause</span>
        </div>
      )}
    </div>
  );
}

function Pad({ input, onB }) {
  const bind = (name) => ({
    onPointerDown: (e) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      input.current.pad[name] = true;
    },
    onPointerUp: () => { input.current.pad[name] = false; },
    onPointerCancel: () => { input.current.pad[name] = false; },
    onContextMenu: (e) => e.preventDefault(),
  });
  return (
    <div className="arc-pad">
      <div className="arc-pad-half arc-pad-l">
        <div className="arc-pad-cluster" aria-hidden="true">
          <button type="button" className="arc-key arc-up" {...bind('up')}>▲</button>
          <button type="button" className="arc-key arc-left" {...bind('left')}>◀</button>
          <button type="button" className="arc-key arc-down" {...bind('down')}>▼</button>
          <button type="button" className="arc-key arc-right" {...bind('right')}>▶</button>
        </div>
      </div>
      <div className="arc-pad-half arc-pad-r">
        <div className="arc-ab">
          <button type="button" className="arc-key arc-b" onPointerDown={(e) => { e.preventDefault(); onB(); }}>B</button>
          <button type="button" className="arc-key arc-a" {...bind('a')}>A</button>
        </div>
      </div>
    </div>
  );
}

const THEME_KEY = 'psan-arcade-theme';

export default function SwitchArcade({ onClose }) {
  const [game, setGame] = useState(null);
  const [index, setIndex] = useState(0);
  const [best, setBest] = useState(loadBest);
  const [lastPlayed, setLastPlayed] = useState(null);
  const [light, setLightState] = useState(() => {
    try { return localStorage.getItem(THEME_KEY) === 'light'; } catch { return false; }
  });
  const setLight = (v) => {
    setLightState(v);
    try { localStorage.setItem(THEME_KEY, v ? 'light' : 'dark'); } catch { /* private mode */ }
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  return createPortal(
    <div className="arc-shell" role="dialog" aria-modal="true" aria-label="Game selection">
      <div className={`arc-panel${light && !game ? ' is-light' : ''}`}>
        {game ? (
          <Play game={game} onBack={() => { setBest(loadBest()); setGame(null); }} />
        ) : (
          <Home
            index={index}
            setIndex={setIndex}
            onStart={(g) => { setLastPlayed(g.id); setGame(g); }}
            onClose={onClose}
            best={best}
            lastPlayed={lastPlayed}
            light={light}
            setLight={setLight}
          />
        )}
      </div>
    </div>,
    document.body,
  );
}
