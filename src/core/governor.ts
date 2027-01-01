/**
 * Preview-only Frame-Time Governor.
 * Defaults to the lowest tier ('eco') so mobile phones & low-spec laptops start safely
 * under thermal and memory ceilings, then scales up smoothly in 'auto' mode if headroom exists.
 * Never affects offline export (export uses EXPORT_RENDER_PROFILE).
 * Zero React or DOM-only dependencies.
 */

export type GovernorMode = 'eco' | 'auto' | 'high';
export type QualityTier = 'eco' | 'balanced' | 'high';

export interface RenderProfile {
  tier: QualityTier;
  /** Internal canvas resolution multiplier relative to virtual stage (1080x1920) */
  resolutionScale: number;
  /** Target preview FPS cap */
  targetFps: number;
  /** Enables drop shadows / glow strokes */
  enableShadows: boolean;
  /** Enables fine background grid & subtle surface shading details */
  enableDetailGrid: boolean;
  /** Grid subdivisions on 2.5D planes */
  planeSubdivisions: number;
  /** Wave polyline sample multiplier */
  waveDetailScale: number;
}

export const RENDER_PROFILES: Record<QualityTier, RenderProfile> = {
  eco: {
    tier: 'eco',
    resolutionScale: 0.45,
    targetFps: 30,
    enableShadows: false,
    enableDetailGrid: false,
    planeSubdivisions: 4,
    waveDetailScale: 0.55,
  },
  balanced: {
    tier: 'balanced',
    resolutionScale: 0.65,
    targetFps: 30,
    enableShadows: true,
    enableDetailGrid: true,
    planeSubdivisions: 6,
    waveDetailScale: 0.8,
  },
  high: {
    tier: 'high',
    resolutionScale: 1.0,
    targetFps: 60,
    enableShadows: true,
    enableDetailGrid: true,
    planeSubdivisions: 8,
    waveDetailScale: 1.0,
  },
};

/**
 * Deterministic full-quality profile strictly for offline WebCodecs/Mediabunny export.
 */
export const EXPORT_RENDER_PROFILE: RenderProfile = {
  tier: 'high',
  resolutionScale: 1.0,
  targetFps: 30,
  enableShadows: true,
  enableDetailGrid: true,
  planeSubdivisions: 8,
  waveDetailScale: 1.0,
};

export interface GovernorTelemetry {
  mode: GovernorMode;
  tier: QualityTier;
  fps: number;
  avgFrameMs: number;
  resolutionScale: number;
}

const TIER_ORDER: readonly QualityTier[] = ['eco', 'balanced', 'high'];

export class FrameGovernor {
  private mode: GovernorMode = 'eco';
  private tierIndex = 0; // Defaults strictly to lowest tier ('eco')
  private readonly frameSamplesMs: number[] = [];
  private readonly maxSamples = 24;
  private smoothedFps = 30;
  private lastTickMs = 0;
  private stableGoodFrames = 0;
  private badFrames = 0;

  constructor(initialMode: GovernorMode = 'eco') {
    this.setMode(initialMode);
  }

  getMode(): GovernorMode {
    return this.mode;
  }

  getTier(): QualityTier {
    return TIER_ORDER[this.tierIndex];
  }

  getProfile(): RenderProfile {
    return RENDER_PROFILES[this.getTier()];
  }

  setMode(mode: GovernorMode): void {
    this.mode = mode;
    this.stableGoodFrames = 0;
    this.badFrames = 0;
    if (mode === 'eco') {
      this.tierIndex = 0;
    } else if (mode === 'high') {
      this.tierIndex = 2;
    } else {
      // Auto starts at lowest tier ('eco') and promotes safely on measured headroom
      this.tierIndex = Math.min(this.tierIndex, 0);
    }
  }

  /**
   * Returns true if enough elapsed wall time has passed for the current tier's FPS cap.
   */
  shouldRenderFrame(nowMs: number): boolean {
    if (this.lastTickMs === 0) {
      this.lastTickMs = nowMs;
      return true;
    }
    const targetInterval = 1000 / this.getProfile().targetFps;
    const elapsed = nowMs - this.lastTickMs;
    if (elapsed >= targetInterval - 1.5) {
      const instantFps = elapsed > 0 ? Math.min(120, 1000 / elapsed) : this.smoothedFps;
      this.smoothedFps = this.smoothedFps * 0.85 + instantFps * 0.15;
      this.lastTickMs = nowMs;
      return true;
    }
    return false;
  }

  /**
   * Records pure draw+eval cost in milliseconds and adjusts tier in 'auto' mode.
   */
  recordFrameDuration(frameCostMs: number): QualityTier {
    const safeCost = Math.max(0.1, frameCostMs);
    this.frameSamplesMs.push(safeCost);
    if (this.frameSamplesMs.length > this.maxSamples) {
      this.frameSamplesMs.shift();
    }

    if (this.mode !== 'auto') {
      return this.getTier();
    }

    const avgMs = this.getAverageFrameMs();
    // Promote cautiously when frame render cost is well below 9ms; demote promptly above 19ms
    if (avgMs > 19) {
      this.badFrames += 1;
      this.stableGoodFrames = 0;
      if (this.badFrames >= 6 && this.tierIndex > 0) {
        this.tierIndex -= 1;
        this.badFrames = 0;
      }
    } else if (avgMs < 8.5) {
      this.stableGoodFrames += 1;
      this.badFrames = 0;
      if (this.stableGoodFrames >= 40 && this.tierIndex < TIER_ORDER.length - 1) {
        this.tierIndex += 1;
        this.stableGoodFrames = 0;
      }
    } else {
      this.badFrames = Math.max(0, this.badFrames - 1);
      this.stableGoodFrames = Math.max(0, this.stableGoodFrames - 1);
    }

    return this.getTier();
  }

  getAverageFrameMs(): number {
    if (this.frameSamplesMs.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < this.frameSamplesMs.length; i++) {
      sum += this.frameSamplesMs[i];
    }
    return sum / this.frameSamplesMs.length;
  }

  getTelemetry(): GovernorTelemetry {
    const profile = this.getProfile();
    return {
      mode: this.mode,
      tier: profile.tier,
      fps: Math.round(this.smoothedFps),
      avgFrameMs: Number(this.getAverageFrameMs().toFixed(1)),
      resolutionScale: profile.resolutionScale,
    };
  }
}
