/**
 * Explicit offline FontFace + fonts.load() loader.
 * Works identically on the main thread (document.fonts) and inside a Dedicated Web Worker (self.fonts),
 * and safely no-ops inside headless Node/Vitest environments.
 * Zero React or DOM-only imports.
 */

import spaceGrotesk400Url from '@fontsource/space-grotesk/files/space-grotesk-latin-400-normal.woff2?url';
import spaceGrotesk600Url from '@fontsource/space-grotesk/files/space-grotesk-latin-600-normal.woff2?url';
import spaceGrotesk700Url from '@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2?url';

import inter400Url from '@fontsource/inter/files/inter-latin-400-normal.woff2?url';
import inter600Url from '@fontsource/inter/files/inter-latin-600-normal.woff2?url';
import inter700Url from '@fontsource/inter/files/inter-latin-700-normal.woff2?url';

import notoBengali400Url from '@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-400-normal.woff2?url';
import notoBengali700Url from '@fontsource/noto-sans-bengali/files/noto-sans-bengali-bengali-700-normal.woff2?url';
import notoBengaliLatin400Url from '@fontsource/noto-sans-bengali/files/noto-sans-bengali-latin-400-normal.woff2?url';

import type { StudioFontFamily } from './schema';

export interface BundledFontFaceSpec {
  family: StudioFontFamily;
  weight: string;
  style: string;
  url: string;
  unicodeRange?: string;
}

export const BUNDLED_FONT_FACES: readonly BundledFontFaceSpec[] = [
  {
    family: 'Space Grotesk',
    weight: '400',
    style: 'normal',
    url: spaceGrotesk400Url,
  },
  {
    family: 'Space Grotesk',
    weight: '600',
    style: 'normal',
    url: spaceGrotesk600Url,
  },
  {
    family: 'Space Grotesk',
    weight: '700',
    style: 'normal',
    url: spaceGrotesk700Url,
  },
  {
    family: 'Inter',
    weight: '400',
    style: 'normal',
    url: inter400Url,
  },
  {
    family: 'Inter',
    weight: '600',
    style: 'normal',
    url: inter600Url,
  },
  {
    family: 'Inter',
    weight: '700',
    style: 'normal',
    url: inter700Url,
  },
  {
    family: 'Noto Sans Bengali',
    weight: '400',
    style: 'normal',
    url: notoBengali400Url,
    unicodeRange: 'U+0951-0952, U+0964-0965, U+0980-09FE, U+1CD0, U+1CD2, U+1CD5-1CD6, U+1CD8, U+1CE1, U+1CEA, U+1CED, U+1CF2, U+1CF5-1CF7, U+200C-200D, U+20B9, U+25CC, U+A8F1',
  },
  {
    family: 'Noto Sans Bengali',
    weight: '700',
    style: 'normal',
    url: notoBengali700Url,
    unicodeRange: 'U+0951-0952, U+0964-0965, U+0980-09FE, U+1CD0, U+1CD2, U+1CD5-1CD6, U+1CD8, U+1CE1, U+1CEA, U+1CED, U+1CF2, U+1CF5-1CF7, U+200C-200D, U+20B9, U+25CC, U+A8F1',
  },
  {
    family: 'Noto Sans Bengali',
    weight: '400',
    style: 'normal',
    url: notoBengaliLatin400Url,
  },
] as const;

export interface FontLoadResult {
  loaded: number;
  failed: string[];
}

interface GenericFontFaceSet {
  add(face: FontFace): unknown;
  load(font: string, text?: string): Promise<FontFace[]>;
  ready: Promise<unknown>;
}

function getDefaultFontSet(): GenericFontFaceSet | null {
  const g = globalThis as unknown as {
    document?: { fonts?: GenericFontFaceSet };
    fonts?: GenericFontFaceSet;
  };
  if (g.document?.fonts) return g.document.fonts;
  if (g.fonts) return g.fonts;
  return null;
}

