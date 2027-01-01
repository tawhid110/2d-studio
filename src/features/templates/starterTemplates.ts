import type { AspectPreset } from '../../core/schema';
import type { StarterTemplate } from './types';

function dim(aspect: AspectPreset): string {
  return aspect === '16:9' ? '1920x1080' : '1080x1920';
}

const techCodeBreakdown: StarterTemplate = {
  id: 'tpl-tech-code',
  name: 'Tech / Code Breakdown',
  category: 'Developer',
  summary: 'Terminal dark walkthrough with browser mockup, syntax-highlighted TypeScript, and glitch/tick cues.',
  theme: 'terminal_dark',
  defaultAspect: '9:16',
  buildDsl: (aspect) => {
    const portrait = aspect === '9:16';
    return [
      `VIDEO ${dim(aspect)} "Tech Code Breakdown" fps=30 theme=terminal_dark seed=4101`,
      '',
      `SCENE "hook" duration=3.0 theme=terminal_dark backdrop=dot_matrix colors="#07110B,#6EE7A8" transition=cut transitionDuration=0 header="ZERO-DEPENDENCY RENDERER" caption="Pure Canvas 2D pipeline · deterministic frames"`,
      `  SFX t=0.12 kind=glitch volume=0.38 pitch=460`,
      `  SFX t=1.40 kind=tick volume=0.35 pitch=1500`,
      `  MOCKUP browser x=0.5 y=${portrait ? 0.37 : 0.42} w=${portrait ? 0.8 : 0.56} h=${portrait ? 0.24 : 0.36} title="2D Forge Runtime" url="https://local.forge/engine"`,
      `  SPEECH_BUBBLE "No WebGL. No cloud server. Identical frames in preview & export." x=0.5 y=${portrait ? 0.66 : 0.72} w=${portrait ? 0.78 : 0.56} h=${portrait ? 0.13 : 0.15} style=round tail=top-left reveal=0->1@0.2..1.4`,
      '',
      `SCENE "code-walkthrough" duration=3.4 theme=terminal_dark backdrop=dot_matrix colors="#07110B,#34D399" transition=fade transitionDuration=0.4 header="PURE EVALUATION LOOP" caption="SceneDocument IR v1 -> evalSceneAt -> drawEvaluatedFrame"`,
      `  SFX t=0.15 kind=tick volume=0.38 pitch=1450`,
      `  SFX t=1.80 kind=glitch volume=0.34 pitch=520`,
      `  CODE_BLOCK lang=ts x=0.5 y=${portrait ? 0.44 : 0.48} w=${portrait ? 0.84 : 0.66} h=${portrait ? 0.3 : 0.42} lineNumbers=true highlight="2,3" reveal=0->1@0.15..1.8`,
      '  ```ts',
      '  export function renderFrame(doc, t) {',
      '    const frame = evalSceneAt(doc, t);',
      '    drawEvaluatedFrame(ctx, frame);',
      '    return frame.frameIndex;',
      '  }',
      '  ```',
      `  GAUGE bar x=0.5 y=${portrait ? 0.72 : 0.78} w=${portrait ? 0.72 : 0.5} h=${portrait ? 0.1 : 0.11} value=15->98@0.3..2.6 label="Deterministic Match" unit="%" thresholds="0:#6EE7A8,80:#34D399"`,
      '',
      `SCENE "summary" duration=2.8 theme=terminal_dark backdrop=dot_matrix colors="#07110B,#6EE7A8" transition=wipe_left transitionDuration=0.35 header="SHIP OFFLINE VIDEO" caption="Muxed locally in-browser via Mediabunny"`,
      `  SFX t=0.15 kind=tick volume=0.36 pitch=1600`,
      `  SFX t=1.20 kind=ding volume=0.42 pitch=1046.5`,
      `  MOCKUP terminal_window x=0.5 y=${portrait ? 0.48 : 0.5} w=${portrait ? 0.82 : 0.62} h=${portrait ? 0.28 : 0.4} title="exportWorker.ts · 48kHz Stereo"`,
    ].join('\n');
  },
};

