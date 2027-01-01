import type { AspectPreset } from '../../core/schema';

export type ProjectMode = 'dsl' | 'json';

export interface ProjectRecord {
  id: string;
  name: string;
  updatedAt: number;
  mode: ProjectMode;
  source: string;
  aspect: AspectPreset;
}

export interface CreateProjectInput {
  name: string;
  mode: ProjectMode;
  source: string;
  aspect: AspectPreset;
  id?: string;
}

export interface ProjectFileEnvelope {
  format: '2d-forge-project';
  version: 1;
  name: string;
  aspect: AspectPreset;
  mode: ProjectMode;
  source: string;
}

export type ProjectFileImportResult =
  | { ok: true; data: ProjectFileEnvelope }
  | { ok: false; error: string };
