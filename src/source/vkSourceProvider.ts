import { MusicSourceProvider, SourceType, Track } from '../model/track';
import { VkClientPreset, VkSessionManager, vkSessionManager } from './vkSessionManager';

export interface VkUserProfile {
  userId: number;
  fullName: string;
  avatarUrl: string | null;
}

export class VkApiException extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.name = 'VkApiException';
    this.code = code;
  }
}

interface CachedVkUrl {
  url: string;
  expiresAtMs: number;
}

interface VkAudioThumb {
  photo_600?: string;
  photo_300?: string;
  photo_270?: string;
  photo_135?: string;
  photo_68?: string;
}

interface VkAudioItem {
  id?: number;
  owner_id?: number;
  title?: string;
  artist?: string;
  duration?: number;
  url?: string;
  access_key?: string;
  album?: {
    thumb?: VkAudioThumb;
  };
}

interface VkUserItem {
  id?: number;
  first_name?: string;
  last_name?: string;
  photo_100?: string;
}

interface VkApiResponse {
  response?: unknown;
  error?: {
    error_code?: number;
    error_msg?: string;
  };
}

const VK_URL_CACHE_TTL_MS = 20 * 60 * 1000;

export class VkSourceProvider implements MusicSourceProvider {
  readonly sourceType: SourceType = SourceType.VK;

  private readonly sessionManager: VkSessionManager;
  private readonly freshUrlCache = new Map<string, CachedVkUrl>();

  constructor(sessionManager: VkSessionManager) {
    this.sessionManager = sessionManager;
  }

  get isAuthorized(): boolean {
    return this.sessionManager.current.isAuthorized;
  }

  get currentPreset(): VkClientPreset {
    return this.sessionManager.current.preset;
  }

  async verifyAndFetchProfile(
    token: string,
    preset: VkClientPreset
  ): Promise<VkUserProfile> {
    const json = await this.executeMethod(
      'users.get',
      { fields: 'photo_100' },
      token,
      preset
    );

    const arr = Array.isArray(json.response) ? (json.response as VkUserItem[]) : null;
    const user = arr?.[0];
    if (!user) {
      throw new Error('Не удалось получить профиль ВК');
    }

    const id = typeof user.id === 'number' ? user.id : 0;
    const first = (user.first_name ?? '').trim();
    const last = (user.last_name ?? '').trim();
    const fullName = `${first} ${last}`.trim() || 'Пользователь ВК';
    const avatar =
      typeof user.photo_100 === 'string' && user.photo_100.trim().length > 0
        ? user.photo_100
        : null;

    return {
      userId: id,
      fullName,
      avatarUrl: avatar,
    };
  }

  async getMyAudio(count = 50, offset = 0): Promise<Track[]> {
    const session = this.sessionManager.current;
    const token = session.token;
    if (!token) {
      throw new Error('Сначала войди в аккаунт ВК');
    }

    const params: Record<string, string> = {
      count: String(count),
      offset: String(offset),
    };
    if (session.userId > 0) {
      params.owner_id = String(session.userId);
    }

    const json = await this.executeMethod('audio.get', params, token, session.preset);
    return this.parseAudioListResponse(json, offset === 0);
  }

  async search(query: string): Promise<Track[]> {
    const session = this.sessionManager.current;
    const token = session.token;
    if (!token) return [];

    const json = await this.executeMethod(
      'audio.search',
      {
        q: query,
        auto_complete: '1',
        sort: '2', // по популярности
        count: '50',
      },
      token,
      session.preset
    );

    return this.parseAudioListResponse(json, true);
  }

  async resolveStreamUrl(track: Track): Promise<string | null> {
    const now = Date.now();
    const cached = this.freshUrlCache.get(track.id);
    if (cached && cached.expiresAtMs > now) {
      return cached.url;
    }

    const session = this.sessionManager.current;
    const token = session.token;
    if (!token) return null;

    const audioKey = track.sourceUrl;
    if (!audioKey) return track.streamUrl ?? null;

    const json = await this.executeMethod(
      'audio.getById',
      { audios: audioKey },
      token,
      session.preset
    );

    const responseArray = Array.isArray(json.response)
      ? (json.response as VkAudioItem[])
      : null;
    const item = responseArray?.[0];
    const url =
      typeof item?.url === 'string' && item.url.trim().length > 0
        ? item.url
        : null;
    if (!url) return null;

    this.cacheUrl(track.id, url);
    return url;
  }

