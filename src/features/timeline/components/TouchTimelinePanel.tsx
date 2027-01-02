import { ChevronDown, ChevronUp, Drum, Mic, Minus, Plus, Square, Subtitles } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

import type { SceneDocument } from '../../../core/schema';
import type { LocalAssetRegistry } from '../../assets';
import {
  extractTimelineModel,
  generateKineticCaptionDsl,
  resolveActiveSceneAtTime,
} from '../logic';

export interface TouchTimelinePanelProps {
  doc: SceneDocument;
  currentTime: number;
  assetRegistry?: LocalAssetRegistry;
  onSeek: (timeSec: number) => void;
  onStampBeat: (sceneIndex: number, localTimeSec: number, kind: string) => void;
  onAdjustSceneDuration: (sceneIndex: number, nextDurationSec: number) => void;
  onInsertCaptionsDsl: (sceneIndex: number, captionsDsl: string, audioAssetId?: string) => void;
}

const BEAT_KINDS = ['pop', 'kick', 'bass_drop', 'ding', 'whoosh'] as const;

export function TouchTimelinePanel({
  doc,
  currentTime,
  assetRegistry,
  onSeek,
  onStampBeat,
  onAdjustSceneDuration,
  onInsertCaptionsDsl,
}: TouchTimelinePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [beatKind, setBeatKind] = useState<(typeof BEAT_KINDS)[number]>('pop');
  const [beatFlash, setBeatFlash] = useState(false);
  const [showCaptions, setShowCaptions] = useState(false);
  const [captionScript, setCaptionScript] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [voiceAssetId, setVoiceAssetId] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const model = useMemo(() => extractTimelineModel(doc), [doc]);
  const active = useMemo(
    () => resolveActiveSceneAtTime(model, currentTime),
    [model, currentTime],
  );
  const activeScene = model.scenes[active.sceneIndex] ?? model.scenes[0];

  const handleBeatTap = () => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(12);
    }
    setBeatFlash(true);
    window.setTimeout(() => setBeatFlash(false), 140);
    onStampBeat(active.sceneIndex, active.localTimeSec, beatKind);
  };

  const handleToggleVoiceRecord = async () => {
    setVoiceStatus(null);
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceStatus('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const file = new File([blob], `voiceover-${Date.now()}.webm`, {
          type: blob.type || 'audio/webm',
        });
        if (assetRegistry) {
          try {
            const added = await assetRegistry.addAudioFile(file);
            setVoiceAssetId(added.id);
            setVoiceStatus(`Recorded voiceover attached as "${added.id}"`);
          } catch (err) {
            console.warn('[timeline:handleToggleVoiceRecord]', err);
            setVoiceStatus('Could not decode recorded audio into local assets.');
          }
        }
      };
      recorder.start();
      setIsRecording(true);
      setVoiceStatus('Recording… tap Stop when done.');
    } catch (err) {
      console.warn('[timeline:handleToggleVoiceRecord]', err);
      setVoiceStatus('Microphone access denied.');
    }
  };

  const handleGenerateCaptions = () => {
    if (!captionScript.trim() || !activeScene) return;
    const indent = doc.scenes && doc.scenes.length > 0 ? '  ' : '';
    const dslLines = generateKineticCaptionDsl(captionScript, activeScene.duration, {
      wordsPerChunk: 2,
      y: 0.78,
      indent,
    });
    if (!dslLines) return;
    onInsertCaptionsDsl(active.sceneIndex, dslLines, voiceAssetId ?? undefined);
    setCaptionScript('');
    setShowCaptions(false);
  };

  return (
    <section
      aria-label="Touch Timeline"
      className="flex flex-col gap-2.5 rounded-xl bg-zinc-900/75 border border-zinc-800 p-3"
    >
      {/* Compact Header Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="timeline-toggle-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-2 min-h-[38px] text-xs font-medium text-zinc-200 hover:text-zinc-50 cursor-pointer"
        >
          {expanded ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
          <span>Timeline & Beats</span>
          <span className="text-zinc-500 font-mono tabular-nums">
            · {model.scenes.length} {model.scenes.length === 1 ? 'scene' : 'scenes'} · {model.totalDuration.toFixed(1)}s
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="tap-beat-btn"
            onClick={handleBeatTap}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              beatFlash
                ? 'bg-amber-400 text-zinc-950 border-amber-300 scale-95'
                : 'bg-zinc-950 border-zinc-800 text-amber-300 hover:border-amber-500/60'
            }`}
          >
            <Drum className="w-3.5 h-3.5" />
            <span>Tap Beat</span>
          </button>

          <button
            type="button"
            data-testid="captions-toggle-btn"
            aria-expanded={showCaptions}
            onClick={() => setShowCaptions((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showCaptions
                ? 'bg-zinc-800 border-amber-500/60 text-amber-200'
                : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:text-zinc-100'
            }`}
          >
            <Subtitles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Captions</span>
          </button>
        </div>
      </div>

      {/* Collapsible Kinetic Captions + Phone Voiceover Sheet */}
      {showCaptions && (
        <div className="flex flex-col gap-2 rounded-lg bg-zinc-950/90 border border-zinc-800 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-200">
              Kinetic Captions & Voiceover
            </span>
            <button
              type="button"
              onClick={() => void handleToggleVoiceRecord()}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg text-xs font-medium cursor-pointer ${
                isRecording
                  ? 'bg-rose-500 text-white'
                  : 'bg-zinc-900 border border-zinc-700 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              {isRecording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-amber-400" />}
              <span>{isRecording ? 'Stop Mic' : 'Record Voice'}</span>
            </button>
          </div>
          {voiceStatus && <p className="text-[11px] text-amber-300">{voiceStatus}</p>}
          <textarea
            rows={2}
            value={captionScript}
            onChange={(e) => setCaptionScript(e.target.value)}
            placeholder="Paste spoken script (e.g. Ship crisp animations straight from your phone in seconds)"
            className="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={!captionScript.trim()}
            onClick={handleGenerateCaptions}
            className="min-h-[40px] px-3 rounded-lg bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            Add Timed Kinetic Captions to {activeScene?.id ?? 'Scene'}
          </button>
        </div>
      )}

      {/* Expanded Multi-Scene & Layer Track View */}
      {expanded && (
        <div className="flex flex-col gap-3 pt-2 border-t border-zinc-800/80">
          {/* Scene Blocks Row */}
          <div className="flex items-stretch gap-1.5 overflow-x-auto pb-1">
            {model.scenes.map((scene) => {
              const isCurrent = scene.index === active.sceneIndex;
              const widthPct = Math.max(18, (scene.duration / Math.max(0.1, model.totalDuration)) * 100);
              return (
                <div
                  key={`${scene.id}-${scene.index}`}
                  style={{ flexBasis: `${widthPct}%` }}
                  className={`min-w-[130px] flex flex-col gap-1.5 rounded-lg border p-2 transition-colors ${
                    isCurrent
                      ? 'bg-zinc-800/90 border-amber-500/60'
                      : 'bg-zinc-950/80 border-zinc-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSeek(scene.startSec)}
                    className="flex items-center justify-between gap-1 text-left cursor-pointer"
                  >
                    <span className="text-xs font-medium text-zinc-100 truncate">
                      {scene.index + 1}. {scene.id}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-amber-300 shrink-0">
                      {scene.duration.toFixed(1)}s
                    </span>
                  </button>

                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-zinc-400 font-mono">
                      {scene.layers.length} layers · {scene.sfx.length} sfx
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Shorten ${scene.id}`}
                        onClick={() => onAdjustSceneDuration(scene.index, Math.max(0.5, scene.duration - 0.5))}
                        className="inline-flex items-center justify-center w-6 h-6 rounded bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Extend ${scene.id}`}
                        onClick={() => onAdjustSceneDuration(scene.index, scene.duration + 0.5)}
                        className="inline-flex items-center justify-center w-6 h-6 rounded bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Beat SFX Sound Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <span className="text-[11px] text-zinc-400 whitespace-nowrap shrink-0">Beat SFX:</span>
            {BEAT_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setBeatKind(kind)}
                className={`min-h-[32px] px-2.5 rounded-md font-mono text-[11px] whitespace-nowrap shrink-0 cursor-pointer border ${
                  beatKind === kind
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {kind}
              </button>
            ))}
          </div>

          {/* Active Scene Layer Timing Bars */}
          {activeScene && activeScene.layers.length > 0 && (
            <div className="flex flex-col gap-1 max-h-36 overflow-y-auto pr-1">
              {activeScene.layers.slice(0, 12).map((bar) => {
                const leftPct = ((bar.startSec - activeScene.startSec) / Math.max(0.1, activeScene.duration)) * 100;
                const spanPct = Math.max(
                  6,
                  ((bar.endSec - bar.startSec) / Math.max(0.1, activeScene.duration)) * 100,
                );
                return (
                  <button
                    key={bar.id}
                    type="button"
                    onClick={() => onSeek(bar.startSec)}
                    className="flex items-center gap-2 text-left cursor-pointer group"
                  >
                    <span className="w-24 truncate font-mono text-[11px] shrink-0 text-zinc-400 group-hover:text-zinc-200">
                      {bar.id}
                    </span>
                    <div className="relative flex-1 h-4 rounded bg-zinc-950 border border-zinc-800 overflow-hidden">
                      <div
                        className="absolute top-0.5 bottom-0.5 rounded-sm bg-cyan-500/70 group-hover:bg-amber-400/80 transition-colors"
                        style={{
                          left: `${Math.max(0, Math.min(94, leftPct))}%`,
                          width: `${Math.min(100 - leftPct, spanPct)}%`,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
