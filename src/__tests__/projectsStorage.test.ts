import { describe, expect, it } from 'vitest';

import {
  createProjectsStore,
  parseProjectFile,
  serializeProjectFile,
  slugifyProjectName,
} from '../features/projects';

describe('Local Projects Storage (IndexedDB memory fallback) and .2df File I/O', () => {
  it('supports create, list, get, save, rename, duplicate, and delete operations', async () => {
    const store = createProjectsStore({ forceMemory: true });
    expect(await store.listProjects()).toEqual([]);

    const created = await store.createProject({
      name: 'Launch Video',
      mode: 'dsl',
      source: 'VIDEO 1080x1920 "Launch"\nSCENE "s1" duration=3\n  TEXT "Hi" x=0.5 y=0.5',
      aspect: '9:16',
    });

    expect(created.id).toBeTruthy();
    expect(created.name).toBe('Launch Video');

    const fetched = await store.getProject(created.id);
    expect(fetched).toEqual(created);

    const renamed = await store.renameProject(created.id, 'Launch Video v2');
    expect(renamed?.name).toBe('Launch Video v2');

    const duplicated = await store.duplicateProject(created.id);
    expect(duplicated).not.toBeNull();
    expect(duplicated!.id).not.toBe(created.id);
    expect(duplicated!.name).toBe('Launch Video v2 (Copy)');
    expect(duplicated!.source).toBe(created.source);

    const list = await store.listProjects();
    expect(list).toHaveLength(2);

    const deleted = await store.deleteProject(created.id);
    expect(deleted).toBe(true);
    expect(await store.getProject(created.id)).toBeNull();
    expect(await store.listProjects()).toHaveLength(1);
  });

  it('round-trips valid .2df project files cleanly', () => {
    const raw = serializeProjectFile({
      name: 'Tech Breakdown 2027!',
      aspect: '16:9',
      mode: 'dsl',
      source: 'VIDEO 1920x1080 "Tech"\nSCENE "one" duration=3\n  TEXT "OK" x=0.5 y=0.5',
    });

    expect(slugifyProjectName('Tech Breakdown 2027!')).toBe('tech-breakdown-2027');

    const parsed = parseProjectFile(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.format).toBe('2d-forge-project');
      expect(parsed.data.version).toBe(1);
      expect(parsed.data.name).toBe('Tech Breakdown 2027!');
      expect(parsed.data.aspect).toBe('16:9');
      expect(parsed.data.mode).toBe('dsl');
      expect(parsed.data.source).toContain('VIDEO 1920x1080');
    }
  });

  it('rejects malformed, wrong-format, wrong-version, and incomplete .2df files', () => {
    const badInputs = [
      'not json {{{',
      '[]',
      JSON.stringify({ format: 'wrong', version: 1, name: 'A', aspect: '9:16', mode: 'dsl', source: 'x' }),
      JSON.stringify({ format: '2d-forge-project', version: 2, name: 'A', aspect: '9:16', mode: 'dsl', source: 'x' }),
      JSON.stringify({ format: '2d-forge-project', version: 1, name: '', aspect: '9:16', mode: 'dsl', source: 'x' }),
      JSON.stringify({ format: '2d-forge-project', version: 1, name: 'A', aspect: '4:3', mode: 'dsl', source: 'x' }),
      JSON.stringify({ format: '2d-forge-project', version: 1, name: 'A', aspect: '9:16', mode: 'yaml', source: 'x' }),
      JSON.stringify({ format: '2d-forge-project', version: 1, name: 'A', aspect: '9:16', mode: 'dsl', source: '   ' }),
    ];

    for (const raw of badInputs) {
      const res = parseProjectFile(raw);
      expect(res.ok).toBe(false);
    }
  });
});
