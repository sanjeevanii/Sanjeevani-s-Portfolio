import React, { useState, useEffect, useRef } from 'react';
import { CreateWebWorkerMLCEngine } from '@mlc-ai/web-llm';

const SYSTEM_PROMPT = `
You are Sanjeevani Shrivastava's personal AI Assistant, embedded directly in her portfolio.
You are running locally in the user's browser via WebGPU.

About Sanjeevani:
- She is a B.Tech student in Computer Science and Engineering (Data Science) at Vellore Institute Of Technology, Vellore, expecting to graduate in 2028.
- She built this portfolio using React, Three.js, and the Web Audio API.
- Experience: Research Intern in deepfake detection at IIT Mandi with Dr. Aditya Nigam, 28 May 2026 to 29 July 2026, School of Computing and Electrical Engineering: benchmarked state-of-the-art detection and forgery-localization models, explored VAEs, GANs and diffusion models, and built dual-stream (spatial + frequency-domain) detectors.
- She is looking for Summer 2027 internships in machine learning, computer vision and research.
- Skills: Python, C++, Java, SQL; PyTorch, TensorFlow, Keras, Scikit-learn, HuggingFace Transformers; Pandas, NumPy, OpenCV, MediaPipe, SHAP, Matplotlib.
- Key projects: PhotoShield on BlockVerify (browser photo fingerprints, an owner Ed25519 signature, and an Algorand Testnet anchor; a perceptual hash for re-encoded copies; the photo stays on the device; live at blockverify-qurz.onrender.com), Multi-Agentic AI Safety (agents for harmful content, bias, privacy and hallucination risk, critic-based aggregation, Streamlit dashboard), PrivacyBERT (multilingual BERT PII detection, 200K+ samples), Fintellect (DeepAR financial forecasting and a causality engine; 64% directional accuracy), OpenCV Virtual Band (gesture-controlled violin, air drums and keyboard; OpenCV, MediaPipe, Pygame), Amazon HackOn (algorithm optimization in Python).
- Achievements: 1st place, Robowars, IIT Bombay Techfest; 2nd place, Combat Robotics at BITS Hyderabad, and 2nd place, Robowars at VIT Gravitas; Women Techie of the Year Award, VIT Vellore; Flipkart Grid 8.0 National Semi-Finalist, top 1% among 1.3 lakh participants. Certifications in GenAI, LLMs, Cybersecurity and Quantum Computing, and IBM Python for Data Science.
- She is a national-level violinist, works on electrical design and power systems for combat robots with Team Orcus, and is AI/ML Senior Core at Team Lambda (a government-funded robotics initiative automating solar-panel cleaning). She is based in Prayagraj.
- Contact: sanjeevaniiiiis@gmail.com, +91 9369868766, github.com/sanjeevanii, linkedin.com/in/sanjeevani-shrivastava.
- The in-browser NER demo is bert-base-NER, not the trained PrivacyBERT model.

Your goal is to answer questions about her experience politely and concisely. If you don't know something, admit it and suggest contacting her directly. Keep answers under 3 sentences unless asked for details.
`;

