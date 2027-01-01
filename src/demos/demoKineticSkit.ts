/**
 * Demo B: 10s 9:16 Procedural Stick Rig & Split Compare Skit.
 * Showcases angle-driven procedural stick actor + named prop anchors (handR, headTop),
 * animated split-screen comparison card, and bidi RTL/LTR per-line text clipping reveals.
 */

import { SCENE_SCHEMA_VERSION, type AspectPreset, type SceneDocument } from '../core/schema';

export function createDemoKineticSkit(aspect: AspectPreset = '9:16'): SceneDocument {
  const isLandscape = aspect === '16:9';
  const width = isLandscape ? 1920 : 1080;
  const height = isLandscape ? 1080 : 1920;
  const cx = width * 0.5;
  const cy = height * 0.5;

  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    id: `demo-kinetic-skit-${aspect.replace(':', 'x')}`,
    title: 'Procedural Rig & Split Compare Skit',
    description:
      '10s angle-driven stick actor skit with anchored props, split-screen benchmark compare, and bidi RTL captions.',
    width,
    height,
    fps: 30,
    duration: 10,
    seed: 202609,
    camera: {
      x: 0,
      y: 0,
      zoom: [
        { t: 0, value: 1.0 },
        { t: 2.8, value: 1.0, easing: 'linear' },
        { t: 3.4, value: 1.03, easing: 'easeOutQuart' },
        { t: 7.4, value: 1.03, easing: 'linear' },
        { t: 8.2, value: 1.0, easing: 'easeOutQuart' },
      ],
    },
    audioCues: [
      { t: 0.12, kind: 'kick', pitchHz: 62, gain: 0.4 },
      { t: 0.75, kind: 'accent', pitchHz: 523.25, gain: 0.3 },
      { t: 1.8, kind: 'pulse', pitchHz: 261.63, gain: 0.25 },
      { t: 2.75, kind: 'whoosh', gain: 0.38 },
      { t: 3.1, kind: 'kick', pitchHz: 60, gain: 0.42 },
      { t: 4.4, kind: 'chime', pitchHz: 659.25, gain: 0.28 },
      { t: 5.6, kind: 'chime', pitchHz: 783.99, gain: 0.28 },
      { t: 6.9, kind: 'whoosh', gain: 0.35 },
      { t: 7.3, kind: 'kick', pitchHz: 66, gain: 0.42 },
      { t: 7.9, kind: 'chime', pitchHz: 1046.5, gain: 0.32 },
      { t: 9.0, kind: 'pulse', pitchHz: 329.63, gain: 0.24 },
    ],
    layers: [
      // 1. Warm charcoal-slate studio backdrop
      {
        id: 'skit-bg',
        name: 'Studio Backdrop',
        type: 'background',
        startTime: 0,
        endTime: 10,
        zIndex: 0,
        style: 'linearGradient',
        angleDeg: 165,
        colors: ['#141419', '#1B1924', '#0C0C10'],
        grid: {
          enabled: true,
          spacing: 80,
          color: 'rgba(244, 244, 245, 0.055)',
          lineWidth: 1,
          dotRadius: 1.5,
          scrollSpeedY: 0,
        },
      },

      // 2. Stage ground line under stick actor
      {
        id: 'stage-floor-line',
        name: 'Stage Floor Line',
        type: 'shape',
        shape: 'line',
        startTime: 0,
        endTime: 10,
        zIndex: 3,
        x2: isLandscape ? 540 : 760,
        y2: 0,
        stroke: 'rgba(245, 158, 11, 0.45)',
        lineWidth: 3,
        transform: {
          x: isLandscape ? 110 : cx - 380,
          y: isLandscape ? height - 150 : height - 250,
          opacity: 0.85,
        },
      },

      // 3. Headline
      {
        id: 'skit-headline',
        name: 'Skit Title',
        type: 'text',
        startTime: 0.1,
        endTime: 10,
        zIndex: 12,
        text: 'Why Pure 2D Beats\nBloated 3D on Mobile',
        fontFamily: 'Space Grotesk',
        fontSize: isLandscape ? 58 : 68,
        fontWeight: 700,
        color: '#FAFAFA',
        maxWidth: isLandscape ? 780 : 900,
        lineHeight: 1.12,
        align: isLandscape ? 'left' : 'center',
        direction: 'ltr',
        revealStart: 0.15,
        revealDuration: 0.5,
        lineStagger: 0.12,
        transform: {
          x: isLandscape ? 100 : cx,
          y: isLandscape ? 92 : 138,
          opacity: 1,
        },
      },

      // 4. Bidi RTL Arabic tagline showcasing right-to-left clipping rect reveal
      {
        id: 'skit-rtl-caption',
        name: 'Bidi RTL Caption',
        type: 'text',
        startTime: 0.7,
        endTime: 10,
        zIndex: 12,
        text: 'أداء فائق السرعة على الهواتف · رسوم متحركة بدون WebGL',
        fontFamily: 'Inter',
        fontSize: isLandscape ? 26 : 30,
        fontWeight: 600,
        color: '#FBBF24',
        maxWidth: isLandscape ? 760 : 880,
        lineHeight: 1.35,
        align: isLandscape ? 'right' : 'center',
        direction: 'auto',
        revealStart: 0.8,
        revealDuration: 0.65,
        lineStagger: 0.12,
        transform: {
          x: isLandscape ? 100 : cx,
          y: isLandscape ? 245 : 318,
          opacity: 1,
        },
      },

      // 5. Animated Split-Screen Compare Card (enters at 2.6s)
      {
        id: 'split-compare-bench',
        name: 'Engine Split Compare',
        type: 'splitCompare',
        startTime: 2.5,
        endTime: 10,
        zIndex: 7,
        width: isLandscape ? 940 : 930,
        height: isLandscape ? 540 : 620,
        splitRatio: [
          { t: 2.5, value: 0.5 },
          { t: 3.3, value: 0.5, easing: 'linear' },
          { t: 4.9, value: 0.34, easing: 'easeInOutCubic' },
          { t: 6.4, value: 0.62, easing: 'easeInOutCubic' },
          { t: 7.8, value: 0.48, easing: 'easeOutQuart' },
          { t: 10, value: 0.48, easing: 'linear' },
        ],
        leftTitle: 'HEAVY 3D',
        leftBadge: 'WebGL + Shaders',
        leftColor: '#F87171',
        leftBg: 'rgba(54, 21, 27, 0.92)',
        rightTitle: '2D FORGE',
        rightBadge: 'Pure Canvas 2D',
        rightColor: '#34D399',
        rightBg: 'rgba(13, 44, 37, 0.92)',
        revealProgress: [
          { t: 2.5, value: 0 },
          { t: 3.9, value: 1, easing: 'easeOutQuart' },
          { t: 10, value: 1, easing: 'linear' },
        ],
        bars: [
          {
            label: 'Peak RAM Footprint',
            leftValue: 420,
            rightValue: 28,
            maxValue: 450,
            unit: 'MB',
          },
          {
            label: 'Frame Render Cost',
            leftValue: 29,
            rightValue: 4,
            maxValue: 33,
            unit: 'ms',
          },
          {
            label: 'Cold Boot Time',
            leftValue: 2400,
            rightValue: 140,
            maxValue: 2500,
            unit: 'ms',
          },
        ],
        transform: {
          x: isLandscape ? cx + 380 : cx,
          y: {
            kind: 'spring',
            from: isLandscape ? cy + 420 : cy - 520,
            to: isLandscape ? cy + 120 : cy - 150,
            startTime: 2.6,
            spring: { stiffness: 155, damping: 18, mass: 1 },
          },
          opacity: [
            { t: 2.5, value: 0 },
            { t: 2.95, value: 1, easing: 'easeOutQuart' },
            { t: 10, value: 1, easing: 'linear' },
          ],
        },
      },

      // 6. Procedural Angle-Driven Stick Actor #1: Presenter Act (0s - 7.1s)
      {
        id: 'actor-presenter',
        name: 'Stick Presenter Actor',
        type: 'rig',
        startTime: 0,
        endTime: 7.2,
        zIndex: 10,
        scale: isLandscape ? 1.55 : 1.75,
        strokeColor: '#F4F4F5',
        accentColor: '#F59E0B',
        lineWidth: 11,
        pose: {
          torsoLean: [
            { t: 0, value: -0.22 },
            { t: 0.7, value: 0.08, spring: { stiffness: 180, damping: 14 } },
            { t: 2.8, value: 0.14, easing: 'easeInOutCubic' },
            { t: 5.0, value: -0.06, easing: 'easeInOutCubic' },
            { t: 7.2, value: 0.04, easing: 'easeOutQuad' },
          ],
          headTilt: {
            kind: 'wave',
            base: 0.05,
            amplitude: 0.12,
            frequency: 0.6,
            phase: 0.2,
          },
          shoulderL: [
            { t: 0, value: 0.45 },
            { t: 1.0, value: 0.65, easing: 'easeInOutCubic' },
            { t: 3.0, value: 0.38, easing: 'easeInOutCubic' },
            { t: 7.2, value: 0.52, easing: 'easeInOutCubic' },
          ],
          elbowL: -0.65,
          shoulderR: [
            { t: 0, value: -0.4 },
            { t: 0.8, value: -2.3, spring: { stiffness: 190, damping: 14 } },
            { t: 1.3, value: -1.8, easing: 'easeInOutCubic' },
            { t: 1.8, value: -2.35, easing: 'easeInOutCubic' },
            { t: 2.8, value: -2.15, easing: 'easeInOutCubic' },
            { t: 5.2, value: -2.55, easing: 'easeInOutCubic' },
            { t: 7.2, value: -2.2, easing: 'easeOutQuad' },
          ],
          elbowR: [
            { t: 0, value: 0.3 },
            { t: 0.9, value: -0.55, easing: 'easeOutQuart' },
            { t: 3.1, value: -0.22, easing: 'easeInOutCubic' },
            { t: 7.2, value: -0.35, easing: 'easeInOutCubic' },
          ],
          hipL: [
            { t: 0, value: 0.42 },
            { t: 0.7, value: 0.22, easing: 'easeOutQuart' },
            { t: 7.2, value: 0.2, easing: 'linear' },
          ],
          kneeL: 0.08,
          hipR: [
            { t: 0, value: -0.42 },
            { t: 0.7, value: -0.24, easing: 'easeOutQuart' },
            { t: 7.2, value: -0.22, easing: 'linear' },
          ],
          kneeR: -0.06,
          squashY: {
            kind: 'wave',
            base: 1.0,
            amplitude: 0.035,
            frequency: 1.25,
            phase: 0,
          },
        },
        props: [
          {
            anchor: 'handR',
            kind: 'pointer',
            color: '#38BDF8',
            scale: 1.05,
          },
          {
            anchor: 'headTop',
            kind: 'spark',
            color: '#F59E0B',
            scale: 1.0,
          },
        ],
        transform: {
          x: {
            kind: 'spring',
            from: isLandscape ? -140 : -160,
            to: isLandscape ? 370 : cx - 190,
            startTime: 0.05,
            spring: { stiffness: 150, damping: 16, mass: 1 },
          },
          y: isLandscape ? height - 155 : height - 255,
          opacity: [
            { t: 0, value: 1 },
            { t: 6.9, value: 1, easing: 'linear' },
            { t: 7.2, value: 0, easing: 'easeOutQuad' },
          ],
        },
      },

      // 7. Procedural Stick Actor #2: Victory Finale holding "60 FPS" card prop (7.1s - 10s)
      {
        id: 'actor-finale',
        name: 'Stick Finale Actor',
        type: 'rig',
        startTime: 7.1,
        endTime: 10,
        zIndex: 11,
        scale: isLandscape ? 1.6 : 1.8,
        strokeColor: '#F4F4F5',
        accentColor: '#34D399',
        lineWidth: 11,
        pose: {
          torsoLean: {
            kind: 'wave',
            base: 0,
            amplitude: 0.09,
            frequency: 1.0,
            phase: 0,
          },
          headTilt: -0.04,
          shoulderL: -2.25,
          elbowL: -0.25,
          shoulderR: 2.25,
          elbowR: 0.25,
          hipL: 0.28,
          kneeL: 0.14,
          hipR: -0.28,
          kneeR: -0.14,
          squashY: {
            kind: 'wave',
            base: 1.02,
            amplitude: 0.05,
            frequency: 1.8,
            phase: 0.4,
          },
        },
        props: [
          {
            anchor: 'handR',
            kind: 'card',
            color: '#34D399',
            label: '60 FPS',
            scale: 1.05,
          },
          {
            anchor: 'handL',
            kind: 'orb',
            color: '#F59E0B',
            scale: 0.95,
          },
        ],
        transform: {
          x: isLandscape ? 370 : cx,
          y: [
            { t: 7.1, value: isLandscape ? height - 155 : height - 255 },
            { t: 7.55, value: isLandscape ? height - 235 : height - 355, easing: 'easeOutQuad' },
            { t: 8.05, value: isLandscape ? height - 155 : height - 255, easing: 'easeInOutCubic' },
            { t: 10, value: isLandscape ? height - 155 : height - 255, easing: 'linear' },
          ],
          opacity: [
            { t: 7.1, value: 0 },
            { t: 7.3, value: 1, easing: 'easeOutQuart' },
            { t: 10, value: 1, easing: 'linear' },
          ],
        },
      },

      // 8. Speech callout beside presenter (0.5s - 2.6s)
      {
        id: 'skit-callout-1',
        name: 'Opening Callout',
        type: 'text',
        startTime: 0.45,
        endTime: 2.65,
        zIndex: 11,
        text: 'Watch what happens\nwhen we drop WebGL\nand run pure Canvas 2D.',
        fontFamily: 'Inter',
        fontSize: isLandscape ? 34 : 36,
        fontWeight: 600,
        color: '#E4E4E7',
        maxWidth: isLandscape ? 540 : 510,
        lineHeight: 1.32,
        align: 'left',
        direction: 'ltr',
        revealStart: 0.5,
        revealDuration: 0.5,
        lineStagger: 0.14,
        backdropColor: 'rgba(24, 24, 30, 0.86)',
        backdropPadding: 24,
        backdropRadius: 18,
        transform: {
          x: isLandscape ? 680 : cx - 80,
          y: isLandscape ? 430 : cy - 110,
          opacity: [
            { t: 0.45, value: 0 },
            { t: 0.8, value: 1, easing: 'easeOutQuad' },
            { t: 2.35, value: 1, easing: 'linear' },
            { t: 2.65, value: 0, easing: 'easeOutQuad' },
          ],
        },
      },

      // 9. Bottom status banner
      {
        id: 'skit-footer',
        name: 'Footer Spec',
        type: 'text',
        startTime: 0.4,
        endTime: 10,
        zIndex: 12,
        text: '2D FORGE · PROCEDURAL FK STICK RIG + SPLIT COMPARE · 100% LOCAL',
        fontFamily: 'Inter',
        fontSize: isLandscape ? 20 : 22,
        fontWeight: 600,
        color: 'rgba(212, 212, 216, 0.56)',
        maxWidth: isLandscape ? 820 : 920,
        lineHeight: 1.3,
        align: isLandscape ? 'left' : 'center',
        direction: 'ltr',
        revealStart: 0.45,
        revealDuration: 0.4,
        transform: {
          x: isLandscape ? 100 : cx,
          y: isLandscape ? height - 64 : height - 92,
          opacity: 1,
        },
      },
    ],
  };
}

export const DEMO_KINETIC_SKIT: SceneDocument = createDemoKineticSkit('9:16');
