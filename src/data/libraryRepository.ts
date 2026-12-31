import { PlaylistSummary, SourceType, Track, extractYouTubeVideoId } from '../model/track';
import { audioCacheManager } from '../player/audioCacheManager';
import { MusicRepository, musicRepository } from '../source/musicRepository';

interface TrackEntity {
  id: string;
  source: SourceType;
  title: string;
  artist: string;
  durationMs: number;
  artworkUrl?: string | null;
  sourceUrl?: string | null;
  streamUrl?: string | null;
  isPreview?: boolean;
  isLiked: boolean;
  likedAt: number;
  isDownloaded: boolean;
  downloadedAt: number;
}

interface PlaylistEntity {
  id: number;
  name: string;
  createdAt: number;
}

interface PlaylistTrackCrossRef {
  playlistId: number;
  trackId: string;
  addedAt: number;
}

interface PlayHistoryEntity {
  id: number;
  trackId: string;
  playedAt: number;
}

interface LibraryDatabase {
  nextPlaylistId: number;
  nextHistoryId: number;
  tracks: Record<string, TrackEntity>;
  playlists: PlaylistEntity[];
  playlistTracks: PlaylistTrackCrossRef[];
  playHistory: PlayHistoryEntity[];
}

export interface LibrarySnapshot {
  likedTracks: Track[];
  likedTrackIds: Set<string>;
  downloadedTracks: Track[];
  downloadedTrackIds: Set<string>;
  downloadingIds: Set<string>;
  playlists: PlaylistSummary[];
  recentTracks: Track[];
}

const STORAGE_KEY = 'vibe_music_db_v1';

function createEmptyDb(): LibraryDatabase {
  return {
    nextPlaylistId: 1,
    nextHistoryId: 1,
    tracks: {},
    playlists: [],
    playlistTracks: [],
    playHistory: [],
  };
}

function loadDb(): LibraryDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyDb();
    const parsed = JSON.parse(raw) as Partial<LibraryDatabase>;
    return {
      nextPlaylistId: typeof parsed.nextPlaylistId === 'number' ? parsed.nextPlaylistId : 1,
      nextHistoryId: typeof parsed.nextHistoryId === 'number' ? parsed.nextHistoryId : 1,
      tracks: parsed.tracks && typeof parsed.tracks === 'object' ? parsed.tracks : {},
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
      playlistTracks: Array.isArray(parsed.playlistTracks) ? parsed.playlistTracks : [],
      playHistory: Array.isArray(parsed.playHistory) ? parsed.playHistory : [],
    };
  } catch {
    return createEmptyDb();
  }
}

function entityToTrack(e: TrackEntity): Track {
  return {
    id: e.id,
    source: Object.values(SourceType).includes(e.source) ? e.source : SourceType.DEMO,
    title: e.title,
    artist: e.artist,
    durationMs: e.durationMs,
    artworkUrl: e.artworkUrl,
    sourceUrl: e.sourceUrl,
    streamUrl: e.streamUrl,
    isPreview: e.isPreview,
  };
}

export class LibraryRepository {
  private readonly musicRepo: MusicRepository;
  private db: LibraryDatabase = loadDb();
  private downloadingIds = new Set<string>();
  private listeners = new Set<() => void>();
  private cachedSnapshot: LibrarySnapshot | null = null;

  constructor(musicRepo: MusicRepository = musicRepository) {
    this.musicRepo = musicRepo;
  }

