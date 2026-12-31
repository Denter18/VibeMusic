import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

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
    ];
    return allowedSuffixes.some((suffix) => host === suffix || host.endsWith('.' + suffix));
  } catch {
    return false;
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
    const res = await searchDeezer(query, 'YT_MUSIC');
    return res.length > 0 ? res : searchItunes(query, 'YT_MUSIC');
  }
  if (filter === 'YOUTUBE') {
    const res = await searchItunes(query, 'YOUTUBE');
    return res.length > 0 ? res : searchDeezer(query, 'YOUTUBE');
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

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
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

    try {
      const headers: Record<string, string> = {
        'User-Agent': USER_AGENT,
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(targetUrl, {
        headers,
        redirect: 'follow',
        signal: AbortSignal.timeout(25000),
      });

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({ error: 'Failed to fetch audio stream' });
        return;
      }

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
      if (!upstream.headers.get('content-type')) {
        res.setHeader('content-type', 'audio/mpeg');
      }

      if (!upstream.body) {
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.writableEnded) {
          res.write(Buffer.from(value));
        }
      }
      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Audio proxy error' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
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