const dataScienceExplainer: StarterTemplate = {
  id: 'tpl-data-science',
  name: 'Data & Science Explainer',
  category: 'Explainer',
  summary: 'Paper editorial brief featuring arc gauges, mirrored bar waveforms, animated counters, and chime/ding cues.',
  theme: 'paper_editorial',
  defaultAspect: '9:16',
  buildDsl: (aspect) => {
    const portrait = aspect === '9:16';
    return [
      `VIDEO ${dim(aspect)} "Data & Science Explainer" fps=30 theme=paper_editorial seed=5202`,
      '',
      `SCENE "metric-intro" duration=3.0 theme=paper_editorial backdrop=paper_grid colors="#F4EFE6,#C9BFAE" transition=cut transitionDuration=0 header="SIGNAL EFFICIENCY STUDY" caption="Measured across 10,000 offline cycles"`,
      `  SFX t=0.15 kind=ding volume=0.42 pitch=987.77`,
      `  COUNTER "Throughput Gain" x=0.5 y=${portrait ? 0.36 : 0.38} from=0 to=94.6 startSec=0.2 duration=1.8 decimals=1 suffix="%" fontSize=${portrait ? 0.095 : 0.085} color="#B4532A"`,
      `  GAUGE arc x=0.5 y=${portrait ? 0.64 : 0.66} w=${portrait ? 0.56 : 0.38} h=${portrait ? 0.2 : 0.25} value=12->94.6@0.2..2.0 label="Efficiency Index" unit="%" thresholds="0:#C9BFAE,50:#D97706,80:#B4532A"`,
      '',
      `SCENE "spectrum-wave" duration=3.2 theme=paper_editorial backdrop=paper_grid colors="#F4EFE6,#C9BFAE" transition=fade transitionDuration=0.4 header="HARMONIC SPECTRUM" caption="Mirrored bar waveform synchronized to 48kHz audio"`,
      `  SFX t=0.20 kind=chime volume=0.38 pitch=659.25`,
      `  SFX t=2.10 kind=ding volume=0.44 pitch=1046.5`,
      `  WAVE bars x=0.5 y=${portrait ? 0.44 : 0.46} w=${portrait ? 0.78 : 0.64} h=${portrait ? 0.16 : 0.22} amp=${portrait ? 0.06 : 0.08} cycles=2.5 speed=4.2 bars=26 mirror=true fill="#B4532A" stroke="#29251F"`,
      `  TEXT "Peak energy concentrates in the 2nd harmonic band with zero clipping." x=0.5 y=${portrait ? 0.68 : 0.72} w=${portrait ? 0.78 : 0.62} font="Inter" fontSize=${portrait ? 0.036 : 0.034} color="#29251F" align=center`,
      '',
      `SCENE "takeaway" duration=2.8 theme=paper_editorial backdrop=paper_grid colors="#F4EFE6,#C9BFAE" transition=wipe_up transitionDuration=0.35 header="KEY RESULT" caption="Reproducible data graphics on any device"`,
      `  SFX t=0.30 kind=ding volume=0.45 pitch=1174.66`,
      `  GAUGE ring x=0.5 y=${portrait ? 0.48 : 0.5} w=${portrait ? 0.48 : 0.34} h=${portrait ? 0.24 : 0.34} value=20->100@0.2..1.8 label="Repeatability" unit="%" thresholds="0:#B4532A"`,
    ].join('\n');
  },
};

const stickComedySkit: StarterTemplate = {
  id: 'tpl-stick-skit',
  name: 'Stick-Figure Comedy Skit',
  category: 'Story & Skit',
  summary: 'Manga ink comedy beat with speed lines, animated stick rig, shout/manga bubbles, and impact/pop SFX.',
  theme: 'manga_ink',
  defaultAspect: '9:16',
  buildDsl: (aspect) => {
    const portrait = aspect === '9:16';
    return [
      `VIDEO ${dim(aspect)} "Stick-Figure Comedy Skit" fps=30 theme=manga_ink seed=6303`,
      '',
      `SCENE "setup" duration=3.0 theme=manga_ink backdrop=speed_lines colors="#F7F7F4,#E11D48" transition=cut transitionDuration=0 header="DEPLOY ON FRIDAY?" caption="Episode 01 · Famous Last Words"`,
      `  SFX t=0.12 kind=pop volume=0.45 pitch=640`,
      `  SPEECH_BUBBLE "Relax! It is just a one-line CSS tweak..." x=0.5 y=${portrait ? 0.31 : 0.34} w=${portrait ? 0.78 : 0.52} h=${portrait ? 0.13 : 0.16} style=manga tail=bottom-left reveal=0->1@0.15..1.1`,
      `  RIG wave x=0.5 y=${portrait ? 0.62 : 0.64} scale=${portrait ? 1.15 : 0.9} color="#111111" accent="#E11D48" prop="handR:pointer:#E11D48"`,
      '',
      `SCENE "plot-twist" duration=3.0 theme=manga_ink backdrop=speed_lines colors="#F7F7F4,#111111" transition=zoom_punch transitionDuration=0.3 header="TWO SECONDS LATER" caption="Always run the build before weekend mode"`,
      `  CAMERA shake="0.08,0.45,0.015,22"`,
      `  SFX t=0.08 kind=impact volume=0.55 pitch=74`,
      `  SFX t=1.20 kind=pop volume=0.42 pitch=720`,
      `  SPEECH_BUBBLE "WHY IS PRODUCTION IN COMIC SANS?!" x=0.5 y=${portrait ? 0.31 : 0.34} w=${portrait ? 0.8 : 0.54} h=${portrait ? 0.14 : 0.17} style=shout tail=bottom-right reveal=0->1@0.1..0.85`,
      `  RIG shrug x=0.5 y=${portrait ? 0.62 : 0.64} scale=${portrait ? 1.15 : 0.9} color="#111111" accent="#E11D48"`,
      '',
      `SCENE "recovery" duration=2.8 theme=manga_ink backdrop=paper_grid colors="#F7F7F4,#111111" transition=fade transitionDuration=0.35 header="CRISIS AVERTED" caption="Tests green · rollback complete"`,
      `  SFX t=0.18 kind=pop volume=0.45 pitch=780`,
      `  SFX t=1.10 kind=ding volume=0.42 pitch=1046.5`,
      `  SPEECH_BUBBLE "Saved by automated tests! Never skipping CI again." x=0.5 y=${portrait ? 0.31 : 0.34} w=${portrait ? 0.78 : 0.52} h=${portrait ? 0.13 : 0.16} style=round tail=bottom-left reveal=0->1@0.15..1.0`,
      `  RIG cheer x=0.5 y=${portrait ? 0.62 : 0.64} scale=${portrait ? 1.15 : 0.9} color="#111111" accent="#E11D48" prop="handR:spark:#E11D48"`,
    ].join('\n');
  },
};

