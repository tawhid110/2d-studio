import {
  ChevronLeft,
  ChevronRight,
  Clock,
  CopyPlus,
  Minus,
  Plus,
  Trash2,
} from 'lucide-react';

import type { BackgroundLayerSpec, ThemeId, TransitionType } from '../../../core/schema';
import { DSL_BACKDROPS, DSL_THEMES, DSL_TRANSITIONS } from '../../../dsl/types';
import type { DslSceneBlock, DslSceneMetaPatch } from '../sceneEditorOps';

export interface SceneControlsStripProps {
  scene: DslSceneBlock;
  sceneCount: number;
  onUpdateMeta: (patch: DslSceneMetaPatch) => void;
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const TRANSITION_LABELS: Record<TransitionType, string> = {
  cut: 'Cut',
  fade: 'Fade',
  wipe_left: 'Wipe Left',
  wipe_up: 'Wipe Up',
  zoom_punch: 'Zoom Punch',
};

const BACKDROP_LABELS: Record<BackgroundLayerSpec['style'], string> = {
  solid: 'Solid',
  linearGradient: 'Linear Gradient',
  radialGradient: 'Radial Gradient',
  gradient_mesh: 'Gradient Mesh',
  paper_grid: 'Paper Grid',
  dot_matrix: 'Dot Matrix',
  speed_lines: 'Speed Lines',
};

const THEME_LABELS: Record<ThemeId, string> = {
  dark_slate: 'Dark Slate',
  paper_editorial: 'Paper Editorial',
  manga_ink: 'Manga Ink',
  terminal_dark: 'Terminal Dark',
  warm_sunset: 'Warm Sunset',
};

export function SceneControlsStrip({
  scene,
  sceneCount,
  onUpdateMeta,
  onMoveLeft,
  onMoveRight,
  onDuplicate,
  onDelete,
}: SceneControlsStripProps) {
  const tag = `S${scene.index + 1}`;
  const canMoveLeft = scene.index > 0;
  const canMoveRight = scene.index < sceneCount - 1;
  const canDelete = sceneCount > 1;

  const stepDuration = (delta: number) => {
    const next = Math.max(0.5, Math.min(30, Number((scene.duration + delta).toFixed(1))));
    onUpdateMeta({ duration: next });
  };

  return (
    <div
      data-testid="scene-controls-strip"
      className="flex flex-col gap-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 p-3"
    >
      {/* Row 1: Scene Duration + Reorder / Duplicate / Delete Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-1 min-w-[210px]">
          <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-xs font-medium text-zinc-300 whitespace-nowrap shrink-0">
            Length
          </span>

          <button
            type="button"
            aria-label={`Shorten ${tag} duration`}
            disabled={scene.duration <= 0.5}
            onClick={() => stepDuration(-0.5)}
            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <input
            type="range"
            aria-label={`${tag} duration in seconds`}
            min={0.5}
            max={15}
            step={0.5}
            value={Math.max(0.5, Math.min(15, scene.duration))}
            onChange={(e) => onUpdateMeta({ duration: parseFloat(e.target.value) })}
            className="flex-1 min-w-[72px] h-1.5 accent-amber-500 bg-zinc-800 rounded-lg cursor-pointer"
          />

          <button
            type="button"
            aria-label={`Extend ${tag} duration`}
            disabled={scene.duration >= 30}
            onClick={() => stepDuration(0.5)}
            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <span className="w-10 text-right text-xs font-mono tabular-nums text-amber-300 shrink-0">
            {scene.duration.toFixed(1)}s
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={`Move ${tag} left`}
            disabled={!canMoveLeft}
            onClick={onMoveLeft}
            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-35 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            aria-label={`Move ${tag} right`}
            disabled={!canMoveRight}
            onClick={onMoveRight}
            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-35 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            aria-label={`Duplicate ${tag}`}
            onClick={onDuplicate}
            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <CopyPlus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            aria-label={`Delete ${tag}`}
            disabled={!canDelete}
            onClick={onDelete}
            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg bg-zinc-950 border border-zinc-800 text-rose-400 hover:text-rose-300 hover:bg-rose-950/50 disabled:opacity-35 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Row 2: Transition, Backdrop, Theme Selectors */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-2 border-t border-zinc-800/80">
        <label className="flex flex-col gap-1 min-w-0 text-[11px] text-zinc-400">
          <span className="truncate">Transition</span>
          <select
            aria-label={`${tag} transition`}
            value={scene.transition}
            onChange={(e) => onUpdateMeta({ transition: e.target.value as TransitionType })}
            className="w-full min-w-0 min-h-[40px] sm:min-h-[34px] px-2 sm:px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none cursor-pointer"
          >
            {DSL_TRANSITIONS.map((tr) => (
              <option key={tr} value={tr}>
                {TRANSITION_LABELS[tr]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 min-w-0 text-[11px] text-zinc-400">
          <span className="truncate">Backdrop</span>
          <select
            aria-label={`${tag} backdrop`}
            value={scene.backdrop}
            onChange={(e) =>
              onUpdateMeta({ backdrop: e.target.value as BackgroundLayerSpec['style'] })
            }
            className="w-full min-w-0 min-h-[40px] sm:min-h-[34px] px-2 sm:px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none cursor-pointer"
          >
            {DSL_BACKDROPS.map((bg) => (
              <option key={bg} value={bg}>
                {BACKDROP_LABELS[bg]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 min-w-0 text-[11px] text-zinc-400">
          <span className="truncate">Theme</span>
          <select
            aria-label={`${tag} theme`}
            value={scene.theme}
            onChange={(e) => onUpdateMeta({ theme: e.target.value as ThemeId })}
            className="w-full min-w-0 min-h-[40px] sm:min-h-[34px] px-2 sm:px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none cursor-pointer"
          >
            {DSL_THEMES.map((th) => (
              <option key={th} value={th}>
                {THEME_LABELS[th]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
