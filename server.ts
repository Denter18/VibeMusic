import express from 'express';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type SourceType = 'DEMO' | 'YT_MUSIC' | 'YOUTUBE' | 'SOUNDCLOUD' | 'VK' | 'LOCAL';
type SearchFilter = 'ALL' | 'YT_MUSIC' | 'YOUTUBE' | 'SOUNDCLOUD';

interface Track {
  id: string;
  source: SourceType;
  title: string;
  artist: string;
  durationMs: number;
  artworkUrl: string | null;
  sourceUrl: string | null;
  streamUrl: string | null;
  isPreview?: boolean;
}

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';

function simpleHash(input: string): string {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (Math.imul(31, h) + input.charCodeAt(i)) | 0;
  }
  return String(h);
}

// Allowed public audio stream domains for safe CORS audio proxying / offline caching
function isAllowedAudioUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block localhost / private / metadata IPs
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.internal') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    const allowedSuffixes = [
      'soundhelix.com',
      'dzcdn.net',
      'deezer.com',
      'mzstatic.com',
      'apple.com',
      'audius.co',
      'audius.org',
      'audius.rocks',
      'figment.io',
      'staked.cloud',
      'theblueprint.xyz',
      'cultur3stake.com',
      'soundxyz.com',
      'jamendo.com',
      'vkuseraudio.net',
      'userapi.com',
      'vk-cdn.net',
      'vk-cdn.me',
      'mycdn.me',
      'vk.com',
    ];
    return allowedSuffixes.some((suffix) => host === suffix || host.endsWith('.' + suffix));
  } catch {
    return false;
  }
}

const VK_PRESET_CONFIG = {
  KATE_MOBILE: {
    userAgent:
      'KateMobileAndroid/56 lite-460 (Android 4.4.2; SDK 19; x86; unknown Android SDK built for x86; en)',
    apiVersion: '5.95',
  },
  VK_ANDROID: {
    userAgent:
      'VKAndroidApp/7.26-12755 (Android 12; SDK 31; arm64-v8a; Pixel 6; ru; 2400x1080)',
    apiVersion: '5.131',
  },
} as const;

const ALLOWED_VK_METHODS = new Set([
  'users.get',
  'audio.get',
  'audio.search',
  'audio.getById',
]);

function parseDurationTextToMs(text: string): number {
  const clean = text.trim();
  if (!/^\d{1,2}(:\d{2}){1,2}$/.test(clean)) return 0;
  const parts = clean.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) {
    return (parts[0] * 60 + parts[1]) * 1000;
  }
  if (parts.length === 3) {
    return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  }
  return 0;
}

async function searchYouTubeMusic(query: string): Promise<Track[]> {
  try {
    const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB_REMIX',
            clientVersion: '1.20250205.01.00',
            hl: 'ru',
            gl: 'RU',
          },
        },
        query,
        params: 'EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D', // Songs filter
      }),
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      contents?: {
        tabbedSearchResultsRenderer?: {
          tabs?: Array<{
            tabRenderer?: {
              content?: {
                sectionListRenderer?: {
                  contents?: Array<{
                    musicShelfRenderer?: {
                      contents?: Array<{
                        musicResponsiveListItemRenderer?: {
                          playlistItemData?: { videoId?: string };
                          flexColumns?: Array<{
                            musicResponsiveListItemFlexColumnRenderer?: {
                              text?: { runs?: Array<{ text?: string }> };
                            };
                          }>;
                          thumbnail?: {
                            musicThumbnailRenderer?: {
                              thumbnail?: {
                                thumbnails?: Array<{ url?: string; width?: number }>;
                              };
                            };
                          };
                        };
                      }>;
                    };
                  }>;
                };
              };
            };
          }>;
        };
      };
    };

    const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs ?? [];
    const sections = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? [];
    const shelves = sections
      .map((s) => s.musicShelfRenderer?.contents ?? [])
      .flat();

    const tracks: Track[] = [];
    for (const entry of shelves) {
      const item = entry.musicResponsiveListItemRenderer;
      const videoId = item?.playlistItemData?.videoId;
      if (!videoId) continue;

      const flexCols = item.flexColumns ?? [];
      const titleRuns = flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
      const title = titleRuns.map((r) => r.text ?? '').join('').trim();
      if (!title) continue;

      const metaRuns = (flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [])
        .map((r) => (r.text ?? '').trim())
        .filter((t) => t.length > 0 && t !== '•' && t !== '·');

      let durationMs = 0;
      const artistCandidates: string[] = [];
      for (const token of metaRuns) {
        const parsedMs = parseDurationTextToMs(token);
        if (parsedMs > 0) {
          durationMs = parsedMs;
        } else if (
          !/^(Песня|Трек|Видео|Song|Video)$/i.test(token) &&
          !/прослушиван|просмотр|plays|views/i.test(token)
        ) {
          artistCandidates.push(token);
        }
      }
      const artist = (artistCandidates[0] || 'YouTube Music').replace(/ - Topic$/, '');

      const thumbs = item.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? [];
      const rawThumb = thumbs[thumbs.length - 1]?.url ?? null;
      const artworkUrl = rawThumb
        ? rawThumb.replace(/=w\d+-h\d+[^&]*/, '=w544-h544-l90-rj')
        : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      const sourceUrl = `https://music.youtube.com/watch?v=${videoId}`;
      tracks.push({
        id: `yt_music_${simpleHash(sourceUrl)}`,
        source: 'YT_MUSIC',
        title,
        artist,
        durationMs,
        artworkUrl,
        sourceUrl,
        streamUrl: null,
        isPreview: false,
      });
    }
    return tracks.slice(0, 20);
  } catch {
    return [];
  }
}