const kinetic25dHook: StarterTemplate = {
  id: 'tpl-kinetic-25d',
  name: 'Kinetic Typography / 2.5D Hook',
  category: 'Motion Hook',
  summary: 'Warm sunset gradient mesh with software-projected 2.5D solids, stacked headline cards, and riser/bass_drop SFX.',
  theme: 'warm_sunset',
  defaultAspect: '9:16',
  buildDsl: (aspect) => {
    const portrait = aspect === '9:16';
    return [
      `VIDEO ${dim(aspect)} "Kinetic 2.5D Hook" fps=30 theme=warm_sunset seed=7404`,
      '',
      `SCENE "build-tension" duration=3.0 theme=warm_sunset backdrop=gradient_mesh colors="#2A1724,#FFB36B" transition=cut transitionDuration=0 header="DESIGN IN MOTION" caption="Pure 2.5D projection · zero WebGL overhead"`,
      `  SFX t=0.05 kind=riser volume=0.36 pitch=115`,
      `  SOLID25D octahedron x=0.5 y=${portrait ? 0.38 : 0.42} size=${portrait ? 0.18 : 0.22} rotX=0.3->1.8 rotY=0.2->2.4 color="#FFB36B" edgeColor="#FFF1DC"`,
      `  GROUP x=0.5 y=${portrait ? 0.68 : 0.72} w=${portrait ? 0.84 : 0.72} h=${portrait ? 0.2 : 0.22}`,
      `    TEXT "FAST. CRISP. LOCAL." x=0 y=${portrait ? -0.04 : -0.05} font="Space Grotesk" fontSize=${portrait ? 0.052 : 0.048} color="#FFF1DC" align=center`,
      `    TEXT "Built for 60fps hooks on phones & laptops." x=0 y=${portrait ? 0.045 : 0.055} font="Inter" fontSize=${portrait ? 0.03 : 0.028} color="#FFB36B" align=center`,
      `  END_GROUP`,
      '',
      `SCENE "the-drop" duration=3.0 theme=warm_sunset backdrop=gradient_mesh colors="#2A1724,#F97316" transition=zoom_punch transitionDuration=0.32 header="THE DROP" caption="Riser into bass_drop · synchronized camera punch"`,
      `  CAMERA zoom=1.08->1.0@0..0.45:easeOutQuart shake="0.06,0.35,0.012,20"`,
      `  SFX t=0.06 kind=bass_drop volume=0.55 pitch=52`,
      `  SFX t=1.60 kind=accent volume=0.38 pitch=880`,
      `  FX pulse_rings x=0.5 y=${portrait ? 0.48 : 0.5} r=${portrait ? 0.26 : 0.28} color="#FFB36B" startSec=0.05 duration=2.4 count=6`,
      `  SOLID25D prism x=0.5 y=${portrait ? 0.48 : 0.5} size=${portrait ? 0.2 : 0.24} rotX=0.4->1.6 rotY=0.4->3.1 color="#F97316" edgeColor="#FFF1DC"`,
      '',
      `SCENE "cta-stack" duration=2.8 theme=warm_sunset backdrop=gradient_mesh colors="#2A1724,#FFB36B" transition=fade transitionDuration=0.4 header="CREATE YOUR NEXT REEL" caption="Edit in DSL or JSON · export MP4 or WebM"`,
      `  SFX t=0.20 kind=chime volume=0.4 pitch=587.33`,
      `  STACK ${portrait ? 'column' : 'row'} x=0.5 y=${portrait ? 0.5 : 0.52} w=${portrait ? 0.8 : 0.74} h=${portrait ? 0.34 : 0.36} gap=0.03 align=center justify=center`,
      `    SHAPE rect w=${portrait ? 0.74 : 0.32} h=${portrait ? 0.12 : 0.24} fill="#402235" stroke="#FFB36B"`,
      `    SHAPE rect w=${portrait ? 0.74 : 0.32} h=${portrait ? 0.12 : 0.24} fill="#402235" stroke="#F97316"`,
      `  END_STACK`,
    ].join('\n');
  },
};

export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  techCodeBreakdown,
  dataScienceExplainer,
  stickComedySkit,
  kinetic25dHook,
];
