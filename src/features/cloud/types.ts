import type { AspectPreset } from '../../core/schema';
import type { ProjectMode } from '../projects';

export type RemixCategory = 'Launch' | 'Social' | 'Tutorial' | 'Kinetic' | 'Showcase';

export interface CloudUser {
  uid: string;
  displayName: string;
  photoURL: string | null;
  emailVerified: boolean;
}

export interface CloudProjectRecord {
  id: string;
  ownerId: string;
  name: string;
  mode: ProjectMode;
  aspect: AspectPreset;
  source: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SaveCloudProjectInput {
  id?: string;
  name: string;
  mode: ProjectMode;
  aspect: AspectPreset;
  source: string;
}

export interface CommunityRemixRecord {
  id: string;
  ownerId: string;
  authorName: string;
  title: string;
  summary: string;
  aspect: AspectPreset;
  category: RemixCategory;
  source: string;
  isPublic: true;
  remixCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PublishRemixInput {
  title: string;
  summary: string;
  aspect: AspectPreset;
  category: RemixCategory;
  source: string;
}