async function searchYouTube(query: string): Promise<Track[]> {
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20250205.01.00',
            hl: 'ru',
            gl: 'RU',
          },
        },
        query,
      }),
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                      thumbnail?: { thumbnails?: Array<{ url?: string; width?: number }> };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents ?? [];
    const items = sections.flatMap((s) => s.itemSectionRenderer?.contents ?? []);

    const tracks: Track[] = [];
    for (const entry of items) {
      const v = entry.videoRenderer;
      if (!v?.videoId) continue;
      const durationText = v.lengthText?.simpleText ?? '';
      const durationMs = parseDurationTextToMs(durationText);
      if (durationMs <= 0) continue; // Skip live streams without duration

      const title = (v.title?.runs ?? []).map((r) => r.text ?? '').join('').trim();
      if (!title) continue;
      const rawArtist = (v.ownerText?.runs ?? []).map((r) => r.text ?? '').join('').trim();
      const artist = rawArtist.replace(/ - Topic$/, '').trim() || 'YouTube';
      const thumbs = v.thumbnail?.thumbnails ?? [];
      const artworkUrl =
        thumbs[thumbs.length - 1]?.url ?? `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;

      const sourceUrl = `https://www.youtube.com/watch?v=${v.videoId}`;
      tracks.push({
        id: `youtube_${simpleHash(sourceUrl)}`,
        source: 'YOUTUBE',
        title,
        artist,
        durationMs,
        artworkUrl,
        sourceUrl,
        streamUrl: null,
        isPreview: false,
      });
    }
    return tracks.slice(0, 20);
  } catch {
    return [];
  }
}

async function searchDeezer(query: string, source: SourceType): Promise<Track[]> {
  try {
    const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=15`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{
        id: number;
        title?: string;
        duration?: number;
        link?: string;
        preview?: string;
        artist?: { name?: string };
        album?: { cover_big?: string; cover_xl?: string; cover_medium?: string };
      }>;
    };
    const items = Array.isArray(data?.data) ? data.data : [];
    return items
      .filter((item) => item.title && item.preview)
      .map((item) => {
        const sourceUrl = item.link || `https://www.deezer.com/track/${item.id}`;
        return {
          id: `${source.toLowerCase()}_${simpleHash(sourceUrl)}`,
          source,
          title: item.title || '',
          artist: item.artist?.name || 'Unknown Artist',
          durationMs: Math.max(0, Number(item.duration || 0)) * 1000,
          artworkUrl:
            item.album?.cover_xl ||
            item.album?.cover_big ||
            item.album?.cover_medium ||
            null,
          sourceUrl,
          streamUrl: item.preview || null,
          isPreview: true,
        };
      });
  } catch {
    return [];
  }
}

async function searchItunes(query: string, source: SourceType): Promise<Track[]> {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=15`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{
        trackId?: number;
        trackName?: string;
        artistName?: string;
        trackTimeMillis?: number;
        artworkUrl100?: string;
        trackViewUrl?: string;
        previewUrl?: string;
      }>;
    };
    const items = Array.isArray(data?.results) ? data.results : [];
    return items
      .filter((item) => item.trackName && item.previewUrl)
      .map((item) => {
        const sourceUrl =
          item.trackViewUrl || `https://music.apple.com/track/${item.trackId ?? simpleHash(item.trackName || '')}`;
        const artwork = item.artworkUrl100
          ? item.artworkUrl100.replace(/100x100bb/, '600x600bb')
          : null;
        return {
          id: `${source.toLowerCase()}_${simpleHash(sourceUrl)}`,
          source,
          title: item.trackName || '',
          artist: item.artistName || 'YouTube',
          durationMs: Math.max(0, Number(item.trackTimeMillis || 0)),
          artworkUrl: artwork,
          sourceUrl,
          streamUrl: item.previewUrl || null,
          isPreview: true,
        };
      });
  } catch {
    return [];
  }
}

