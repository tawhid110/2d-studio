import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';

import type { AspectPreset } from '../../core/schema';
import { getAspectDefaultTitle } from '../../shared';
import type { ProjectMode } from '../projects';
import { auth, db } from './firebaseClient';
import {
  BLUEPRINT_LIMITS,
  clampText,
  handleFirestoreError,
  OperationType,
  sanitizeDocId,
} from './firestoreError';
import type { CloudProjectRecord, SaveCloudProjectInput } from './types';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

export async function listCloudProjects(uid: string): Promise<CloudProjectRecord[]> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return [];
  const path = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    const rows: CloudProjectRecord[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const aspect = ((BLUEPRINT_LIMITS.ASPECTS as readonly string[]).includes(String(data.aspect))
        ? data.aspect
        : '9:16') as AspectPreset;
      return {
        id: docSnap.id,
        ownerId: String(data.ownerId ?? uid),
        name: String(data.name ?? getAspectDefaultTitle(aspect)),
        mode: (data.mode === 'json' ? 'json' : 'dsl') as ProjectMode,
        aspect,
        source: String(data.source ?? ''),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
    return rows.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudProject(
  uid: string,
  input: SaveCloudProjectInput,
): Promise<CloudProjectRecord> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error('Sign in with Google to save cloud projects.');
  }
  const projectId = sanitizeDocId(input.id, 'proj');
  const path = `users/${uid}/projects/${projectId}`;
  const docRef = doc(db, 'users', uid, 'projects', projectId);

  const aspect: AspectPreset = (BLUEPRINT_LIMITS.ASPECTS as readonly string[]).includes(input.aspect)
    ? input.aspect
    : '9:16';
  const name = clampText(
    input.name,
    BLUEPRINT_LIMITS.PROJECT_NAME_MAX,
    getAspectDefaultTitle(aspect),
  );
  const mode: ProjectMode = input.mode === 'json' ? 'json' : 'dsl';
  const source = input.source.trim().slice(0, BLUEPRINT_LIMITS.SOURCE_MAX);
  if (!source) {
    throw new Error('Cannot sync an empty script.');
  }

  let exists = false;
  if (input.id) {
    try {
      const existingSnap = await getDoc(docRef);
      exists = existingSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  const now = Date.now();
  if (exists) {
    try {
      await updateDoc(docRef, {
        name,
        mode,
        aspect,
        source,
        updatedAt: serverTimestamp(),
      });
      return {
        id: projectId,
        ownerId: uid,
        name,
        mode,
        aspect,
        source,
        createdAtMs: now,
        updatedAtMs: now,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(docRef, {
        ownerId: uid,
        name,
        mode,
        aspect,
        source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        id: projectId,
        ownerId: uid,
        name,
        mode,
        aspect,
        source,
        createdAtMs: now,
        updatedAtMs: now,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteCloudProject(uid: string, projectId: string): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error('Sign in with Google to delete cloud projects.');
  }
  const safeId = sanitizeDocId(projectId, 'proj');
  const path = `users/${uid}/projects/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
