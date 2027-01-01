import type { AspectPreset, ThemeId } from '../../core/schema';

export interface StarterTemplate {
  id: string;
  name: string;
  category: string;
  summary: string;
  theme: ThemeId;
  defaultAspect: AspectPreset;
  buildDsl: (aspect: AspectPreset) => string;
}
