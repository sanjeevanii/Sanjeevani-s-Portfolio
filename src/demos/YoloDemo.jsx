import { useEffect, useRef, useState } from 'react';

// Live object detection in the browser via TensorFlow.js + COCO-SSD.
// Both libraries are loaded dynamically — nothing ships in the initial bundle.

const PALETTE = [
  '#ff5d6c', '#ffd460', '#7dd3fc', '#6fff9f', '#ff8acc',
  '#a0c8ff', '#ffa471', '#c9a227', '#00e5ff', '#b869ff',
];
const colorFor = (label) => {
  let h = 0;
  for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
};

export default function YoloDemo() {
  const videoRef  = useRef(null);
  const canvasRef = useRef(null);
  const rafRef    = useRef(0);
  const modelRef  = useRef(null);
  const streamRef = useRef(null);
  const runningRef = useRef(false);

  const [stage, setStage] = useState('idle');     // idle | loading | requesting | running | error | stopped
  const [errorMsg, setErrorMsg] = useState('');
  const [detections, setDetections] = useState([]);
  const [fps, setFps] = useState(0);

  const startCamera = async () => {
    setErrorMsg('');
    setStage('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      await loadModel();
      runningRef.current = true;
      setStage('running');
      loop();
    } catch (err) {
      console.error('object-detection demo: camera/model failed', err);
      setErrorMsg(err?.message || 'Could not access camera or load model.');
      setStage('error');
    }
  };

  const loadModel = async () => {
    if (modelRef.current) return modelRef.current;
    setStage('loading');
    // Dynamic-load TF.js core + WebGL backend + COCO-SSD
    const tf = await import('@tensorflow/tfjs');
    await tf.ready();
    const cocoSsd = await import('@tensorflow-models/coco-ssd');
    const model = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
    modelRef.current = model;
    return model;
  };

  const stopAll = () => {
    runningRef.current = false;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      try { videoRef.current.srcObject = null; } catch (e) {}
    }
    setStage('stopped');
  };

  // ── Inference loop ─────────────────────────────────────────────────────────
  const loop = async () => {
    if (!runningRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !modelRef.current || video.readyState < 2) {
      rafRef.current = requestAnimationFrame(loop);
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const t0 = performance.now();
    let preds = [];
    try {
      preds = await modelRef.current.detect(video, 12, 0.35);
    } catch (err) {
      console.error('object-detection demo: detection failed', err);
    }
    drawOverlay(canvas, preds);
    setDetections(preds);

    const elapsed = performance.now() - t0;
    setFps((prev) => prev * 0.8 + (1000 / Math.max(elapsed, 1)) * 0.2);

    rafRef.current = requestAnimationFrame(loop);
  };

  useEffect(() => {
    return () => stopAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="yd-demo">
      <div className="yd-status">
        {stage === 'idle'       && <span className="lab dim">click "start camera" to begin</span>}
        {stage === 'requesting' && <span className="lab">● requesting camera…</span>}
        {stage === 'loading'    && <span className="lab">● loading model (~10 MB)…</span>}
        {stage === 'running'    && (
          <span className="lab" style={{ color: '#6fff9f' }}>
            ● live · {fps.toFixed(0)} fps · {detections.length} object{detections.length === 1 ? '' : 's'}
          </span>
        )}
        {stage === 'stopped'    && <span className="lab dim">● stopped</span>}
        {stage === 'error'      && <span className="lab" style={{ color: '#ff5d6c' }}>● {errorMsg}</span>}
      </div>

      <div className="yd-stage">
        <video ref={videoRef} className="yd-video" muted playsInline />
        <canvas ref={canvasRef} className="yd-canvas" />
        {stage !== 'running' && stage !== 'loading' && (
          <div className="yd-placeholder">
            <div className="yd-placeholder-inner">
              {stage === 'error' ? (
                <>
                  <div className="lab gold thick">camera unavailable</div>
                  <div className="lab dim">{errorMsg}</div>
                </>
              ) : (
                <>
                  <div className="lab gold thick">webcam · object detection</div>
                  <div className="lab dim">runs entirely in your browser</div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="yd-controls">
        {stage !== 'running' ? (
          <button className="pb-btn pb-btn-primary" onClick={startCamera} disabled={stage === 'requesting' || stage === 'loading'}>
            {stage === 'loading' ? 'loading…' : 'start camera'}
          </button>
        ) : (
          <button className="pb-btn" onClick={stopAll}>stop</button>
        )}
      </div>

      {detections.length > 0 && (
        <div className="yd-tags">
          {dedupe(detections).map((d, i) => (
            <span
              key={i}
              className="yd-tag"
              style={{ borderColor: colorFor(d.class), color: colorFor(d.class) }}
            >
              <span className="pb-dot" style={{ background: colorFor(d.class) }} />
              {d.class} · {(d.score * 100).toFixed(0)}%
            </span>
          ))}
        </div>
      )}

      <p className="pb-foot lab dim">
        coco-ssd (lite mobilenet v2) · 80 object classes · webgl backend · client-side only
      </p>
    </div>
  );
}

function dedupe(preds) {
  const seen = new Map();
  for (const p of preds) {
    const prev = seen.get(p.class);
    if (!prev || p.score > prev.score) seen.set(p.class, p);
  }
  return Array.from(seen.values()).sort((a, b) => b.score - a.score);
}

function drawOverlay(canvas, preds) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 2.5;
  ctx.font = '600 14px "Space Mono", monospace';
  ctx.textBaseline = 'top';
  for (const p of preds) {
    const [x, y, w, h] = p.bbox;
    const color = colorFor(p.class);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.strokeRect(x, y, w, h);
    ctx.shadowBlur = 0;

    const label = `${p.class}  ${(p.score * 100).toFixed(0)}%`;
    const padX = 6, padY = 4;
    const m = ctx.measureText(label);
    const labelW = m.width + padX * 2;
    const labelH = 22;
    ctx.fillStyle = color;
    ctx.fillRect(x, y - labelH, labelW, labelH);
    ctx.fillStyle = '#0a0502';
    ctx.fillText(label, x + padX, y - labelH + padY);
  }
}
