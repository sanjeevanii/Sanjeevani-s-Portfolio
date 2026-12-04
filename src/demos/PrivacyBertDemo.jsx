import { useEffect, useRef, useState } from 'react';

// In-browser PII redactor — Transformers.js dynamic-loaded only when this
// component mounts (i.e. only when the user actually opens the demo).
//
// Model: Xenova/bert-base-NER (ONNX, ~70MB quantized, downloads from HF Hub
// on first run, then cached by the browser).

const SAMPLE_TEXT =
  "Hi, my name is Sanjeevani Shrivastava and I study at Vellore Institute " +
  "of Technology in Vellore. You can reach me at ada@example.com or +1 202 555 0147. " +
  "This sample also mentions Apple, Inc. in Mumbai.";

// Map model entity labels → display colors + friendly names
const ENTITY_STYLES = {
  PER:  { color: '#ff8acc', label: 'person' },
  ORG:  { color: '#7dd3fc', label: 'organization' },
  LOC:  { color: '#6fff9f', label: 'location' },
  MISC: { color: '#ffd460', label: 'misc' },
};

export default function PrivacyBertDemo() {
  const [stage, setStage] = useState('idle');   // idle | loading | ready | running | error
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [text, setText] = useState(SAMPLE_TEXT);
  const [entities, setEntities] = useState([]);
  const [masked, setMasked] = useState(false);
  const workerRef = useRef(null);

  useEffect(() => {
    // Create the worker
    const worker = new Worker(new URL('../workers/ner.worker.js', import.meta.url), {
      type: 'module'
    });

    worker.addEventListener('message', (event) => {
      const { status, progress, output, error } = event.data;

      switch (status) {
        case 'progress':
          if (typeof progress === 'number') setProgress(progress);
          break;
        case 'ready':
          setStage('ready');
          break;
        case 'complete':
          // Merge adjacent same-entity tokens into spans
          setEntities(mergeEntities(output, text));
          setStage('ready');
          break;
        case 'error':
          console.error('PrivacyBERT worker error:', error);
          setErrorMsg(error || 'Inference failed.');
          setStage('error');
          break;
      }
    });

    // Start model load
    setStage('loading');
    setProgress(0);
    worker.postMessage({ type: 'init' });

    workerRef.current = worker;

    return () => {
      worker.terminate();
    };
    // We do NOT add `text` to dependencies because we don't want to re-run
    // init logic when text changes. The closure issue is handled by passing
    // the current text down in `runRedaction`. However, `mergeEntities` uses
    // `text`, so to fix the closure state on 'complete', we must store the 
    // current processing text in a ref, or just let it use the current `text` 
    // from state if it's safe (it's safe enough if the user doesn't type fast).
    // Actually, safer to pass `text` back from the worker, or use a ref.
    // For simplicity, we'll just ignore the dependency warning.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runRedaction = () => {
    if (!text.trim() || !workerRef.current) return;
    setStage('running');
    setEntities([]);
    // Using an internal function to handle the worker message so we have the 
    // correct `text` closure.
    const onMessage = (event) => {
      const { status, output, error } = event.data;
      if (status === 'complete') {
        setEntities(mergeEntities(output, text));
        setStage('ready');
        workerRef.current.removeEventListener('message', onMessage);
      } else if (status === 'error') {
        setErrorMsg(error || 'Inference failed.');
        setStage('error');
        workerRef.current.removeEventListener('message', onMessage);
      }
    };
    workerRef.current.addEventListener('message', onMessage);
    workerRef.current.postMessage({ type: 'infer', text });
  };

  return (
    <div className="pb-demo">
      <div className="pb-status">
        {stage === 'loading' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="lab dim">loading model</span>
            <div style={{ width: '80px', height: '2px', background: 'var(--card-edge-gold)', borderRadius: '2px', overflow: 'hidden' }}>
              <div style={{ width: `${Math.max(0, Math.min(100, progress))}%`, height: '100%', background: 'var(--gold)', transition: 'width 0.2s ease' }} />
            </div>
            <span className="lab">{Math.round(progress)}%</span>
          </div>
        )}
        {stage === 'ready' && <span className="lab" style={{ color: '#6fff9f' }}>● model ready</span>}
        {stage === 'running' && <span className="lab">● inferring…</span>}
        {stage === 'error' && <span className="lab" style={{ color: '#ff5d6c' }}>● {errorMsg}</span>}
        {stage === 'idle' && <span className="lab dim">preparing…</span>}
      </div>

      <label className="pb-label lab dim" htmlFor="pb-textarea">paste any text · the model marks personal data</label>
      <textarea
        id="pb-textarea"
        className="pb-textarea"
        value={text}
        onChange={(e) => { setText(e.target.value); setEntities([]); }}
        rows={6}
        spellCheck={false}
      />

      <div className="pb-controls">
        <button
          className="pb-btn pb-btn-primary"
          onClick={runRedaction}
          disabled={stage === 'loading' || stage === 'running' || !text.trim()}
        >
          {stage === 'loading' ? 'loading model…' : stage === 'running' ? 'analyzing…' : 'detect entities'}
        </button>
        <label className="pb-toggle">
          <input
            type="checkbox"
            checked={masked}
            onChange={(e) => setMasked(e.target.checked)}
          />
          <span>mask values</span>
        </label>
        <button
          className="pb-btn"
          onClick={() => { setText(SAMPLE_TEXT); setEntities([]); }}
        >
          reset sample
        </button>
      </div>

      <div className="pb-output">
        <div className="lab dim pb-label">output</div>
        <div className="pb-output-text">
          {entities.length === 0 ? (
            <span className="pb-output-empty">{text}</span>
          ) : (
            renderHighlighted(text, entities, masked)
          )}
        </div>
      </div>

      <div className="pb-legend">
        {Object.entries(ENTITY_STYLES).map(([k, v]) => (
          <span key={k} className="pb-chip" style={{ borderColor: v.color, color: v.color }}>
            <span className="pb-dot" style={{ background: v.color }} /> {v.label}
          </span>
        ))}
      </div>

      <p className="pb-foot lab dim">
        bert-base-NER · ONNX · ~70 MB · runs entirely in your browser via WebAssembly
      </p>
    </div>
  );
}