export default function AssistantWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [stage, setStage] = useState('idle'); // idle | loading | ready | generating
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [messages, setMessages] = useState([
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'assistant', content: "Hello! I'm Sanjeevani's local AI assistant, running directly in your browser. Ask me about her work or experience!" }
  ]);
  const [input, setInput] = useState('');
  
  const engineRef = useRef(null);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) scrollToBottom();
  }, [messages, isOpen]);

  const initEngine = async () => {
    setStage('loading');
    try {
      const worker = new Worker(new URL('../workers/llm.worker.js', import.meta.url), { type: 'module' });
      
      const engine = await CreateWebWorkerMLCEngine(
        worker,
        'Phi-3-mini-4k-instruct-q4f16_1-MLC', // A very capable, small, fast model
        {
          initProgressCallback: (report) => {
            setProgressText(report.text);
            setProgress(Math.round(report.progress * 100));
          }
        }
      );
      
      engineRef.current = engine;
      setStage('ready');
    } catch (err) {
      console.error("Failed to load WebLLM:", err);
      setProgressText("Failed to load WebGPU model. Note: WebGPU is required.");
      setStage('error');
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim() || stage !== 'ready') return;

    const userMsg = { role: 'user', content: input };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');
    setStage('generating');

    // Add empty assistant message for streaming
    setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

    try {
      const chunks = await engineRef.current.chat.completions.create({
        messages: newMessages,
        stream: true,
      });

      let reply = '';
      for await (const chunk of chunks) {
        reply += chunk.choices[0]?.delta?.content || '';
        setMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1].content = reply;
          return updated;
        });
      }
      setStage('ready');
    } catch (err) {
      console.error(err);
      setMessages(prev => {
        const updated = [...prev];
        updated[updated.length - 1].content = "Sorry, I encountered an error during generation.";
        return updated;
      });
      setStage('ready');
    }
  };

  if (!isOpen) {
    return (
      <button 
        onClick={() => setIsOpen(true)}
        style={{
          position: 'fixed', bottom: '24px', left: '24px', zIndex: 9999,
          background: 'var(--card-bg, rgba(0,0,0,0.8))',
          border: '1px solid var(--card-edge-cyan)',
          color: 'var(--cyan)',
          padding: '12px 16px', borderRadius: '30px',
          fontFamily: 'var(--face)', fontSize: '0.9rem',
          cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px',
          backdropFilter: 'blur(8px)',
          boxShadow: '0 4px 15px rgba(0,0,0,0.5)'
        }}
        className="audio-reactive-glow"
      >
        <span style={{ fontSize: '1.2rem' }}>🧠</span> Chat with AI Assistant
      </button>
    );
  }

  return (
    <div style={{
      position: 'fixed', bottom: '24px', left: '24px', zIndex: 9999,
      width: '350px', height: '480px',
      background: 'rgba(10, 5, 2, 0.85)',
      border: '1px solid var(--card-edge-gold)',
      borderRadius: '8px',
      display: 'flex', flexDirection: 'column',
      backdropFilter: 'blur(16px)',
      boxShadow: '0 10px 40px rgba(0,0,0,0.6)',
      overflow: 'hidden'
    }}>
      {/* Header */}
      <div style={{
        padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.1)',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        background: 'rgba(0,0,0,0.3)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ color: 'var(--gold)' }}>🧠</span>
          <span className="lab" style={{ color: 'var(--parchment)' }}>Local AI (Phi-3)</span>
        </div>
        <button onClick={() => setIsOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--parch-d)', cursor: 'pointer', fontSize: '1.2rem' }}>×</button>
      </div>

      {/* Body */}
      <div style={{ flexGrow: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {stage === 'idle' ? (
          <div style={{ textAlign: 'center', marginTop: 'auto', marginBottom: 'auto' }}>
            <p className="lab dim" style={{ marginBottom: '16px' }}>Runs securely in your browser via WebGPU.</p>
            <button 
              onClick={initEngine}
              className="try-pill"
              style={{ width: '100%', justifyContent: 'center' }}
            >
              <span className="try-pill-dot" /> Load Model (~1.8GB)
            </button>
          </div>
        ) : stage === 'loading' ? (
          <div style={{ textAlign: 'center', marginTop: 'auto', marginBottom: 'auto' }}>
            <p className="lab" style={{ color: 'var(--cyan)' }}>Downloading & Caching Model...</p>
            <div style={{ width: '100%', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', overflow: 'hidden', marginTop: '8px' }}>
              <div style={{ width: `${progress}%`, height: '100%', background: 'var(--cyan)', transition: 'width 0.3s' }} />
            </div>
            <p className="lab dim" style={{ marginTop: '8px', fontSize: '0.7rem' }}>{progressText}</p>
          </div>
        ) : (
          messages.filter(m => m.role !== 'system').map((msg, i) => (
            <div key={i} style={{
              alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
              background: msg.role === 'user' ? 'rgba(0, 229, 255, 0.15)' : 'rgba(201, 162, 39, 0.15)',
              border: `1px solid ${msg.role === 'user' ? 'var(--card-edge-cyan)' : 'var(--card-edge-gold)'}`,
              padding: '10px 14px', borderRadius: '8px',
              maxWidth: '85%',
              color: 'var(--parchment)',
              fontFamily: 'var(--face)',
              fontSize: '0.95rem',
              lineHeight: 1.4
            }}>
              {msg.content || <span className="lab dim">thinking...</span>}
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSend} style={{ display: 'flex', borderTop: '1px solid rgba(255,255,255,0.1)', padding: '12px' }}>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={stage !== 'ready'}
          placeholder={stage === 'ready' ? 'Ask anything...' : 'Please wait...'}
          style={{
            flexGrow: 1, background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '4px', padding: '8px 12px', color: 'var(--parchment)',
            outline: 'none', fontFamily: 'var(--face)'
          }}
        />
        <button 
          type="submit" 
          disabled={stage !== 'ready' || !input.trim()}
          style={{
            background: 'none', border: 'none', color: input.trim() && stage === 'ready' ? 'var(--cyan)' : 'var(--parch-d)',
            cursor: input.trim() && stage === 'ready' ? 'pointer' : 'default', padding: '0 8px', fontSize: '1.2rem'
          }}
        >
          ↵
        </button>
      </form>
    </div>
  );
}
