import { Cloud, CloudUpload, Code2, Play, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AspectPreset } from '../../../core/schema';
import { BRAND, resolveSmartProjectTitle } from '../../../shared';
import {
  BLUEPRINT_LIMITS,
  deleteCommunityRemix,
  incrementCommunityRemixCount,
  listCommunityRemixes,
  publishCommunityRemix,
  useCloudAuth,
  type CommunityRemixRecord,
  type RemixCategory,
} from '../../cloud';
import { STARTER_TEMPLATES } from '../../templates';
import { LiveCardCanvas } from './LiveCardCanvas';

export interface FeedItem {
  id: string;
  title: string;
  category: string;
  summary: string;
  author: string;
  aspect: AspectPreset;
  theme: string;
  dsl: string;
  isCommunity?: boolean;
  ownerId?: string;
  remixCount?: number;
}

export interface RemixFeedViewProps {
  aspect: AspectPreset;
  activeSource?: string;
  activeTitle?: string;
  onRemix: (dsl: string, aspect: AspectPreset) => void;
}

export function RemixFeedView({
  aspect,
  activeSource = '',
  activeTitle = '',
  onRemix,
}: RemixFeedViewProps) {
  const { user, signingIn, signInWithGoogle } = useCloudAuth();
  const [filter, setFilter] = useState<'all' | '9:16' | '16:9'>('all');
  const [communityDocs, setCommunityDocs] = useState<CommunityRemixRecord[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(true);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const [publishOpen, setPublishOpen] = useState(false);
  const [pubTitle, setPubTitle] = useState(
    () => resolveSmartProjectTitle({ explicitTitle: activeTitle, aspect }),
  );
  const [pubSummary, setPubSummary] = useState<string>(BRAND.defaultSummary);
  const [pubCategory, setPubCategory] = useState<RemixCategory>('Showcase');
  const [publishing, setPublishing] = useState(false);
  const [publishStatus, setPublishStatus] = useState<string | null>(null);

  useEffect(() => {
    setPubTitle(resolveSmartProjectTitle({ explicitTitle: activeTitle, aspect }));
  }, [activeTitle, aspect]);

  const loadCommunity = useCallback(async () => {
    setLoadingCloud(true);
    setCloudError(null);
    try {
      const list = await listCommunityRemixes();
      setCommunityDocs(list);
    } catch (err) {
      console.error('[feed:loadCommunity]', err);
      setCloudError('Live community feed is temporarily unavailable — showing curated starters.');
    } finally {
      setLoadingCloud(false);
    }
  }, []);

  useEffect(() => {
    void loadCommunity();
  }, [loadCommunity]);

  const items = useMemo<FeedItem[]>(() => {
    const liveItems: FeedItem[] = communityDocs.map((doc) => ({
      id: doc.id,
      title: doc.title,
      category: doc.category,
      summary: doc.summary,
      author: doc.authorName,
      aspect: doc.aspect,
      theme: 'community',
      dsl: doc.source,
      isCommunity: true,
      ownerId: doc.ownerId,
      remixCount: doc.remixCount,
    }));

    const builtIn: FeedItem[] = STARTER_TEMPLATES.map((tpl) => ({
      id: tpl.id,
      title: tpl.name,
      category: tpl.category,
      summary: tpl.summary,
      author: BRAND.curatedAuthor,
      aspect: filter === 'all' ? aspect : filter,
      theme: tpl.theme.replace(/_/g, ' '),
      dsl: tpl.buildDsl(filter === 'all' ? aspect : filter),
    }));

    const merged = [...liveItems, ...builtIn];
    if (filter === 'all') return merged;
    return merged.filter((item) => item.aspect === filter);
  }, [aspect, communityDocs, filter]);

  const handlePublish = async () => {
    if (!user || !activeSource.trim() || publishing) return;
    setPublishing(true);
    setCloudError(null);
    setPublishStatus(null);
    try {
      const created = await publishCommunityRemix(user.uid, user.displayName, {
        title: pubTitle,
        summary: pubSummary,
        aspect,
        category: pubCategory,
        source: activeSource,
      });
      setCommunityDocs((prev) => [created, ...prev]);
      setPublishOpen(false);
      setPublishStatus(`Published "${created.title}" to the live Community Remix Feed!`);
    } catch (err) {
      console.error('[feed:handlePublish]', err);
      setCloudError('Could not publish animation. Verify you are signed in with Google.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteCommunity = async (id: string) => {
    try {
      await deleteCommunityRemix(id);
      setCommunityDocs((prev) => prev.filter((item) => item.id !== id));
      setPublishStatus('Removed your published animation from the feed.');
    } catch (err) {
      console.error('[feed:handleDeleteCommunity]', err);
      setCloudError('Could not delete published remix.');
    }
  };

  const handleRemixClick = (item: FeedItem) => {
    if (item.isCommunity) {
      void incrementCommunityRemixCount(item.id);
      setCommunityDocs((prev) =>
        prev.map((doc) =>
          doc.id === item.id ? { ...doc, remixCount: doc.remixCount + 1 } : doc,
        ),
      );
    }
    onRemix(item.dsl, item.aspect);
  };

  return (
    <section aria-label="Remix Feed" className="max-w-6xl mx-auto w-full flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-lg font-semibold text-zinc-50">
            Watch & Remix
          </h2>
          <p className="text-sm text-zinc-400">
            Live-rendered community & starter animations you can fork straight into your editor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Filter feed aspect ratio" className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
            {(['all', '9:16', '16:9'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setFilter(opt)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  filter === opt ? 'bg-zinc-800 text-zinc-50' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {opt === 'all' ? 'All' : opt}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-label="Refresh community feed"
            onClick={() => void loadCommunity()}
            className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loadingCloud ? 'animate-spin text-amber-400' : ''}`} />
          </button>

          {user ? (
            <button
              type="button"
              data-testid="open-publish-remix-btn"
              disabled={!activeSource.trim()}
              onClick={() => setPublishOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-40 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <CloudUpload className="w-4 h-4" />
              <span>Publish Active</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 hover:border-amber-500/60 text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <Cloud className="w-4 h-4 text-amber-400" />
              <span>Sign in to Publish</span>
            </button>
          )}
        </div>
      </div>

      {/* Publish Active Animation Drawer */}
      {publishOpen && user && (
        <div className="rounded-2xl bg-zinc-900 border border-amber-500/40 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-100">
              Publish to Community Remix Feed
            </h3>
            <button
              type="button"
              aria-label="Close publish form"
              onClick={() => setPublishOpen(false)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              aria-label="Animation title"
              maxLength={BLUEPRINT_LIMITS.REMIX_TITLE_MAX}
              value={pubTitle}
              onChange={(e) => setPubTitle(e.target.value)}
              placeholder="Title (e.g. Kinetic Launch Hook)"
              className="min-h-[42px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
            <select
              aria-label="Category"
              value={pubCategory}
              onChange={(e) => setPubCategory(e.target.value as RemixCategory)}
              className="min-h-[42px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
            >
              {BLUEPRINT_LIMITS.CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            aria-label="Short description"
            maxLength={BLUEPRINT_LIMITS.REMIX_SUMMARY_MAX}
            value={pubSummary}
            onChange={(e) => setPubSummary(e.target.value)}
            placeholder="Short description of what this animation does"
            className="min-h-[42px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:border-amber-500 focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-400">
              Publishing as <strong className="text-zinc-200">{user.displayName}</strong> · {aspect}
            </span>
            <button
              type="button"
              data-testid="submit-publish-remix-btn"
              disabled={publishing || !pubTitle.trim()}
              onClick={() => void handlePublish()}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{publishing ? 'Publishing…' : 'Publish Live'}</span>
            </button>
          </div>
        </div>
      )}

      {publishStatus && <p role="status" className="text-xs text-emerald-400">{publishStatus}</p>}
      {cloudError && <p role="alert" className="text-xs text-amber-300">{cloudError}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item) => {
          const isPortrait = item.aspect === '9:16';
          const canDelete = Boolean(item.isCommunity && user && item.ownerId === user.uid);
          return (
            <article
              key={item.id}
              className="flex flex-col rounded-2xl bg-zinc-900/80 border border-zinc-800 overflow-hidden"
            >
              <div className="relative flex items-center justify-center bg-zinc-950 p-4 border-b border-zinc-800/80 h-60">
                <div
                  className="overflow-hidden rounded-lg ring-1 ring-white/10 shadow-lg"
                  style={{
                    aspectRatio: isPortrait ? '9 / 16' : '16 / 9',
                    height: isPortrait ? '100%' : 'auto',
                    width: isPortrait ? 'auto' : '100%',
                  }}
                >
                  <LiveCardCanvas dsl={item.dsl} title={item.title} />
                </div>
              </div>

              <div className="flex-1 flex flex-col justify-between gap-3 p-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className={item.isCommunity ? 'text-amber-300 font-medium' : ''}>
                        {item.isCommunity ? 'Community' : item.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{item.aspect}</span>
                      {typeof item.remixCount === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.remixCount} remixes</span>
                        </>
                      )}
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => void handleDeleteCommunity(item.id)}
                        className="p-1 rounded-md text-zinc-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    {item.title}
                  </h3>
                  <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                    {item.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/70">
                  <span className="text-xs text-zinc-500 truncate">{item.author}</span>
                  <button
                    type="button"
                    data-testid={`remix-card-${item.id}`}
                    onClick={() => handleRemixClick(item)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-amber-500 text-zinc-950 hover:bg-amber-400 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    <span>Remix Code</span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {items.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-2 py-12 text-center rounded-2xl border border-zinc-800 bg-zinc-900/50">
          <Play className="w-6 h-6 text-zinc-500" />
          <p className="text-sm text-zinc-400">No templates match this filter yet.</p>
        </div>
      )}
    </section>
  );
}
