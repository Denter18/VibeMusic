export enum SourceType {
  DEMO = 'DEMO',
  YT_MUSIC = 'YT_MUSIC',
  YOUTUBE = 'YOUTUBE',
  SOUNDCLOUD = 'SOUNDCLOUD',
  VK = 'VK',
  LOCAL = 'LOCAL',
}

export const SOURCE_BADGE: Record<SourceType, string> = {
  [SourceType.DEMO]: 'DEMO',
  [SourceType.YT_MUSIC]: 'YTM',
  [SourceType.YOUTUBE]: 'YT',
  [SourceType.SOUNDCLOUD]: 'SC',
  [SourceType.VK]: 'VK',
  [SourceType.LOCAL]: 'LOCAL',
};

export enum SearchFilter {
  ALL = 'ALL',
  VK = 'VK',
  YT_MUSIC = 'YT_MUSIC',
  YOUTUBE = 'YOUTUBE',
  SOUNDCLOUD = 'SOUNDCLOUD',
}

export const SEARCH_FILTER_OPTIONS: Array<{ value: SearchFilter; label: string }> = [
  { value: SearchFilter.ALL, label: 'Всё' },
  { value: SearchFilter.VK, label: 'ВК' },
  { value: SearchFilter.YT_MUSIC, label: 'YT Music' },
  { value: SearchFilter.YOUTUBE, label: 'YouTube' },
  { value: SearchFilter.SOUNDCLOUD, label: 'SoundCloud' },
];

export interface Track {
  id: string;
  source: SourceType;
  title: string;
  artist: string;
  durationMs: number;
  artworkUrl?: string | null;
  sourceUrl?: string | null;
  streamUrl?: string | null;
  isPreview?: boolean;
}

export interface MusicSourceProvider {
  readonly sourceType: SourceType;
  search(query: string): Promise<Track[]>;
  resolveStreamUrl(track: Track): Promise<string | null>;
}

export interface PlaylistSummary {
  id: number;
  name: string;
  createdAt: number;
  trackCount: number;
  coverUrl?: string | null;
}

export const DEMO_TRACKS: Track[] = [
  {
    id: 'demo_1',
    source: SourceType.DEMO,
    title: 'SoundHelix Song 1',
    artist: 'T. Schürger',
    durationMs: 372000,
    artworkUrl: 'https://picsum.photos/seed/vibe1/500/500',
    streamUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
  },
  {
    id: 'demo_2',
    source: SourceType.DEMO,
    title: 'SoundHelix Song 2',
    artist: 'T. Schürger',
    durationMs: 425000,
    artworkUrl: 'https://picsum.photos/seed/vibe2/500/500',
    streamUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
  },
];

export function formatTrackTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

export function formatSizeMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb < 0.1 ? '0 МБ' : `${mb.toFixed(1)} МБ`;
}

export function extractYouTubeVideoId(sourceUrl?: string | null): string | null {
  if (!sourceUrl) return null;
  const match =
    /(?:youtube\.com\/watch\?.*v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/.exec(
      sourceUrl
    );
  return match?.[1] ?? null;
}