  private saveAndNotify() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.db));
    } catch {
      // Ignore quota errors
    }
    this.cachedSnapshot = null;
    for (const listener of this.listeners) {
      listener();
    }
  }

  private notifyOnly() {
    this.cachedSnapshot = null;
    for (const listener of this.listeners) {
      listener();
    }
  }

  private ensureTrack(track: Track) {
    const existing = this.db.tracks[track.id];
    if (!existing) {
      this.db.tracks[track.id] = {
        id: track.id,
        source: track.source,
        title: track.title,
        artist: track.artist,
        durationMs: track.durationMs,
        artworkUrl: track.artworkUrl ?? null,
        sourceUrl: track.sourceUrl ?? null,
        streamUrl: track.streamUrl ?? null,
        isPreview: track.isPreview,
        isLiked: false,
        likedAt: 0,
        isDownloaded: false,
        downloadedAt: 0,
      };
    } else if (track.streamUrl) {
      // Временные ссылки устаревают, поэтому берём самую свежую
      existing.streamUrl = track.streamUrl;
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): LibrarySnapshot => {
    if (this.cachedSnapshot) return this.cachedSnapshot;

    const allTracks = Object.values(this.db.tracks);

    const likedEntities = allTracks
      .filter((t) => t.isLiked)
      .sort((a, b) => b.likedAt - a.likedAt);
    const likedTracks = likedEntities.map(entityToTrack);
    const likedTrackIds = new Set(likedEntities.map((t) => t.id));

    const downloadedEntities = allTracks
      .filter((t) => t.isDownloaded)
      .sort((a, b) => b.downloadedAt - a.downloadedAt);
    const downloadedTracks = downloadedEntities.map(entityToTrack);
    const downloadedTrackIds = new Set(downloadedEntities.map((t) => t.id));

    const playlists: PlaylistSummary[] = [...this.db.playlists]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((pl) => {
        const refs = this.db.playlistTracks
          .filter((pt) => pt.playlistId === pl.id)
          .sort((a, b) => b.addedAt - a.addedAt);
        const latestTrack = refs[0] ? this.db.tracks[refs[0].trackId] : undefined;
        return {
          id: pl.id,
          name: pl.name,
          createdAt: pl.createdAt,
          trackCount: refs.length,
          coverUrl: latestTrack?.artworkUrl ?? null,
        };
      });

    // Top 15 distinct recently played tracks ordered by MAX(playedAt) DESC
    const lastPlayedMap = new Map<string, number>();
    for (const h of this.db.playHistory) {
      const prev = lastPlayedMap.get(h.trackId) ?? 0;
      if (h.playedAt > prev) {
        lastPlayedMap.set(h.trackId, h.playedAt);
      }
    }
    const recentTracks = Array.from(lastPlayedMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([trackId]) => this.db.tracks[trackId])
      .filter((e): e is TrackEntity => Boolean(e))
      .map(entityToTrack);

    this.cachedSnapshot = {
      likedTracks,
      likedTrackIds,
      downloadedTracks,
      downloadedTrackIds,
      downloadingIds: new Set(this.downloadingIds),
      playlists,
      recentTracks,
    };
    return this.cachedSnapshot;
  };

  getPlaylistTracks(playlistId: number): Track[] {
    return this.db.playlistTracks
      .filter((pt) => pt.playlistId === playlistId)
      .sort((a, b) => b.addedAt - a.addedAt)
      .map((pt) => this.db.tracks[pt.trackId])
      .filter((e): e is TrackEntity => Boolean(e))
      .map(entityToTrack);
  }

  toggleLike(track: Track): boolean {
    this.ensureTrack(track);
    const existing = this.db.tracks[track.id];
    const newLiked = !existing.isLiked;
    existing.isLiked = newLiked;
    existing.likedAt = newLiked ? Date.now() : 0;
    this.saveAndNotify();
    return newLiked;
  }

  createPlaylist(name: string): number {
    const clean = name.trim();
    if (!clean) throw new Error('Название плейлиста не может быть пустым');
    const id = this.db.nextPlaylistId++;
    this.db.playlists.push({
      id,
      name: clean,
      createdAt: Date.now(),
    });
    this.saveAndNotify();
    return id;
  }

  deletePlaylist(playlistId: number): void {
    this.db.playlists = this.db.playlists.filter((p) => p.id !== playlistId);
    this.db.playlistTracks = this.db.playlistTracks.filter((pt) => pt.playlistId !== playlistId);
    this.saveAndNotify();
  }

  addTrackToPlaylist(playlistId: number, track: Track): void {
    this.ensureTrack(track);
    const exists = this.db.playlistTracks.some(
      (pt) => pt.playlistId === playlistId && pt.trackId === track.id
    );
    if (!exists) {
      this.db.playlistTracks.push({
        playlistId,
        trackId: track.id,
        addedAt: Date.now(),
      });
      this.saveAndNotify();
    }
  }

  removeTrackFromPlaylist(playlistId: number, trackId: string): void {
    this.db.playlistTracks = this.db.playlistTracks.filter(
      (pt) => !(pt.playlistId === playlistId && pt.trackId === trackId)
    );
    this.saveAndNotify();
  }

  recordPlay(track: Track): void {
    this.ensureTrack(track);
    this.db.playHistory.push({
      id: this.db.nextHistoryId++,
      trackId: track.id,
      playedAt: Date.now(),
    });
    // Keep history bounded to latest 100 entries
    if (this.db.playHistory.length > 100) {
      this.db.playHistory = this.db.playHistory.slice(-100);
    }
    this.saveAndNotify();
  }

  async downloadTrack(track: Track): Promise<{ ok: boolean; error?: string }> {
    if (this.downloadingIds.has(track.id)) {
      return { ok: true };
    }
    this.downloadingIds.add(track.id);
    this.notifyOnly();

    try {
      this.ensureTrack(track);
      const alreadyCached = await audioCacheManager.isFullyCached(track.id);
      if (!alreadyCached) {
        if (
          !track.streamUrl &&
          (track.source === SourceType.YT_MUSIC || track.source === SourceType.YOUTUBE) &&
          extractYouTubeVideoId(track.sourceUrl)
        ) {
          return {
            ok: false,
            error: 'Треки из YouTube / YT Music в веб-версии доступны только онлайн',
          };
        }
        const url = await this.musicRepo.resolveStreamUrl(track);
        if (!url) {
          return { ok: false, error: 'Не удалось получить ссылку на аудио' };
        }
        let targetUrl = url;
        try {
          const parsed = new URL(url, window.location.origin);
          const inner = parsed.searchParams.get('url');
          if (inner) targetUrl = inner;
        } catch {
          // Ignore URL parse error
        }
        if (targetUrl.toLowerCase().includes('.m3u8')) {
          return {
            ok: false,
            error: 'Трек из ВК идёт в HLS (.m3u8) — пока доступен только онлайн',
          };
        }
        await audioCacheManager.downloadToCache(track.id, url);
      }
      this.db.tracks[track.id].isDownloaded = true;
      this.db.tracks[track.id].downloadedAt = Date.now();
      this.saveAndNotify();
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ошибка';
      return { ok: false, error: msg };
    } finally {
      this.downloadingIds.delete(track.id);
      this.notifyOnly();
    }
  }

  async downloadPlaylist(tracks: Track[]): Promise<number> {
    let successCount = 0;
    for (const track of tracks) {
      const res = await this.downloadTrack(track);
      if (res.ok) successCount++;
    }
    return successCount;
  }

  async removeDownload(trackId: string): Promise<void> {
    await audioCacheManager.removeFromCache(trackId);
    if (this.db.tracks[trackId]) {
      this.db.tracks[trackId].isDownloaded = false;
      this.db.tracks[trackId].downloadedAt = 0;
      this.saveAndNotify();
    }
  }

  async getCacheSizeBytes(): Promise<number> {
    return audioCacheManager.getCacheSizeBytes();
  }

  async clearAllCache(): Promise<void> {
    await audioCacheManager.clearAll();
    for (const track of Object.values(this.db.tracks)) {
      track.isDownloaded = false;
      track.downloadedAt = 0;
    }
    this.saveAndNotify();
  }
}

export const libraryRepository = new LibraryRepository();
