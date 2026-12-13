import type { WorkspaceView } from '../types/project.types';

export interface StudioRoute {
  workspace: WorkspaceView;
  projectId: string | null;
}

function safeDecodeSegment(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment).trim();
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

/**
 * Parses a URL hash string (e.g. `#/`, `#/photo`, `#/photo/draft_1`, `#/video/vid_1`)
 * into a validated StudioRoute. Unknown hashes degrade safely to Studio Hub.
 */
export function parseStudioHash(rawHash: string): StudioRoute {
  const cleaned = rawHash.replace(/^#/, '').split('?')[0].trim();
  const segments = cleaned
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (segments.length === 0) {
    return { workspace: 'hub', projectId: null };
  }

  const head = segments[0].toLowerCase();
  if (head === 'profile') {
    return { workspace: 'profile', projectId: null };
  }
  if (head === 'photo' || head === 'video' || head === 'audio' || head === 'slides') {
    const projectId = segments[1] ? safeDecodeSegment(segments[1]) : null;
    return { workspace: head, projectId };
  }

  return { workspace: 'hub', projectId: null };
}

/**
 * Serializes a StudioRoute into a canonical hash URL (always prefixed with `#/`).
 */
export function formatStudioHash(route: StudioRoute): string {
  if (route.workspace === 'hub') {
    return '#/';
  }
  if (route.workspace === 'profile') {
    return '#/profile';
  }
  if (route.projectId && route.projectId.trim().length > 0) {
    return `#/${route.workspace}/${encodeURIComponent(route.projectId.trim())}`;
  }
  return `#/${route.workspace}`;
}

export function getCurrentStudioHash(): string {
  if (typeof window === 'undefined') return '#/';
  return window.location.hash || '#/';
}

export function navigateToStudioRoute(
  route: StudioRoute,
  options: { replace?: boolean } = {},
): void {
  if (typeof window === 'undefined') return;
  const targetHash = formatStudioHash(route);
  const currentHash = window.location.hash || '#/';

  if (currentHash === targetHash) return;

  if (options.replace && typeof window.history?.replaceState === 'function') {
    const baseUrl = window.location.href.split('#')[0];
    window.history.replaceState(null, '', `${baseUrl}${targetHash}`);
    return;
  }

  window.location.hash = targetHash;
}
