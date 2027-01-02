import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';

import type { AspectPreset } from '../../core/schema';
import { BRAND, getAspectDefaultTitle } from '../../shared';
import { auth, db } from './firebaseClient';
import {
  BLUEPRINT_LIMITS,
  clampText,
  handleFirestoreError,
  normalizeCategory,
  OperationType,
  sanitizeDocId,
} from './firestoreError';
import type { CommunityRemixRecord, PublishRemixInput } from './types';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

export async function listCommunityRemixes(): Promise<CommunityRemixRecord[]> {
  const path = 'remixes';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      limit(30),
    );
    const snap = await getDocs(q);
    const items: CommunityRemixRecord[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const aspect = ((BLUEPRINT_LIMITS.ASPECTS as readonly string[]).includes(String(data.aspect))
        ? data.aspect
        : '9:16') as AspectPreset;
      return {
        id: docSnap.id,
        ownerId: String(data.ownerId ?? ''),
        authorName: String(data.authorName ?? BRAND.defaultCreator),
        title: String(data.title ?? getAspectDefaultTitle(aspect)),
        summary: String(data.summary ?? ''),
        aspect,
        category: normalizeCategory(String(data.category ?? 'Showcase')),
        source: String(data.source ?? ''),
        isPublic: true,
        remixCount: typeof data.remixCount === 'number' ? data.remixCount : 0,
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
    return items.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function publishCommunityRemix(
  uid: string,
  authorDisplayName: string,
  input: PublishRemixInput,
): Promise<CommunityRemixRecord> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error('Sign in with Google to publish to the Community Remix Feed.');
  }

  const remixId = sanitizeDocId(undefined, 'rmx');
  const path = `remixes/${remixId}`;
  const aspect: AspectPreset = (BLUEPRINT_LIMITS.ASPECTS as readonly string[]).includes(input.aspect)
    ? input.aspect
    : '9:16';
  const authorName = clampText(authorDisplayName, BLUEPRINT_LIMITS.AUTHOR_NAME_MAX, BRAND.defaultCreator);
  const title = clampText(input.title, BLUEPRINT_LIMITS.REMIX_TITLE_MAX, getAspectDefaultTitle(aspect));
  const summary = clampText(input.summary, BLUEPRINT_LIMITS.REMIX_SUMMARY_MAX, BRAND.defaultSummary);
  const category = normalizeCategory(input.category);
  const source = input.source.trim().slice(0, BLUEPRINT_LIMITS.SOURCE_MAX);
  if (!source) {
    throw new Error('Cannot publish an empty script.');
  }

  const now = Date.now();
  try {
    await setDoc(doc(db, 'remixes', remixId), {
      ownerId: uid,
      authorName,
      title,
      summary,
      aspect,
      category,
      source,
      isPublic: true,
      remixCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: remixId,
      ownerId: uid,
      authorName,
      title,
      summary,
      aspect,
      category,
      source,
      isPublic: true,
      remixCount: 0,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function incrementCommunityRemixCount(remixId: string): Promise<void> {
  if (!auth.currentUser?.emailVerified) return;
  const safeId = sanitizeDocId(remixId, 'rmx');
  const path = `remixes/${safeId}`;
  try {
    await updateDoc(doc(db, 'remixes', safeId), {
      remixCount: increment(1),
    });
  } catch (error) {
    console.warn('[cloud:incrementCommunityRemixCount]', error);
  }
}

export async function deleteCommunityRemix(remixId: string): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Sign in with Google to delete your published remix.');
  }
  const safeId = sanitizeDocId(remixId, 'rmx');
  const path = `remixes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'remixes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
