// The projects, in one place: the star map (ConstellationMap) and the plain
// project grid (ProjectGrid) both render from this list.
//
//   tagline   short label under the star on the map
//   heading   card title
//   highlight phrase inside `summary` shown in bold
//   facts     short factual chips taken from the summary
//   repo      code link (null → no link shown)
//   site      live app link (null → no link shown)
//   demo      in-browser demo opened by App ({ id, label }) or null
//   map       the star's position on the constellation map

export const PROJECTS = [
  {
    id: 'photoshield',
    title: 'PhotoShield',
    tagline: 'BlockVerify',
    heading: 'PhotoShield (BlockVerify)',
    summary:
      'PhotoShield is BlockVerify\'s photo layer. The browser fingerprints a photo, the owner signs it with an Ed25519 key, and that fingerprint is anchored on Algorand Testnet. A perceptual hash still recognizes copies after apps re-encode them. The photo never leaves the device, and a local cloak can damage edits from some open Stable Diffusion models.',
    highlight: 'perceptual hash',
    facts: ['Algorand Testnet', 'perceptual hash', 'photo stays local'],
    stack: ['Python', 'JavaScript', 'Algorand', 'Ed25519'],
    repo: 'https://github.com/sanjeevanii/BlockVerify-FedVerify-And-PhotoShield',
    site: 'https://blockverify-qurz.onrender.com',
    demo: null,
    map: { x: 30, y: 200 },
  },
  {
    id: 'aisafety',
    title: 'Multi-Agentic AI Safety',
    tagline: 'Safety Critics',
    heading: 'Multi-Agentic AI Safety Framework',
    summary:
      'Developed a multi-agent AI safety framework in which separate agents check text for harmful content, bias, privacy leaks and hallucination risk. Implemented rule-based NLP checks with regular expressions and a critic-based aggregation step that merges the agents into one safety report. Built a Streamlit dashboard showing agent-level assessments, a final verdict and downloadable JSON reports, designed to extend to LLM-based checks, adversarial red-teaming and evidence-based verification.',
    highlight: 'critic-based aggregation',
    facts: ['4 risk checks', 'JSON safety reports'],
    stack: ['Python', 'NLP', 'Streamlit'],
    repo: null, // add the repository URL here when it is public
    site: null,
    demo: null,
    map: { x: -30, y: -20 },
  },
  {
    id: 'privacybert',
    title: 'PrivacyBERT',
    tagline: 'Live PII Redactor',
    heading: 'PrivacyBERT — PII Detection using Multilingual BERT',
    summary:
      'Fine-tuned bert-base-multilingual-cased on the AI4Privacy dataset (200k+ samples) for token-level NER to detect sensitive entities like emails, phone numbers, and credit card numbers using BIO tagging. Built an end-to-end pipeline covering privacy-aware preprocessing, label encoding, model training, and inference for automatic PII masking across multilingual text.',
    highlight: null,
    facts: ['200k+ training samples', 'multilingual'],
    stack: ['Python', 'PyTorch', 'HuggingFace Transformers'],
    repo: 'https://github.com/sanjeevanii/PrivacyBERT',
    site: null,
    demo: { id: 'privacybert', label: 'try a NER demo' },
    map: { x: 110, y: -150 },
  },
  {
    id: 'fintellect',
    title: 'Fintellect',
    tagline: 'Causality Engine',
    heading: 'Fintellect — Financial Forecasting and Causality Engine',
    summary:
      'Implemented a DeepAR-based time series forecasting module to predict next-quarter average stock prices for 250+ companies, achieving 64% directional accuracy. Integrated SHAP for feature attribution and designed an explainability pipeline coupling LLM-based reasoning with financial and sentiment data, strengthening the model with causal insights.',
    highlight: '64% directional accuracy',
    facts: ['64% directional accuracy', '250+ companies'],
    stack: ['Python', 'PyTorch', 'NumPy', 'DeepAR', 'SHAP'],
    repo: null, // add the repository URL here when it is public
    site: null,
    demo: null,
    map: { x: -200, y: -120 },
  },
  {
    id: 'band',
    title: 'OpenCV Virtual Band',
    tagline: 'Gesture-Controlled Music',
    heading: 'OpenCV Virtual Band — Gesture-Controlled Music',
    summary:
      'Built a virtual band played with bare hands in front of a webcam: a gesture-controlled violin, air drums and a virtual keyboard. Real-time hand tracking with MediaPipe follows the fingertips, drum strikes are triggered by wrist speed, keys are played by hover-and-tap, and Pygame plays the audio live.',
    highlight: null,
    facts: ['3 instruments', 'real-time hand tracking'],
    stack: ['Python', 'OpenCV', 'MediaPipe', 'Pygame'],
    repo: 'https://github.com/sanjeevanii/virtual-violin-opencv-',
    site: null,
    demo: null,
    map: { x: -140, y: 130 },
  },
  {
    id: 'amazon',
    title: 'Amazon HackOn',
    tagline: 'Algorithm Optimization',
    heading: 'Amazon HackOn — Algorithm Optimization',
    summary:
      'Designed optimized algorithms for scalable problem-solving, focusing on computational efficiency and effective data processing. Applied data structures, algorithmic optimization and complexity analysis to make each solution faster.',
    highlight: null,
    facts: ['hackathon', 'complexity analysis'],
    stack: ['Python', 'Data Structures', 'Algorithms'],
    repo: 'https://github.com/sanjeevanii/amazon-hackon',
    site: null,
    demo: null,
    map: { x: 150, y: 80 },
  },
];

// Lines between stars on the map, by project id.
const EDGES_BY_ID = [
  ['fintellect', 'aisafety'], ['aisafety', 'privacybert'], ['privacybert', 'amazon'],
  ['aisafety', 'band'], ['band', 'amazon'], ['fintellect', 'band'],
  ['photoshield', 'band'], ['photoshield', 'amazon'],
];
const indexOf = (id) => PROJECTS.findIndex((p) => p.id === id);

// The same lines as index pairs into PROJECTS (what the map draws).
export const PROJECT_EDGES = EDGES_BY_ID.map(([a, b]) => [indexOf(a), indexOf(b)]);