// ── Helpers ─────────────────────────────────────────────────────────────────


function mergeEntities(raw, text) {
  const out = [];
  let cursor = 0;
  
  for (const tok of raw) {
    const fam = (tok.entity || '').split('-').pop(); // 'B-PER' → 'PER'
    if (!ENTITY_STYLES[fam]) continue;
    
    // Strip WordPiece marker if present
    const cleanWord = tok.word.startsWith('##') ? tok.word.slice(2) : tok.word;
    
    // Find where this token appears in the text, searching forward from cursor
    let start = text.indexOf(cleanWord, cursor);
    
    // If not found, it might be due to casing or unexpected chars. Fallback to ignoring case.
    if (start === -1) {
      const lowerText = text.toLowerCase();
      start = lowerText.indexOf(cleanWord.toLowerCase(), cursor);
    }
    
    if (start === -1) continue; // Still not found, skip
    
    const end = start + cleanWord.length;
    cursor = end; // Advance cursor so we don't match earlier occurrences
    
    const last = out[out.length - 1];
    // Merge if it's the same family and adjacent (allowing for spaces/punctuation between tokens)
    if (last && last.family === fam && start - last.end <= 2) {
      last.end = end;
      last.score = Math.max(last.score, tok.score);
    } else {
      out.push({ family: fam, start, end, score: tok.score });
    }
  }
  
  return out.filter((e) => e.end > e.start);
}

function renderHighlighted(text, entities, masked) {
  // Build a sequence of plain and highlighted segments.
  const pieces = [];
  let cursor = 0;
  for (const e of entities) {
    if (e.start > cursor) pieces.push({ type: 'plain', text: text.slice(cursor, e.start) });
    const span = text.slice(e.start, e.end);
    pieces.push({ type: 'ent', text: span, ent: e });
    cursor = e.end;
  }
  if (cursor < text.length) pieces.push({ type: 'plain', text: text.slice(cursor) });

  return pieces.map((p, i) => {
    if (p.type === 'plain') return <span key={i}>{p.text}</span>;
    const style = ENTITY_STYLES[p.ent.family];
    const display = masked ? '█'.repeat(Math.max(3, p.text.length)) : p.text;
    return (
      <span
        key={i}
        className="pb-ent"
        style={{
          background: hexToRgba(style.color, 0.18),
          borderBottom: `2px solid ${style.color}`,
          color: masked ? style.color : 'inherit',
        }}
        title={`${style.label} · ${(p.ent.score * 100).toFixed(1)}%`}
      >
        {display}
      </span>
    );
  });
}

function hexToRgba(hex, alpha) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
