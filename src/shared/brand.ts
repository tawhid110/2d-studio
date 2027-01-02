import type { AspectPreset, SceneDocument } from '../core/schema';

export const BRAND = {
  name: 'KineticCode',
  shortName: 'KineticCode',
  tagline: 'Code-to-motion studio for mobile creators',
  fullTitle: 'KineticCode — Code-to-motion studio for mobile creators',
  description:
    'Code-to-motion studio for mobile creators. Craft crisp 2D and 2.5D kinetic animations from scripts or AI prompts with instant offline MP4 export.',
  curatedAuthor: 'KineticCode Curated',
  defaultCreator: 'KineticCode Creator',
  defaultSummary: 'Animated with KineticCode',
  defaultSlug: 'kineticcode-motion',
  guideDownloadName: 'kineticcode-ai-guide.md',
} as const;

const GENERIC_TITLE_PATTERN =
  /^(?:untitled(?:\s+[\w-]+)*|scene[\s_-]*\d*|s\d+|main|default|demo|test|project)$/i;

function isMeaningfulTitle(raw?: string | null): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return !GENERIC_TITLE_PATTERN.test(trimmed);
}

function formatSceneId(id: string): string {
  const spaced = id.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return '';
  return spaced.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getAspectDefaultTitle(aspect?: AspectPreset | string): string {
  if (aspect === '9:16') return 'KineticCode Vertical';
  if (aspect === '16:9') return 'KineticCode Widescreen';
  if (aspect === '1:1') return 'KineticCode Square';
  return 'KineticCode Motion';
}

/**
 * Resolves a human-friendly project title without falling back to "Untitled".
 * Priority: explicit title -> document title -> first meaningful scene header/id -> aspect-aware studio name.
 */
export function resolveSmartProjectTitle(input: {
  explicitTitle?: string | null;
  doc?: Pick<SceneDocument, 'title' | 'scenes'> | null;
  aspect?: AspectPreset | string;
}): string {
  if (isMeaningfulTitle(input.explicitTitle)) {
    return input.explicitTitle.trim();
  }

  if (isMeaningfulTitle(input.doc?.title)) {
    return input.doc.title.trim();
  }

  const scenes = input.doc?.scenes ?? [];
  for (const scene of scenes) {
    const candidate = isMeaningfulTitle(scene.header?.text)
      ? scene.header.text.trim()
      : isMeaningfulTitle(scene.id)
        ? formatSceneId(scene.id)
        : '';
    if (candidate && isMeaningfulTitle(candidate)) {
      return input.aspect === '9:16' && !/\b(reel|clip|card|hook|motion)\b/i.test(candidate)
        ? `${candidate} Reel`
        : candidate;
    }
  }

  return getAspectDefaultTitle(input.aspect);
}
