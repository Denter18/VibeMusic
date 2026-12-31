import { SearchFilter, SourceType, Track } from '../model/track';

const streamUrlCache = new Map<string, { url: string; expiresAtMs: number }>();

function toProxyUrl(rawUrl: string): string {
  if (rawUrl.startsWith('/api/') || rawUrl.startsWith('blob:')) {
    return rawUrl;
  }
  return `/api/audio-proxy?url=${encodeURIComponent(rawUrl)}`;
}

export const musicRepository = {
  async search(query: string, filter: SearchFilter, signal?: AbortSignal): Promise<Track[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const params = new URLSearchParams({
      q: cleanQuery,
      filter,
    });
    const res = await fetch(`/api/search?${params.toString()}`, { signal });
    if (!res.ok) {
      throw new Error(`Ошибка сервера (${res.status})`);
    }
    const data = (await res.json()) as { tracks?: Track[]; error?: string };
    const tracks = Array.isArray(data.tracks) ? data.tracks : [];
    return tracks.map((t) => ({
      ...t,
      source: Object.values(SourceType).includes(t.source) ? t.source : SourceType.DEMO,
      durationMs: Number(t.durationMs) || 0,
    }));
  },

  async resolveStreamUrl(track: Track): Promise<string | null> {
    if (track.streamUrl && track.streamUrl.trim().length > 0) {
      return toProxyUrl(track.streamUrl);
    }

    const now = Date.now();
    const cached = streamUrlCache.get(track.id);
    if (cached && cached.expiresAtMs > now) {
      return cached.url;
    }

    return null;
  },
};
