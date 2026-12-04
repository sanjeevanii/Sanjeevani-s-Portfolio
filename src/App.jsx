import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import './index.css';
import { createViolin } from './chladni-three.js';
import QuantumIntro from './QuantumIntro.jsx';
import QuantumIntroLite from './QuantumIntroLite.jsx';
import DemoModal from './DemoModal.jsx';
import CursorTrail from './CursorTrail.jsx';
import FluidBackground from './components/FluidBackground.jsx';
import { pickIntro, markIntroSeen } from './introShared.js';
import ProjectGrid from './components/ProjectGrid.jsx';
import LazyOnView from './components/LazyOnView.jsx';

// Heavy ML demos load only when the user opens one — keeps the initial bundle lean.
const PrivacyBertDemo = lazy(() => import('./demos/PrivacyBertDemo.jsx'));
const YoloDemo        = lazy(() => import('./demos/YoloDemo.jsx'));
const RoboWarsGame    = lazy(() => import('./components/RoboWarsGame.jsx'));
const RhythmGame      = lazy(() => import('./components/RhythmGame.jsx'));
// Below-the-fold pieces live in their own chunks so the first load stays lean.
const ConstellationMap = lazy(() => import('./components/ConstellationMap.jsx'));
const StarWarsBattle   = lazy(() => import('./components/StarWarsBattle.jsx'));
const NintendoSwitch   = lazy(() => import('./components/NintendoSwitch.jsx'));
const SolarBot         = lazy(() => import('./components/SolarBot.jsx'));
// The six card scenes (plate, Bloch, fork, neural, vision, quantum field) —
// fetched once, when the first of them nears the viewport.
let cardScenesPromise = null;
const loadCardScenes = () => (cardScenesPromise ??= import('./cardScenes.js'));

// Design-time tweak panel (a host "edit mode" protocol). Development builds
// only: in production it is dead code — and for 3 s after load it reset the
// strings to the default style, overriding a returning visitor's theme.
const ChladniTweaks = import.meta.env.DEV ? lazy(() => import('./ChladniTweaks.jsx')) : null;

// ── Intro selection (see pickIntro in introShared.js) ──
// Desktops and laptops with a real GPU → the cinematic WebGL intro.
// Phones and software-rendered GPUs → the 2-D constellation intro.
// Reduced motion → no intro. Returning visitors → a ~2-3s short cut.
function CertificateLink({ href, filename, noteId }) {
  const [missing, setMissing] = useState(false);

  async function onClick(e) {
    e.preventDefault();
    setMissing(false);
    try {
      const res = await fetch(href, { cache: 'no-store' });
      const type = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !type.includes('pdf')) {
        setMissing(true);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      setMissing(true);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.7rem', marginTop: '1.5rem' }}>
      <a
        href={href}
        download={filename}
        className="try-pill cert-pill"
        onClick={onClick}
        aria-describedby={missing ? noteId : undefined}
      >
        <span className="try-pill-dot" aria-hidden="true" />
        download certificate
      </a>
      {missing && (
        <span id={noteId} className="lab" role="status" style={{ fontSize: '11px', letterSpacing: '0.12em', textTransform: 'uppercase', opacity: 0.75 }}>
          Certificate not uploaded yet.
        </span>
      )}
    </div>
  );
}

function mediaFlags() {
  return {
    phone: window.matchMedia('(max-width: 767px)').matches,
    reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
}
const IS_PHONE = mediaFlags().phone;
const REDUCE_MOTION = mediaFlags().reduce;

// Per-theme look of the 3-D violin (strings, bloom, backdrop).
function styleViolin(host, theme, jedi) {
  if (!host || !host.__setStringStyle) return;
  if (jedi) {
    // Jedi mode overrides theme — saber blades, deep space backdrop
    host.__setStringStyle({ palette: 'saber', emissive: 1.2, radiusMul: 2.4, bgHex: 0x000610 });
  } else if (theme === 'concert')  host.__setStringStyle({ palette: 'default', emissive: 0.0, radiusMul: 1.0, bgHex: 0x1a0e05 });
  else if (theme === 'quantum')   host.__setStringStyle({ palette: 'neon',    emissive: 0.8, radiusMul: 1.5, bgHex: 0x020508 });
  else if (theme === 'blueprint') host.__setStringStyle({ palette: 'ivory',   emissive: 0.5, radiusMul: 1.2, bgHex: 0x0b1526 });
  else if (theme === 'starwars')  host.__setStringStyle({ palette: 'neon',    emissive: 0.9, radiusMul: 1.4, bgHex: 0x020a16 });
}

// One place for the internship call to action (hero pill + contact section).
const INTERNSHIP_MAILTO = 'mailto:sanjeevaniiiiis@gmail.com?subject=' + encodeURIComponent('Summer 2027 internship');

function isStillHero() {
  const m = mediaFlags();
  return m.phone || m.reduce;
}

function ReducedIntro({ onComplete }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    onComplete();
  }, [onComplete]);
  return null;
}

