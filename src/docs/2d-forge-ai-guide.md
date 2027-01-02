# 2D Forge — Master AI Spec Guide (DSL v2)

Paste this guide into any LLM to generate valid, zero-error **2D Forge DSL** scripts on the first try. Output only a single fenced `dsl` code block when generating a video.

---

## 1. Quick Rules

1. **Normalized `0..1` coordinates everywhere:**
   - `x=0.5 y=0.5` is the stage center (`0` = left/top, `1` = right/bottom).
   - `w`, `h`, `r`, `size`, `fontSize`, `maxW`, `gap`, `padding`, `radius` are all normalized `0..1` stage fractions (never raw pixels like `540` or `48`).
   - Inside `GROUP` or `STACK`, coordinates are local `0..1` (relative to the container).
2. **Degrees everywhere for rotations:**
   - `rotation` on layers, `GROUP`, and `CAMERA` is always in **degrees** (e.g., `rotation=-4->4@0..2:easeInOutCubic`), never radians.
   - `SOLID25D` `rotX`/`rotY` and `PLANE25D` `tiltX`/`tiltY` are 3D projection angles in radians (typical range `-3.14..3.14`).
3. **Aspect ratios & resolution:**
   - Vertical (Shorts / Reels): `VIDEO 1080x1920 "Title" fps=30` (or `VIDEO 9:16 "Title"`).
   - Landscape (YouTube / Slides): `VIDEO 1920x1080 "Title" fps=30` (or `VIDEO 16:9 "Title"`).
4. **Safe zones (prevent clipping & overlap):**
   - Top `0.00..0.16` is reserved when `SCENE` sets `header="..."`.
   - Bottom `0.84..1.00` is reserved when `SCENE` sets `caption="..."` (unless `hideCaptionBar=true`).
   - Keep visual layers inside `x=0.08..0.92` and `y=0.20..0.80` (check `y - h/2 >= 0.17` and `y + h/2 <= 0.83`).
5. **3D Face Budget (`<= 350` active faces/frame):**
   - Keep visible `SOLID25D` layers lean (`box` = 6 faces, `prism` = 5, `octahedron` = 8, `frustum` = 6; `<= 350` active faces total per frame).
6. **Common attributes on any layer:**
   - `id`, `start` / `end` (seconds, default `0..sceneDuration`), `visible=true|false`, `role=content|decoration|footer`, `opacity=0..1`, `scale`, `scaleX`, `scaleY`, `rotation` (deg), `x`, `y` (both animatable!).

---

## 2. Exact Directive & Layer Reference

### Structure, Camera & Audio Directives

| Directive | Key Attributes |
| --- | --- |
| `VIDEO` | `1080x1920` \| `1920x1080` \| `9:16` \| `16:9`, `"Title"`, `fps=30`, `seed=42`, `theme=<theme>`, `hideCaptionBar=true\|false`, `masterVolume=0..1` |
| `SCENE` | `"Name"`, `duration=3.0`, `theme=<theme>`, `backdrop=<backdrop>`, `colors="#A,#B"`, `parallax=0..1`, `transition=<transition>`, `transitionDuration=0.4`, `header="..."`, `caption="..."`, `hideCaptionBar=true\|false` |
| `BACKGROUND` | `<backdrop>` (or `style=<backdrop>`), `colors="#A,#B"`, `parallax=0..1` |
| `CAMERA` | `x` (animatable `0..1` offset), `y` (animatable `0..1` offset), `zoom` (animatable), `rotation` (degrees, animatable), `tiltDeg`, `shake="startSec,durationSec,amp,freq"` |
| `GROUP` / `END_GROUP` | `id`, `x`, `y` (animatable), `w`, `h`, `scale`, `rotation` (deg), `opacity`, `clip=true\|false`, `clipRadius=0..1`, `timeOffset`, `start`, `end`, `visible` (max depth 4) |
| `STACK` / `END_STACK` | `row\|column`, `x`, `y`, `w`, `h`, `gap=0..1`, `padding="0.02"` or `"0.02,0.03"`, `align=start\|center\|end\|stretch`, `justify=start\|center\|end\|space-between`, `wrap=true\|false`, `clip=true\|false`, `opacity`, `visible` (max depth 4) |
| `SFX` | `t=0.25`, `kind=<sfx>`, `volume=0..1`, `pitch=440` |
| `AUDIO_TRACK` | `asset=<id>`, `id`, `start=0`, `offset=0`, `duration`, `volume=0..1`, `fadeIn=0.2`, `fadeOut=0.3`, `loop=true\|false` |

### All 17 Layer Types (`BACKGROUND`, `GROUP`, `STACK` + 14 Layer Directives)

