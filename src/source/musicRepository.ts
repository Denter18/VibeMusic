import { SearchFilter, SourceType, Track } from '../model/track';
import { VkClientPreset } from './vkSessionManager';
import { VkSourceProvider, vkSourceProvider } from './vkSourceProvider';

interface CachedStream {
  url: string;
  expiresAtMs: number;
}

function toProxyUrl(rawUrl: string, preset?: VkClientPreset): string {
  if (rawUrl.startsWith('/api/') || rawUrl.startsWith('blob:')) {
    return rawUrl;
  }
  const params = new URLSearchParams({ url: rawUrl });
  if (preset) {
    params.set('preset', preset);
  }
  return `/api/audio-proxy?${params.toString()}`;
}

function interleave(lists: Track[][]): Track[] {
  const maxSize = lists.reduce((max, list) => Math.max(max, list.length), 0);
  const out: Track[] = [];
  for (let i = 0; i < maxSize; i++) {
    for (const list of lists) {
      if (i < list.length) out.push(list[i]);
    }
  }
  return out;
}

export class MusicRepository {
  readonly vkProvider: VkSourceProvider;
  private readonly urlCache = new Map<string, CachedStream>();

  constructor(vkProvider: VkSourceProvider) {
    this.vkProvider = vkProvider;
  }

  private async searchServer(
    query: string,
    filter: Exclude<SearchFilter, SearchFilter.VK>,
    signal?: AbortSignal
  ): Promise<Track[]> {
    const params = new URLSearchParams({ q: query, filter });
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
  }

  async search(query: string, filter: SearchFilter, signal?: AbortSignal): Promise<Track[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    if (filter === SearchFilter.VK) {
      if (!this.vkProvider.isAuthorized) {
        throw new Error('Войди в аккаунт во вкладке «ВК», чтобы искать треки ВКонтакте');
      }
      return this.vkProvider.search(cleanQuery);
    }

    if (filter === SearchFilter.ALL) {
      const [vkTracks, ytmTracks, scTracks, ytTracks] = await Promise.all([
        this.vkProvider.isAuthorized
          ? this.vkProvider.search(cleanQuery).catch(() => [] as Track[])
          : Promise.resolve([] as Track[]),
        this.searchServer(cleanQuery, SearchFilter.YT_MUSIC, signal).catch(() => [] as Track[]),
        this.searchServer(cleanQuery, SearchFilter.SOUNDCLOUD, signal).catch(() => [] as Track[]),
        this.searchServer(cleanQuery, SearchFilter.YOUTUBE, signal).catch(() => [] as Track[]),
      ]);

      const lists = this.vkProvider.isAuthorized
        ? [vkTracks, ytmTracks, scTracks, ytTracks]
        : [ytmTracks, scTracks, ytTracks];

      const seen = new Set<string>();
      return interleave(lists).filter((t) => {
        const key = t.sourceUrl || t.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    return this.searchServer(cleanQuery, filter, signal);
  }

  async resolveStreamUrl(track: Track): Promise<string | null> {
    if (track.streamUrl && track.streamUrl.trim().length > 0) {
      return toProxyUrl(
        track.streamUrl,
        track.source === SourceType.VK ? this.vkProvider.currentPreset : undefined
      );
    }

    const now = Date.now();
    const cached = this.urlCache.get(track.id);
    if (cached && cached.expiresAtMs > now) {
      return cached.url;
    }

    if (track.source === SourceType.VK) {
      const resolved = await this.vkProvider.resolveStreamUrl(track);
      if (!resolved) return null;
      const proxied = toProxyUrl(resolved, this.vkProvider.currentPreset);
      this.urlCache.set(track.id, {
        url: proxied,
        expiresAtMs: now + 15 * 60 * 1000,
      });
      return proxied;
    }

    return null;
  }

  clearCacheForLogout(): void {
    this.vkProvider.clearUrlCache();
    for (const key of Array.from(this.urlCache.keys())) {
      if (key.startsWith('vk_')) {
        this.urlCache.delete(key);
      }
    }
  }
}

export const musicRepository = new MusicRepository(vkSourceProvider);
