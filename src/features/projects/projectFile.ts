import { BRAND, getAspectDefaultTitle } from '../../shared';
import type {
  ProjectFileEnvelope,
  ProjectFileImportResult,
  ProjectRecord,
} from './types';

export function slugifyProjectName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || BRAND.defaultSlug;
}

export function serializeProjectFile(
  project: Pick<ProjectRecord, 'name' | 'aspect' | 'mode' | 'source'>,
): string {
  const envelope: ProjectFileEnvelope = {
    format: '2d-forge-project',
    version: 1,
    name: project.name.trim() || getAspectDefaultTitle(project.aspect),
    aspect: project.aspect,
    mode: project.mode,
    source: project.source,
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseProjectFile(raw: string): ProjectFileImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Invalid JSON syntax';
    return { ok: false, error: `Could not parse .2df file: ${detail}` };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: 'Invalid .2df file: expected a JSON object.' };
  }

  const record = parsed as Record<string, unknown>;
  if (record.format !== '2d-forge-project') {
    return {
      ok: false,
      error: `Invalid .2df file: expected format "2d-forge-project", got "${String(record.format)}".`,
    };
  }
  if (record.version !== 1) {
    return {
      ok: false,
      error: `Unsupported .2df file version "${String(record.version)}" (expected 1).`,
    };
  }
  if (typeof record.name !== 'string' || record.name.trim().length === 0) {
    return { ok: false, error: 'Invalid .2df file: project name must be a non-empty string.' };
  }
  if (record.aspect !== '9:16' && record.aspect !== '16:9') {
    return { ok: false, error: 'Invalid .2df file: aspect must be "9:16" or "16:9".' };
  }
  if (record.mode !== 'dsl' && record.mode !== 'json') {
    return { ok: false, error: 'Invalid .2df file: mode must be "dsl" or "json".' };
  }
  if (typeof record.source !== 'string' || record.source.trim().length === 0) {
    return { ok: false, error: 'Invalid .2df file: source script cannot be empty.' };
  }

  return {
    ok: true,
    data: {
      format: '2d-forge-project',
      version: 1,
      name: record.name.trim(),
      aspect: record.aspect,
      mode: record.mode,
      source: record.source,
    },
  };
}

export function downloadProjectFile(
  project: Pick<ProjectRecord, 'name' | 'aspect' | 'mode' | 'source'>,
): void {
  const payload = serializeProjectFile(project);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugifyProjectName(project.name)}.2df`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
