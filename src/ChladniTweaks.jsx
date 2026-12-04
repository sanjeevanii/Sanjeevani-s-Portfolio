import React, { useEffect } from 'react';
import { useTweaks, TweaksPanel, TweakSection, TweakSlider, TweakToggle, TweakSelect } from './tweaks-panel.jsx';

const TWEAK_DEFAULTS = {
  "stringThickness": 0.8,
  "stringGlow": 0.0,
  "stringPalette": "default",
  "showKeypad": true,
  "autoSpin": true
};

export default function ChladniTweaks() {
  const [v, setTweak] = useTweaks(TWEAK_DEFAULTS);

  // Apply to the violin whenever values change
  useEffect(() => {
    const apply = () => {
      const host = window.__violinHost;
      if (host && host.__setStringStyle) {
        host.__setStringStyle({
          radiusMul: v.stringThickness,
          emissive:  v.stringGlow,
          palette:   v.stringPalette,
        });
      }
    };
    apply();
    const id = setInterval(apply, 250);
    const stop = setTimeout(() => clearInterval(id), 3000);
    return () => { clearInterval(id); clearTimeout(stop); };
  }, [v.stringThickness, v.stringGlow, v.stringPalette]);

  useEffect(() => {
    const k = document.querySelector(".violin-keys");
    if (k) k.style.display = v.showKeypad ? "" : "none";
  }, [v.showKeypad]);

  return (
    <TweaksPanel title="Chladni Tweaks">
      <TweakSection label="Strings">
        <TweakSlider
          label="thickness"
          value={v.stringThickness}
          onChange={(x) => setTweak("stringThickness", x)}
          min={0.6} max={4.5} step={0.1} unit="×"
        />
        <TweakSlider
          label="glow"
          value={v.stringGlow}
          onChange={(x) => setTweak("stringGlow", x)}
          min={0} max={1} step={0.05}
        />
        <TweakSelect
          label="palette"
          value={v.stringPalette}
          onChange={(x) => setTweak("stringPalette", x)}
          options={[
            { value: "default", label: "natural" },
            { value: "gold",    label: "polished gold" },
            { value: "neon",    label: "neon" },
            { value: "ivory",   label: "ivory" },
          ]}
        />
      </TweakSection>
      <TweakSection label="Hero">
        <TweakToggle
          label="show keypad"
          value={v.showKeypad}
          onChange={(x) => setTweak("showKeypad", x)}
        />
      </TweakSection>
    </TweaksPanel>
  );
}