function App() {
  const violinRef = useRef(null);
  const plateRef = useRef(null);
  const blochRef = useRef(null);
  const forkRef = useRef(null);
  const stageRef = useRef(null);
  const fGroupRef = useRef(null);
  const netGroupRef = useRef(null);
  const netNodesGRef = useRef(null);
  const nodesGRef = useRef(null);
  const neuralRef = useRef(null);
  const visionRef = useRef(null);
  const quantumFieldRef = useRef(null);
  const [introGone, setIntroGone] = useState(false);
  // Which intro this visit gets: { engine: 'heavy' | 'lite', short } or null (reduced motion)
  const [introPlan] = useState(() => (REDUCE_MOTION ? null : pickIntro({ isPhone: IS_PHONE })));
  const introActiveRef = useRef(!REDUCE_MOTION); // hero violin holds its entrance while true
  const soundChosenRef = useRef(false);          // visitor chose "enter with sound"
  const [stillHero, setStillHero] = useState(() => isStillHero());
  const themes = ['concert', 'quantum', 'blueprint', 'starwars'];
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('psan-theme');
      if (saved && themes.includes(saved)) return saved;
    } catch (e) {}
    return 'concert';
  });
  // ── Star Wars easter-egg state ─────────────────────────────────────────────
  const [jediActive, setJediActive] = useState(false);
  const [grogu, setGrogu]           = useState(false);
  const [tatooine, setTatooine]     = useState(false);
  const [yodaIdx, setYodaIdx]       = useState(0);
  const [yodaFade, setYodaFade]     = useState(false);
  const [vader, setVader]           = useState(false);
  const [activeDemo, setActiveDemo] = useState(null); // 'privacybert' | 'yolo' | null
  const [solarOn, setSolarOn] = useState(false);
  const audioCtxRef = useRef(null);
  const vaderRef    = useRef(null);  // { stop }
  // Mic-driven cymatics (live frequency → Chladni (n,m))
  const [micActive,    setMicActive]    = useState(false);
  const [micFreq,      setMicFreq]      = useState(0);
  const [micMode,      setMicMode]      = useState({ n: 5, m: 4 });
  const [micError,     setMicError]     = useState('');
  const micCleanupRef  = useRef(null);
  // MIDI keyboard input
  const [midiActive,   setMidiActive]   = useState(false);
  const [midiCount,    setMidiCount]    = useState(0);
  const [midiError,    setMidiError]    = useState('');
  const midiCleanupRef = useRef(null);
  if (typeof window !== 'undefined' && window.__psan_muted === undefined) {
    window.__psan_muted = true;
  }
  const [isMuted, setIsMuted] = useState(true);

  const YODA_QUOTES = [
    'Do. Or do not. There is no try.',
    'The Force will be with you. Always.',
    'In my experience, there is no such thing as luck.',
    'Difficult to see. Always in motion is the future.',
    'Patience you must have, my young padawan.',
    'Train yourself to let go of everything you fear to lose.',
    'Fear leads to anger, anger leads to hate, hate leads to suffering.',
  ];

  // ── Theme application + violin styling (covers Jedi override) ──────────────
  // Refs let a violin created later (during the intro) pick up the live theme.
  const themeRef = useRef(theme);
  const jediRef = useRef(jediActive);
  useEffect(() => {
    themeRef.current = theme;
    jediRef.current = jediActive;
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('psan-theme', theme); } catch (e) {}
    window.dispatchEvent(new CustomEvent('theme-changed', { detail: theme }));
    styleViolin(violinRef.current, theme, jediActive);
  }, [theme, jediActive]);

  // ── Jedi-mode key sequence (j-e-d-i) ───────────────────────────────────────
  useEffect(() => {
    const SEQ = 'jedi';
    let buf = '';
    const onKey = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      buf = (buf + e.key.toLowerCase()).slice(-SEQ.length);
      if (buf === SEQ) {
        setJediActive((j) => {
          const next = !j;
          // R2-D2 chirp on toggle as confirmation
          r2Chirp();
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── Console signature (Mando + Yoda + lightsaber ASCII) ────────────────────
  useEffect(() => {
    const blue = 'color:#7dd3fc;font-family:monospace;font-size:11px;line-height:1.25;';
    const gold = 'color:#c9a227;font-family:Cormorant Garamond,serif;font-style:italic;font-size:14px;';
    const dim  = 'color:#6890b8;font-family:monospace;font-size:10px;';
    /* eslint-disable no-console */
    console.log(
      '%c' +
'        ┌──────────────────────────┐\n' +
'   ╔════╪══════════════════════════╪═══════════════════════════\n' +
'   ╚════╪══════════════════════════╪═══════════════════════════\n' +
'        └──────────────────────────┘\n',
      blue
    );
    console.log('%c"This is the way."', gold);
    console.log('%c%s', gold, '— and "Do. Or do not. There is no try."');
    console.log('%cSanjeevani Shrivastava · Portfolio · type "jedi" anywhere on the page', dim);
    /* eslint-enable no-console */
  }, []);

  // ── R2-D2 chirp synthesis (Web Audio) ──────────────────────────────────────
  function getAudioCtx() {
    if (!audioCtxRef.current) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtxRef.current = new AC();
    }
    return audioCtxRef.current;
  }
  function r2Chirp() {
    if (window.__psan_muted) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
      return; // Do not call start() until it has successfully resumed
    }
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    const start = 700 + Math.random() * 500;
    const peak  = 1400 + Math.random() * 900;
    const end   = 500 + Math.random() * 300;
    osc.frequency.setValueAtTime(start, t0);
    osc.frequency.exponentialRampToValueAtTime(peak, t0 + 0.06);
    osc.frequency.exponentialRampToValueAtTime(end,  t0 + 0.18);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(0.045, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.24);
  }

  // ── Vader breathing synthesis (filtered noise + breath envelope) ───────────
  function startVader() {
    if (window.__psan_muted) return null;
    const ctx = getAudioCtx();
    if (!ctx) return null;
    if (ctx.state === 'suspended') ctx.resume();
    // 4s noise buffer
    const bufSize = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf; noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 240; filter.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start();
    // Breath envelope — schedule a recurring inhale/exhale cycle
    const cycle = 5.4;
    let stopped = false;
    function scheduleBreath(t) {
      // exhale: longer, louder
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.085, t + 0.5);
      gain.gain.linearRampToValueAtTime(0.04,  t + 1.3);
      gain.gain.linearRampToValueAtTime(0,     t + 2.2);
      // inhale: shorter, raspy
      gain.gain.setValueAtTime(0, t + 2.6);
      gain.gain.linearRampToValueAtTime(0.06, t + 3.0);
      gain.gain.linearRampToValueAtTime(0,    t + 4.2);
    }
    const startAt = ctx.currentTime + 0.05;
    scheduleBreath(startAt);
    const id = setInterval(() => {
      if (stopped) return;
      scheduleBreath(ctx.currentTime + 0.05);
    }, cycle * 1000);
    return {
      stop() {
        stopped = true;
        clearInterval(id);
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
        setTimeout(() => { try { noise.stop(); } catch (e) {} }, 400);
      },
    };
  }
  useEffect(() => {
    const shouldPlay = vader && !isMuted;
    if (shouldPlay && !vaderRef.current) {
      vaderRef.current = startVader();
    } else if (!shouldPlay && vaderRef.current) {
      vaderRef.current.stop();
      vaderRef.current = null;
    }
  }, [vader, isMuted]);

  // ── Mic → Chladni cymatics ─────────────────────────────────────────────────
  // FFT peak detection → dominant frequency → (n, m) mode on the live plate.
  // Cleanup tears down the stream and analyser when the user toggles off.
  useEffect(() => {
    if (!micActive) return;
    let cancelled = false;
    let stream, ctx, analyser, source, raf;
    let smoothFreq = 0;
    setMicError('');

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: false,
        });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        ctx = getAudioCtx() || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
        source = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 8192;
        analyser.smoothingTimeConstant = 0.65;
        source.connect(analyser);

        const binCount = analyser.frequencyBinCount;
        const data = new Float32Array(binCount);
        const sampleRate = ctx.sampleRate;
        const hzPerBin = sampleRate / analyser.fftSize;
        const minBin = Math.floor(70 / hzPerBin);   // ignore <70Hz rumble
        const maxBin = Math.floor(2200 / hzPerBin); // ignore >2.2kHz noise

        let lastUiUpdate = 0;
        let lastN = 5, lastM = 4;
        
        const tick = () => {
          if (cancelled) return;
          analyser.getFloatFrequencyData(data);
          // Find peak bin in the audible musical band
          let peakBin = -1, peakDb = -Infinity;
          for (let i = minBin; i < maxBin; i++) {
            if (data[i] > peakDb) { peakDb = data[i]; peakBin = i; }
          }
          
          // Map volume to plate amplitude (drive): -70dB to -10dB -> 0 to 2.0
          const drive = peakDb > -70 ? Math.min(2.0, (peakDb + 70) / 30) : 0;

          if (drive > 0 && peakBin > 0) {
            // Parabolic peak interpolation for sub-bin accuracy
            const a = data[peakBin - 1], b = data[peakBin], c = data[peakBin + 1];
            const delta = (a - c) / (2 * (a - 2 * b + c) || 1);
            const f = (peakBin + delta) * hzPerBin;
            // Exponential smoothing (EMA)
            smoothFreq = smoothFreq === 0 ? f : smoothFreq * 0.78 + f * 0.22;
            
            // Base pitch drives N (complexity)
            const octaves = Math.log2(smoothFreq / 80);
            lastN = Math.max(2, Math.min(10, Math.floor(3 + octaves)));
            
            // Fractional pitch (microtuning) drives M (geometry)
            const frac = octaves - Math.floor(octaves);
            // M scales from 1 up to N based on how sharp the note is
            lastM = Math.max(1, Math.floor(1 + frac * lastN));
            
            // Prevent N == M (flat cancellation)
            if (lastM === lastN) lastM = Math.max(1, lastN - 1);
          }

          // Send updates directly to the Three.js plate
          if (plateRef.current && plateRef.current.__setPlateMode) {
            plateRef.current.__setPlateMode(lastN, lastM, drive);
          }
          
          // Throttle React state updates
          const now = performance.now();
          if (now - lastUiUpdate > 100) {
            if (drive > 0) {
              setMicFreq(smoothFreq);
              setMicMode({ n: lastN, m: lastM });
            } else {
              setMicFreq(0);
            }
            lastUiUpdate = now;
          }
          raf = requestAnimationFrame(tick);
        };
        tick();

        micCleanupRef.current = () => {
          cancelled = true;
          if (raf) cancelAnimationFrame(raf);
          try { source.disconnect(); } catch (e) {}
          try { analyser.disconnect(); } catch (e) {}
          if (stream) stream.getTracks().forEach((t) => t.stop());
          // Restore default plate animation state
          if (plateRef.current && plateRef.current.__setPlateMode) {
            plateRef.current.__setPlateMode(5, 4, 1.0);
          }
        };
      } catch (err) {
        console.error('mic cymatics failed:', err);
        setMicError(err?.message || 'mic unavailable');
        setMicActive(false);
      }
    })();

    return () => {
      cancelled = true;
      if (micCleanupRef.current) { micCleanupRef.current(); micCleanupRef.current = null; }
    };
  }, [micActive]);

  // ── MIDI keyboard → Violin ─────────────────────────────────────────────────
  useEffect(() => {
    if (!midiActive) return;
    let cancelled = false;
    let access = null;
    setMidiError('');

    if (!navigator.requestMIDIAccess) {
      setMidiError('Web MIDI not supported in this browser');
      setMidiActive(false);
      return;
    }

    const onMsg = (e) => {
      const [status, data1, data2] = e.data;
      const cmd = status & 0xf0;
      // Note on with velocity > 0 → pluck. Note off or velocity 0 → ignore visually.
      if (cmd === 0x90 && data2 > 0) {
        const velocity = data2 / 127;
        if (violinRef.current && violinRef.current.__pluckMidi) {
          violinRef.current.__pluckMidi(data1, velocity);
        }
      }
    };

    const wire = (midiAccess) => {
      if (cancelled) return;
      access = midiAccess;
      let count = 0;
      midiAccess.inputs.forEach((inp) => { inp.onmidimessage = onMsg; count++; });
      setMidiCount(count);
      // React to hot-plugged controllers
      midiAccess.onstatechange = (e) => {
        if (cancelled) return;
        if (e.port.type === 'input') {
          if (e.port.state === 'connected') e.port.onmidimessage = onMsg;
          let n = 0;
          midiAccess.inputs.forEach((i) => { if (i.state === 'connected') n++; });
          setMidiCount(n);
        }
      };
    };

    navigator.requestMIDIAccess({ sysex: false }).then(wire).catch((err) => {
      console.error('midi access failed:', err);
      setMidiError(err?.message || 'MIDI permission denied');
      setMidiActive(false);
    });

    midiCleanupRef.current = () => {
      cancelled = true;
      if (access) {
        access.inputs.forEach((inp) => { try { inp.onmidimessage = null; } catch (e) {} });
        try { access.onstatechange = null; } catch (e) {}
      }
    };

    return () => {
      cancelled = true;
      if (midiCleanupRef.current) { midiCleanupRef.current(); midiCleanupRef.current = null; }
    };
  }, [midiActive]);

  // ── Yoda whisper rotator ───────────────────────────────────────────────────
  useEffect(() => {
    const id = setInterval(() => {
      setYodaFade(true);
      setTimeout(() => {
        setYodaIdx((i) => (i + 1) % YODA_QUOTES.length);
        setYodaFade(false);
      }, 800);
    }, 9000);
    return () => clearInterval(id);
  }, []);

  // ── Grogu peek — once per session, 12s after the intro finishes ────────────
  useEffect(() => {
    if (!(introGone && !sessionStorage.getItem('psan-grogu-peeked'))) return;
    let hideId = 0;
    const showId = setTimeout(() => {
      setGrogu(true);
      sessionStorage.setItem('psan-grogu-peeked', '1');
      hideId = setTimeout(() => setGrogu(false), 2400);
    }, 12000);
    return () => {
      clearTimeout(showId);
      clearTimeout(hideId);
    };
  }, [introGone]);

  // ── Tatooine sunset — reveal when the contact section enters view ──────────
  useEffect(() => {
    const el = document.getElementById('contact');
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) setTatooine(true); });
    }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [introGone]);

  // ── Magnetic cursor: subtle pull on interactive elements ───────────────────
  // Uses the standalone CSS `translate` property so existing `transform:
  // translateY(...)` hover-lift rules on cards/buttons still compose cleanly.
  useEffect(() => {
    if (!introGone) return; // wait until the intro is gone so we don't fight the QuantumIntro
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia('(hover: none)').matches) return; // skip touch devices

    const SELECTORS = [
      '.gate-btn',
      '.ft-top',
      '.violin-keys button',
      '.project-card',
      '.work-card',
      '.ach-card',
      '.pos-card',
      '.theme-btn',
      '.resume-btn',
    ].join(', ');

    const attached = [];
    const setup = () => {
      const elements = document.querySelectorAll(SELECTORS);
      elements.forEach((el) => {
        if (el.dataset.magWired === '1') return;
        el.dataset.magWired = '1';
        el.classList.add('magnetic');

        let raf = 0;
        let cx = 0, cy = 0;       // current
        let tx = 0, ty = 0;       // target
        let active = false;

        // Cards get a gentler pull than buttons (because cards are larger)
        const strength = (el.matches('.project-card, .work-card, .ach-card, .pos-card')) ? 0.10 : 0.28;

        const onEnter = () => { active = true; if (!raf) tick(); };
        const onLeave = () => { active = false; tx = 0; ty = 0; };
        const onMove = (e) => {
          if (!active) return;
          const r = el.getBoundingClientRect();
          tx = (e.clientX - (r.left + r.width / 2)) * strength;
          ty = (e.clientY - (r.top + r.height / 2)) * strength;
        };

        const tick = () => {
          cx += (tx - cx) * 0.18;
          cy += (ty - cy) * 0.18;
          el.style.setProperty('--mag-x', `${cx.toFixed(2)}px`);
          el.style.setProperty('--mag-y', `${cy.toFixed(2)}px`);
          // Continue ticking while there's any displacement or we're active
          if (active || Math.abs(cx) > 0.05 || Math.abs(cy) > 0.05) {
            raf = requestAnimationFrame(tick);
          } else {
            cx = 0; cy = 0;
            el.style.setProperty('--mag-x', '0px');
            el.style.setProperty('--mag-y', '0px');
            raf = 0;
          }
        };

        el.addEventListener('pointerenter', onEnter);
        el.addEventListener('pointerleave', onLeave);
        el.addEventListener('pointermove', onMove);

        attached.push(() => {
          el.removeEventListener('pointerenter', onEnter);
          el.removeEventListener('pointerleave', onLeave);
          el.removeEventListener('pointermove', onMove);
          if (raf) cancelAnimationFrame(raf);
          el.classList.remove('magnetic');
          el.style.removeProperty('--mag-x');
          el.style.removeProperty('--mag-y');
          delete el.dataset.magWired;
        });
      });
    };

    // Run after layout settles, and re-run once after a short delay
    // (some cards mount slightly later via IntersectionObserver reveals).
    setup();
    const t1 = setTimeout(setup, 400);
    const t2 = setTimeout(setup, 1500);

    return () => {
      clearTimeout(t1); clearTimeout(t2);
      attached.forEach((fn) => fn());
    };
  }, [introGone]);

  useEffect(() => {
    // Force scroll to top on mount so intro doesn't reveal scrolled content
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    window.scrollTo(0, 0);
    // Reduced motion skips the intro in the same commit that this effect runs.
    // Adding the lock here would put it back after that skip and freeze scroll.
    if (REDUCE_MOTION) document.body.classList.remove('intro-locked');
    else document.body.classList.add('intro-locked');

    // ── Scroll-driven parallax + reveal ──
    const heroText = document.getElementById('hero-text');
    const heroCue = document.getElementById('hero-cue');
    const heroCorners = document.getElementById('hero-corners-id');

    let targetScrollY = window.scrollY;
    let currentScrollY = window.scrollY;
    let scrollRaf;

    const updateScroll = () => {
      // Ease only the plate rotation. Fades use the real scroll position so a
      // fast scroll or an anchor jump cannot leave the fixed corner HUD
      // painted over the next section.
      const delta = targetScrollY - currentScrollY;
      if (Math.abs(delta) > window.innerHeight) currentScrollY = targetScrollY;
      else currentScrollY += delta * 0.18;

      const sy = targetScrollY;
      const vh = window.innerHeight || 1;
      const max = (document.documentElement.scrollHeight - vh) || 1;
      const t = Math.max(0, Math.min(1, currentScrollY / max));
      // The hero is 300vh on desktop and 200vh on a phone. Fade the fixed
      // corner HUD out across the last viewport of whichever height is live,
      // so it is gone before the next section scrolls underneath it.
      const heroH = document.querySelector('.hero-sticky')?.offsetHeight || vh * 3;

      // SVG figure rotation
      document.documentElement.style.setProperty('--rot', (t * 90).toFixed(2) + 'deg');
      document.documentElement.style.setProperty('--ch-opacity', (1 - t * 0.55).toFixed(3));

      // Fade IN  (0.3vh → 1.5vh → maps 0..1)
      // (the phone hero is only 200vh: finish fading in before the exit starts)
      const fadeInSpan = Math.max(vh * 0.4, Math.min(vh * 1.2, heroH - vh * 1.4));
      const fadeIn  = Math.max(0, Math.min(1, (sy - vh * 0.3) / fadeInSpan));
      const fadeOut = Math.max(0, Math.min(1, (sy - (heroH - vh)) / (vh * 0.55)));
      // Combined opacity: rises in, then exits
      const textOpacity = fadeIn * (1 - fadeOut);

      if (heroText) {
        heroText.style.opacity = textOpacity.toFixed(3);
        const enterY = (1 - fadeIn) * 52;
        const exitY  = -fadeOut * 40;
        heroText.style.transform = `translateY(${(enterY + exitY).toFixed(1)}px)`;
        heroText.classList.toggle('is-live', textOpacity > 0.35);
      }

      const heroKeys = document.getElementById('hero-keys');
      if (heroKeys) {
        const kIn  = Math.max(0, Math.min(1, (sy - vh * 0.7) / (vh * 0.8)));
        const kOut = Math.max(0, Math.min(1, (sy - (heroH - vh * 0.9)) / (vh * 0.5)));
        heroKeys.style.opacity = (kIn * (1 - kOut)).toFixed(3);
        heroKeys.style.transform = `translateY(${((1 - kIn) * 20 - kOut * 16).toFixed(1)}px)`;
      }

      if (heroCue) {
        heroCue.style.opacity = Math.max(0, 1 - sy / (vh * 0.35)).toFixed(3);
      }

      // The orchestra sinks inside the canvas. Fade the host across the
      // title's entrance so the plate is uncovered in one motion, then keep
      // it gone for the rest of the hero instead of popping out at the exit.
      const violinFade = 1 - Math.max(0, Math.min(1, (sy - vh * 0.05) / (vh * 1.05)));
      if (violinRef.current) {
        violinRef.current.style.opacity = violinFade.toFixed(3);
        violinRef.current.style.pointerEvents = violinFade < 0.04 ? 'none' : 'auto';
      }

      if (heroCorners) {
        heroCorners.style.opacity = textOpacity.toFixed(3);
      }

      if (Math.abs(targetScrollY - currentScrollY) > 0.5) {
        scrollRaf = requestAnimationFrame(updateScroll);
      } else {
        scrollRaf = null;
      }
    };

    const handleScrollEvent = () => {
      targetScrollY = window.scrollY;
      if (!scrollRaf) scrollRaf = requestAnimationFrame(updateScroll);
    };

    window.addEventListener('scroll', handleScrollEvent, { passive: true });
    handleScrollEvent();

    // ── IntersectionObserver for .reveal elements ──
    const revealIo = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          e.target.classList.add('revealed');
          revealIo.unobserve(e.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });
    document.querySelectorAll('.reveal').forEach(el => revealIo.observe(el));

    const worksIo = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          document.body.classList.add('dissolve');
          setTimeout(() => document.body.classList.remove('dissolve'), 2000);
          worksIo.disconnect();
        }
      });
    }, { threshold: 0.35 });
    const worksEl = document.getElementById('works');
    if (worksEl) worksIo.observe(worksEl);

    const certsIo = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting) document.body.classList.add('certs-active'); });
    }, { threshold: 0.2 });
    const certsEl = document.getElementById('achievements');
    if (certsEl) certsIo.observe(certsEl);

    return () => {
      window.removeEventListener('scroll', handleScrollEvent);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
    };
  }, []);

  // ── Pre-warm portfolio 3D scenes at the end of the intro ─────────────────────
  // The intro calls this once the name is written (or right away in the short
  // cut), so the hero violin is compiled and posed before the hand-off. While
  // the intro is up, the violin holds its entrance: the intro's particle
  // violin lands on it first, then the camera dolly and orchestra begin.
  // Scenes below the fold wait until they are near the viewport, so the hero
  // does not share the GPU with the plate, Bloch sphere, and footer fork.
  const scenesInitRef = useRef(false);
  const sceneIosRef = useRef([]);

  const initScenes = () => {
    if (scenesInitRef.current) return;
    scenesInitRef.current = true;

    if (!isStillHero() && violinRef.current && !violinRef.current.querySelector('canvas')) {
      window.__violinHost = violinRef.current;
      createViolin(violinRef.current, { holdEntrance: introActiveRef.current });
      styleViolin(violinRef.current, themeRef.current, jediRef.current);
    }

    const later = [
      [plateRef, 'createPlate'],
      [blochRef, 'createBloch'],
      [neuralRef, 'createNeural'],
      [visionRef, 'createVision'],
      [quantumFieldRef, 'createQuantumField'],
      [forkRef, 'createFork'],
    ];
    for (const [ref, factory] of later) {
      const el = ref.current;
      if (!el || el.dataset.sceneMounted === '1' || el.querySelector('canvas')) continue;
      const io = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        if (el.dataset.sceneMounted === '1' || el.querySelector('canvas')) return;
        el.dataset.sceneMounted = '1';
        loadCardScenes()
          .then((scenes) => scenes[factory](el))
          .catch((err) => { console.error('card scene failed:', err); el.dataset.sceneMounted = ''; });
      }, { rootMargin: '520px 0px', threshold: 0 });
      sceneIosRef.current.push(io);
      io.observe(el);
    }

      // SVG Background Generation (Marching Squares — CPU intensive, run once)
      const N = 5, M = 4, RES = 240;
      const X0 = -1.0, X1 = 1.0, Y0 = -1.0, Y1 = 1.0;
      const f = (x, y) => Math.cos(N * Math.PI * x) * Math.cos(M * Math.PI * y) - Math.cos(M * Math.PI * x) * Math.cos(N * Math.PI * y);
      const grid = new Float32Array((RES + 1) * (RES + 1));
      for (let j = 0; j <= RES; j++) {
        for (let i = 0; i <= RES; i++) {
          const x = X0 + (X1 - X0) * (i / RES);
          const y = Y0 + (Y1 - Y0) * (j / RES);
          grid[j * (RES + 1) + i] = f(x, y);
        }
      }
      function inside(x, y) { return x * x + y * y < 0.985 * 0.985; }
      const segs = [];
      const cellSize = (X1 - X0) / RES;
      function lerp(a, b) { return Math.abs(a) / (Math.abs(a) + Math.abs(b)); }
      for (let j = 0; j < RES; j++) {
        for (let i = 0; i < RES; i++) {
          const x0 = X0 + i * cellSize, y0 = Y0 + j * cellSize;
          const x1 = x0 + cellSize, y1 = y0 + cellSize;
          if (!inside(x0, y0) && !inside(x1, y0) && !inside(x0, y1) && !inside(x1, y1)) continue;
          const a = grid[j * (RES + 1) + i], b = grid[j * (RES + 1) + i + 1], c = grid[(j + 1) * (RES + 1) + i + 1], d = grid[(j + 1) * (RES + 1) + i];
          const pts = [];
          if ((a > 0) !== (b > 0)) pts.push([x0 + cellSize * lerp(a, b), y0]);
          if ((b > 0) !== (c > 0)) pts.push([x1, y0 + cellSize * lerp(b, c)]);
          if ((c > 0) !== (d > 0)) pts.push([x0 + cellSize * lerp(d, c), y1]);
          if ((d > 0) !== (a > 0)) pts.push([x0, y0 + cellSize * lerp(a, d)]);
          if (pts.length === 2) segs.push([pts[0], pts[1]]);
          else if (pts.length === 4) {
            const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
            if ((f(cx, cy) > 0) === (a > 0)) { segs.push([pts[0], pts[1]]); segs.push([pts[2], pts[3]]); }
            else { segs.push([pts[0], pts[3]]); segs.push([pts[1], pts[2]]); }
          }
        }
      }
      const NS = 'http://www.w3.org/2000/svg';
      let chladniPath = '';
      for (const [p, q] of segs) {
        if (!inside(p[0], p[1]) || !inside(q[0], q[1])) continue;
        chladniPath += `M${p[0].toFixed(4)} ${p[1].toFixed(4)} L${q[0].toFixed(4)} ${q[1].toFixed(4)} `;
      }
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', chladniPath);
      if (fGroupRef.current) fGroupRef.current.appendChild(path);
    }

  useEffect(() => {
    return () => {
      sceneIosRef.current.forEach((io) => io.disconnect());
      sceneIosRef.current = [];
    };
  }, []);

  // Fallback: no intro (reduced motion), or the intro never called onPrewarm
  useEffect(() => {
    if (!introGone) return;
    const skipTimer = setTimeout(initScenes, 50);
    return () => clearTimeout(skipTimer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introGone]);

  useEffect(() => {
    const phoneMq = window.matchMedia('(max-width: 767px)');
    const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setStillHero(phoneMq.matches || reduceMq.matches);
    phoneMq.addEventListener('change', sync);
    reduceMq.addEventListener('change', sync);
    return () => {
      phoneMq.removeEventListener('change', sync);
      reduceMq.removeEventListener('change', sync);
    };
  }, []);

  // Swap the live orchestra for the still (or back) when the breakpoint moves.
  useEffect(() => {
    if (!introGone) return;
    const host = violinRef.current;
    if (!host) return;
    if (stillHero) {
      if (typeof host.__disposeViolin === 'function') host.__disposeViolin();
    } else if (!host.querySelector('canvas')) {
      window.__violinHost = host;
      createViolin(host);
      styleViolin(host, themeRef.current, jediRef.current);
    }
  }, [stillHero, introGone]);

  // ── Global Audio Reactivity Loop ──
  // Runs only while a note is actually playing. An empty frame loop used to
  // stay scheduled for the whole visit, including on the still hero.
  useEffect(() => {
    const aurora = document.querySelector('.ambient-aurora');
    const particles = document.querySelector('.ambient-particles');

    let raf = 0;
    let alive = true;
    const loop = () => {
      raf = 0;
      if (!alive || document.visibilityState === 'hidden') return;
      if (!(window.__psan_analyser && window.__psan_audioData)) return;
      {
        window.__psan_analyser.getByteFrequencyData(window.__psan_audioData);
        // Average the first 30 bins (bass/mid energy)
        let sum = 0;
        for (let i = 0; i < 30; i++) sum += window.__psan_audioData[i];
        const avg = sum / 30;
        // Normalize roughly 0 to 1
        const pulse = Math.min(1.0, avg / 180);
        
        // Expose pulse globally for CSS Audio Reactivity (Synesthesia)
        document.documentElement.style.setProperty('--audio-pulse', pulse.toFixed(3));
        
        // Direct DOM mutation on isolated composite layers (Zero Layout Thrashing)
        if (aurora) {
          aurora.style.opacity = (1 + pulse * 0.4).toFixed(3);
        }
        if (particles) {
          particles.style.transform = `scale(${(1 + pulse * 0.02).toFixed(3)})`;
          particles.style.opacity = (1 + pulse * 0.8).toFixed(3);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (alive && !raf && window.__psan_analyser && document.visibilityState !== 'hidden') {
        raf = requestAnimationFrame(loop);
      }
    };
    const watch = setInterval(kick, 500);
    document.addEventListener('visibilitychange', kick);
    return () => {
      alive = false;
      clearInterval(watch);
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', kick);
    };
  }, []);

  const handlePluck = (i) => {
    if (violinRef.current && typeof violinRef.current.__pluck === 'function') violinRef.current.__pluck(i);
  };
  const handleMelody = (id) => {
    if (violinRef.current && typeof violinRef.current.__playMelody === 'function') violinRef.current.__playMelody(id);
  };
  const applyGate = (g) => {
    if (blochRef.current && typeof blochRef.current.__applyGate === 'function') blochRef.current.__applyGate(g);
  };
  const resetBloch = () => {
    if (blochRef.current && typeof blochRef.current.__resetBloch === 'function') blochRef.current.__resetBloch();
  };
  const pulseNet = () => {
    if (neuralRef.current && typeof neuralRef.current.__pulseNet === 'function') neuralRef.current.__pulseNet();
  };
  const sweepVision = () => {
    if (visionRef.current && typeof visionRef.current.__sweepVision === 'function') visionRef.current.__sweepVision();
  };
  const exciteField = () => {
    if (quantumFieldRef.current && typeof quantumFieldRef.current.__exciteField === 'function') quantumFieldRef.current.__exciteField();
  };

  // A soft bowed open A for when there is no 3-D violin to play it (phones).
  function playOpenA() {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const go = () => {
      const t0 = ctx.currentTime;
      const out = ctx.createGain();
      out.gain.setValueAtTime(0, t0);
      out.gain.linearRampToValueAtTime(0.085, t0 + 0.9);
      out.gain.setValueAtTime(0.085, t0 + 1.6);
      out.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.4);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      out.connect(lp).connect(ctx.destination);
      for (const [f, a] of [[440, 1], [880, 0.38], [1320, 0.2], [1760, 0.09], [2200, 0.05]]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = f;
        g.gain.value = a;
        osc.connect(g).connect(out);
        osc.start(t0);
        osc.stop(t0 + 3.5);
      }
    };
    if (ctx.state === 'suspended') ctx.resume().then(go, () => {});
    else go();
  }

  // Runs inside the click / key handler that chose how to enter, so the
  // browser lets audio start. "With sound" unmutes the site and sounds the
  // open A (the plate's f₀) while the particle violin lands.
  const handleIntroEnter = (withSound) => {
    // Unlock scroll as soon as the visit begins. The film can finish fading
    // without keeping the page frozen underneath it.
    document.body.classList.remove('intro-locked');
    // The violin has been sleeping under the intro; it must draw now so the
    // crossfade reveals it exactly where the particles land.
    if (violinRef.current && violinRef.current.__wake) violinRef.current.__wake();
    if (!withSound) return;
    soundChosenRef.current = true;
    window.__psan_muted = false;
    setIsMuted(false);
    const host = violinRef.current;
    if (host && host.__unlockAudio) {
      if (host.__setMute) host.__setMute(false);
      host.__unlockAudio().then((ok) => {
        if (ok && host.__pluck) host.__pluck(2, { dur: 2.6, vol: 0.12, amp: 0.06 });
      });
    } else {
      playOpenA();
    }
  };

  const handleIntroComplete = () => {
    markIntroSeen();
    introActiveRef.current = false;
    document.body.classList.remove('intro-locked');
    setIntroGone(true);
    const host = violinRef.current;
    // The particle violin has landed — now the camera dolly + orchestra.
    if (host && host.__beginEntrance) host.__beginEntrance();
    // Personal overture: only for visitors who chose sound. A hover on her
    // name still plays it later when the live violin is mounted.
    if (soundChosenRef.current) {
      setTimeout(() => {
        if (violinRef.current && violinRef.current.__playSignature) {
          violinRef.current.__playSignature(0.1);
        }
      }, 700);
    }
  };

  const openProjectDemo = (id) => {
    if (id === 'privacybert' || id === 'yolo') setActiveDemo(id);
  };

  const getHeroPose = () => {
    const host = violinRef.current;
    return host && host.__getPose ? host.__getPose() : null;
  };

  // Hover trigger — play her signature melody when the cursor enters her name
  const playSignature = () => {
    if (violinRef.current && violinRef.current.__playSignature) {
      violinRef.current.__playSignature(0.13);
    }
  };

  // The hero title is invisible until the page scrolls a little. If the
  // internship link gets keyboard focus before that, bring the title in.
  const revealHeroText = (e) => {
    if (e.currentTarget.closest('.hero-text-layer')?.classList.contains('is-live')) return;
    const vh = window.innerHeight;
    const heroH = document.querySelector('.hero-sticky')?.offsetHeight || vh * 3;
    window.scrollTo({ top: Math.min(vh * 1.5, heroH - vh), behavior: REDUCE_MOTION ? 'instant' : 'smooth' });
  };

  return (
    <>
      <CursorTrail />
      {!introGone && (introPlan == null
        ? <ReducedIntro onComplete={handleIntroComplete} />
        : introPlan.engine === 'heavy'
          ? <QuantumIntro
              short={introPlan.short}
              onComplete={handleIntroComplete}
              onEnter={handleIntroEnter}
              onPrewarm={initScenes}
              getHeroPose={getHeroPose}
            />
          : <QuantumIntroLite
              short={introPlan.short}
              onComplete={handleIntroComplete}
              onEnter={handleIntroEnter}
              onPrewarm={initScenes}
            />
      )}

      {/* Persistent Theme Switcher & Resume */}
      <div className="header-actions" style={{ position: 'fixed', top: '24px', right: '24px', zIndex: 9999, pointerEvents: 'auto', display: 'flex', gap: '12px' }}>
        <a href="/resume.pdf" download="Sanjeevani_Shrivastava_Resume.pdf" className="clickable resume-btn audio-reactive-glow" style={{ background: 'var(--card-bg, rgba(0,0,0,0.5))', border: '1px solid var(--parch-d)', color: 'var(--parchment)', padding: '6px 12px', fontSize: '0.85rem', fontFamily: 'var(--face)', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '1px', borderRadius: '4px', backdropFilter: 'blur(8px)', transition: 'all 0.3s ease', display: 'flex', alignItems: 'center' }}>
          Resume ⭳
        </a>
        <button className="clickable theme-btn audio-reactive-glow" onClick={() => {
          setTheme(prev => themes[(themes.indexOf(prev) + 1) % themes.length]);
        }} style={{ background: 'var(--card-bg, rgba(0,0,0,0.5))', border: '1px solid var(--parch-d)', color: 'var(--parchment)', padding: '6px 12px', fontSize: '0.85rem', fontFamily: 'var(--face)', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '1px', borderRadius: '4px', backdropFilter: 'blur(8px)', transition: 'all 0.3s ease' }}>
          Theme: {theme}
        </button>
      </div>

      {/* ── Ambient backdrop: soft aurora + drifting dust + film grain + fluid ── */}
      {/* Mounted after the intro so it does not share the GPU with it */}
      {!stillHero && introGone && <FluidBackground />}
      <div className="ambient-aurora"    aria-hidden="true" />
      <div className="ambient-particles" aria-hidden="true" />
      <div className="ambient-grain"     aria-hidden="true" />

      {/* Global Persistent Mute Button */}
      <div className="global-mute-hud">
        <button
          className={`violin-mute-btn ${isMuted ? 'muted' : ''}`}
          title={isMuted ? 'Unmute sounds' : 'Mute sounds'}
          aria-label={isMuted ? 'Unmute sounds' : 'Mute sounds'}
          onClick={() => {
            const next = !isMuted;
            setIsMuted(next);
            window.__psan_muted = next;  // global flag read by all audio engines
            if (violinRef.current && violinRef.current.__setMute) {
              violinRef.current.__setMute(next);
            }
          }}
        >
          {/* Artistic violin SVG */}
          <svg viewBox="0 0 36 80" xmlns="http://www.w3.org/2000/svg" className="violin-mute-svg">
            {/* scroll / pegbox */}
            <path d="M 15 2 Q 21 2 22 7 Q 23 12 18 13 Q 13 14 12 9 Q 11 4 15 2 Z" fill="none" strokeWidth="1.2" className="violin-stroke"/>
            {/* neck */}
            <rect x="16" y="12" width="4" height="14" rx="1" fill="none" strokeWidth="1.2" className="violin-stroke"/>
            {/* upper bout */}
            <path d="M 12 26 Q 4 30 4 36 Q 4 41 8 42 Q 11 43 11 46" fill="none" strokeWidth="1.5" className="violin-stroke"/>
            <path d="M 24 26 Q 32 30 32 36 Q 32 41 28 42 Q 25 43 25 46" fill="none" strokeWidth="1.5" className="violin-stroke"/>
            {/* waist (C-bouts) */}
            <path d="M 11 46 Q 5 49 5 52 Q 5 55 11 58" fill="none" strokeWidth="1.5" className="violin-stroke"/>
            <path d="M 25 46 Q 31 49 31 52 Q 31 55 25 58" fill="none" strokeWidth="1.5" className="violin-stroke"/>
            {/* lower bout */}
            <path d="M 11 58 Q 4 60 4 67 Q 4 74 18 77 Q 32 74 32 67 Q 32 60 25 58" fill="none" strokeWidth="1.5" className="violin-stroke"/>
            {/* f-holes (left) */}
            <path d="M 13 48 Q 12 52 13 56" fill="none" strokeWidth="1" className="violin-stroke" opacity="0.7"/>
            {/* f-holes (right) */}
            <path d="M 23 48 Q 24 52 23 56" fill="none" strokeWidth="1" className="violin-stroke" opacity="0.7"/>
            {/* bridge */}
            <line x1="14" y1="52" x2="22" y2="52" strokeWidth="1.5" className="violin-stroke"/>
            {/* tailpiece */}
            <path d="M 15 68 L 21 68 L 19 73 L 17 73 Z" fill="none" strokeWidth="1" className="violin-stroke"/>
            {/* mute X when muted */}
            {isMuted && (
              <g className="mute-x">
                <line x1="4" y1="4" x2="32" y2="76" strokeWidth="2" strokeLinecap="round"/>
                <line x1="32" y1="4" x2="4" y2="76" strokeWidth="2" strokeLinecap="round"/>
              </g>
            )}
          </svg>
          <span className="lab" style={{ fontSize: '8px', letterSpacing: '0.2em', marginTop: '2px' }}>
            {isMuted ? 'unmute' : 'mute'}
          </span>
        </button>
      </div>

      {/* Fixed corner hud — fades in as user scrolls */}
      <div className="hero-corners" id="hero-corners-id" style={{ opacity: 0 }}>
        <div className="c tl"><span className="lab"><b>op. ii</b></span><br /><span className="lab dim name-resonate" onMouseEnter={playSignature} title="hover to hear her name">Sanjeevani Shrivastava</span><br /><span className="lab dim">Portfolio · MMXXVI</span></div>
        <div className="c tr" style={{ marginTop: '46px' }}>
          <span className="lab"><b>plate · 5,4</b></span><br /><span className="lab dim">n=5 m=4 · square mode</span><br /><span className="lab dim">f₀ ≈ 440 hz · open A</span>
        </div>
        <div className="c bl">
          {/* Coordinates */}
          <div>
            <span className="lab dim">25.4358° N</span><br /><span className="lab dim">81.8463° E</span><br /><span className="lab gold thick">Prayagraj</span>
          </div>
        </div>
        <div className="c br"><span className="lab dim">scroll · θ → ¼ turn</span><br /><span className="lab gold thick">no decoration · only acoustics</span></div>
      </div>

      {/* Fixed Chladni SVG & Death Star (Star Wars Theme Only) */}
      <div className="stage" aria-hidden="true" ref={stageRef}>
        {theme === 'starwars' && <div className="death-star-overlay"></div>}
        <svg id="figure" viewBox="-1.05 -1.05 2.10 2.10" style={{ position: 'relative', zIndex: 1 }}>
          <circle className="frame" cx="0" cy="0" r="1.0" strokeWidth="0.003" />
          <circle className="ring" cx="0" cy="0" r="0.985" strokeWidth="0.0015" strokeDasharray="0.012 0.012" opacity="0.5" />
          <circle className="ring" cx="0" cy="0" r="0.32" strokeWidth="0.001" opacity="0.35" />
          <g id="chladni" className="chladni" strokeWidth="0.0026" strokeLinecap="round" ref={fGroupRef}></g>
          <g id="net" className="net" strokeWidth="0.0018" ref={netGroupRef}></g>
          <g id="netnodes" className="net-node" ref={netNodesGRef}></g>
          <g id="nodepoints" ref={nodesGRef}></g>
        </svg>
      </div>

      <main className="doc">
        {/* ══ HERO — 300vh sticky container ══ */}
        <section className="hero-sticky">
          {/*
            THREE sticky layers stacked at top:0.
            margin-bottom: -100vh pulls each next sibling up
            so they all occupy the same sticky position.
          */}

          {/* Layer 1 — Violin canvas (always sticky) */}
          <div className={`violin-host three-host${stillHero ? ' violin-still' : ''}`} id="violin" aria-label={stillHero ? 'Still of the violin and ensemble' : 'Interactive 3D violin'} ref={violinRef}>
            {stillHero && <img className="violin-poster" src="/hero-orchestra.jpg" alt="" />}
          </div>

          {/* Layer 2 — Hero name + subtitle (sticky, fades in on scroll) */}
          <div className="hero-text-layer" id="hero-text" style={{ opacity: 0, transform: 'translateY(52px)' }}>
            <div className="hero-stack">
              <h1 className="hero-name display xl name-resonate audio-reactive-text" onMouseEnter={playSignature} title="hover to hear her name on the violin">
                <span className="row">Sanjeevani</span>
                <span className="row" style={{ marginTop: '0.04em' }}>Shrivastava</span>
                <span className="row small lab">a study of resonance</span>
              </h1>
              <div className="hero-cap">
                <span className="lab">CS · Data Science @ VIT · ML · Deep Learning · Computer Vision</span>
              </div>
              {/* Availability. Takes clicks only once the title has faded in
                  (.is-live, set by the scroll handler) so it never blocks
                  drags on the violin; focusing it by keyboard scrolls it in. */}
              <a
                className="hero-open"
                href={INTERNSHIP_MAILTO}
                aria-label="Open to Summer 2027 internships in machine learning, computer vision and research. Email Sanjeevani."
                onFocus={revealHeroText}
              >
                <span className="ho-dot" aria-hidden="true" />
                <span className="ho-main">Open to <b>Summer 2027</b> internships</span>
                <span className="ho-fields" aria-hidden="true">ML · Computer Vision · Research</span>
                <span className="ho-arrow" aria-hidden="true">→</span>
              </a>
              <span className="hero-rule" aria-hidden="true"></span>
            </div>
          </div>

          {/* Layer 3 — String keys. Hidden on the still hero: there is no live violin to pluck. */}
          {!stillHero && <div className="violin-keys" id="hero-keys" aria-label="play the violin" style={{ opacity: 0, transform: 'translateY(20px)' }}>
            <button type="button" onClick={() => handlePluck(0)}>G<small>1 · 196.0</small></button>
            <button type="button" onClick={() => handlePluck(1)}>D<small>2 · 293.7</small></button>
            <button type="button" onClick={() => handlePluck(2)}>A<small>3 · 440.0</small></button>
            <button type="button" onClick={() => handlePluck(3)}>E<small>4 · 659.3</small></button>
            <button type="button" className="melody" onClick={() => { handleMelody(1); if (jediActive) r2Chirp(); }}>▶<small>chaconne</small></button>
            <button type="button" className="melody" onClick={() => { handleMelody(2); if (jediActive) r2Chirp(); }}>▶<small>bach</small></button>
            <button type="button" className="melody" onClick={() => { handleMelody(3); if (jediActive) r2Chirp(); }}>▶<small>imperial</small></button>
            <button type="button" className="melody" onClick={() => { handleMelody(4); if (jediActive) r2Chirp(); }}>▶<small>cantina</small></button>
            <button type="button" className="melody" onClick={() => { handleMelody(5); if (jediActive) r2Chirp(); }}>▶<small>force</small></button>
            <button type="button" className="melody" onClick={() => { handleMelody(6); if (jediActive) r2Chirp(); }}>▶<small>duel</small></button>
            <button type="button" className="melody" onClick={() => { handleMelody(7); if (jediActive) r2Chirp(); }}>▶<small>rey</small></button>
            <button type="button" className="melody" onClick={() => { handleMelody(8); if (jediActive) r2Chirp(); }}>▶<small>stars</small></button>
            <button
              type="button"
              className={`melody midi-btn ${midiActive ? 'on' : ''}`}
              onClick={() => setMidiActive((v) => !v)}
              title={midiError || (midiActive ? `MIDI on · ${midiCount} device${midiCount === 1 ? '' : 's'}` : 'Connect a MIDI keyboard')}
            >
              🎹<small>{midiActive ? (midiCount > 0 ? `midi · ${midiCount}` : 'no device') : 'midi'}</small>
            </button>
          </div>}

          {/* Cue dot — fades out as soon as scroll starts */}
          <div className="violin-cue lab" id="hero-cue">
            <span className="dot"></span>{stillHero ? 'scroll to begin' : 'scroll to begin · click a string · keys 1–4'}
          </div>
        </section>

        {/* ══ §I — Education & Skills ══ */}
        <section id="manuscript" className="section-reveal" style={{ position: 'relative' }}>
          
          {/* Subtle Colored Sketch Watermark */}
          <div className="manuscript-sketch">
            <img 
              src="/sanjeevani_sketch.webp"
              loading="lazy"
              decoding="async"
              alt="Sanjeevani Sketch" 
              style={{ 
                width: '100%', 
                opacity: 0.45,
                filter: 'contrast(1.1)',
                maskImage: 'radial-gradient(ellipse at center, black 30%, transparent 70%)',
                WebkitMaskImage: 'radial-gradient(ellipse at center, black 30%, transparent 70%)'
              }} 
            />
          </div>

          <div className="frame-w" style={{ position: 'relative', zIndex: 1 }}>
            <div className="sechead reveal">
              <div className="id lab"><b>§ I &nbsp;·&nbsp; background</b><span>education &amp; research</span></div>
              <h2 className="display lg">B.Tech in Computer Science and Engineering (Data Science).</h2>
            </div>
            {/* Musical staff divider */}
            <div className="staff-divider reveal">
              <svg className="staff-svg" viewBox="0 0 900 80" aria-hidden="true">
                {[12, 24, 36, 48, 60].map(y => (
                  <line key={y} className="stafline" x1="0" y1={y} x2="900" y2={y} strokeWidth="0.8" />
                ))}
                {/* Treble clef glyph approximate */}
                <text x="12" y="60" className="clef" fontSize="68" fontFamily="serif">𝄞</text>
                {/* A few notes */}
                {[{x:120,y:30,stem:1},{x:200,y:24,stem:1},{x:280,y:36,stem:1},{x:360,y:20,stem:1},{x:440,y:28,stem:1},{x:520,y:36,stem:1},{x:600,y:24,stem:1},{x:680,y:30,stem:1},{x:760,y:20,stem:1},{x:840,y:36,stem:1}].map((n,i) => (
                  <g key={i}>
                    <ellipse className="note" cx={n.x} cy={n.y} rx="8" ry="6" transform={`rotate(-15,${n.x},${n.y})`} />
                    <line className="stem" x1={n.x+7} y1={n.y} x2={n.x+7} y2={n.y - 30} strokeWidth="1.2" />
                  </g>
                ))}
              </svg>
            </div>
            <div className="mscript">
              <div className="essay reveal">
                <p className="lab">I am a Computer Science student specialising in Data Science, working mostly on <span className="gold">deep learning</span> and <span className="gold">computer vision</span>. Most recently I was a research intern at <span className="cyan">IIT Mandi</span>, studying how to detect deepfakes and locate the forged regions in them.</p>
                <p className="lab">I am pursuing my B.Tech at <span className="cyan">Vellore Institute of Technology, Vellore</span>, graduating in 2028, and I am looking for <span className="gold">Summer 2027 internships</span> in machine learning, computer vision and research.</p>
              </div>
              <div className="specimen reveal">
                <div className="row"><span className="lab dim k">Coursework</span><span className="v">Data Structures, Algorithms, Machine Learning, Artificial Intelligence, DBMS, Robotics</span></div>
                <div className="row"><span className="lab dim k">Languages</span><span className="v">Python, C++, Java, SQL</span></div>
                <div className="row"><span className="lab dim k">Frameworks</span><span className="v">PyTorch, TensorFlow, Keras, Scikit-learn, HuggingFace Transformers</span></div>
                <div className="row"><span className="lab dim k">Libraries</span><span className="v">Pandas, NumPy, OpenCV, MediaPipe, SHAP, Matplotlib</span></div>
                <div className="row"><span className="lab dim k">Concepts</span><span className="v">Deep Learning, GANs, VAEs, Diffusion Models, NLP, Computer Vision, Time-Series Forecasting</span></div>
              </div>
            </div>

            {/* Experience */}
            <div className="xp reveal" aria-labelledby="xp-heading">
              <div className="xp-label lab"><b id="xp-heading">Experience</b><span className="xp-line" aria-hidden="true" /></div>
              <article className="xp-item">
                <div className="xp-meta">
                  <span className="lab gold">28 May – 29 Jul 2026</span>
                  <span className="lab">IIT Mandi</span>
                  <span className="lab dim">with Dr. Aditya Nigam</span>
                </div>
                <div className="xp-body">
                  <h3 className="display md">Research Intern <em>· Deepfake Detection</em></h3>
                  <ul className="xp-points">
                    <li>Benchmarked state-of-the-art models for synthetic-media detection and forgery localisation.</li>
                    <li>Explored generative architectures (VAEs, GANs, diffusion models) alongside compression-aware representations and artifact-based forensic analysis.</li>
                    <li>Designed and evaluated <strong>dual-stream detectors</strong> that combine spatial and frequency-domain features for robust forgery localisation.</li>
                    <li>Built end-to-end deep-learning pipelines for preprocessing, training and evaluation.</li>
                  </ul>
                  <ul className="work-facts" aria-label="Topics">
                    <li>forgery localisation</li><li>frequency domain</li><li>GANs · VAEs · diffusion</li><li>SOTA benchmarking</li>
                  </ul>
                  <CertificateLink
                    href="/iit-mandi-internship-certificate.pdf"
                    filename="Sanjeevani_Shrivastava_IIT_Mandi_Internship_Certificate.pdf"
                    noteId="mandi-cert-note"
                  />
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Musical measure divider */}
        <div className="measure-divider reveal" aria-hidden="true">
          <span className="bar-line"></span>
          <span className="time-sig"><span>4</span><span>4</span></span>
          <span className="bar-line"></span>
          <span className="rest-label lab dim">§ II</span>
          <span className="bar-line"></span>
        </div>

        {/* ══ §II — Projects ══ */}
        <section id="works" className="section-reveal">
          <div className="frame-w">
            <div className="sechead reveal">
              <div className="id lab"><b>§ II &nbsp;·&nbsp; projects</b><span>engineering & research</span></div>
              <h2 className="display lg">Selected works in <em>machine learning</em> and systems.</h2>
            </div>
            {/* The star map is the eye-catcher; the grid below is the same
                projects as plain, keyboard- and search-friendly cards. */}
            <Suspense fallback={<div className="constellation-placeholder" aria-hidden="true" />}>
              <ConstellationMap onDemoClick={openProjectDemo} />
            </Suspense>
            <ProjectGrid onDemoClick={openProjectDemo} />
          </div>
        </section>

        {/* Musical measure divider */}
        <div className="measure-divider reveal" aria-hidden="true">
          <span className="bar-line"></span>
          <span className="rest-label lab dim">§ III</span>
          <span className="bar-line"></span>
        </div>

        {/* ══ §III — Achievements ══ */}
        <section id="achievements" className="section-reveal">
          <div className="frame-w">
            <div className="sechead reveal">
              <div className="id lab"><b>§ III &nbsp;·&nbsp; accolades</b><span>recognition</span></div>
              <h2 className="display lg">Achievements.</h2>
            </div>
            <div className="ach-grid">

              {/* Achievement Card 1 */}
              <article className="ach-card reveal">
                <div className="ach-thumb">
                  <img src="/ach-robowars.webp" loading="lazy" decoding="async" alt="Robowars IIT Bombay"
                    onError={e => { e.target.style.display = 'none'; }}
                  />
                  <span className="ph">Add photo as<br/>public/ach-robowars.webp</span>
                  <div className="vignette" />
                </div>
                <div className="ach-body">
                  <span className="ach-badge"><span className="badge-icon">🏆</span>1st Place · IIT Bombay Tech Fest '25</span>
                  <h3 className="display md" style={{ fontSize: '1.7rem' }}>International Robowars</h3>
                  <p className="lab body">Won 1st place in international Robowars at IIT Bombay Tech Fest '25.</p>
                </div>
              </article>

              {/* Achievement Card 2 */}
              <article className="ach-card reveal">
                <div className="ach-thumb">
                  <img src="/ach-atmos.webp" loading="lazy" decoding="async" alt="ATMOS BITS Hyderabad"
                    onError={e => { e.target.style.display = 'none'; }}
                  />
                  <span className="ph">Add photo as<br/>public/ach-atmos.webp</span>
                  <div className="vignette" />
                </div>
                <div className="ach-body">
                  <span className="ach-badge"><span className="badge-icon">🥈</span>2nd Place · BITS Hyderabad · VIT Gravitas</span>
                  <h3 className="display md" style={{ fontSize: '1.7rem' }}>Combat Robotics &amp; Robowars</h3>
                  <p className="lab body">Won 2nd place in Combat Robotics at ATMOS '24, the BITS Hyderabad techfest, competing against national teams, and 2nd place in Robowars at VIT Gravitas.</p>
                </div>
              </article>

              {/* Achievement Card 3 */}
              <article className="ach-card reveal">
                <div className="ach-thumb">
                  <img src="/ach-cert.webp" loading="lazy" decoding="async" alt="Certifications"
                    onError={e => { e.target.style.display = 'none'; }}
                  />
                  <span className="ph">Add photo as<br/>public/ach-cert.webp</span>
                  <div className="vignette" />
                </div>
                <div className="ach-body">
                  <span className="ach-badge"><span className="badge-icon">📜</span>GenAI · LLMs · CyberSec · Quantum · IBM</span>
                  <h3 className="display md" style={{ fontSize: '1.7rem' }}>Certifications</h3>
                  <p className="lab body">Certified in Generative AI, Large Language Models, Cybersecurity and Quantum Computing, plus IBM's Python for Data Science, AI &amp; Development on Coursera.</p>
                </div>
              </article>

              {/* Achievement Card 4 — no photo: drawn emblem instead of a placeholder */}
              <article className="ach-card reveal">
                <div className="ach-thumb emblem" aria-hidden="true">
                  <span className="emblem-ring"><span className="emblem-glyph">✦</span></span>
                  <span className="emblem-cap lab">VIT · Vellore</span>
                  <div className="vignette" />
                </div>
                <div className="ach-body">
                  <span className="ach-badge"><span className="badge-icon">🏅</span>Award · VIT Vellore</span>
                  <h3 className="display md" style={{ fontSize: '1.7rem' }}>Women Techie of the Year</h3>
                  <p className="lab body">Received the Women Techie of the Year Award at Vellore Institute of Technology, Vellore.</p>
                </div>
              </article>

              <article className="ach-card reveal">
                <div className="ach-thumb emblem" aria-hidden="true">
                  <span className="emblem-ring"><span className="emblem-glyph">8</span></span>
                  <span className="emblem-cap lab">Flipkart · Grid</span>
                  <div className="vignette" />
                </div>
                <div className="ach-body">
                  <span className="ach-badge"><span className="badge-icon">✦</span>National semi-finalist · top 1%</span>
                  <h3 className="display md" style={{ fontSize: '1.7rem' }}>Flipkart Grid 8.0</h3>
                  <p className="lab body">National Semi-Finalist at Flipkart Grid 8.0, in the top 1% among 1.3 lakh participants.</p>
                  <CertificateLink
                    href="/flipkart-grid-8-certificate.pdf"
                    filename="Sanjeevani_Shrivastava_Flipkart_Grid_8_Certificate.pdf"
                    noteId="flipkart-cert-note"
                  />
                </div>
              </article>

            </div>

            <div className="sechead reveal" style={{ marginTop: '5rem' }}>
              <div className="id lab"><b>§ IV &nbsp;·&nbsp; leadership</b><span>teams &amp; art</span></div>
              <h2 className="display lg">Positions of <em>Responsibility</em>.</h2>
            </div>
            <div className="pos-grid">

              {/* Responsibility Card 1 */}
              <article className="pos-card reveal">
                <div className="pos-thumb">
                  <img src="/pos-orcus.webp" loading="lazy" decoding="async" alt="Team Orcus"
                    onError={e => { e.target.style.display = 'none'; }}
                  />
                  <span className="ph">Add photo as<br/>public/pos-orcus.webp</span>
                  <div className="vignette" />
                </div>
                <div className="pos-body">
                  <span className="pos-badge"><span className="badge-icon">⚙️</span>Team Orcus</span>
                  <h3 className="display md" style={{ fontSize: '1.7rem' }}>Combat Robotics Engineering</h3>
                  <p className="lab body">Contributed to electrical design, wiring, and power management of combat robots. Collaborated with mechanical and control teams to ensure stable motor performance and reliable match-ready systems.</p>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
                    <button
                      type="button"
                      className="try-pill"
                      style={{ 
                        background: 'rgba(0, 229, 255, 0.1)', 
                        borderColor: 'rgba(0, 229, 255, 0.4)',
                        padding: '10px 24px',
                        fontSize: '1rem',
                        letterSpacing: '2px'
                      }}
                      onClick={(e) => { e.preventDefault(); setActiveDemo('robowars'); }}
                    >
                      <span className="try-pill-dot" style={{ background: '#00e5ff', boxShadow: '0 0 10px #00e5ff', width: '10px', height: '10px' }} /> launch combat sim
                    </button>
                  </div>
                </div>
              </article>

              {/* Responsibility Card 2 */}
              <article className="pos-card reveal">
                <div className="pos-thumb">
                  <img src="/pos-violin.webp" loading="lazy" decoding="async" alt="National-level Violinist"
                    onError={e => { e.target.style.display = 'none'; }}
                  />
                  <span className="ph">Add photo as<br/>public/pos-violin.webp</span>
                  <div className="vignette" />
                </div>
                <div className="pos-body">
                  <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                    <span className="pos-badge"><span className="badge-icon">🎻</span>Music &amp; Ensemble</span>
                  </div>
                  <h3 className="display md" style={{ fontSize: '1.7rem' }}>National-level Violinist</h3>
                  <p className="lab body">Performed classical and contemporary pieces and contributed to ensemble arrangements within the club.</p>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
                    <button
                      type="button"
                      className="try-pill"
                      style={{ 
                        background: 'rgba(201, 162, 39, 0.1)', 
                        borderColor: 'rgba(201, 162, 39, 0.4)',
                        padding: '10px 24px',
                        fontSize: '1rem',
                        letterSpacing: '2px',
                        color: '#c9a227'
                      }}
                      onClick={(e) => { e.preventDefault(); setActiveDemo('rhythm'); }}
                    >
                      <span className="try-pill-dot" style={{ background: '#c9a227', boxShadow: '0 0 10px #c9a227', width: '10px', height: '10px' }} /> play rhythm game
                    </button>
                  </div>
                </div>
              </article>

              <article className="pos-card reveal">
                <div className="pos-thumb logo-thumb">
                  <img src="/team-lambda-logo.png" loading="lazy" decoding="async" alt="Team Lambda" />
                  <div className="vignette" />
                </div>
                <div className="pos-body">
                  <span className="pos-badge"><img className="badge-icon badge-logo" src="/team-lambda-logo.png" alt="" />Team Lambda · VIT</span>
                  <h3 className="display md" style={{ fontSize: '1.7rem' }}>AI/ML Senior Core</h3>
                  <p className="lab body">Part of a government-funded robotics initiative building AI/ML-driven automation for cleaning solar panels, towards smarter maintenance and more sustainable energy.</p>
                </div>
              </article>

              {/* What Team Lambda builds: the panel-cleaning robot, as a live simulation. */}
              <div className="solar-exhibit reveal">
                <div className="solar-head lab">
                  <span><b>Team Lambda</b> · solar-panel cleaning robot</span>
                  <span className="solar-tag">simulation</span>
                </div>
                {solarOn ? (
                  <LazyOnView className="solar-lazy" margin="200px 0px">
                    <Suspense fallback={<div className="solar-stage" />}>
                      <SolarBot />
                    </Suspense>
                  </LazyOnView>
                ) : (
                  <div className="solar-stage solar-gate">
                    <button type="button" className="solar-open" onClick={() => setSolarOn(true)}>
                      <span className="solar-open-dot" aria-hidden="true" />
                      Click here to see how the bot works
                    </button>
                  </div>
                )}
              </div>

            </div>

            <div className="switch-exhibit reveal">
              <div className="sechead">
                <div className="id lab"><b>rest · handheld</b><span>turn it in the light</span></div>
                <h2 className="display lg">A console, <em>kept close</em>.</h2>
              </div>
              <LazyOnView className="switch-lazy" margin="220px 0px">
                <Suspense fallback={<div className="switch-stage" />}>
                  <NintendoSwitch />
                </Suspense>
              </LazyOnView>
            </div>
          </div>
        </section>

        {/* Musical measure divider */}
        <div className="measure-divider reveal" aria-hidden="true">
          <span className="bar-line"></span>
          <span className="rest-label lab dim">§ V</span>
          <span className="bar-line"></span>
        </div>

        {/* ══ §V — Quantum (Bloch Sphere) ══ */}
        <section id="quantum" className="section-reveal">
          <div className="frame-w">
            <div className="sechead reveal">
              <div className="id lab"><b>§ V &nbsp;·&nbsp; hilbert space</b><span>touch each one</span></div>
              <h2 className="display lg">Building <em>tiny instruments</em>.</h2>
            </div>
            <div className="works">
              <div className="qc bloch reveal" style={{ position: 'relative', height: '400px', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="stage three-host" ref={blochRef} style={{ position: 'absolute', inset: 0 }}></div>
                <div className="overlay" style={{ pointerEvents: 'none', position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '1.5rem' }}>
                  <div>
                    <h4 className="display md" style={{ fontSize: '1.7rem' }}>Hilbert Space</h4>
                    <p className="lab dim">A live Bloch sphere. The gates turn the state.</p>
                    <p className="inst-readout lab" data-readout="ket">|0⟩</p>
                  </div>
                  <div className="gates" style={{ pointerEvents: 'auto', display: 'flex', gap: '0.8rem', marginTop: '1rem' }}>
                    <button className="gate-btn gate-x" onClick={() => applyGate('X')} aria-label="Apply X gate (Pauli-X / NOT)">X</button>
                    <button className="gate-btn gate-y" onClick={() => applyGate('Y')} aria-label="Apply Y gate (Pauli-Y)">Y</button>
                    <button className="gate-btn gate-z" onClick={() => applyGate('Z')} aria-label="Apply Z gate (Pauli-Z / phase)">Z</button>
                    <button className="gate-btn gate-h" onClick={() => applyGate('H')} aria-label="Apply Hadamard gate">H</button>
                    <button className="gate-btn gate-reset" onClick={resetBloch} aria-label="Reset state to |0⟩" title="Reset to |0⟩">↺</button>
                  </div>
                </div>
              </div>

              <div className="qc bloch reveal" style={{ position: 'relative', height: '400px', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="stage three-host" ref={neuralRef} style={{ position: 'absolute', inset: 0 }}></div>
                <div className="overlay" style={{ pointerEvents: 'none', position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '1.5rem' }}>
                  <div>
                    <h4 className="display md" style={{ fontSize: '1.7rem' }}>Deep Learning</h4>
                    <p className="lab dim">Four layers. Pulse walks a signal through.</p>
                    <p className="inst-readout lab" data-readout="net">at rest</p>
                  </div>
                  <div className="gates" style={{ pointerEvents: 'auto' }}>
                    <button type="button" className="gate-btn gate-pulse" onClick={pulseNet} aria-label="Send a signal through the network">pulse</button>
                  </div>
                </div>
              </div>

              <div className="qc bloch reveal" style={{ position: 'relative', height: '400px', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="stage three-host" ref={visionRef} style={{ position: 'absolute', inset: 0 }}></div>
                <div className="overlay" style={{ pointerEvents: 'none', position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '1.5rem' }}>
                  <div>
                    <h4 className="display md" style={{ fontSize: '1.7rem' }}>Computer Vision</h4>
                    <p className="lab dim">A camera frustum. Move across it, or sweep.</p>
                    <p className="inst-readout lab" data-readout="vision">clear</p>
                  </div>
                  <div className="gates" style={{ pointerEvents: 'auto' }}>
                    <button type="button" className="gate-btn gate-sweep" onClick={sweepVision} aria-label="Sweep the camera across the marks">sweep</button>
                  </div>
                </div>
              </div>

              <div className="qc bloch reveal" style={{ position: 'relative', height: '400px', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="stage three-host" ref={quantumFieldRef} style={{ position: 'absolute', inset: 0 }}></div>
                <div className="overlay" style={{ pointerEvents: 'none', position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '1.5rem' }}>
                  <div>
                    <h4 className="display md" style={{ fontSize: '1.7rem' }}>Quantum Field Theory</h4>
                    <p className="lab dim">A scalar field. Move to stir it, or excite.</p>
                    <p className="inst-readout lab" data-readout="field">vacuum</p>
                  </div>
                  <div className="gates" style={{ pointerEvents: 'auto' }}>
                    <button type="button" className="gate-btn gate-excite" onClick={exciteField} aria-label="Excite the center of the field">excite</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ══ §VI — Plate ══ */}
        <section id="plate" className="plate-section section-reveal">
          <div className="frame-w">
            <div className="sechead reveal">
              <div className="id lab"><b>§ VI &nbsp;·&nbsp; demonstration</b><span>the figure, set in motion</span></div>
              <h2 className="display lg">The plate, <em>alive</em>.</h2>
            </div>
            <div className="plate-stage three-host reveal" ref={plateRef}>
              <div className="corners">
                <div className="tl"><span className="lab gold">live · 60fps</span><br /><span className="lab">f₀ ≈ 440 hz · scaled</span></div>
                <div className="tr mic-hud">
                  <button
                    type="button"
                    className={`mic-toggle ${micActive ? 'on' : ''}`}
                    onClick={() => setMicActive((v) => !v)}
                    title={micError || (micActive ? 'mic on · click to stop' : 'sing or play to drive the plate')}
                    aria-label="Toggle mic-driven cymatics"
                  >
                    <span className="mic-dot" aria-hidden="true" />
                    {micActive ? 'listening' : 'sing to the plate'}
                  </button>
                  {micActive && (
                    <div className="mic-readout lab">
                      <span className="mic-freq">{micFreq > 0 ? `${micFreq.toFixed(1)} hz` : '… quiet …'}</span>
                      <span className="mic-mode">mode ({micMode.n}, {micMode.m})</span>
                    </div>
                  )}
                  {micError && <div className="mic-error lab" style={{ color: '#ff5d6c' }}>{micError}</div>}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ══ Coda / Contact ══ */}
        <section className="coda section-reveal" id="contact">
          <h2 className="display lg reveal">Let's connect.</h2>
          <p className="coda-open lab reveal">
            <span><span className="ho-dot" aria-hidden="true" />Open to <b>Summer 2027</b> internships · ML · computer vision · research</span>
            <span className="coda-open-links">
              <a href={INTERNSHIP_MAILTO}>write to me</a>
              <span aria-hidden="true">·</span>
              <a href="/resume.pdf" download="Sanjeevani_Shrivastava_Resume.pdf">résumé ⭳</a>
            </span>
          </p>
          <div className="channels reveal" style={{ transitionDelay: '0.2s' }}>
            <a href="mailto:sanjeevaniiiiis@gmail.com"><span className="lab h">i · email</span><span className="v">sanjeevaniiiiis@gmail.com</span></a>
            <a href="tel:+919369868766"><span className="lab h">ii · phone</span><span className="v">+91 9369868766</span></a>
            <a href="https://github.com/sanjeevanii" target="_blank" rel="noreferrer"><span className="lab h">iii · github</span><span className="v">sanjeevanii</span></a>
            <a href="https://www.linkedin.com/in/sanjeevani-shrivastava/" target="_blank" rel="noreferrer"><span className="lab h">iv · linkedin</span><span className="v">sanjeevani-shrivastava</span></a>
          </div>

          {/* Yoda whisper — rotating tasteful epigraph */}
          <div className={`yoda-whisper ${yodaFade ? 'fade' : ''}`} aria-hidden="true">
            “{YODA_QUOTES[yodaIdx]}”
          </div>
        </section>

        {/* Tatooine binary sunset — two suns rise behind the footer */}
        <div className={`tatooine ${tatooine ? 'visible' : ''}`} aria-hidden="true">
          <div className="sun s1" />
          <div className="sun s2" />
          <div className="horizon" />
        </div>

        {/* ── Closing flourish — end-of-score double bar with fermata + "fine." ── */}
        <div className="closing-flourish reveal" aria-hidden="true">
          <span className="cf-rule" />
          <span className="cf-mark">
            <span className="cf-fermata">𝄐</span>
            <span className="cf-bars">𝄁𝄂</span>
            <em className="cf-fine">fine.</em>
            <span className="cf-bars">𝄁𝄂</span>
          </span>
          <span className="cf-rule" />
        </div>

        <footer className="grand-footer">
          {/* Left — institution */}
          <div className="ft-col ft-left reveal">
            <div className="ft-eyebrow lab dim">i · education</div>
            <div className="ft-line">Vellore Institute Of Technology, Vellore</div>
            <div className="ft-sub lab dim">B.Tech · Computer Science and Engineering (Data Science)</div>
            <div className="ft-sub lab dim">Expected 2028</div>
          </div>

          {/* Center — tuning fork + reference pitch */}
          <div className="ft-col ft-center reveal" style={{ transitionDelay: '0.1s' }}>
            <div className="fork-host three-host" title="Click to ring the fork" ref={forkRef}></div>
            <div className="ft-eyebrow lab dim" style={{ marginTop: '-0.4rem' }}>A · 440 hz · reference pitch</div>
          </div>

          {/* Right — signature + back-to-top */}
          <div className="ft-col ft-right reveal" style={{ transitionDelay: '0.2s' }}>
            <div className="ft-eyebrow lab dim">ii · signed</div>
            <div className="ft-signature name-resonate" onMouseEnter={playSignature} title="hover to hear her signature">Sanjeevani Shrivastava</div>
            <div className="ft-sub lab dim">Opus II · MMXXVI · Prayagraj</div>
            <button
              className="ft-top"
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Back to top"
            >
              <span className="ft-top-arrow">↑</span>
              <span className="lab">da capo · top</span>
            </button>
          </div>

          {/* Bottom rule + made-with-love line */}
          <div className="ft-rule" />
          <div className="ft-bottom lab dim">
            <span>made with love <span className="heart-glow">❤️</span> by <em>sanjeevani</em></span>
            <span className="ft-dot">·</span>
            <span>typeset on a violin · {new Date().getFullYear()}</span>
          </div>

          {/* Cinematic Star Wars sequence seamlessly in footer background —
              its code loads only when the footer comes near. */}
          <LazyOnView className="sw-lazy-layer">
            <Suspense fallback={null}><StarWarsBattle /></Suspense>
          </LazyOnView>
        </footer>
      </main>

      {/* Grogu peek — tiny silhouette pokes from the right edge once per session */}
      <div className={`grogu-peek ${grogu ? 'visible' : ''}`} aria-hidden="true">
        <svg viewBox="0 0 48 64" xmlns="http://www.w3.org/2000/svg">
          {/* ears */}
          <ellipse cx="6" cy="22"  rx="7" ry="11" fill="#7a6e52" />
          <ellipse cx="42" cy="22" rx="7" ry="11" fill="#7a6e52" />
          <ellipse cx="6" cy="22"  rx="3" ry="6"  fill="#a89980" />
          <ellipse cx="42" cy="22" rx="3" ry="6"  fill="#a89980" />
          {/* head */}
          <ellipse cx="24" cy="26" rx="15" ry="14" fill="#9bbf6e" />
          <ellipse cx="24" cy="32" rx="11" ry="9"  fill="#b0d182" />
          {/* eyes */}
          <ellipse cx="18" cy="27" rx="3" ry="4" fill="#1a1408" />
          <ellipse cx="30" cy="27" rx="3" ry="4" fill="#1a1408" />
          <circle  cx="19" cy="26" r="0.8" fill="#fff8e0" />
          <circle  cx="31" cy="26" r="0.8" fill="#fff8e0" />
          {/* tiny mouth */}
          <path d="M 21 35 Q 24 37 27 35" stroke="#3a2010" strokeWidth="1" fill="none" />
          {/* robe */}
          <path d="M 8 44 Q 24 38 40 44 L 44 64 L 4 64 Z" fill="#8a6b3c" />
        </svg>
      </div>

      {/* Vader breathing toggle — hidden bottom-left dot */}
      <button
        type="button"
        className={`vader-toggle ${vader ? 'active' : ''}`}
        title={vader ? "Vader's breathing — click to silence" : "?"}
        onClick={() => setVader((v) => !v)}
        aria-label="Toggle Vader breathing ambience"
      />

      {ChladniTweaks && (
        <div id="tweaks-root"><Suspense fallback={null}><ChladniTweaks /></Suspense></div>
      )}

      {/* ── Live ML demo modals (lazy-loaded; nothing ships until opened) ── */}
      <DemoModal
        open={activeDemo === 'privacybert'}
        title="Named-entity demo"
        subtitle="This runs bert-base-NER in your browser and marks people, organizations, and places. PrivacyBERT, the project, is a separate model trained to mask emails, phone numbers, and card numbers."
        onClose={() => setActiveDemo(null)}
      >
        <Suspense fallback={<div className="lab dim" style={{ padding: '2rem' }}>warming up the demo…</div>}>
          {activeDemo === 'privacybert' && <PrivacyBertDemo />}
        </Suspense>
      </DemoModal>

      <DemoModal
        open={activeDemo === 'yolo'}
        title="Live object detection"
        subtitle="This runs COCO-SSD on your camera, entirely in the browser. The Visual AI project itself uses YOLO and CLIP, not this demo model."
        onClose={() => setActiveDemo(null)}
      >
        <Suspense fallback={<div className="lab dim" style={{ padding: '2rem' }}>warming up the demo…</div>}>
          {activeDemo === 'yolo' && <YoloDemo />}
        </Suspense>
      </DemoModal>

      <DemoModal
        open={activeDemo === 'robowars'}
        title="Combat Robotics Simulator"
        subtitle="A top-down physics-based robot combat game. Use WASD to drive and Spacebar to spin your weapon."
        onClose={() => setActiveDemo(null)}
      >
        <Suspense fallback={<div className="lab dim" style={{ padding: '2rem' }}>loading simulator engine…</div>}>
          {activeDemo === 'robowars' && <RoboWarsGame />}
        </Suspense>
      </DemoModal>

      <DemoModal
        open={activeDemo === 'rhythm'}
        title="Classical Rhythm Game"
        subtitle="Vivaldi's Summer (Allegro) — Press D, F, J, K to the beat."
        onClose={() => setActiveDemo(null)}
      >
        <Suspense fallback={<div className="lab dim" style={{ padding: '2rem' }}>tuning strings…</div>}>
          {activeDemo === 'rhythm' && <RhythmGame />}
        </Suspense>
      </DemoModal>
      
    </>
  );
}

export default App;
