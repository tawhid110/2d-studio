/**
 * Demo A: 10s 9:16 Abstract Tech & Wave Physics Explainer.
 * Strictly ZERO stick figures / rig layers.
 * Showcases software 2.5D tilted planes, isolated convex solids, analytical springs,
 * harmonic waves, and bundled offline Space Grotesk / Inter / Noto Sans Bengali typography.
 */

import { SCENE_SCHEMA_VERSION, type AspectPreset, type SceneDocument } from '../core/schema';

export function createDemoTechExplain(aspect: AspectPreset = '9:16'): SceneDocument {
  const isLandscape = aspect === '16:9';
  const width = isLandscape ? 1920 : 1080;
  const height = isLandscape ? 1080 : 1920;
  const cx = width * 0.5;
  const cy = height * 0.5;

  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    id: `demo-tech-explain-${aspect.replace(':', 'x')}`,
    title: 'Harmonic Resonance — Abstract Physics',
    description:
      '10s pure-2D & 2.5D software-projected wave mechanics explainer with zero stick figures.',
    width,
    height,
    fps: 30,
    duration: 10,
    seed: 202604,
    camera: {
      x: 0,
      y: 0,
      zoom: [
        { t: 0, value: 1.05 },
        { t: 1.2, value: 1.0, easing: 'easeOutQuart' },
        { t: 6.2, value: 1.0, easing: 'linear' },
        { t: 7.4, value: 1.04, easing: 'easeInOutCubic' },
        { t: 10, value: 1.0, easing: 'easeOutQuart' },
      ],
      rotation: 0,
    },
    audioCues: [
      { t: 0.08, kind: 'kick', pitchHz: 54, gain: 0.42 },
      { t: 0.65, kind: 'chime', pitchHz: 440, gain: 0.28 },
      { t: 1.5, kind: 'pulse', pitchHz: 220, gain: 0.25 },
      { t: 2.8, kind: 'whoosh', gain: 0.34 },
      { t: 3.2, kind: 'kick', pitchHz: 58, gain: 0.4 },
      { t: 4.5, kind: 'chime', pitchHz: 554.37, gain: 0.3 },
      { t: 5.8, kind: 'accent', pitchHz: 659.25, gain: 0.26 },
      { t: 6.6, kind: 'whoosh', gain: 0.34 },
      { t: 7.0, kind: 'kick', pitchHz: 52, gain: 0.42 },
      { t: 8.2, kind: 'chime', pitchHz: 880, gain: 0.26 },
      { t: 9.2, kind: 'pulse', pitchHz: 220, gain: 0.22 },
    ],
    layers: [
      // 1. Deep slate-obsidian radial backdrop + scrolling engineering grid
      {
        id: 'bg-field',
        name: 'Backdrop Grid',
        type: 'background',
        startTime: 0,
        endTime: 10,
        zIndex: 0,
        style: 'radialGradient',
        colors: ['#161B26', '#0D1017', '#08090D'],
        grid: {
          enabled: true,
          spacing: 72,
          color: 'rgba(148, 163, 184, 0.09)',
          lineWidth: 1,
          dotRadius: 1.6,
          scrollSpeedY: 24,
        },
      },

      // 2. Subtle outer calibration ring
      {
        id: 'ring-outer',
        name: 'Phase Calibration Ring',
        type: 'shape',
        shape: 'ring',
        startTime: 0,
        endTime: 10,
        zIndex: 2,
        radius: isLandscape ? 360 : 410,
        stroke: 'rgba(56, 189, 248, 0.16)',
        lineWidth: 2,
        dash: [14, 14],
        dashSpeed: 22,
        transform: {
          x: isLandscape ? cx + 310 : cx,
          y: isLandscape ? cy : cy - 110,
          rotation: [
            { t: 0, value: 0 },
            { t: 10, value: 0.9, easing: 'linear' },
          ],
          opacity: [
            { t: 0, value: 0 },
            { t: 0.8, value: 1, easing: 'easeOutQuad' },
            { t: 9.4, value: 1, easing: 'linear' },
            { t: 10, value: 0.35, easing: 'easeOutQuad' },
          ],
        },
      },

      // 3. Orbital electron dots around the core solid
      {
        id: 'orbit-ring-primary',
        name: 'Harmonic Orbit',
        type: 'shape',
        shape: 'orbit',
        startTime: 0.4,
        endTime: 10,
        zIndex: 4,
        stroke: 'rgba(245, 158, 11, 0.25)',
        lineWidth: 2,
        orbit: {
          rx: isLandscape ? 250 : 310,
          ry: isLandscape ? 92 : 112,
          dotCount: 4,
          dotRadius: 7,
          speed: 1.35,
          dotColor: '#F59E0B',
        },
        transform: {
          x: isLandscape ? cx + 310 : cx,
          y: isLandscape ? cy : cy - 120,
          rotation: -0.26,
          opacity: [
            { t: 0.4, value: 0 },
            { t: 1.1, value: 1, easing: 'easeOutQuart' },
            { t: 9.3, value: 1, easing: 'linear' },
            { t: 10, value: 0, easing: 'easeOutQuad' },
          ],
        },
      },

      // 4. Primary 2.5D Tilted Telemetry Plane (Phase I: 0.3s - 6.6s)
      {
        id: 'plane-harmonic-deck',
        name: '2.5D Spectrum Plane',
        type: 'plane25d',
        startTime: 0.3,
        endTime: 6.7,
        zIndex: 5,
        width: isLandscape ? 620 : 780,
        height: isLandscape ? 330 : 380,
        tiltX: {
          kind: 'wave',
          base: 0.34,
          amplitude: 0.08,
          frequency: 0.25,
          phase: 0.2,
        },
        tiltY: {
          kind: 'wave',
          base: -0.22,
          amplitude: 0.14,
          frequency: 0.2,
          phase: 0,
        },
        yawZ: -0.04,
        focalLength: 960,
        fill: 'rgba(24, 30, 44, 0.88)',
        stroke: 'rgba(56, 189, 248, 0.55)',
        gridColor: 'rgba(56, 189, 248, 0.16)',
        gridDivisions: 8,
        accentColor: '#38BDF8',
        title: 'FOURIER HARMONIC PLANE',
        subtitle: 'Closed-form spring · Zero WebGL',
        metricValue: '440.0',
        metricUnit: 'Hz',
        waveformPhaseSpeed: 4.2,
        transform: {
          x: isLandscape ? cx - 320 : cx,
          y: {
            kind: 'spring',
            from: isLandscape ? cy + 280 : cy + 560,
            to: isLandscape ? cy + 120 : cy + 360,
            startTime: 0.4,
            spring: { stiffness: 160, damping: 18, mass: 1 },
          },
          opacity: [
            { t: 0.3, value: 0 },
            { t: 0.75, value: 1, easing: 'easeOutQuart' },
            { t: 6.1, value: 1, easing: 'linear' },
            { t: 6.7, value: 0, easing: 'easeInOutCubic' },
          ],
        },
      },

      // 5. Secondary 2.5D Tilted Plane (Phase II: 6.4s - 10s)
      {
        id: 'plane-phase-lock',
        name: '2.5D Phase Lock Plane',
        type: 'plane25d',
        startTime: 6.4,
        endTime: 10,
        zIndex: 6,
        width: isLandscape ? 640 : 790,
        height: isLandscape ? 330 : 380,
        tiltX: {
          kind: 'wave',
          base: 0.28,
          amplitude: 0.06,
          frequency: 0.3,
          phase: 1.0,
        },
        tiltY: {
          kind: 'wave',
          base: 0.18,
          amplitude: 0.12,
          frequency: 0.22,
          phase: 0.5,
        },
        yawZ: 0.03,
        focalLength: 960,
        fill: 'rgba(28, 25, 36, 0.9)',
        stroke: 'rgba(245, 158, 11, 0.6)',
        gridColor: 'rgba(245, 158, 11, 0.16)',
        gridDivisions: 8,
        accentColor: '#F59E0B',
        title: 'DETERMINISTIC SYNC',
        subtitle: 'Identical Canvas 2D & Worker Export',
        metricValue: '30.0',
        metricUnit: 'FPS',
        waveformPhaseSpeed: 5.5,
        transform: {
          x: isLandscape ? cx - 320 : cx,
          y: {
            kind: 'spring',
            from: isLandscape ? cy + 320 : cy + 620,
            to: isLandscape ? cy + 120 : cy + 360,
            startTime: 6.45,
            spring: { stiffness: 175, damping: 19, mass: 1 },
          },
          opacity: [
            { t: 6.4, value: 0 },
            { t: 6.85, value: 1, easing: 'easeOutQuart' },
            { t: 10, value: 1, easing: 'linear' },
          ],
        },
      },

      // 6. Isolated Convex Solid #1: Rotating Octahedron Core
      {
        id: 'solid-octahedron',
        name: 'Resonance Octahedron',
        type: 'solid25d',
        solid: 'octahedron',
        startTime: 0.2,
        endTime: 10,
        zIndex: 8,
        size: {
          kind: 'spring',
          from: 40,
          to: isLandscape ? 235 : 270,
          startTime: 0.25,
          spring: { stiffness: 140, damping: 15, mass: 1 },
        },
        heightRatio: 1.05,
        rotX: [
          { t: 0, value: 0.35 },
          { t: 10, value: 2.8, easing: 'linear' },
        ],
        rotY: [
          { t: 0, value: 0.2 },
          { t: 10, value: 6.48, easing: 'linear' },
        ],
        rotZ: 0.18,
        focalLength: 920,
        baseColor: '#38BDF8',
        edgeColor: 'rgba(240, 249, 255, 0.55)',
        transform: {
          x: isLandscape ? cx + 310 : cx,
          y: {
            kind: 'wave',
            base: isLandscape ? cy : cy - 120,
            amplitude: 16,
            frequency: 0.4,
            phase: 0,
          },
          opacity: [
            { t: 0.2, value: 0 },
            { t: 0.65, value: 1, easing: 'easeOutQuart' },
            { t: 9.6, value: 1, easing: 'linear' },
            { t: 10, value: 0.85, easing: 'easeOutQuad' },
          ],
        },
      },

      // 7. Isolated Convex Solid #2: Hexagonal Prism Satellite
      {
        id: 'solid-prism-satellite',
        name: 'Hex Prism Satellite',
        type: 'solid25d',
        solid: 'prism',
        startTime: 2.6,
        endTime: 10,
        zIndex: 9,
        size: {
          kind: 'spring',
          from: 10,
          to: isLandscape ? 116 : 128,
          startTime: 2.7,
          spring: { stiffness: 170, damping: 17, mass: 1 },
        },
        heightRatio: 1.15,
        rotX: [
          { t: 2.6, value: 0.6 },
          { t: 10, value: 3.4, easing: 'linear' },
        ],
        rotY: [
          { t: 2.6, value: 0 },
          { t: 10, value: -5.4, easing: 'linear' },
        ],
        focalLength: 880,
        baseColor: '#F59E0B',
        edgeColor: 'rgba(255, 251, 235, 0.55)',
        transform: {
          x: isLandscape ? cx + 560 : cx + 315,
          y: {
            kind: 'wave',
            base: isLandscape ? cy - 210 : cy - 340,
            amplitude: 18,
            frequency: 0.5,
            phase: 1.3,
          },
          opacity: [
            { t: 2.6, value: 0 },
            { t: 3.1, value: 1, easing: 'easeOutQuad' },
            { t: 10, value: 1, easing: 'linear' },
          ],
        },
      },

      // 8. Isolated Convex Solid #3: Cube Counter-Weight
      {
        id: 'solid-cube-counter',
        name: 'Calibration Cube',
        type: 'solid25d',
        solid: 'box',
        startTime: 3.0,
        endTime: 10,
        zIndex: 9,
        size: {
          kind: 'spring',
          from: 10,
          to: isLandscape ? 104 : 114,
          startTime: 3.1,
          spring: { stiffness: 165, damping: 16, mass: 1 },
        },
        heightRatio: 1,
        rotX: [
          { t: 3.0, value: -0.4 },
          { t: 10, value: 2.9, easing: 'linear' },
        ],
        rotY: [
          { t: 3.0, value: 0.4 },
          { t: 10, value: 5.2, easing: 'linear' },
        ],
        focalLength: 880,
        baseColor: '#34D399',
        edgeColor: 'rgba(236, 253, 245, 0.55)',
        transform: {
          x: isLandscape ? cx + 65 : cx - 320,
          y: {
            kind: 'wave',
            base: isLandscape ? cy + 230 : cy + 75,
            amplitude: 14,
            frequency: 0.45,
            phase: 2.4,
          },
          opacity: [
            { t: 3.0, value: 0 },
            { t: 3.5, value: 1, easing: 'easeOutQuad' },
            { t: 10, value: 1, easing: 'linear' },
          ],
        },
      },

      // 9. Multi-harmonic interference wave
      {
        id: 'wave-primary',
        name: 'Primary Carrier Wave',
        type: 'shape',
        shape: 'wave',
        startTime: 0.5,
        endTime: 10,
        zIndex: 7,
        stroke: '#38BDF8',
        lineWidth: 4,
        wave: {
          length: isLandscape ? 640 : 880,
          amplitude: [
            { t: 0.5, value: 0 },
            { t: 1.5, value: 44, easing: 'easeOutQuart' },
            { t: 5.0, value: 64, easing: 'easeInOutCubic' },
            { t: 8.5, value: 36, easing: 'easeInOutCubic' },
            { t: 10, value: 28, easing: 'easeOutQuad' },
          ],
          cycles: 3,
          phaseSpeed: 3.6,
          samples: 120,
          harmonics: 3,
        },
        transform: {
          x: isLandscape ? cx - 320 : cx,
          y: isLandscape ? cy + 375 : cy + 690,
          opacity: 0.9,
        },
      },

      // 10. Secondary phase-shifted harmonic wave
      {
        id: 'wave-secondary',
        name: 'Secondary Overtone Wave',
        type: 'shape',
        shape: 'wave',
        startTime: 1.0,
        endTime: 10,
        zIndex: 6,
        stroke: 'rgba(245, 158, 11, 0.72)',
        lineWidth: 2.5,
        wave: {
          length: isLandscape ? 640 : 880,
          amplitude: 28,
          cycles: 5,
          phaseSpeed: -4.8,
          samples: 110,
          harmonics: 2,
        },
        transform: {
          x: isLandscape ? cx - 320 : cx,
          y: isLandscape ? cy + 375 : cy + 690,
          opacity: [
            { t: 1.0, value: 0 },
            { t: 1.8, value: 0.78, easing: 'easeOutQuad' },
            { t: 10, value: 0.78, easing: 'linear' },
          ],
        },
      },

      // 11. Headline Act I (0s - 5.2s)
      {
        id: 'title-act-1',
        name: 'Headline Act I',
        type: 'text',
        startTime: 0.1,
        endTime: 5.3,
        zIndex: 12,
        text: 'Harmonic Resonance\nin Pure 2D Canvas',
        fontFamily: 'Space Grotesk',
        fontSize: isLandscape ? 64 : 74,
        fontWeight: 700,
        color: '#F8FAFC',
        maxWidth: isLandscape ? 680 : 900,
        lineHeight: 1.12,
        align: isLandscape ? 'left' : 'center',
        direction: 'ltr',
        revealStart: 0.15,
        revealDuration: 0.55,
        lineStagger: 0.14,
        transform: {
          x: isLandscape ? 110 : cx,
          y: isLandscape ? 120 : 160,
          opacity: [
            { t: 0.1, value: 1 },
            { t: 4.8, value: 1, easing: 'linear' },
            { t: 5.3, value: 0, easing: 'easeInOutCubic' },
          ],
        },
      },

      // 12. Bengali script subtitle (demonstrates bundled Noto Sans Bengali offline font)
      {
        id: 'subtitle-bengali',
        name: 'Bengali Physics Subtitle',
        type: 'text',
        startTime: 0.55,
        endTime: 9.8,
        zIndex: 12,
        text: 'তরঙ্গ ও কম্পাঙ্কের বিশুদ্ধ জ্যামিতি · 2.5D Software Projection',
        fontFamily: 'Noto Sans Bengali',
        fontSize: isLandscape ? 26 : 30,
        fontWeight: 700,
        color: '#94A3B8',
        maxWidth: isLandscape ? 660 : 880,
        lineHeight: 1.38,
        align: isLandscape ? 'left' : 'center',
        direction: 'ltr',
        revealStart: 0.65,
        revealDuration: 0.5,
        lineStagger: 0.1,
        transform: {
          x: isLandscape ? 110 : cx,
          y: isLandscape ? 290 : 355,
          opacity: [
            { t: 0.55, value: 0 },
            { t: 1.0, value: 1, easing: 'easeOutQuad' },
            { t: 9.4, value: 1, easing: 'linear' },
            { t: 9.8, value: 0.5, easing: 'easeOutQuad' },
          ],
        },
      },

      // 13. Headline Act II (5.3s - 10s)
      {
        id: 'title-act-2',
        name: 'Headline Act II',
        type: 'text',
        startTime: 5.2,
        endTime: 10,
        zIndex: 12,
        text: 'Closed-Form Springs\nBit-Exact Export',
        fontFamily: 'Space Grotesk',
        fontSize: isLandscape ? 64 : 74,
        fontWeight: 700,
        color: '#FEF3C7',
        maxWidth: isLandscape ? 680 : 900,
        lineHeight: 1.12,
        align: isLandscape ? 'left' : 'center',
        direction: 'ltr',
        revealStart: 5.3,
        revealDuration: 0.55,
        lineStagger: 0.14,
        transform: {
          x: isLandscape ? 110 : cx,
          y: isLandscape ? 120 : 160,
          opacity: [
            { t: 5.2, value: 0 },
            { t: 5.55, value: 1, easing: 'easeOutQuart' },
            { t: 10, value: 1, easing: 'linear' },
          ],
        },
      },

      // 14. Footer caption
      {
        id: 'caption-footer',
        name: 'Engine Spec Footer',
        type: 'text',
        startTime: 0.9,
        endTime: 10,
        zIndex: 12,
        text: '2D FORGE · ANALYTICAL ODE + ISOLATED CONVEX SOLIDS · 48KHZ STEREO PCM',
        fontFamily: 'Inter',
        fontSize: isLandscape ? 20 : 22,
        fontWeight: 600,
        color: 'rgba(226, 232, 240, 0.58)',
        maxWidth: isLandscape ? 720 : 920,
        lineHeight: 1.3,
        align: isLandscape ? 'left' : 'center',
        direction: 'ltr',
        revealStart: 1.0,
        revealDuration: 0.45,
        transform: {
          x: isLandscape ? 110 : cx,
          y: isLandscape ? height - 90 : height - 115,
          opacity: 1,
        },
      },
    ],
  };
}

export const DEMO_TECH_EXPLAIN: SceneDocument = createDemoTechExplain('9:16');
