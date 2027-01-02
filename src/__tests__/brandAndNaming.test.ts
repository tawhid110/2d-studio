import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { BRAND, getAspectDefaultTitle, resolveSmartProjectTitle } from '../shared';

describe('KineticCode Brand Identity & Smart Default Project Naming', () => {
  it('keeps PWA short_name within 12 characters and synced with manifest.webmanifest', () => {
    expect(BRAND.name).toBe('KineticCode');
    expect(BRAND.shortName.length).toBeLessThanOrEqual(12);

    const manifestRaw = readFileSync(resolve(process.cwd(), 'public/manifest.webmanifest'), 'utf8');
    const manifest = JSON.parse(manifestRaw) as {
      name: string;
      short_name: string;
      display: string;
    };
    expect(manifest.short_name).toBe(BRAND.shortName);
    expect(manifest.name).toContain(BRAND.name);
    expect(manifest.name).toContain(BRAND.tagline);
    expect(manifest.display).toBe('standalone');
  });

  it('prefers explicit and document titles while ignoring generic Untitled labels', () => {
    expect(
      resolveSmartProjectTitle({
        explicitTitle: 'DNS Explainer',
        aspect: '9:16',
      }),
    ).toBe('DNS Explainer');

    expect(
      resolveSmartProjectTitle({
        explicitTitle: 'Untitled Animation',
        doc: {
          title: 'Launch Teaser',
          scenes: [],
        },
        aspect: '9:16',
      }),
    ).toBe('Launch Teaser');
  });

  it('falls back to first meaningful scene id and then aspect-aware KineticCode titles', () => {
    expect(
      resolveSmartProjectTitle({
        doc: {
          title: 'Untitled DSL Project',
          scenes: [
            { id: 'scene-1', duration: 2, layers: [] },
            { id: 'product-reveal', duration: 3, layers: [] },
          ],
        },
        aspect: '9:16',
      }),
    ).toBe('Product Reveal Reel');

    expect(
      resolveSmartProjectTitle({
        doc: {
          title: 'Untitled DSL Project',
          scenes: [{ id: 'scene-1', duration: 2, layers: [] }],
        },
        aspect: '16:9',
      }),
    ).toBe('KineticCode Widescreen');

    expect(getAspectDefaultTitle('9:16')).toBe('KineticCode Vertical');
    expect(getAspectDefaultTitle('1:1')).toBe('KineticCode Square');
    expect(getAspectDefaultTitle(undefined)).toBe('KineticCode Motion');
  });
});