async function searchAudiusAsSoundCloud(query: string): Promise<Track[]> {
  try {
    const url = `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=VibeMusic`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{
        id: string;
        title?: string;
        duration?: number;
        permalink?: string;
        is_streamable?: boolean;
        user?: { name?: string };
        artwork?: { '480x480'?: string; '1000x1000'?: string; '150x150'?: string };
      }>;
    };
    const items = Array.isArray(data?.data) ? data.data : [];
    return items
      .filter((item) => item.id && item.title && item.is_streamable !== false)
      .slice(0, 15)
      .map((item) => {
        const sourceUrl = item.permalink
          ? `https://audius.co${item.permalink}`
          : `https://audius.co/tracks/${item.id}`;
        return {
          id: `sc_${simpleHash(sourceUrl)}`,
          source: 'SOUNDCLOUD' as SourceType,
          title: item.title || '',
          artist: item.user?.name || 'SoundCloud',
          durationMs: Math.max(0, Number(item.duration || 0)) * 1000,
          artworkUrl:
            item.artwork?.['480x480'] ||
            item.artwork?.['1000x1000'] ||
            item.artwork?.['150x150'] ||
            null,
          sourceUrl,
          streamUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=VibeMusic`,
        };
      });
  } catch {
    return [];
  }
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

async function searchBySource(query: string, filter: SearchFilter): Promise<Track[]> {
  if (filter === 'YT_MUSIC') {
    const ytm = await searchYouTubeMusic(query);
    if (ytm.length > 0) return ytm;
    return searchDeezer(query, 'YT_MUSIC');
  }
  if (filter === 'YOUTUBE') {
    const yt = await searchYouTube(query);
    if (yt.length > 0) return yt;
    return searchItunes(query, 'YOUTUBE');
  }
  if (filter === 'SOUNDCLOUD') {
    const audius = await searchAudiusAsSoundCloud(query);
    if (audius.length > 0) return audius;
    return searchDeezer(`${query} remix`, 'SOUNDCLOUD');
  }

  // SearchFilter.ALL — matches MusicRepository.kt order: YT_MUSIC, SOUNDCLOUD, YOUTUBE
  const [ytm, sc, yt] = await Promise.all([
    searchBySource(query, 'YT_MUSIC'),
    searchBySource(query, 'SOUNDCLOUD'),
    searchBySource(query, 'YOUTUBE'),
  ]);

  const seen = new Set<string>();
  return interleave([ytm, sc, yt]).filter((t) => {
    const key = t.sourceUrl || t.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Server-side VK API proxy (required because browsers block CORS & custom User-Agent headers)
  app.post('/api/vk/method', async (req, res) => {
    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';

    if (!token) {
      res.status(401).json({ error: { error_code: 5, error_msg: 'Missing access token' } });
      return;
    }

    const body = (req.body ?? {}) as {
      method?: unknown;
      params?: unknown;
      preset?: unknown;
    };

    const method = typeof body.method === 'string' ? body.method.trim() : '';
    if (!ALLOWED_VK_METHODS.has(method)) {
      res.status(400).json({ error: { error_code: 3, error_msg: 'Unsupported VK API method' } });
      return;
    }

    const presetKey =
      body.preset === 'VK_ANDROID' ? 'VK_ANDROID' : 'KATE_MOBILE';
    const presetConfig = VK_PRESET_CONFIG[presetKey];

    const url = new URL(`https://api.vk.com/method/${method}`);
    if (body.params && typeof body.params === 'object' && !Array.isArray(body.params)) {
      for (const [key, value] of Object.entries(body.params as Record<string, unknown>)) {
        if (key === 'access_token' || key === 'v') continue;
        if (typeof value === 'string' || typeof value === 'number') {
          url.searchParams.set(key, String(value));
        }
      }
    }
    url.searchParams.set('access_token', token);
    url.searchParams.set('v', presetConfig.apiVersion);

    try {
      const upstream = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'User-Agent': presetConfig.userAgent,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(25000),
      });

      const text = await upstream.text();
      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: { error_code: -1, error_msg: `HTTP ${upstream.status} от API ВК` },
        });
        return;
      }

      res.type('application/json').send(text);
    } catch {
      res.status(502).json({
        error: { error_code: -1, error_msg: 'Не удалось связаться с API ВК' },
      });
    }
  });

  app.get('/api/search', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    const rawFilter = String(req.query.filter ?? 'ALL').toUpperCase();
    const filter: SearchFilter =
      rawFilter === 'YT_MUSIC' || rawFilter === 'YOUTUBE' || rawFilter === 'SOUNDCLOUD'
        ? rawFilter
        : 'ALL';

    if (!q) {
      res.json({ tracks: [] });
      return;
    }

    try {
      const tracks = await searchBySource(q, filter);
      res.json({ tracks });
    } catch (err) {
      console.error('Search error:', err);
      res.status(502).json({ error: 'Ошибка поиска', tracks: [] });
    }
  });

  // Audio stream proxy for reliable playback, Range seeking, and browser offline caching (CORS-safe)
  app.get('/api/audio-proxy', async (req, res) => {
    const targetUrl = String(req.query.url ?? '').trim();
    if (!targetUrl || !isAllowedAudioUrl(targetUrl)) {
      res.status(400).json({ error: 'Invalid or unsupported audio URL' });
      return;
    }

    // Таймаут только на ожидание ответа: тело трека может качаться дольше
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    // Клиент отключился: прекращаем качать из источника
    res.on('close', () => controller.abort());

    try {
      const presetParam = String(req.query.preset ?? '').toUpperCase();
      const userAgent =
        presetParam === 'VK_ANDROID'
          ? VK_PRESET_CONFIG.VK_ANDROID.userAgent
          : presetParam === 'KATE_MOBILE'
            ? VK_PRESET_CONFIG.KATE_MOBILE.userAgent
            : USER_AGENT;

      const headers: Record<string, string> = {
        'User-Agent': userAgent,
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(targetUrl, {
        headers,
        redirect: 'follow',
        signal: controller.signal,
      });

      if (upstream.url && !isAllowedAudioUrl(upstream.url)) {
        res.status(403).json({ error: 'Redirected to disallowed audio host' });
        return;
      }

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({ error: 'Failed to fetch audio stream' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || '';
      const finalUrl = upstream.url || targetUrl;
      const isHlsPlaylist =
        finalUrl.toLowerCase().includes('.m3u8') ||
        contentType.toLowerCase().includes('mpegurl');

      if (isHlsPlaylist) {
        const playlistText = await upstream.text();
        const wrapUri = (rawUri: string): string => {
          try {
            const abs = new URL(rawUri, finalUrl).toString();
            if (!isAllowedAudioUrl(abs)) return rawUri;
            const qp = new URLSearchParams({ url: abs });
            if (presetParam === 'KATE_MOBILE' || presetParam === 'VK_ANDROID') {
              qp.set('preset', presetParam);
            }
            return `/api/audio-proxy?${qp.toString()}`;
          } catch {
            return rawUri;
          }
        };

        const rewritten = playlistText
          .split(/\r?\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/g, (_match, uri: string) => {
                return `URI="${wrapUri(uri)}"`;
              });
            }
            return wrapUri(trimmed);
          })
          .join('\n');

        res.status(200);
        res.setHeader('content-type', 'application/vnd.apple.mpegurl');
        res.setHeader('cache-control', 'no-cache');
        res.send(rewritten);
        return;
      }

      clearTimeout(timeout);
      res.status(upstream.status);
      const forwardHeaders = [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'cache-control',
      ];
      for (const h of forwardHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (!contentType) {
        res.setHeader('content-type', 'audio/mpeg');
      }

      if (!upstream.body) {
        res.end();
        return;
      }

      // pipeline учитывает скорость клиента и не копит файл в памяти
      await pipeline(Readable.fromWeb(upstream.body as import('stream/web').ReadableStream), res);
    } catch (err) {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Audio proxy error' });
      } else if (!res.writableEnded) {
        // Обрываем соединение, чтобы обрезанный файл не сошёл за целый
        res.destroy();
      }
    } finally {
      clearTimeout(timeout);
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    // HMR is disabled in this environment; serve a WebSocket-free @vite/client shim
    // so CSS injection works without opening failing HMR WebSocket connections.
    const viteClientShim = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`.trim();

    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(viteClientShim);
    });

    // vite нужен только в разработке, поэтому импортируется здесь
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VibeMusic server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VibeMusic server:', err);
  process.exit(1);
});
