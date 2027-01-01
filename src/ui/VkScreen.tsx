import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  LogIn,
  LogOut,
  Play,
  RefreshCw,
} from 'lucide-react';
import { Track } from '../model/track';
import { MusicRepository } from '../source/musicRepository';
import {
  VK_CLIENT_PRESETS,
  VkClientPreset,
  VkSessionManager,
  VkSessionState,
} from '../source/vkSessionManager';
import { VkSourceProvider } from '../source/vkSourceProvider';
import { TrackItemRow } from './TrackComponents';

interface VkScreenProps {
  sessionManager: VkSessionManager;
  vkProvider: VkSourceProvider;
  repository: MusicRepository;
  currentTrackId: string | null;
  likedIds: Set<string>;
  downloadedIds: Set<string>;
  downloadingIds: Set<string>;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
  onDownloadClick: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onNotify: (message: string) => void;
}

const PRESET_LIST: VkClientPreset[] = [
  VkClientPreset.KATE_MOBILE,
  VkClientPreset.VK_ANDROID,
];

export function VkScreen({
  sessionManager,
  vkProvider,
  repository,
  currentTrackId,
  likedIds,
  downloadedIds,
  downloadingIds,
  onPlayQueue,
  onToggleLike,
  onAddToPlaylist,
  onDownloadClick,
  onPlayNext,
  onAddToQueue,
  onNotify,
}: VkScreenProps) {
  const session = useSyncExternalStore(
    sessionManager.subscribe,
    sessionManager.getSnapshot
  );

  const [showWebLogin, setShowWebLogin] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<VkClientPreset>(
    VkClientPreset.KATE_MOBILE
  );
  const [isVerifying, setIsVerifying] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const completeAuth = async (rawTokenOrUrl: string, preset: VkClientPreset) => {
    const { token, userId: parsedUserId } =
      VkSessionManager.extractTokenAndUserId(rawTokenOrUrl);
    if (!token || !token.trim()) {
      setAuthError(
        'Не удалось распознать токен. Вставь токен или полную ссылку с access_token='
      );
      return;
    }

    setIsVerifying(true);
    setAuthError(null);
    try {
      const profile = await vkProvider.verifyAndFetchProfile(token, preset);
      sessionManager.saveSession(
        token,
        profile.userId > 0 ? profile.userId : parsedUserId,
        profile.fullName,
        profile.avatarUrl,
        preset
      );
      setShowWebLogin(false);
      onNotify(`ВК подключён: ${profile.fullName}`);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Не удалось проверить токен ВК';
      setAuthError(msg);
    } finally {
      setIsVerifying(false);
    }
  };

  // Android: результат встроенного окна входа
  useEffect(() => {
    const onLogin = (event: Event) => {
      const url = String((event as CustomEvent).detail);
      if (url.includes('access_token=')) {
        void completeAuth(url, selectedPreset);
      } else {
        const reason = new URLSearchParams(url.split('#')[1] ?? '').get('error_description');
        setAuthError(`ВК не разрешил вход${reason ? `: ${reason}` : ''}`);
      }
    };
    window.addEventListener('vibe-vk-login', onLogin);
    return () => window.removeEventListener('vibe-vk-login', onLogin);
  });

  if (showWebLogin) {
    return (
      <VkWebLoginView
        preset={selectedPreset}
        isVerifying={isVerifying}
        errorMessage={authError}
        onBack={() => {
          setShowWebLogin(false);
          setAuthError(null);
        }}
        onTokenCaptured={(url) => void completeAuth(url, selectedPreset)}
      />
    );
  }

  if (!session.isAuthorized) {
    return (
      <VkLoginOptionsView
        selectedPreset={selectedPreset}
        isVerifying={isVerifying}
        errorMessage={authError}
        onPresetChange={setSelectedPreset}
        onOpenWebLogin={() => {
          setAuthError(null);
          if (window.VibeAndroid?.openVkLogin) {
            window.VibeAndroid.openVkLogin(VkSessionManager.buildOAuthUrl(selectedPreset));
          } else {
            setShowWebLogin(true);
          }
        }}
        onManualSubmit={(input) => void completeAuth(input, selectedPreset)}
      />
    );
  }

  return (
    <VkMyMusicView
      session={session}
      vkProvider={vkProvider}
      currentTrackId={currentTrackId}
      likedIds={likedIds}
      downloadedIds={downloadedIds}
      downloadingIds={downloadingIds}
      onPlayQueue={onPlayQueue}
      onToggleLike={onToggleLike}
      onAddToPlaylist={onAddToPlaylist}
      onDownloadClick={onDownloadClick}
      onPlayNext={onPlayNext}
      onAddToQueue={onAddToQueue}
      onLogout={() => {
        repository.clearCacheForLogout();
        sessionManager.logout();
        onNotify('Вышли из аккаунта ВК');
      }}
    />
  );
}