const loadedFontSets = new WeakMap<object, Promise<FontLoadResult>>();

export function resolveCanvasFontString(
  family: StudioFontFamily,
  fontSizePx: number,
  fontWeight: 400 | 600 | 700 = 400,
): string {
  const fallback =
    family === 'Noto Sans Bengali'
      ? "'Noto Sans Bengali', 'Inter', sans-serif"
      : family === 'Space Grotesk'
        ? "'Space Grotesk', 'Inter', sans-serif"
        : "'Inter', sans-serif";
  return `${fontWeight} ${Math.round(fontSizePx)}px ${fallback}`;
}

function resolveFontUrl(rawUrl: string): string {
  if (/^(https?:|data:|blob:)/i.test(rawUrl)) return rawUrl;
  const g = globalThis as unknown as { location?: { origin?: string; href?: string } };
  const origin = g.location?.origin;
  if (rawUrl.startsWith('/') && origin && origin !== 'null') {
    return `${origin}${rawUrl}`;
  }
  const baseHref = g.location?.href;
  if (baseHref) {
    try {
      // Normalize ./assets/... against page root when running inside /src/export/ worker in dev
      if (rawUrl.startsWith('./') && origin && origin !== 'null') {
        return new URL(rawUrl.slice(2), `${origin}/`).href;
      }
      return new URL(rawUrl, baseHref).href;
    } catch (err) {
      void err;
      return rawUrl;
    }
  }
  return rawUrl;
}

/**
 * Explicitly constructs and loads all bundled offline @fontsource WOFF2 faces
 * into either document.fonts (main thread) or self.fonts (Dedicated Worker).
 */
export function ensureStudioFontsLoaded(
  targetFontSet?: GenericFontFaceSet | null,
): Promise<FontLoadResult> {
  const fontSet = targetFontSet ?? getDefaultFontSet();
  const FontFaceCtor = (globalThis as unknown as { FontFace?: typeof FontFace }).FontFace;

  if (!fontSet || typeof FontFaceCtor !== 'function') {
    return Promise.resolve({ loaded: 0, failed: [] });
  }

  const cached = loadedFontSets.get(fontSet as object);
  if (cached) return cached;

  const loadAll = async (): Promise<FontLoadResult> => {
    let loaded = 0;
    const failed: string[] = [];

    await Promise.all(
      BUNDLED_FONT_FACES.map(async (spec) => {
        try {
          const resolvedUrl = resolveFontUrl(spec.url);
          const descriptors: FontFaceDescriptors = {
            weight: spec.weight,
            style: spec.style,
            ...(spec.unicodeRange ? { unicodeRange: spec.unicodeRange } : {}),
          };
          const face = new FontFaceCtor(spec.family, `url("${resolvedUrl}") format("woff2")`, descriptors);
          const loadedFace = await face.load();
          fontSet.add(loadedFace);
          loaded += 1;
        } catch (err) {
          failed.push(`${spec.family}:${spec.weight} (${err instanceof Error ? err.message : String(err)})`);
        }
      }),
    );

    try {
      if (typeof fontSet.load === 'function') {
        await Promise.all([
          fontSet.load('700 32px "Space Grotesk"'),
          fontSet.load('400 24px "Inter"'),
          fontSet.load('700 24px "Noto Sans Bengali"', 'তরঙ্গ'),
        ]);
      }
    } catch (err) {
      failed.push(`fontSet.load (${err instanceof Error ? err.message : String(err)})`);
    }

    return { loaded, failed };
  };

  // Bound font loading to 3s so offline workers can never stall indefinitely
  const task = Promise.race([
    loadAll(),
    new Promise<FontLoadResult>((resolve) =>
      setTimeout(() => resolve({ loaded: 0, failed: ['Font load timeout'] }), 3000),
    ),
  ]);

  loadedFontSets.set(fontSet as object, task);
  return task;
}
