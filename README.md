<div align="center">

<img src="public/og-image.jpg" alt="Sanjeevani Shrivastava — A study of resonance" width="100%" />

# Sanjeevani Shrivastava

### Opus II · a study of resonance · Prayagraj

A portfolio that behaves like a concert program.
Scroll, and a violin and its ensemble sink into the name.
Stay, and the page keeps playing: a Chladni plate, a Bloch sphere, a star map of the work, and a space battle under the coda.

**B.Tech, Computer Science and Engineering (Data Science)**
Vellore Institute of Technology, Vellore · expected 2028
Open to **Summer 2027** internships in machine learning, computer vision, and research.

[Email](mailto:sanjeevaniiiiis@gmail.com) · [GitHub](https://github.com/sanjeevanii) · [LinkedIn](https://www.linkedin.com/in/sanjeevani-shrivastava/) · [Résumé](public/resume.pdf)

</div>

---

## Open the hall

```bash
npm install
npm run dev
```

Vite serves the site at `http://localhost:5173`. If that port is taken, it prints the next one.

The page opens on a short film. Skip it with the skip control, or press `Escape` or `Enter`. Sound starts muted. Unmute from the header when you want the room to ring.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | ESLint |

---

## The program

The page is one score. Each section is a movement.

| | Movement | What you meet |
| --- | --- | --- |
| | **Overture** | A skippable opening. Phones play the heavier WebGL film. Desktops play a lighter canvas film. Reduced motion walks straight into the hall. |
| | **Hero** | A Three.js violin, flute, harp, and metronome. Scroll lowers the ensemble and raises the name. Hover the name and the violin plays it. |
| **§ I** | Background | Data Science at VIT. Research internship at IIT Mandi, 28 May–29 July 2026, on deepfake detection, with Dr. Aditya Nigam. |
| **§ II** | Projects | The same six works, twice: once as a constellation you can pan, once as plain cards. |
| **§ III** | Accolades | Robowars, ATMOS, certifications, Women Techie of the Year, and Flipkart Grid 8.0 semi-finalist. |
| **§ IV** | Responsibility | Team Orcus combat robotics, violin and ensemble, and AI/ML Senior Core with Team Lambda at VIT. |
| **§ V** | Instruments | A Bloch sphere with X, Y, Z, and H. A four-layer network you can pulse, a camera frustum you can sweep, and a scalar field you can excite. |
| **§ VI** | The plate | A live Chladni figure. Sing into the mic and the mode follows your pitch. |
| | **Coda** | Email, phone, GitHub, LinkedIn, the résumé, two CSS suns, and a canvas battle that only runs while the footer is near. |

<img src="public/hero-orchestra.jpg" alt="The hero ensemble: violin, flute, harp, and metronome" width="100%" />

---

## How to play it

The violin is the instrument, not a decoration.

- **Strings.** On a desktop with motion allowed, click `G D A E` or press `1 2 3 4`. Open pitches are 196.0, 293.7, 440.0, and 659.3 Hz.
- **Melodies.** The row beside the strings plays a Chaconne opening, a short Bach excerpt, and six Star Wars cues: Imperial March, Cantina, the Force theme, the duel, Rey’s theme, and Binary Sunset.
- **Her name.** Hover *Sanjeevani Shrivastava*. Each letter maps onto A natural minor and the phrase resolves home to a long A4. The whole line is synthesized in the browser. There is no audio file.
- **MIDI.** The piano key asks for a keyboard and plucks the model from incoming notes.
- **The plate.** In § VI, *sing to the plate* uses the microphone. Pitch picks the Chladni mode `(n, m)`. Nothing is uploaded.
- **Themes.** The header cycles four rooms and remembers the choice in `localStorage` under `psan-theme`:

| Theme | Room |
| --- | --- |
| `concert` | Default. Warm gold, Cormorant Garamond, a dark acoustic hall. |
| `quantum` | Magenta interference on black. |
| `blueprint` | Ice blue, like a drawing on a sheet. |
| `starwars` | Deep space. A Death Star sits behind the figure. |

- **Jedi.** Type `jedi` anywhere that isn’t a text field. The strings take on a lightsaber glow and an R2 chirp answers. Type it again to put the violin back. Mute covers the chirp and the hidden breathing cue, not only the strings.
- **Grogu.** Once a session, a small silhouette looks in from the right edge, then leaves.
- **Games.** *launch combat sim* on the Team Orcus card opens Robowars. *play rhythm game* on the violin card opens a four-lane chart on `D F J K`, with Easy, Medium, Hard, Very Hard, and Impossible. Medium is the default. Tempo, density, scroll speed, and the hit window all change together. Impossible is 200 bpm with constant chords.

On a phone, or with `prefers-reduced-motion`, the hero is a still of the ensemble. The string keys stay hidden, because there is no live violin to pluck. Widen the window past 768px and the WebGL violin comes back.

Three.js scenes pause when they leave the viewport, and again when the tab is hidden.

---

## Selected works

The star map and the card grid read the same list in `src/projects.js`. Click a star for the card. `Escape`, the close button, or the backdrop puts it away. Panning the map is not reset by opening a card.

| Work | In one line | Code |
| --- | --- | --- |
| **Multi-Agentic AI Safety** | Separate agents check text for harm, bias, privacy leaks, and hallucination risk, then a critic merges them into one report and a Streamlit dashboard. | Not public yet |
| **PrivacyBERT** | `bert-base-multilingual-cased` fine-tuned on AI4Privacy (200k+ samples) to mask emails, phone numbers, and card numbers. | [sanjeevanii/PrivacyBERT](https://github.com/sanjeevanii/PrivacyBERT) |
| **Fintellect** | DeepAR forecasts for 250+ companies, reported at 64% directional accuracy, with SHAP and an explainability pass over financial and sentiment context. | Not public yet |
| **OpenCV Virtual Band** | A webcam band: violin, air drums, and a keyboard, driven by MediaPipe and played with Pygame. | [virtual-violin-opencv-](https://github.com/sanjeevanii/virtual-violin-opencv-) |
| **Amazon HackOn** | Algorithm problems worked for speed: data structures, complexity, and tighter solutions. | [amazon-hackon](https://github.com/sanjeevanii/amazon-hackon) |
| **PhotoShield** | BlockVerify’s photo layer: a browser fingerprint and an owner signature anchored on Algorand, plus a perceptual hash for re-encoded copies. The photo stays on the device. | [live site](https://blockverify-qurz.onrender.com) · [sanjeevanii/BlockVerify-FedVerify-And-PhotoShield](https://github.com/sanjeevanii/BlockVerify-FedVerify-And-PhotoShield) |

**Try a NER demo** on the PrivacyBERT card runs `Xenova/bert-base-NER` in the browser and marks people, organizations, and places. That demo is not the fine-tuned PrivacyBERT checkpoint. The model downloads once, then stays on the device.

---

## Recognition

- **1st**, international Robowars, IIT Bombay Techfest ’25.
- **2nd**, Combat Robotics, ATMOS ’24, BITS Hyderabad, against national teams.
- **2nd**, Robowars, VIT Gravitas.
- **Women Techie of the Year**, VIT Vellore.
- **National Semi-Finalist**, Flipkart Grid 8.0, top 1% among 1.3 lakh participants. The card downloads the certificate.
- Coursera certifications in Generative AI, Large Language Models, Cybersecurity, and Quantum Computing, plus IBM’s Python for Data Science, AI, and Development.

Positions on the page, beside the accolades:

- **Combat robotics engineering**, Team Orcus. Electrical design, wiring, and power for match-ready robots.
- **National-level violinist.** Classical and contemporary playing, and ensemble arrangements. The badge is Music & Ensemble.
- **AI/ML Senior Core**, Team Lambda at VIT. A government-funded robotics effort on AI/ML automation for cleaning solar panels.

---

## Stack

| | |
| --- | --- |
| App | React 19, Vite 8, a single page |
| 3D | Three.js. The violin, the Bloch sphere, the network, the frustum, the field, and a tuning fork in the footer |
| Picture | Canvas for the battle and the star map. SVG for the score and the Chladni figure behind the page |
| Sound | Web Audio only. Additive violin, a short concert-hall impulse, and the signature melody. No samples |
| Models in the browser | `@xenova/transformers` for the NER demo. `@tensorflow/tfjs` and COCO-SSD for detection. `@mlc-ai/web-llm` is on the dependency list for an assistant that is not mounted |
| Type | Cormorant Garamond for the name, Space Mono for the labels, Inter for the rest |

Theme colors and type live as CSS variables on `[data-theme="concert"]`, `quantum`, `blueprint`, and `starwars` in `src/index.css`.

Sharing the URL is not a blank card. `index.html` carries a description, Open Graph tags, and `public/og-image.jpg` (1200×630).

---

## Where things live

```
San2Port/
├── index.html                 title, description, Open Graph
├── public/
│   ├── resume.pdf
│   ├── og-image.jpg           share card
│   ├── hero-orchestra.jpg     still hero for phones and reduced motion
│   └── ach-*.webp, pos-*.webp accolade and position photos
└── src/
    ├── main.jsx               React entry
    ├── App.jsx                the score: hero, sections, contact, demos
    ├── index.css              the four themes
    ├── chladni-three.js       violin, plate, Bloch, audio, MIDI pluck
    ├── projects.js            the only project list (map + grid)
    ├── QuantumIntro.jsx       phone opening
    ├── QuantumIntroLite.jsx   desktop opening
    ├── components/
    │   ├── ConstellationMap.jsx
    │   ├── StarWarsBattle.jsx
    │   ├── RhythmGame.jsx
    │   ├── RoboWarsGame.jsx
    │   └── FluidBackground.jsx
    └── demos/
        ├── PrivacyBertDemo.jsx
        └── YoloDemo.jsx
```

`src/components/AssistantWidget.jsx` knows the same facts as the page. It is not mounted. Leave it that way unless you mean to turn the assistant on.

---

## A few true details, so the next edit stays honest

- Fintellect and the multi-agent safety project have no public repository. Their cards are not links. Add a URL in `src/projects.js` when one exists.
- The hero lighting, the flute lying left of the neck, and the downward scroll of the ensemble are tuned in `createViolin` inside `src/chladni-three.js`. Scroll moves the orchestra down in the world. It does not crane the camera up.
- The footer battle is intentional. The CSS around it fades the coda into that sequence. The sequence itself should stay as it is.
- Photos that 404 fall back to a drawn placeholder. Missing files do not break the layout.
- `src/demos/YoloDemo.jsx` can run COCO-SSD `lite_mobilenet_v2` on the webcam. No card opens it. It is not one of the research detectors.

---

<div align="center">

*Do. Or do not. There is no try.*

Sanjeevani Shrivastava · Opus II · MMXXVI · Prayagraj
25.4358° N, 81.8463° E

[sanjeevaniiiiis@gmail.com](mailto:sanjeevaniiiiis@gmail.com) · +91 9369868766

</div>