  clearUrlCache(): void {
    this.freshUrlCache.clear();
  }

  private async executeMethod(
    method: string,
    params: Record<string, string>,
    token: string,
    preset: VkClientPreset
  ): Promise<VkApiResponse> {
    const response = await fetch('/api/vk/method', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ method, params, preset }),
    });

    const json = (await response.json().catch(() => ({}))) as VkApiResponse;

    if (json.error) {
      const code = typeof json.error.error_code === 'number' ? json.error.error_code : -1;
      const rawMsg = json.error.error_msg || 'Неизвестная ошибка ВК';
      let friendly: string;
      switch (code) {
        case 5:
          friendly = 'Токен ВК истёк или недействителен — войди заново';
          break;
        case 14:
          friendly = 'ВК запросил капчу — повтори через пару минут';
          break;
        case 15:
        case 201:
          friendly =
            'Нет прав на аудио. Войди через пресет Kate Mobile или вставь токен с правами audio';
          break;
        case 25:
          friendly = 'Токен требует обновления — попробуй войти заново';
          break;
        default:
          friendly = `Ошибка ВК (${code}): ${rawMsg}`;
          break;
      }
      throw new VkApiException(code, friendly);
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} от API ВК`);
    }

    return json;
  }

  private parseAudioListResponse(
    json: VkApiResponse,
    checkEmptyUrls: boolean
  ): Track[] {
    let items: VkAudioItem[] = [];
    if (
      json.response &&
      typeof json.response === 'object' &&
      !Array.isArray(json.response) &&
      Array.isArray((json.response as { items?: unknown }).items)
    ) {
      items = (json.response as { items: VkAudioItem[] }).items;
    } else if (Array.isArray(json.response)) {
      items = json.response as VkAudioItem[];
    } else {
      return [];
    }

    let rawCount = 0;
    const tracks: Track[] = [];

    for (const obj of items) {
      if (!obj || typeof obj !== 'object') continue;
      rawCount++;

      const ownerId = typeof obj.owner_id === 'number' ? obj.owner_id : 0;
      const audioId = typeof obj.id === 'number' ? obj.id : 0;
      if (audioId === 0) continue;

      const url = typeof obj.url === 'string' ? obj.url.trim() : '';
      if (!url) continue; // трек изъят или токен без прав на аудио

      const accessKey = typeof obj.access_key === 'string' ? obj.access_key.trim() : '';
      const sourceKey = accessKey
        ? `${ownerId}_${audioId}_${accessKey}`
        : `${ownerId}_${audioId}`;
      const trackId = `vk_${ownerId}_${audioId}`;
      const artwork = this.extractArtwork(obj);

      this.cacheUrl(trackId, url);
      tracks.push({
        id: trackId,
        source: SourceType.VK,
        title: (obj.title ?? '').trim() || 'Без названия',
        artist: (obj.artist ?? '').trim() || 'Неизвестный исполнитель',
        durationMs: Math.max(0, Number(obj.duration ?? 0)) * 1000,
        artworkUrl: artwork,
        sourceUrl: sourceKey,
        streamUrl: null, // не сохраняем протухающий URL в хранилище
      });
    }

    if (checkEmptyUrls && rawCount > 0 && tracks.length === 0) {
      throw new Error(
        `ВК вернул ${rawCount} треков, но скрыл ссылки на аудио. Нужен токен с правами audio (Kate Mobile).`
      );
    }

    return tracks;
  }

  private extractArtwork(audioObj: VkAudioItem): string | null {
    const thumb = audioObj.album?.thumb;
    if (!thumb) return null;
    const keys: Array<keyof VkAudioThumb> = [
      'photo_600',
      'photo_300',
      'photo_270',
      'photo_135',
      'photo_68',
    ];
    for (const key of keys) {
      const value = thumb[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        return value;
      }
    }
    return null;
  }

  private cacheUrl(trackId: string, url: string): void {
    this.freshUrlCache.set(trackId, {
      url,
      expiresAtMs: Date.now() + VK_URL_CACHE_TTL_MS,
    });
  }
}

export const vkSourceProvider = new VkSourceProvider(vkSessionManager);
