/**
 * Pure deterministic math primitives:
 * - Closed-form analytical springAt() (O(1) evaluation, zero step-integration drift)
 * - Standard easing functions
 * - Stateless integer-avalanche hash01()
 * - AnimatableNumber track evaluator
 * Zero React or DOM-only dependencies.
 */

import type { AnimatableNumber, EasingName, SpringConfig } from './schema';

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function remap(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
  shouldClamp = true,
): number {
  if (inMax === inMin) return outMin;
  const raw = (value - inMin) / (inMax - inMin);
  const t = shouldClamp ? clamp(raw, 0, 1) : raw;
  return lerp(outMin, outMax, t);
}

/**
 * Closed-form analytical damped harmonic oscillator solution.
 * Solves m*x'' + c*x' + k*(x - 1) = 0 with x(0) = 0, x'(0) = initialVelocity.
 * Returns normalized progress around 0 -> 1 for any t >= 0 in O(1) time.
 */
export function springAt(t: number, config: SpringConfig): number {
  if (t <= 0) return 0;

  const k = Math.max(1e-4, config.stiffness);
  const c = Math.max(1e-4, config.damping);
  const m = Math.max(1e-4, config.mass ?? 1);
  const v0 = config.initialVelocity ?? 0;

  const omega0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));

  // Initial displacement from equilibrium (target = 1): y(0) = -1, y'(0) = v0
  const y0 = -1;

  let y: number;
  if (zeta < 1 - 1e-6) {
    // Underdamped
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega0 * t);
    const A = y0;
    const B = (v0 + zeta * omega0 * y0) / omegaD;
    y = decay * (A * Math.cos(omegaD * t) + B * Math.sin(omegaD * t));
  } else if (zeta > 1 + 1e-6) {
    // Overdamped
    const s = Math.sqrt(zeta * zeta - 1);
    const r1 = -omega0 * (zeta - s);
    const r2 = -omega0 * (zeta + s);
    const c2 = (v0 - r1 * y0) / (r2 - r1);
    const c1 = y0 - c2;
    y = c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t);
  } else {
    // Critically damped
    const decay = Math.exp(-omega0 * t);
    const A = y0;
    const B = v0 + omega0 * y0;
    y = decay * (A + B * t);
  }

  const result = 1 + y;
  // Clean numerical tail when fully settled
  if (Math.abs(1 - result) < 1e-6 && t > 0.5) {
    return 1;
  }
  return result;
}

export function applyEasing(name: EasingName, t: number): number {
  const x = clamp(t, 0, 1);
  switch (name) {
    case 'linear':
      return x;
    case 'easeInQuad':
      return x * x;
    case 'easeOutQuad':
      return 1 - (1 - x) * (1 - x);
    case 'easeInOutCubic':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'easeOutQuart':
      return 1 - Math.pow(1 - x, 4);
    case 'easeOutExpo':
      return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
    case 'easeInOutQuint':
      return x < 0.5
        ? 16 * x * x * x * x * x
        : 1 - Math.pow(-2 * x + 2, 5) / 2;
    case 'easeOutBack': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    default:
      return x;
  }
}

/**
 * Stateless, deterministic pseudo-random generator in [0, 1).
 * Uses SplitMix32 integer avalanche so seeking to any timestamp/index is 100% reproducible.
 */
export function hash01(seed: number, index: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(index | 0, 0x85ebca6b)) >>> 0;
  h = (h + 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/**
 * Stateless deterministic signed noise in [-1, 1).
 */
export function hashSigned(seed: number, index: number): number {
  return hash01(seed, index) * 2 - 1;
}

/**
 * Evaluates any AnimatableNumber (static scalar, keyframe array, wave, or analytical spring trigger)
 * purely as a function of time t.
 */
export function evalAnimatable(
  spec: AnimatableNumber | undefined,
  t: number,
  fallback = 0,
): number {
  if (spec === undefined) return fallback;
  if (typeof spec === 'number') return spec;

  if (Array.isArray(spec)) {
    if (spec.length === 0) return fallback;
    if (t <= spec[0].t) return spec[0].value;
    const last = spec[spec.length - 1];
    if (t >= last.t) return last.value;

    for (let i = 0; i < spec.length - 1; i++) {
      const a = spec[i];
      const b = spec[i + 1];
      if (t >= a.t && t <= b.t) {
        const span = b.t - a.t;
        if (span <= 0) return b.value;
        if (b.spring) {
          const progress = springAt(t - a.t, b.spring);
          return lerp(a.value, b.value, progress);
        }
        const localT = (t - a.t) / span;
        const eased = applyEasing(b.easing ?? 'easeInOutCubic', localT);
        return lerp(a.value, b.value, eased);
      }
    }
    return last.value;
  }

  if (spec.kind === 'wave') {
    const phase = spec.phase ?? 0;
    return spec.base + Math.sin(t * spec.frequency * Math.PI * 2 + phase) * spec.amplitude;
  }

  if (spec.kind === 'spring') {
    if (t <= spec.startTime) return spec.from;
    const p = springAt(t - spec.startTime, spec.spring);
    return lerp(spec.from, spec.to, p);
  }

  return fallback;
}
