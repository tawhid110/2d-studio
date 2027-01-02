import { getAspectDefaultTitle } from '../../shared';
import type { CreateProjectInput, ProjectRecord } from './types';

const DB_NAME = '2d-forge-projects-v1';
const DB_VERSION = 1;
const STORE_NAME = 'projects';

export interface ProjectsStore {
  listProjects(): Promise<ProjectRecord[]>;
  getProject(id: string): Promise<ProjectRecord | null>;
  saveProject(record: ProjectRecord): Promise<ProjectRecord>;
  createProject(input: CreateProjectInput): Promise<ProjectRecord>;
  renameProject(id: string, name: string): Promise<ProjectRecord | null>;
  duplicateProject(id: string): Promise<ProjectRecord | null>;
  deleteProject(id: string): Promise<boolean>;
}

function generateProjectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `proj-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function sortByUpdatedDesc(records: ProjectRecord[]): ProjectRecord[] {
  return [...records].sort((a, b) => b.updatedAt - a.updatedAt);
}

function createMemoryBackend() {
  const map = new Map<string, ProjectRecord>();
  return {
    async list(): Promise<ProjectRecord[]> {
      return sortByUpdatedDesc([...map.values()].map((r) => ({ ...r })));
    },
    async get(id: string): Promise<ProjectRecord | null> {
      const found = map.get(id);
      return found ? { ...found } : null;
    },
    async put(record: ProjectRecord): Promise<void> {
      map.set(record.id, { ...record });
    },
    async remove(id: string): Promise<boolean> {
      return map.delete(id);
    },
  };
}

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function wrapIdbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

export function createProjectsStore(options?: { forceMemory?: boolean }): ProjectsStore {
  const memory = createMemoryBackend();
  let useMemory = Boolean(options?.forceMemory) || typeof indexedDB === 'undefined';
  let dbPromise: Promise<IDBDatabase> | null = null;

  const getDb = async (): Promise<IDBDatabase | null> => {
    if (useMemory) return null;
    if (!dbPromise) {
      dbPromise = openIndexedDb().catch((err) => {
        console.warn('[projects:getDb] Falling back to in-memory store:', err);
        useMemory = true;
        throw err;
      });
    }
    try {
      return await dbPromise;
    } catch (err) {
      console.warn('[projects:getDb] IndexedDB unavailable, using memory backend:', err);
      return null;
    }
  };

  const listProjects = async (): Promise<ProjectRecord[]> => {
    const db = await getDb();
    if (!db) return memory.list();
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const rows = await wrapIdbRequest<ProjectRecord[]>(tx.objectStore(STORE_NAME).getAll());
      return sortByUpdatedDesc(rows);
    } catch (err) {
      console.error('[projects:listProjects]', err);
      useMemory = true;
      return memory.list();
    }
  };

  const getProject = async (id: string): Promise<ProjectRecord | null> => {
    const db = await getDb();
    if (!db) return memory.get(id);
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const row = await wrapIdbRequest<ProjectRecord | undefined>(tx.objectStore(STORE_NAME).get(id));
      return row ?? null;
    } catch (err) {
      console.error('[projects:getProject]', err);
      useMemory = true;
      return memory.get(id);
    }
  };

  const saveProject = async (record: ProjectRecord): Promise<ProjectRecord> => {
    const next: ProjectRecord = {
      ...record,
      name: record.name.trim() || getAspectDefaultTitle(record.aspect),
      updatedAt: record.updatedAt || Date.now(),
    };
    const db = await getDb();
    if (!db) {
      await memory.put(next);
      return next;
    }
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      await wrapIdbRequest(tx.objectStore(STORE_NAME).put(next));
      return next;
    } catch (err) {
      console.error('[projects:saveProject]', err);
      useMemory = true;
      await memory.put(next);
      return next;
    }
  };

  const createProject = async (input: CreateProjectInput): Promise<ProjectRecord> => {
    const record: ProjectRecord = {
      id: input.id ?? generateProjectId(),
      name: input.name.trim() || getAspectDefaultTitle(input.aspect),
      updatedAt: Date.now(),
      mode: input.mode,
      source: input.source,
      aspect: input.aspect,
    };
    return saveProject(record);
  };

  const renameProject = async (id: string, name: string): Promise<ProjectRecord | null> => {
    const existing = await getProject(id);
    if (!existing) return null;
    const trimmed = name.trim();
    if (!trimmed) return existing;
    return saveProject({ ...existing, name: trimmed, updatedAt: Date.now() });
  };

  const duplicateProject = async (id: string): Promise<ProjectRecord | null> => {
    const existing = await getProject(id);
    if (!existing) return null;
    return createProject({
      name: `${existing.name} (Copy)`,
      mode: existing.mode,
      source: existing.source,
      aspect: existing.aspect,
    });
  };

  const deleteProject = async (id: string): Promise<boolean> => {
    const existing = await getProject(id);
    if (!existing) return false;
    const db = await getDb();
    if (!db) return memory.remove(id);
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      await wrapIdbRequest(tx.objectStore(STORE_NAME).delete(id));
      return true;
    } catch (err) {
      console.error('[projects:deleteProject]', err);
      useMemory = true;
      return memory.remove(id);
    }
  };

  return {
    listProjects,
    getProject,
    saveProject,
    createProject,
    renameProject,
    duplicateProject,
    deleteProject,
  };
}

export const defaultProjectsStore = createProjectsStore();
