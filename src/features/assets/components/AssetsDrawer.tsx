import { Check, Copy, Image as ImageIcon, Music, Trash2, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';

import type { LocalAssetRegistry } from '../registry';
import type { LocalAssetSnapshot } from '../types';

export interface AssetsDrawerProps {
  open: boolean;
  registry: LocalAssetRegistry;
  snapshot: LocalAssetSnapshot;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AssetsDrawer({
  open,
  registry,
  snapshot,
  onClose,
}: AssetsDrawerProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const handleImageFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        await registry.addImageFile(file);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load image file.');
    } finally {
      setBusy(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleAudioFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        await registry.addAudioFile(file);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to decode audio file.');
    } finally {
      setBusy(false);
      if (audioInputRef.current) audioInputRef.current.value = '';
    }
  };

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1400);
    } catch (err) {
      console.warn('[assets:handleCopyId] Clipboard write failed:', err);
      setError('Clipboard unavailable. Copy the asset ID directly.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Local Assets"
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[84vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-800">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Local Assets</h2>
            <p className="text-xs text-zinc-400">
              100% on-device PNG, WebP, SVG &amp; audio tracks for DSL scripts
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close assets drawer"
            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg bg-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-700 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-4 overflow-y-auto">
          {/* Upload Controls */}
          <div className="grid grid-cols-2 gap-2">
            <input
              ref={imageInputRef}
              type="file"
              accept=".png,.webp,.svg,image/png,image/webp,image/svg+xml"
              multiple
              className="hidden"
              onChange={(e) => void handleImageFiles(e.target.files)}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => imageInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 hover:bg-zinc-700 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5 text-amber-400" />
              <span>Add Image</span>
            </button>

            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.m4a,.webm"
              multiple
              className="hidden"
              onChange={(e) => void handleAudioFiles(e.target.files)}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => audioInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 hover:bg-zinc-700 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              <Music className="w-3.5 h-3.5 text-cyan-400" />
              <span>Add Audio</span>
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg bg-rose-950/60 border border-rose-800/80 px-3 py-2 text-xs text-rose-200"
            >
              {error}
            </div>
          )}

          {snapshot.totalCount === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 p-5 text-center">
              <p className="text-xs text-zinc-400">
                No local files added yet. Upload PNG/WebP/SVG images or audio files and reference
                their ID via <code className="font-mono text-zinc-200">IMAGE asset=id</code> or{' '}
                <code className="font-mono text-zinc-200">AUDIO_TRACK asset=id</code>.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {snapshot.images.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    Images ({snapshot.images.length})
                  </h3>
                  {snapshot.images.map((img) => (
                    <div
                      key={img.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-4 h-4 text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-mono text-zinc-100 truncate">{img.id}</div>
                          <div className="text-[11px] text-zinc-500 truncate">
                            {img.width}×{img.height} · {formatBytes(img.bytes)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyId(img.id)}
                          aria-label={`Copy asset ID ${img.id}`}
                          className="inline-flex items-center gap-1 min-h-[32px] px-2 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                        >
                          {copiedId === img.id ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId === img.id ? 'Copied' : 'ID'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => registry.removeImage(img.id)}
                          aria-label={`Remove image ${img.id}`}
                          className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-rose-300 hover:border-rose-900 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {snapshot.audio.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    Audio Tracks ({snapshot.audio.length})
                  </h3>
                  {snapshot.audio.map((aud) => (
                    <div
                      key={aud.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Music className="w-4 h-4 text-cyan-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-mono text-zinc-100 truncate">{aud.id}</div>
                          <div className="text-[11px] text-zinc-500 truncate">
                            {aud.durationSec.toFixed(1)}s · {Math.round(aud.sampleRate / 1000)}kHz ·{' '}
                            {formatBytes(aud.bytes)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyId(aud.id)}
                          aria-label={`Copy audio asset ID ${aud.id}`}
                          className="inline-flex items-center gap-1 min-h-[32px] px-2 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer"
                        >
                          {copiedId === aud.id ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId === aud.id ? 'Copied' : 'ID'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => registry.removeAudio(aud.id)}
                          aria-label={`Remove audio ${aud.id}`}
                          className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-rose-300 hover:border-rose-900 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