interface VkLoginOptionsViewProps {
  selectedPreset: VkClientPreset;
  isVerifying: boolean;
  errorMessage: string | null;
  onPresetChange: (preset: VkClientPreset) => void;
  onOpenWebLogin: () => void;
  onManualSubmit: (input: string) => void;
}

function VkLoginOptionsView({
  selectedPreset,
  isVerifying,
  errorMessage,
  onPresetChange,
  onOpenWebLogin,
  onManualSubmit,
}: VkLoginOptionsViewProps) {
  const [manualInput, setManualInput] = useState('');
  const presetLabel = VK_CLIENT_PRESETS[selectedPreset].label;

  return (
    <div className="h-full overflow-y-auto p-4">
      <div className="space-y-3.5 pb-4">
        <div>
          <h1 className="text-[26px] font-bold leading-tight text-white">ВКонтакте</h1>
          <p className="mt-1 text-[14px] text-[#A0A0AB]">
            Подключи аккаунт, чтобы слушать «Мою музыку» и искать редкие ремиксы из базы ВК
          </p>
        </div>

        <div>
          <div className="mb-1.5 text-[12px] font-semibold text-[#A0A0AB]">
            Клиент для доступа к аудио
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESET_LIST.map((preset) => {
              const selected = preset === selectedPreset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onPresetChange(preset)}
                  className={`rounded-lg border px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                    selected
                      ? 'border-[#0077FF] bg-[#0077FF] text-white'
                      : 'border-[#2D2D36] bg-[#1A1A20] text-white hover:bg-[#24242D]'
                  }`}
                >
                  {VK_CLIENT_PRESETS[preset].label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenWebLogin}
          disabled={isVerifying}
          className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#0077FF] text-[15px] font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
        >
          <LogIn className="h-5 w-5" />
          <span>Войти через ВК ({presetLabel})</span>
        </button>

        <div className="space-y-2.5 rounded-[14px] bg-[#1A1A20] p-3.5">
          <div className="text-[15px] font-semibold text-white">
            Или вставь токен вручную
          </div>
          <p className="text-[12px] text-[#A0A0AB]">
            Подойдёт чистый токен (vk1.a...) или вся ссылка blank.html#access_token=... от Kate Mobile / vkhost.
          </p>
          <textarea
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="access_token или ссылка..."
            rows={3}
            className="w-full resize-none rounded-[10px] border border-[#343440] bg-transparent px-3 py-2.5 text-[14px] text-white placeholder-[#A0A0AB] outline-none transition-colors focus:border-[#0077FF]"
          />
          <button
            type="button"
            onClick={() => onManualSubmit(manualInput)}
            disabled={!manualInput.trim() || isVerifying}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-[#2B2B36] text-[14px] font-medium text-white transition-colors hover:bg-[#343442] disabled:opacity-50"
          >
            {isVerifying && <Loader2 className="h-[18px] w-[18px] animate-spin text-white" />}
            <span>Подключить по токену</span>
          </button>
        </div>

        {errorMessage && (
          <div className="rounded-[10px] bg-[#2C1A1D] p-3 text-[13px] text-[#FF6B6B]">
            {errorMessage}
          </div>
        )}
      </div>
    </div>
  );
}

interface VkWebLoginViewProps {
  preset: VkClientPreset;
  isVerifying: boolean;
  errorMessage: string | null;
  onBack: () => void;
  onTokenCaptured: (urlOrToken: string) => void;
}

function VkWebLoginView({
  preset,
  isVerifying,
  errorMessage,
  onBack,
  onTokenCaptured,
}: VkWebLoginViewProps) {
  const authUrl = VkSessionManager.buildOAuthUrl(preset);
  const presetLabel = VK_CLIENT_PRESETS[preset].label;
  const [pastedUrl, setPastedUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(authUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleInputChange = (val: string) => {
    setPastedUrl(val);
    if (val.includes('access_token=') && !isVerifying) {
      onTokenCaptured(val);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 bg-[#141418] px-2 py-1.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Назад"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white hover:bg-white/10"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h2 className="truncate text-[16px] font-semibold text-white">
          Вход ВКонтакте ({presetLabel})
        </h2>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div className="space-y-3 rounded-[14px] bg-[#1A1A20] p-4">
          <div className="text-[15px] font-semibold text-white">
            Шаг 1. Открой авторизацию ВКонтакте
          </div>
          <p className="text-[13px] leading-relaxed text-[#A0A0AB]">
            Из-за политики безопасности ВКонтакте окно OAuth открывается в отдельной вкладке браузера. Авторизуйся и нажми «Разрешить».
          </p>

          <div className="flex gap-2">
            <a
              href={authUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#0077FF] px-4 text-[14px] font-semibold text-white transition-opacity hover:opacity-95"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Открыть вход ВК</span>
            </a>
            <button
              type="button"
              onClick={handleCopyLink}
              aria-label="Скопировать ссылку"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[#2B2B36] text-white transition-colors hover:bg-[#363645]"
            >
              {copied ? (
                <Check className="h-4 w-4 text-[#1ED760]" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <div className="space-y-2.5 rounded-[14px] bg-[#1A1A20] p-4">
          <div className="text-[15px] font-semibold text-white">
            Шаг 2. Вставь итоговую ссылку из адресной строки
          </div>
          <p className="text-[12px] text-[#A0A0AB]">
            После входа браузер перенаправит на{' '}
            <span className="text-white/80">oauth.vk.com/blank.html#access_token=...</span>.
            Скопируй всю ссылку целиком и вставь сюда — токен определится автоматически.
          </p>
          <textarea
            value={pastedUrl}
            onChange={(e) => handleInputChange(e.target.value)}
            placeholder="https://oauth.vk.com/blank.html#access_token=..."
            rows={3}
            className="w-full resize-none rounded-[10px] border border-[#343440] bg-transparent px-3 py-2.5 text-[14px] text-white placeholder-[#A0A0AB] outline-none transition-colors focus:border-[#0077FF]"
          />
          <button
            type="button"
            onClick={() => onTokenCaptured(pastedUrl)}
            disabled={!pastedUrl.trim() || isVerifying}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-[#0077FF] text-[14px] font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            {isVerifying && <Loader2 className="h-[18px] w-[18px] animate-spin text-white" />}
            <span>Подтвердить вход</span>
          </button>
        </div>

        {errorMessage && (
          <div className="rounded-[10px] bg-[#2C1A1D] p-3 text-[13px] text-[#FF6B6B]">
            {errorMessage}
          </div>
        )}
      </div>
    </div>
  );
}

interface VkMyMusicViewProps {
  session: VkSessionState;
  vkProvider: VkSourceProvider;
  currentTrackId: string | null;
  likedIds: Set<string>;
  downloadedIds: Set<string>;
  downloadingIds: Set<string>;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
  onDownloadClick: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onLogout: () => void;
}

function VkMyMusicView({
  session,
  vkProvider,
  currentTrackId,
  likedIds,
  downloadedIds,
  downloadingIds,
  onPlayQueue,
  onToggleLike,
  onAddToPlaylist,
  onDownloadClick,
  onPlayNext,
  onAddToQueue,
  onLogout,
}: VkMyMusicViewProps) {
  const pageSize = 50;
  const [tracks, setTracks] = useState<Track[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [canLoadMore, setCanLoadMore] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadTracks = useCallback(
    async (reset: boolean, currentCount: number) => {
      const offset = reset ? 0 : currentCount;
      if (reset) {
        setIsLoading(true);
        setErrorText(null);
      } else {
        setIsLoadingMore(true);
      }

      try {
        const batch = await vkProvider.getMyAudio(pageSize, offset);
        setTracks((prev) => {
          if (reset) return batch;
          const seen = new Set(prev.map((t) => t.id));
          const merged = [...prev];
          for (const item of batch) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
        setCanLoadMore(batch.length >= pageSize);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Не удалось загрузить аудиозаписи ВК';
        setErrorText(msg);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [vkProvider]
  );

  useEffect(() => {
    void loadTracks(true, 0);
  }, [session.token, loadTracks]);

  const presetLabel = VK_CLIENT_PRESETS[session.preset].label;

  return (
    <div className="flex h-full flex-col">
      {/* Шапка профиля ВК */}
      <div className="px-4 py-3">
        <div className="flex items-center rounded-[14px] bg-[#1A1A20] p-3">
          {session.avatarUrl ? (
            <img
              src={session.avatarUrl}
              alt=""
              className="h-11 w-11 shrink-0 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0077FF] text-[14px] font-bold text-white">
              VK
            </div>
          )}

          <div className="ml-3 min-w-0 flex-1">
            <div className="truncate text-[15px] font-bold text-white">
              {session.userName || 'ВКонтакте'}
            </div>
            <div className="truncate text-[12px] text-[#A0A0AB]">
              Моя музыка • {presetLabel}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadTracks(true, 0)}
            aria-label="Обновить"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
          >
            <RefreshCw className={`h-5 w-5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => onPlayQueue(tracks, 0)}
              aria-label="Слушать всё"
              className="mx-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1ED760] text-black transition-transform hover:scale-105"
            >
              <Play className="ml-0.5 h-4 w-4 fill-black" />
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            aria-label="Выйти"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#FF7A7A] transition-colors hover:bg-white/10"
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Содержимое списка аудиозаписей */}
      {isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#0077FF]" />
        </div>
      ) : errorText && tracks.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <p className="text-[14px] text-[#FF6B6B]">{errorText}</p>
          <button
            type="button"
            onClick={() => void loadTracks(true, 0)}
            className="mt-3 rounded-xl bg-[#0077FF] px-5 py-2.5 text-[14px] font-semibold text-white transition-opacity hover:opacity-95"
          >
            Повторить
          </button>
        </div>
      ) : tracks.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <p className="text-[14px] text-[#A0A0AB]">
            В «Моей музыке» пока нет доступных треков
          </p>
        </div>
      ) : (
        <div className="flex-1 space-y-2 overflow-y-auto px-4 pb-4 pt-1">
          {tracks.map((track, index) => (
            <TrackItemRow
              key={`${track.id}_${index}`}
              track={track}
              isCurrent={track.id === currentTrackId}
              isLiked={likedIds.has(track.id)}
              isDownloaded={downloadedIds.has(track.id)}
              isDownloading={downloadingIds.has(track.id)}
              onClick={() => onPlayQueue(tracks, index)}
              onToggleLike={() => onToggleLike(track)}
              onAddToPlaylist={() => onAddToPlaylist(track)}
              onDownloadClick={() => onDownloadClick(track)}
              onPlayNext={() => onPlayNext(track)}
              onAddToQueue={() => onAddToQueue(track)}
            />
          ))}

          {errorText && (
            <div className="rounded-[10px] bg-[#2C1A1D] p-2.5 text-center text-[12px] text-[#FF6B6B]">
              {errorText}
            </div>
          )}

          {canLoadMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => void loadTracks(false, tracks.length)}
                disabled={isLoadingMore}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1A1A20] text-[14px] font-medium text-white transition-colors hover:bg-[#24242D] disabled:opacity-60"
              >
                {isLoadingMore && (
                  <Loader2 className="h-4 w-4 animate-spin text-[#0077FF]" />
                )}
                <span>Загрузить ещё</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