| Directive | Positional / Key Attributes |
| --- | --- |
| `TEXT` | `"Copy"`, `x`, `y`, `font=<font>`, `fontSize=0.048`, `weight=400\|600\|700`, `color="#FFF"`, `maxW=0.84`, `align=left\|center\|right\|start\|end`, `dir=ltr\|rtl\|auto`, `bg="#111"` |
| `SHAPE` | `<shape>`, `x`, `y`, `w`, `h`, `r`, `fill`, `stroke`, `lineWidth`, `cornerRadius`, `sides`, `x2`, `y2`, `drawProgress=0..1` |
| `WAVE` | `<waveMode>`, `x`, `y`, `w`, `h`, `amp=0.06`, `cycles=2.5`, `speed=4`, `bars=24`, `fill`, `stroke`, `fillOpacity=0.72`, `mirror=true\|false`, `harmonics=1` |
| `RIG` | `<pose>`, `x`, `y`, `scale=1.0`, `color`, `accent`, `lineWidth=12`, `prop="anchor:kind:#HEX"` (anchors: `handL\|handR\|headTop\|chest\|footL\|footR`; kinds: `pointer\|card\|orb\|spark`) |
| `PLANE25D` | `"Title"`, `x`, `y`, `w`, `h`, `tiltX`, `tiltY`, `fill`, `stroke`, `accent`, `grid=6`, `subtitle`, `metric`, `unit` |
| `SOLID25D` | `<solid>`, `x`, `y`, `size=0.16`, `rotX`, `rotY`, `color`, `edgeColor` |
| `COUNTER` | `"Label"`, `x`, `y`, `from=0`, `to=100`, `startSec=0`, `duration=1.5`, `decimals=0`, `prefix`, `suffix`, `ease=<easing>`, `fontSize=0.08`, `color`, `font=<font>` |
| `CALLOUT` | `"Note"`, `targetX`, `targetY`, `labelX`, `labelY`, `color`, `elbow=angled\|straight`, `drawProgress=0..1` |
| `FX` | `<fxVariant>`, `x`, `y`, `r=0.18`, `color`, `startSec=0`, `duration=1.2`, `count=12` |
| `MOCKUP` | `<device>`, `"Title"`, `x`, `y`, `w`, `h`, `url`, `chromeColor`, `screenColor`, `borderColor`, `cornerRadius=0..1` |
| `CODE_BLOCK` | `lang=<codeLang>`, `x`, `y`, `w`, `h`, `code="line1\nline2"` (or fenced block on next line), `highlight="1,3"`, `lineNumbers=true\|false`, `reveal=0..1` |
| `SPEECH_BUBBLE` | `"Dialogue"`, `x`, `y`, `w`, `h`, `style=<bubbleStyle>`, `tail=<tailDir>`, `fill`, `stroke`, `textColor`, `reveal=0..1` |
| `GAUGE` | `<gaugeVariant>`, `"Label"`, `x`, `y`, `w`, `h`, `min=0`, `max=100`, `value` (animatable), `unit`, `trackColor`, `fillColor`, `thresholds="50:#F59E0B,85:#22C55E"` |
| `SPLIT_COMPARE` | `"LeftTitle"`, `"RightTitle"`, `x`, `y`, `w`, `h`, `splitRatio=0.15..0.85` (animatable), `reveal=0..1`, `leftBadge`, `rightBadge`, `leftColor`, `rightColor`, `leftBg`, `rightBg`, `bars="Label:left:right:max:unit;..."` |
| `IMAGE` | `asset=<id>`, `x`, `y`, `w`, `h`, `fit=contain\|cover\|fill`, `radius=0..1` (upload PNG/WebP/SVG in the app's **Assets** drawer) |

---

## 3. Valid Enum Values

- **Themes (5):** `dark_slate`, `paper_editorial`, `manga_ink`, `terminal_dark`, `warm_sunset`
- **Backdrops (7):** `solid`, `linearGradient`, `radialGradient`, `paper_grid`, `dot_matrix`, `speed_lines`, `gradient_mesh`
- **Transitions (5):** `cut`, `fade`, `wipe_left`, `wipe_up`, `zoom_punch`
- **SFX Kinds (12):** `kick`, `pulse`, `chime`, `whoosh`, `accent`, `impact`, `pop`, `tick`, `riser`, `bass_drop`, `glitch`, `ding`
- **Fonts (3):** `Space Grotesk`, `Inter`, `Noto Sans Bengali`
- **Easings (8):** `linear`, `easeInQuad`, `easeOutQuad`, `easeInOutCubic`, `easeOutQuart`, `easeOutExpo`, `easeInOutQuint`, `easeOutBack`
- **Shapes (10):** `rect`, `circle`, `ring`, `line`, `wave`, `polygon`, `orbit`, `arrow`, `arc`, `path`
- **Wave Modes (4):** `sine`, `bars`, `pulse`, `area`
- **3D Solids (4):** `box`, `prism`, `octahedron`, `frustum`
- **FX Variants (4):** `pulse_rings`, `starburst`, `sparks`, `scan_beam`
- **Mockup Devices (4):** `phone`, `browser`, `terminal_window`, `card`
- **Code Languages (6):** `ts`, `js`, `python`, `json`, `bash`, `plain`
- **Speech Bubble Styles (4):** `round`, `manga`, `thought`, `shout`
- **Speech Bubble Tails (7):** `bottom-left`, `bottom-right`, `top-left`, `top-right`, `left`, `right`, `none`
- **Gauge Variants (3):** `arc`, `ring`, `bar`
- **Image Fits (3):** `contain`, `cover`, `fill`
- **Rig Poses (5):** `wave`, `point`, `cheer`, `shrug`, `idle`

---

## 4. Animation Syntax

Any animatable property (`x`, `y`, `scale`, `rotation`, `opacity`, `zoom`, `value`, `reveal`, `splitRatio`, `rotX`, `rotY`, `tiltX`, `tiltY`) supports:

- **Static number:** `x=0.5`
- **Two-point shorthand:** `x=0.25->0.5@0..0.8:easeOutQuart`
- **Ease function:** `y="ease(0.35->0.5@0.1..0.9, easeOutExpo)"`
- **Spring physics:** `scale="spring(0.75->1.0@0.2, 240, 18)"` (stiffness, damping)
- **Multi-keyframe track:** `x="keyframes(0:0.25:easeOutQuad, 1.2:0.5:easeInOutCubic, 2.4:0.75)"`

---

## 5. Complete Example Scripts

### Example 1: Tech / Code Breakdown

```dsl
VIDEO 1080x1920 "Zero-WebGL Pipeline" fps=30 theme=terminal_dark seed=101
SCENE "Pipeline" duration=3.4 theme=terminal_dark backdrop=dot_matrix header="ZERO-WEBGL PIPELINE" caption="Pure Canvas 2D + Mediabunny MP4"
  SFX t=0.15 kind=glitch volume=0.4
  SFX t=0.65 kind=tick volume=0.35
  SFX t=1.25 kind=tick volume=0.35
  SFX t=2.25 kind=ding volume=0.45
  MOCKUP terminal_window "forge-cli" x=0.5 y=0.29 w=0.84 h=0.18
  CODE_BLOCK lang=ts x=0.5 y=0.51 w=0.84 h=0.22 highlight="2,3" reveal=0->1@0.2..1.6:easeOutQuart code="const frame = evalSceneAt(doc, t);\ndrawEvaluatedFrame(ctx, frame);\nawait videoSource.add(t, dt);"
  GAUGE arc "RENDER BUDGET" x=0.5 y=0.73 w=0.54 h=0.16 min=0 max=100 value=0->96@0.4..2.4:easeOutExpo unit="%" thresholds="60:#F59E0B,85:#22C55E"
```

### Example 2: Science / Data Explainer

```dsl
VIDEO 1080x1920 "Audio Signal Benchmark" fps=30 theme=paper_editorial seed=202
SCENE "Benchmark" duration=3.6 theme=paper_editorial backdrop=paper_grid header="AUDIO SIGNAL BENCHMARK" caption="48kHz deterministic PCM synthesis"
  SFX t=0.2 kind=pop volume=0.35
  SFX t=1.8 kind=ding volume=0.45
  WAVE bars x=0.5 y=0.27 w=0.78 h=0.11 amp=0.045 bars=28 speed=5 fill="#0F766E"
  COUNTER "PEAK EFFICIENCY" x=0.5 y=0.41 from=0 to=99.4 decimals=1 suffix="%" startSec=0.2 duration=1.8 fontSize=0.072 color="#0F766E"
  SPLIT_COMPARE "Legacy" "2D Forge" x=0.5 y=0.66 w=0.84 h=0.28 splitRatio=0.46->0.54@0.4..2.2:easeInOutCubic reveal=0->1@0.3..1.4:easeOutQuart leftBadge="V1" rightBadge="V2" leftColor="#CBD5E1" rightColor="#34D399" leftBg="#1E293B" rightBg="#064E3B" bars="FPS:30:60:60:fps;RAM:210:48:250:MB;Export:24:6:30:s"
```

### Example 3: Stick-Figure Comedy Skit (English + Bangla)

```dsl
VIDEO 1080x1920 "Deadline Skit" fps=30 theme=manga_ink seed=303
SCENE "Skit" duration=3.8 theme=manga_ink backdrop=speed_lines header="DEADLINE IN 5 MIN" caption="English + বাংলা native typography"
  SFX t=0.15 kind=impact volume=0.5
  SFX t=1.35 kind=pop volume=0.42
  SFX t=2.15 kind=chime volume=0.35
  SPEECH_BUBBLE "Ship it now! এখনই লঞ্চ করো!" x=0.5 y=0.29 w=0.82 h=0.14 style=shout tail=bottom-left reveal=0->1@0.15..0.95:easeOutBack
  RIG wave x=0.34 y=0.60 scale=0.92 prop="handR:spark:#E11D48"
  SPEECH_BUBBLE "Wait—tests passed!" x=0.65 y=0.47 w=0.52 h=0.12 style=manga tail=bottom-right start=1.3 end=3.8 reveal=0->1@1.3..1.9:easeOutQuad
  TEXT "সব ঠিক আছে!" x=0.66 y=0.67 font="Noto Sans Bengali" fontSize=0.042 maxW=0.46 color="#111111" start=1.8 end=3.8
```

### Example 4: Multi-Scene 2.5D Kinetic Hook

```dsl
VIDEO 1080x1920 "Kinetic 2.5D Hook" fps=30 theme=warm_sunset seed=404
SCENE "BuildUp" duration=2.8 theme=warm_sunset backdrop=gradient_mesh header="PURE 2.5D MOTION" caption="Zero WebGL · 100% Canvas 2D"
  CAMERA zoom=1.0->1.06@0..2.8:easeInOutCubic rotation=-2->2@0..2.8:easeInOutCubic
  SFX t=0.1 kind=riser volume=0.45
  SOLID25D octahedron x=0.28->0.5@0..1.2:easeOutQuart y=0.33->0.37@0..1.2:easeOutQuart size=0.16 rotX=0.3->2.2@0..2.8 rotY=0.4->3.6@0..2.8 color="#F59E0B" edgeColor="#FEF3C7"
  STACK column x=0.5 y=0.66 w=0.82 h=0.25 gap=0.025 align=center justify=center
    TEXT "60 FPS ON MOBILE" maxW=0.76 fontSize=0.042 color="#FFFBEB"
    TEXT "DETERMINISTIC MP4" maxW=0.76 fontSize=0.036 color="#FDE68A"
  END_STACK
SCENE "Drop" duration=2.6 theme=warm_sunset backdrop=gradient_mesh transition=zoom_punch header="DROP THE BEAT" caption="Built for 8GB Android Chrome"
  CAMERA zoom=1.08->1.0@0..0.8:easeOutExpo shake="0.05,0.35,0.012,18"
  SFX t=0.05 kind=bass_drop volume=0.55
  SFX t=0.55 kind=accent volume=0.4
  FX starburst x=0.5 y=0.47 r=0.26 color="#F59E0B" startSec=0.05 duration=1.4 count=14
  SOLID25D box x=0.5 y=0.45 size=0.17 rotX=0.4->2.8@0..2.6 rotY=0.5->4.2@0..2.6 color="#FB7185" edgeColor="#FFF1F2"
  TEXT "RENDER READY" x=0.5 y=0.69 fontSize=0.052 scale="spring(0.75->1.0@0.15,240,16)" color="#FFFBEB"
```

### Example 5: Mobile Launch Card (v2 `ICON` + `enter`/`exit` Shorthands)

Any layer supports one-word shorthands: `enter=pop|slide_up|slide_down|slide_left|slide_right|fade|zoom`, `exit=fade|pop|slide_down|slide_up`, `enterDur=0.35`, `exitDur=0.3`.
Built-in vector icons (`ICON <name>`): `rocket`, `bolt`, `heart`, `star`, `check`, `play`, `code`, `flame`, `globe`, `music`, `sparkles`, `lock`, `bell`, `trophy`, `arrow_up`, `phone`.

```dsl
VIDEO 1080x1920 "Launch Card" fps=30 theme=dark_slate seed=505
SCENE "Launch" duration=3.0 theme=dark_slate backdrop=gradient_mesh colors="#0F172A,#1E293B" header="CODE TO MOTION" caption="Built for mobile creators"
  SFX t=0.1 kind=pop volume=0.4
  ICON rocket x=0.5 y=0.38 size=0.16 color="#F59E0B" enter=pop exit=fade
  TEXT "SHIP FASTER" x=0.5 y=0.56 fontSize=0.06 color="#F8FAFC" enter=slide_up exit=fade
  TEXT "Edit code · tap canvas · export MP4" x=0.5 y=0.65 fontSize=0.032 color="#94A3B8" enter=fade enterDur=0.5
```

