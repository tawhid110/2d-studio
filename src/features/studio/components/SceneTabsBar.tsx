import { Code2, Plus } from 'lucide-react';

import type { DslSceneBlock } from '../sceneEditorOps';

export type CodeEditorMode = 'scenes' | 'full';

export interface SceneTabsBarProps {
  scenes: readonly DslSceneBlock[];
  totalDuration: number;
  activeSceneIndex: number;
  editorMode: CodeEditorMode;
  isDsl: boolean;
  onSelectScene: (sceneIndex: number) => void;
  onAddScene: () => void;
  onToggleFullCode: () => void;
}

export function SceneTabsBar({
  scenes,
  totalDuration,
  activeSceneIndex,
  editorMode,
  isDsl,
  onSelectScene,
  onAddScene,
  onToggleFullCode,
}: SceneTabsBarProps) {
  if (!isDsl) {
    return (
      <div className="flex items-center justify-between gap-2 px-1 text-xs text-zinc-400">
        <span className="font-medium text-zinc-200">Full Code (JSON)</span>
        <span>Scene tabs are available for DSL scripts</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-zinc-400">
        <div className="flex items-center gap-1.5 min-w-0 font-mono tabular-nums">
          <span className="text-zinc-200 font-medium">
            {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}
          </span>
          <span aria-hidden="true" className="text-zinc-600">·</span>
          <span>{totalDuration.toFixed(1)}s total</span>
        </div>

        <button
          type="button"
          data-testid="toggle-full-code-btn"
          aria-pressed={editorMode === 'full'}
          onClick={onToggleFullCode}
          className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 ${
            editorMode === 'full'
              ? 'bg-amber-500 text-zinc-950 border-amber-400 font-semibold'
              : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>Full Code</span>
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Animation scenes"
        className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
      >
        {scenes.map((scene) => {
          const isActive = editorMode === 'scenes' && scene.index === activeSceneIndex;
          return (
            <button
              key={`scene-tab-${scene.index}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`scene-tab-${scene.index + 1}`}
              onClick={() => onSelectScene(scene.index)}
              className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border text-xs font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                isActive
                  ? 'bg-amber-500 text-zinc-950 border-amber-400 font-semibold'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-zinc-100 hover:border-zinc-700'
              }`}
            >
              <span>S{scene.index + 1}</span>
              <span
                aria-hidden="true"
                className={isActive ? 'text-zinc-950/60' : 'text-zinc-600'}
              >
                ·
              </span>
              <span className={isActive ? 'text-zinc-950/90' : 'text-zinc-400'}>
                {scene.duration.toFixed(1)}s
              </span>
            </button>
          );
        })}

        <button
          type="button"
          data-testid="add-scene-btn"
          aria-label="Add scene"
          onClick={onAddScene}
          className="inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] px-3 rounded-xl bg-zinc-900 border border-dashed border-zinc-700 text-amber-400 hover:border-amber-500/70 hover:bg-zinc-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">Add</span>
        </button>
      </div>
    </div>
  );
}
