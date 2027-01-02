import { Cloud, CloudUpload, Copy, Download, FolderOpen, LogIn, RefreshCw, Save, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

import type { AspectPreset } from '../../../core/schema';
import { resolveSmartProjectTitle } from '../../../shared';
import {
  deleteCloudProject,
  listCloudProjects,
  saveCloudProject,
  useCloudAuth,
  type CloudProjectRecord,
} from '../../cloud';
import { downloadProjectFile, parseProjectFile } from '../projectFile';
import { defaultProjectsStore } from '../projectsDb';
import type { ProjectMode, ProjectRecord } from '../types';

export interface ProjectsViewProps {
  currentSource: string;
  currentMode: ProjectMode;
  currentAspect: AspectPreset;
  currentTitle: string;
  onOpenProject: (project: ProjectRecord) => void;
}

export function ProjectsView({
  currentSource,
  currentMode,
  currentAspect,
  currentTitle,
  onOpenProject,
}: ProjectsViewProps) {
  const { user, authReady, signingIn, signInWithGoogle } = useCloudAuth();
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [cloudProjects, setCloudProjects] = useState<CloudProjectRecord[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [projectName, setProjectName] = useState(
    () => resolveSmartProjectTitle({ explicitTitle: currentTitle, aspect: currentAspect }),
  );
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshLocal = useCallback(async () => {
    try {
      const list = await defaultProjectsStore.listProjects();
      setProjects(list);
    } catch (err) {
      console.error('[projects:refreshLocal]', err);
      setError('Could not load saved device projects.');
    }
  }, []);

  const refreshCloud = useCallback(async () => {
    if (!authReady || !user) {
      setCloudProjects([]);
      return;
    }
    setLoadingCloud(true);
    try {
      const list = await listCloudProjects(user.uid);
      setCloudProjects(list);
    } catch (err) {
      console.error('[projects:refreshCloud]', err);
      setError('Could not load cloud projects.');
    } finally {
      setLoadingCloud(false);
    }
  }, [authReady, user]);

  useEffect(() => {
    void refreshLocal();
  }, [refreshLocal]);

  useEffect(() => {
    void refreshCloud();
  }, [refreshCloud]);

  useEffect(() => {
    setProjectName(
      resolveSmartProjectTitle({ explicitTitle: currentTitle, aspect: currentAspect }),
    );
  }, [currentTitle, currentAspect]);

  const handleSaveCurrent = async () => {
    if (!currentSource.trim()) return;
    setError(null);
    setStatus(null);
    try {
      await defaultProjectsStore.createProject({
        name: resolveSmartProjectTitle({ explicitTitle: projectName, aspect: currentAspect }),
        mode: currentMode,
        source: currentSource,
        aspect: currentAspect,
      });
      await refreshLocal();
      setStatus('Saved to device library.');
    } catch (err) {
      console.error('[projects:handleSaveCurrent]', err);
      setError('Failed to save project.');
    }
  };

  const handleSyncCurrentToCloud = async () => {
    if (!user || !currentSource.trim() || syncingCloud) return;
    setSyncingCloud(true);
    setError(null);
    setStatus(null);
    try {
      const saved = await saveCloudProject(user.uid, {
        name: resolveSmartProjectTitle({ explicitTitle: projectName, aspect: currentAspect }),
        mode: currentMode,
        source: currentSource,
        aspect: currentAspect,
      });
      await refreshCloud();
      setStatus(`Synced "${saved.name}" to your cloud library.`);
    } catch (err) {
      console.error('[projects:handleSyncCurrentToCloud]', err);
      setError('Failed to sync project to cloud.');
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleDeleteCloud = async (id: string) => {
    if (!user) return;
    try {
      await deleteCloudProject(user.uid, id);
      setCloudProjects((prev) => prev.filter((p) => p.id !== id));
      setStatus('Deleted from cloud library.');
    } catch (err) {
      console.error('[projects:handleDeleteCloud]', err);
      setError('Could not delete cloud project.');
    }
  };

  const handleDuplicate = async (item: ProjectRecord) => {
    try {
      await defaultProjectsStore.duplicateProject(item.id);
      await refreshLocal();
      setStatus(`Duplicated "${item.name}".`);
    } catch (err) {
      console.error('[projects:handleDuplicate]', err);
      setError('Could not duplicate project.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await defaultProjectsStore.deleteProject(id);
      await refreshLocal();
      setStatus('Project deleted from device.');
    } catch (err) {
      console.error('[projects:handleDelete]', err);
      setError('Could not delete project.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setStatus(null);
    try {
      const text = await file.text();
      const parsed = parseProjectFile(text);
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      const saved = await defaultProjectsStore.createProject({
        name: parsed.data.name,
        mode: parsed.data.mode,
        source: parsed.data.source,
        aspect: parsed.data.aspect,
      });
      await refreshLocal();
      setStatus(`Imported "${saved.name}".`);
      onOpenProject(saved);
    } catch (err) {
      console.error('[projects:handleImportFile]', err);
      setError('Could not read project file.');
    }
  };

  return (
    <section aria-label="Saved Projects" className="max-w-3xl mx-auto w-full flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-lg font-semibold text-zinc-50">
            Projects
          </h2>
          <p className="text-sm text-zinc-400">
            Save offline on this device or sync across phones & desktop with Google Cloud Sync.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.2dforge.json"
          onChange={(e) => void handleImportFile(e)}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 hover:bg-zinc-800 text-xs font-medium cursor-pointer whitespace-nowrap self-start"
        >
          <Upload className="w-4 h-4 text-zinc-400" />
          <span>Import File</span>
        </button>
      </div>

      {/* Save Current Script Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-2xl bg-zinc-900/80 border border-zinc-800 p-3.5">
        <input
          type="text"
          aria-label="Project name"
          maxLength={100}
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          placeholder="Project name"
          className="flex-1 min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
        />
        <button
          type="button"
          data-testid="save-project-btn"
          disabled={!currentSource.trim()}
          onClick={() => void handleSaveCurrent()}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          <Save className="w-4 h-4" />
          <span>Save Local</span>
        </button>
        {user && (
          <button
            type="button"
            data-testid="sync-cloud-project-btn"
            disabled={!currentSource.trim() || syncingCloud}
            onClick={() => void handleSyncCurrentToCloud()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-40 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <CloudUpload className="w-4 h-4" />
            <span>{syncingCloud ? 'Syncing…' : 'Sync to Cloud'}</span>
          </button>
        )}
      </div>

      {status && <p role="status" className="text-xs text-emerald-400">{status}</p>}
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}

      {/* Cloud Sync Section */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 inline-flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5 text-amber-400" />
            <span>Cloud Library</span>
          </h3>
          {user && (
            <button
              type="button"
              onClick={() => void refreshCloud()}
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingCloud ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {!user ? (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-zinc-200">Sync projects across phone & desktop</span>
              <span className="text-xs text-zinc-400">
                Sign in with Google to save scripts in your private cloud library and publish to the Remix Feed.
              </span>
            </div>
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" />
              <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
            </button>
          </div>
        ) : cloudProjects.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 text-center text-xs text-zinc-400">
            {loadingCloud
              ? 'Loading your cloud projects…'
              : 'No cloud projects yet. Tap "Sync to Cloud" above to back up your active animation.'}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-zinc-800/80 rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-hidden">
            {cloudProjects.map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-zinc-900/90 transition-colors"
              >
                <button
                  type="button"
                  onClick={() =>
                    onOpenProject({
                      id: item.id,
                      name: item.name,
                      mode: item.mode,
                      source: item.source,
                      aspect: item.aspect,
                      updatedAt: item.updatedAtMs,
                    })
                  }
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="text-sm font-semibold text-zinc-100 truncate">
                    {item.name}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-zinc-400 mt-0.5 font-mono">
                    <span className="text-amber-300">Cloud</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.aspect}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(item.updatedAtMs).toLocaleDateString()}</span>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenProject({
                        id: item.id,
                        name: item.name,
                        mode: item.mode,
                        source: item.source,
                        aspect: item.aspect,
                        updatedAt: item.updatedAtMs,
                      })
                    }
                    className="min-h-[40px] px-3 rounded-lg bg-zinc-800 text-zinc-100 hover:bg-zinc-700 text-xs font-medium cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete cloud project ${item.name}`}
                    onClick={() => void handleDeleteCloud(item.id)}
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg bg-zinc-950 border border-zinc-800 text-rose-400 hover:bg-rose-950/60 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* On-Device Saved List */}
      <div className="flex flex-col gap-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          On This Device (Offline)
        </h3>
        {projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-center rounded-2xl border border-zinc-800 bg-zinc-900/40">
            <FolderOpen className="w-6 h-6 text-zinc-500" />
            <p className="text-sm font-medium text-zinc-300">No local projects yet</p>
            <p className="text-xs text-zinc-500">
              Tap Save Local above or import a `.2dforge.json` file.
            </p>
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-zinc-800/80 rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-hidden">
            {projects.map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-zinc-900/90 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenProject(item)}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="text-sm font-semibold text-zinc-100 truncate">
                    {item.name}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-zinc-400 mt-0.5 font-mono">
                    <span>{item.aspect}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.mode.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(item.updatedAt).toLocaleDateString()}</span>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenProject(item)}
                    className="min-h-[40px] px-3 rounded-lg bg-zinc-800 text-zinc-100 hover:bg-zinc-700 text-xs font-medium cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    aria-label={`Duplicate ${item.name}`}
                    onClick={() => void handleDuplicate(item)}
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Download ${item.name}`}
                    onClick={() => downloadProjectFile(item)}
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${item.name}`}
                    onClick={() => void handleDelete(item.id)}
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg bg-zinc-950 border border-zinc-800 text-rose-400 hover:bg-rose-950/60 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
