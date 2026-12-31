export enum VkClientPreset {
  KATE_MOBILE = 'KATE_MOBILE',
  VK_ANDROID = 'VK_ANDROID',
}

export interface VkClientPresetConfig {
  id: VkClientPreset;
  label: string;
  clientId: string;
  userAgent: string;
  apiVersion: string;
}

export const VK_CLIENT_PRESETS: Record<VkClientPreset, VkClientPresetConfig> = {
  [VkClientPreset.KATE_MOBILE]: {
    id: VkClientPreset.KATE_MOBILE,
    label: 'Kate Mobile',
    clientId: '2685278',
    userAgent:
      'KateMobileAndroid/56 lite-460 (Android 4.4.2; SDK 19; x86; unknown Android SDK built for x86; en)',
    apiVersion: '5.95',
  },
  [VkClientPreset.VK_ANDROID]: {
    id: VkClientPreset.VK_ANDROID,
    label: 'VK Android',
    clientId: '2274003',
    userAgent:
      'VKAndroidApp/7.26-12755 (Android 12; SDK 31; arm64-v8a; Pixel 6; ru; 2400x1080)',
    apiVersion: '5.131',
  },
};

export interface VkSessionState {
  token: string | null;
  userId: number;
  userName: string | null;
  avatarUrl: string | null;
  preset: VkClientPreset;
  isAuthorized: boolean;
}

interface StoredVkSession {
  token: string | null;
  user_id: number;
  user_name: string | null;
  avatar_url: string | null;
  preset: VkClientPreset;
}

const STORAGE_KEY = 'vk_session_prefs';

function createDefaultState(): VkSessionState {
  return {
    token: null,
    userId: 0,
    userName: null,
    avatarUrl: null,
    preset: VkClientPreset.KATE_MOBILE,
    isAuthorized: false,
  };
}

function loadFromStorage(): VkSessionState {
  try {
    if (typeof localStorage === 'undefined') return createDefaultState();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<StoredVkSession>;
    const preset =
      parsed.preset && Object.values(VkClientPreset).includes(parsed.preset)
        ? parsed.preset
        : VkClientPreset.KATE_MOBILE;
    const token = typeof parsed.token === 'string' && parsed.token.trim().length > 0 ? parsed.token : null;
    return {
      token,
      userId: typeof parsed.user_id === 'number' && Number.isFinite(parsed.user_id) ? parsed.user_id : 0,
      userName: typeof parsed.user_name === 'string' ? parsed.user_name : null,
      avatarUrl: typeof parsed.avatar_url === 'string' ? parsed.avatar_url : null,
      preset,
      isAuthorized: Boolean(token && token.trim().length > 0),
    };
  } catch {
    return createDefaultState();
  }
}

export class VkSessionManager {
  private stateValue: VkSessionState = loadFromStorage();
  private listeners = new Set<() => void>();

  get current(): VkSessionState {
    return this.stateValue;
  }

  getSnapshot = (): VkSessionState => {
    return this.stateValue;
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private notify() {
    for (const listener of this.listeners) {
      listener();
    }
  }

  saveSession(
    token: string,
    userId: number,
    userName: string | null,
    avatarUrl: string | null,
    preset: VkClientPreset
  ): void {
    const stored: StoredVkSession = {
      token,
      user_id: userId,
      user_name: userName,
      avatar_url: avatarUrl,
      preset,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // Ignore storage quota errors
    }
    this.stateValue = {
      token,
      userId,
      userName,
      avatarUrl,
      preset,
      isAuthorized: token.trim().length > 0,
    };
    this.notify();
  }

  logout(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    this.stateValue = createDefaultState();
    this.notify();
  }

  static buildOAuthUrl(preset: VkClientPreset): string {
    const config = VK_CLIENT_PRESETS[preset];
    const url = new URL('https://oauth.vk.com/authorize');
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('display', 'mobile');
    url.searchParams.set('redirect_uri', 'https://oauth.vk.com/blank.html');
    url.searchParams.set('scope', 'audio,offline');
    url.searchParams.set('response_type', 'token');
    url.searchParams.set('v', config.apiVersion);
    url.searchParams.set('revoke', '1');
    return url.toString();
  }

  static extractTokenAndUserId(rawInput: string): { token: string | null; userId: number } {
    const trimmed = rawInput.trim();
    if (!trimmed) return { token: null, userId: 0 };

    // Если вставили полную ссылку вида https://oauth.vk.com/blank.html#access_token=...
    const tokenMatch = /access_token=([^&#\s]+)/.exec(trimmed);
    const userIdMatch = /user_id=(\d+)/.exec(trimmed);

    const matchedToken = tokenMatch?.[1] ?? null;
    const matchedUserId = userIdMatch?.[1] ? Number.parseInt(userIdMatch[1], 10) || 0 : 0;

    if (matchedToken) {
      return { token: matchedToken, userId: matchedUserId };
    }

    // Иначе считаем, что вставлен чистый токен
    const cleanToken = trimmed.split('&')[0]?.split(' ')[0] || null;
    return { token: cleanToken, userId: 0 };
  }
}

export const vkSessionManager = new VkSessionManager();
