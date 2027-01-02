import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  BLUEPRINT_LIMITS,
  clampText,
  normalizeCategory,
  sanitizeDocId,
} from '../features/cloud/firestoreError';

describe('Cloud blueprint & payload guard synchronicity', () => {
  it('matches maxLength and enum bounds declared in firebase-blueprint.json', () => {
    const raw = readFileSync(resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8');
    const bp = JSON.parse(raw);

    expect(bp.entities.CloudProject.properties.name.maxLength).toBe(BLUEPRINT_LIMITS.PROJECT_NAME_MAX);
    expect(bp.entities.CloudProject.properties.source.maxLength).toBe(BLUEPRINT_LIMITS.SOURCE_MAX);
    expect(bp.entities.CommunityRemix.properties.title.maxLength).toBe(BLUEPRINT_LIMITS.REMIX_TITLE_MAX);
    expect(bp.entities.CommunityRemix.properties.summary.maxLength).toBe(BLUEPRINT_LIMITS.REMIX_SUMMARY_MAX);
    expect(bp.entities.CommunityRemix.properties.authorName.maxLength).toBe(BLUEPRINT_LIMITS.AUTHOR_NAME_MAX);
    expect(bp.entities.CommunityRemix.properties.category.enum).toEqual([...BLUEPRINT_LIMITS.CATEGORIES]);
  });

  it('sanitizes poisoned document IDs and clamps oversized fields cleanly', () => {
    const safeId = sanitizeDocId('bad/../id!$% with spaces', 'proj');
    expect(BLUEPRINT_LIMITS.ID_PATTERN.test(safeId)).toBe(true);
    expect(safeId.length).toBeLessThanOrEqual(BLUEPRINT_LIMITS.ID_MAX_LEN);

    const longTitle = 'A'.repeat(250);
    expect(clampText(longTitle, BLUEPRINT_LIMITS.REMIX_TITLE_MAX).length).toBe(
      BLUEPRINT_LIMITS.REMIX_TITLE_MAX,
    );
    expect(clampText('   ', 40, 'Fallback')).toBe('Fallback');
    expect(normalizeCategory('UnknownCategory')).toBe('Showcase');
    expect(normalizeCategory('Kinetic')).toBe('Kinetic');
  });
});
