import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { SourceType, Track, extractYouTubeVideoId } from '../model/track';
import { audioCacheManager } from './audioCacheManager';
import { MusicRepository, musicRepository } from '../source/musicRepository';
import { LibraryRepository, libraryRepository } from '../data/libraryRepository';

export enum RepeatMode {
  OFF = 'OFF',
  ALL = 'ALL',
  ONE = 'ONE',
}

export interface PlayerUiState {
  currentTrack: Track | null;
  currentIndex: number;
  isPlaying: boolean;
  isBuffering: boolean;
  positionMs: number;
  durationMs: number;
  queue: Track[];
  isShuffleEnabled: boolean;
  repeatMode: RepeatMode;
  sleepTimerRemainingMs: number | null;
  sleepTimerEndOfTrack: boolean;
  isSleepTimerActive: boolean;
  errorMessage: string | null;
}

export interface PlayerControllerApi {
  state: PlayerUiState;
  playQueue: (tracks: Track[], startIndex: number) => void;
  playFromQueue: (index: number) => void;
  playNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  removeFromQueue: (index: number) => void;
  clearUpcomingQueue: () => void;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;
  setSleepTimerMinutes: (minutes: number) => void;
  setSleepTimerEndOfTrack: () => void;
  cancelSleepTimer: () => void;
  togglePlayPause: () => void;
  seekTo: (positionMs: number) => void;
  next: () => void;
  previous: () => void;
  clearError: () => void;
}

interface YouTubePlayerInstance {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YouTubeNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      height?: string | number;
      width?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YouTubePlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YouTubePlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YouTubePlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
    vibeInBackground?: boolean;
    VibeAndroid?: {
      playbackChanged: (playing: boolean, title: string, artist: string) => void;
      openVkLogin?: (url: string) => void;
    };
  }
}

let ytApiPromise: Promise<YouTubeNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YouTubeNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YouTubeNamespace>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube IFrame API failed to initialize'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => reject(new Error('Не удалось загрузить плеер YouTube'));
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

function getYouTubeErrorMessage(code: number): string {
  switch (code) {
    case 2:
      return 'Ошибка плеера YouTube: некорректный ID трека';
    case 5:
      return 'Ошибка плеера YouTube: HTML5_ERROR';
    case 100:
      return 'Видео удалено или скрыто на YouTube';
    case 101:
    case 150:
      return 'Владелец трека запретил воспроизведение вне YouTube';
    default:
      return `Ошибка плеера YouTube (${code})`;
  }
}

function isHlsStreamUrl(playbackUrl: string): boolean {
  if (/\.m3u8(\?|$|#)/i.test(playbackUrl) || playbackUrl.toLowerCase().includes('.m3u8')) {
    return true;
  }
  try {
    const parsed = new URL(playbackUrl, window.location.origin);
    const proxiedTarget = parsed.searchParams.get('url');
    if (proxiedTarget && proxiedTarget.toLowerCase().includes('.m3u8')) {
      return true;
    }
  } catch {
    // Ignore malformed relative URL
  }
  return false;
}

function getMediaErrorName(error: MediaError | null): string {
  if (!error) return 'PLAYBACK_ERROR';
  switch (error.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return 'MEDIA_ERR_ABORTED';
    case MediaError.MEDIA_ERR_NETWORK:
      return 'MEDIA_ERR_NETWORK';
    case MediaError.MEDIA_ERR_DECODE:
      return 'MEDIA_ERR_DECODE';
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return 'MEDIA_ERR_SRC_NOT_SUPPORTED';
    default:
      return `ERROR_${error.code}`;
  }
}

function shuffleList<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function withSleepActive(state: Omit<PlayerUiState, 'isSleepTimerActive'>): PlayerUiState {
  return {
    ...state,
    isSleepTimerActive: state.sleepTimerRemainingMs !== null || state.sleepTimerEndOfTrack,
  };
}

export function usePlayerController(
  repository: MusicRepository = musicRepository,
  libraryRepo: LibraryRepository = libraryRepository
): PlayerControllerApi {
  const [state, setState] = useState<PlayerUiState>(() =>
    withSleepActive({
      currentTrack: null,
      currentIndex: -1,
      isPlaying: false,
      isBuffering: false,
      positionMs: 0,
      durationMs: 0,
      queue: [],
      isShuffleEnabled: false,
      repeatMode: RepeatMode.OFF,
      sleepTimerRemainingMs: null,
      sleepTimerEndOfTrack: false,
      errorMessage: null,
    })
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const ytPlayerRef = useRef<YouTubePlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const pendingYtVideoIdRef = useRef<string | null>(null);
  const modeRef = useRef<'audio' | 'youtube'>('audio');

  const originalQueueRef = useRef<Track[]>([]);
  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef<number>(-1);
  const isShuffleRef = useRef<boolean>(false);
  const repeatModeRef = useRef<RepeatMode>(RepeatMode.OFF);
  const sleepEndOfTrackRef = useRef<boolean>(false);

  const loadTokenRef = useRef<number>(0);
  const sleepTimerTokenRef = useRef<number>(0);
  const activeBlobUrlRef = useRef<string | null>(null);

  const updateState = useCallback(
    (updater: (prev: PlayerUiState) => Omit<PlayerUiState, 'isSleepTimerActive'>) => {
      setState((prev) => withSleepActive(updater(prev)));
    },
    []
  );

  const setPlaybackVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
    try {
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.setVolume(Math.round(clamped * 100));
      }
    } catch {
      // Ignore YT volume errors
    }
  }, []);

  const isCurrentlyPlaying = useCallback((): boolean => {
    if (modeRef.current === 'youtube') {
      try {
        return Boolean(
          ytPlayerRef.current &&
            ytReadyRef.current &&
            ytPlayerRef.current.getPlayerState() === 1
        );
      } catch {
        return false;
      }
    }
    return Boolean(audioRef.current && !audioRef.current.paused);
  }, []);

  const pauseActivePlayer = useCallback(() => {
    if (modeRef.current === 'youtube') {
      try {
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.pauseVideo();
        }
      } catch {
        // Ignore
      }
    } else {
      audioRef.current?.pause();
    }
  }, []);

  const destroyHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const revokeBlobUrl = useCallback(() => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
  }, []);

  const stopYouTube = useCallback(() => {
    pendingYtVideoIdRef.current = null;
    try {
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.stopVideo();
      }
    } catch {
      // Ignore YT stop errors
    }
  }, []);

  const cancelSleepTimer = useCallback(() => {
    sleepTimerTokenRef.current++;
    sleepEndOfTrackRef.current = false;
    setPlaybackVolume(1);
    updateState((prev) => ({
      ...prev,
      sleepTimerRemainingMs: null,
      sleepTimerEndOfTrack: false,
    }));
  }, [setPlaybackVolume, updateState]);

  const syncQueueState = useCallback(() => {
    const queueCopy = [...queueRef.current];
    const idx = indexRef.current;
    updateState((prev) => ({
      ...prev,
      queue: queueCopy,
      currentIndex: idx,
      currentTrack: queueCopy[idx] ?? null,
    }));
  }, [updateState]);

  const playAtIndexRef = useRef<(idx: number) => void>(() => {});

  const handleTrackEnded = useCallback(() => {
    if (sleepEndOfTrackRef.current) {
      cancelSleepTimer();
      updateState((prev) => ({ ...prev, isPlaying: false, isBuffering: false }));
      return;
    }

    const repeat = repeatModeRef.current;
    if (repeat === RepeatMode.ONE) {
      if (modeRef.current === 'youtube') {
        try {
          ytPlayerRef.current?.seekTo(0, true);
          ytPlayerRef.current?.playVideo();
        } catch {
          // Ignore
        }
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(() => {});
      }
      updateState((prev) => ({ ...prev, positionMs: 0 }));
      return;
    }

    if (indexRef.current + 1 < queueRef.current.length) {
      playAtIndexRef.current(indexRef.current + 1);
    } else if (repeat === RepeatMode.ALL && queueRef.current.length > 0) {
      playAtIndexRef.current(0);
    } else {
      updateState((prev) => ({ ...prev, isPlaying: false, isBuffering: false }));
    }
  }, [cancelSleepTimer, updateState]);

  const handleTrackEndedRef = useRef(handleTrackEnded);
  handleTrackEndedRef.current = handleTrackEnded;

  // Preload hidden YouTube IFrame Player for full-length YT & YT Music playback
  useEffect(() => {
    let disposed = false;
    const host = document.createElement('div');
    host.style.position = 'fixed';
    host.style.bottom = '0';
    host.style.right = '0';
    host.style.width = '1px';
    host.style.height = '1px';
    host.style.opacity = '0.01';
    host.style.pointerEvents = 'none';
    host.style.overflow = 'hidden';
    host.style.zIndex = '-1';
    const mountEl = document.createElement('div');
    host.appendChild(mountEl);
    document.body.appendChild(host);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (disposed) return;
        const player = new YT.Player(mountEl, {
          height: '1',
          width: '1',
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (disposed) return;
              ytReadyRef.current = true;
              ytPlayerRef.current = event.target;
              event.target.setVolume(100);
              const pending = pendingYtVideoIdRef.current;
              if (pending && modeRef.current === 'youtube') {
                pendingYtVideoIdRef.current = null;
                event.target.loadVideoById(pending);
                event.target.playVideo();
              }
            },
            onStateChange: (event) => {
              if (disposed || modeRef.current !== 'youtube') return;
              const st = event.data;
              if (st === YT.PlayerState.BUFFERING) {
                updateState((prev) => ({ ...prev, isBuffering: true }));
              } else if (st === YT.PlayerState.PLAYING) {
                // YouTube в фоне не играет
                if (window.vibeInBackground) {
                  event.target.pauseVideo();
                  return;
                }
                const durSec = event.target.getDuration();
                updateState((prev) => ({
                  ...prev,
                  isPlaying: true,
                  isBuffering: false,
                  durationMs:
                    Number.isFinite(durSec) && durSec > 0
                      ? Math.round(durSec * 1000)
                      : prev.currentTrack?.durationMs ?? prev.durationMs,
                }));
              } else if (st === YT.PlayerState.PAUSED) {
                updateState((prev) => ({ ...prev, isPlaying: false, isBuffering: false }));
              } else if (st === YT.PlayerState.ENDED) {
                handleTrackEndedRef.current();
              }
            },
            onError: (event) => {
              if (disposed || modeRef.current !== 'youtube') return;
              updateState((prev) => ({
                ...prev,
                isBuffering: false,
                isPlaying: false,
                errorMessage: getYouTubeErrorMessage(event.data),
              }));
            },
          },
        });
        ytPlayerRef.current = player;
      })
      .catch(() => {
        // YT IFrame API unavailable; handled if user attempts YT playback
      });

    const pollInterval = window.setInterval(() => {
      if (modeRef.current !== 'youtube' || !ytPlayerRef.current || !ytReadyRef.current) {
        return;
      }
      try {
        const playerState = ytPlayerRef.current.getPlayerState();
        if (playerState === 1) {
          const curSec = ytPlayerRef.current.getCurrentTime();
          const durSec = ytPlayerRef.current.getDuration();
          updateState((prev) => ({
            ...prev,
            positionMs: Number.isFinite(curSec)
              ? Math.max(0, Math.round(curSec * 1000))
              : prev.positionMs,
            durationMs:
              Number.isFinite(durSec) && durSec > 0
                ? Math.round(durSec * 1000)
                : prev.currentTrack?.durationMs ?? prev.durationMs,
          }));
        }
      } catch {
        // Ignore transient player polling errors
      }
    }, 400);

    return () => {
      disposed = true;
      window.clearInterval(pollInterval);
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // Ignore destroy errors
      }
      ytPlayerRef.current = null;
      ytReadyRef.current = false;
      host.remove();
    };
  }, [updateState]);

  const playAtIndex = useCallback(
    async (index: number) => {
      const queue = queueRef.current;
      const track = queue[index];
      if (!track) return;

      indexRef.current = index;
      const token = ++loadTokenRef.current;

      updateState((prev) => ({
        ...prev,
        currentTrack: track,
        currentIndex: index,
        queue: [...queue],
        isBuffering: true,
        positionMs: 0,
        durationMs: track.durationMs,
        errorMessage: null,
      }));

      // Record play history
      try {
        libraryRepo.recordPlay(track);
      } catch {
        // Ignore history errors
      }

      // Update OS media controls if supported
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: track.title,
            artist: track.artist,
            artwork: track.artworkUrl ? [{ src: track.artworkUrl }] : [],
          });
        } catch {
          // Ignore MediaMetadata errors
        }
      }

      setPlaybackVolume(1);

      // Full-length YouTube / YT Music playback via YouTube IFrame Player API
      const ytVideoId =
        !track.streamUrl &&
        (track.source === SourceType.YT_MUSIC || track.source === SourceType.YOUTUBE)
          ? extractYouTubeVideoId(track.sourceUrl)
          : null;

      if (ytVideoId) {
        modeRef.current = 'youtube';
        destroyHls();
        revokeBlobUrl();
        const audio = audioRef.current;
        if (audio) {
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        }

        if (ytPlayerRef.current && ytReadyRef.current) {
          pendingYtVideoIdRef.current = null;
          ytPlayerRef.current.setVolume(100);
          ytPlayerRef.current.loadVideoById(ytVideoId);
          ytPlayerRef.current.playVideo();
        } else {
          pendingYtVideoIdRef.current = ytVideoId;
        }
        return;
      }

      // Standard HTML5 Audio / HLS playback (VK, SoundCloud/Audius, Demo, Offline cache)
      modeRef.current = 'audio';
      stopYouTube();
      destroyHls();
      // Останавливаем прошлый трек до ожидания новой ссылки
      const previousAudio = audioRef.current;
      if (previousAudio) {
        previousAudio.pause();
        previousAudio.removeAttribute('src');
        previousAudio.load();
      }
      revokeBlobUrl();

      let playbackUrl: string | null = null;
      try {
        playbackUrl = await audioCacheManager.getCachedBlobUrl(track.id);
        if (playbackUrl) {
          if (loadTokenRef.current === token) activeBlobUrlRef.current = playbackUrl;
        } else {
          playbackUrl = await repository.resolveStreamUrl(track);
        }
      } catch (err) {
        if (loadTokenRef.current !== token) return;
        updateState((prev) => ({
          ...prev,
          isBuffering: false,
          isPlaying: false,
          errorMessage:
            err instanceof Error ? err.message : `Не удалось получить поток: ${track.title}`,
        }));
        return;
      }

      if (loadTokenRef.current !== token) {
        if (playbackUrl && playbackUrl.startsWith('blob:')) {
          URL.revokeObjectURL(playbackUrl);
        }
        return;
      }

      if (!playbackUrl) {
        updateState((prev) => ({
          ...prev,
          isBuffering: false,
          isPlaying: false,
          errorMessage: `Нет сети или не удалось получить поток: ${track.title}`,
        }));
        return;
      }

      const audio = audioRef.current;
      if (!audio) return;

      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.volume = 1;
      audio.currentTime = 0;

      const startPlayback = async () => {
        try {
          await audio.play();
        } catch (err) {
          if (loadTokenRef.current !== token) return;
          const msg =
            err instanceof Error && err.name === 'NotAllowedError'
              ? 'Нажмите Play для запуска воспроизведения'
              : `Ошибка плеера: ${err instanceof Error ? err.name : 'PLAYBACK_ERROR'}`;
          updateState((prev) => ({
            ...prev,
            isBuffering: false,
            isPlaying: false,
            errorMessage: msg,
          }));
        }
      };

      const isHls = !playbackUrl.startsWith('blob:') && isHlsStreamUrl(playbackUrl);

      if (isHls) {
        if (Hls.isSupported()) {
          const hls = new Hls({
            enableWorker: true,
          });
          hlsRef.current = hls;

          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (loadTokenRef.current !== token) return;
            void startPlayback();
          });

          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (loadTokenRef.current !== token) return;
            if (data.fatal) {
              hls.destroy();
              if (hlsRef.current === hls) {
                hlsRef.current = null;
              }
              updateState((prev) => ({
                ...prev,
                isBuffering: false,
                isPlaying: false,
                errorMessage: `Ошибка плеера: ${data.details || data.type}`,
              }));
            }
          });

          hls.loadSource(playbackUrl);
          hls.attachMedia(audio);
          return;
        }

        if (audio.canPlayType('application/vnd.apple.mpegurl')) {
          audio.src = playbackUrl;
          await startPlayback();
          return;
        }

        updateState((prev) => ({
          ...prev,
          isBuffering: false,
          isPlaying: false,
          errorMessage: 'Ошибка плеера: HLS_NOT_SUPPORTED',
        }));
        return;
      }

      audio.src = playbackUrl;
      await startPlayback();
    },
    [destroyHls, libraryRepo, repository, revokeBlobUrl, setPlaybackVolume, stopYouTube, updateState]
  );

  playAtIndexRef.current = playAtIndex;

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;

    const onPlay = () => {
      if (modeRef.current !== 'audio') return;
      updateState((prev) => ({ ...prev, isPlaying: true }));
    };
    const onPause = () => {
      if (modeRef.current !== 'audio') return;
      updateState((prev) => ({ ...prev, isPlaying: false }));
    };
    const onWaiting = () => {
      if (modeRef.current !== 'audio') return;
      updateState((prev) => ({ ...prev, isBuffering: true }));
    };
    const onCanPlay = () => {
      if (modeRef.current !== 'audio') return;
      updateState((prev) => ({
        ...prev,
        isBuffering: false,
        durationMs:
          Number.isFinite(audio.duration) && audio.duration > 0
            ? Math.round(audio.duration * 1000)
            : prev.currentTrack?.durationMs ?? prev.durationMs,
      }));
    };
    const onLoadedMetadata = () => {
      if (modeRef.current !== 'audio') return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        updateState((prev) => ({
          ...prev,
          durationMs: Math.round(audio.duration * 1000),
        }));
      }
    };
    const onTimeUpdate = () => {
      if (modeRef.current !== 'audio') return;
      updateState((prev) => ({
        ...prev,
        positionMs: Math.max(0, Math.round(audio.currentTime * 1000)),
        durationMs:
          Number.isFinite(audio.duration) && audio.duration > 0
            ? Math.round(audio.duration * 1000)
            : prev.currentTrack?.durationMs ?? prev.durationMs,
      }));
    };
    const onEnded = () => {
      if (modeRef.current !== 'audio') return;
      handleTrackEndedRef.current();
    };
    const onError = () => {
      if (modeRef.current !== 'audio') return;
      if (!audio.src && !hlsRef.current) return;
      const errorCodeName = getMediaErrorName(audio.error);
      updateState((prev) => ({
        ...prev,
        isBuffering: false,
        isPlaying: false,
        errorMessage: `Ошибка плеера: ${errorCodeName}`,
      }));
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('playing', onCanPlay);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      sleepTimerTokenRef.current++;
      destroyHls();
      audio.pause();
      audio.removeAttribute('src');
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('playing', onCanPlay);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      revokeBlobUrl();
    };
  }, [destroyHls, revokeBlobUrl, updateState]);

  const playQueue = useCallback(
    (tracks: Track[], startIndex: number) => {
      if (tracks.length === 0) return;
      const safeStart = Math.max(0, Math.min(startIndex, tracks.length - 1));
      originalQueueRef.current = [...tracks];

      if (isShuffleRef.current) {
        const selected = tracks[safeStart];
        const rest = shuffleList(tracks.filter((_, idx) => idx !== safeStart));
        queueRef.current = [selected, ...rest];
        void playAtIndex(0);
      } else {
        queueRef.current = [...tracks];
        void playAtIndex(safeStart);
      }
    },
    [playAtIndex]
  );

  const playFromQueue = useCallback(
    (index: number) => {
      if (index >= 0 && index < queueRef.current.length) {
        void playAtIndex(index);
      }
    },
    [playAtIndex]
  );

  const playNext = useCallback(
    (track: Track) => {
      if (
        queueRef.current.length === 0 ||
        indexRef.current < 0 ||
        indexRef.current >= queueRef.current.length
      ) {
        playQueue([track], 0);
        return;
      }
      const insertIndex = Math.min(indexRef.current + 1, queueRef.current.length);
      queueRef.current.splice(insertIndex, 0, track);
      originalQueueRef.current = isShuffleRef.current
        ? [...originalQueueRef.current, track]
        : [...queueRef.current];
      syncQueueState();
    },
    [playQueue, syncQueueState]
  );

  const addToQueue = useCallback(
    (track: Track) => {
      if (
        queueRef.current.length === 0 ||
        indexRef.current < 0 ||
        indexRef.current >= queueRef.current.length
      ) {
        playQueue([track], 0);
        return;
      }
      queueRef.current.push(track);
      originalQueueRef.current = [...originalQueueRef.current, track];
      syncQueueState();
    },
    [playQueue, syncQueueState]
  );

  const moveQueueItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      const q = queueRef.current;
      if (fromIndex < 0 || fromIndex >= q.length || toIndex < 0 || toIndex >= q.length) {
        return;
      }
      if (fromIndex === toIndex) return;

      const [item] = q.splice(fromIndex, 1);
      q.splice(toIndex, 0, item);

      if (indexRef.current === fromIndex) {
        indexRef.current = toIndex;
      } else if (fromIndex < indexRef.current && toIndex >= indexRef.current) {
        indexRef.current -= 1;
      } else if (fromIndex > indexRef.current && toIndex <= indexRef.current) {
        indexRef.current += 1;
      }

      if (!isShuffleRef.current) {
        originalQueueRef.current = [...q];
      }
      syncQueueState();
    },
    [syncQueueState]
  );

  const removeFromQueue = useCallback(
    (index: number) => {
      const q = queueRef.current;
      if (index < 0 || index >= q.length || index === indexRef.current) return;

      const [removed] = q.splice(index, 1);
      if (index < indexRef.current) {
        indexRef.current -= 1;
      }

      if (isShuffleRef.current) {
        const origIdx = originalQueueRef.current.findIndex((t) => t.id === removed.id);
        if (origIdx >= 0) {
          originalQueueRef.current.splice(origIdx, 1);
        }
      } else {
        originalQueueRef.current = [...q];
      }
      syncQueueState();
    },
    [syncQueueState]
  );

  const clearUpcomingQueue = useCallback(() => {
    const active = queueRef.current[indexRef.current];
    if (!active) return;
    queueRef.current = [active];
    originalQueueRef.current = [active];
    indexRef.current = 0;
    syncQueueState();
  }, [syncQueueState]);

  const toggleShuffle = useCallback(() => {
    const enable = !isShuffleRef.current;
    isShuffleRef.current = enable;
    const currentTrack = queueRef.current[indexRef.current] ?? null;

    if (enable) {
      if (currentTrack) {
        const others = shuffleList(
          queueRef.current.filter((_, idx) => idx !== indexRef.current)
        );
        queueRef.current = [currentTrack, ...others];
        indexRef.current = 0;
      } else {
        queueRef.current = shuffleList(queueRef.current);
      }
    } else if (originalQueueRef.current.length > 0) {
      queueRef.current = [...originalQueueRef.current];
      if (currentTrack) {
        const restoredIdx = queueRef.current.findIndex((t) => t.id === currentTrack.id);
        indexRef.current = restoredIdx >= 0 ? restoredIdx : 0;
      }
    }

    updateState((prev) => ({
      ...prev,
      isShuffleEnabled: enable,
      queue: [...queueRef.current],
      currentIndex: indexRef.current,
    }));
  }, [updateState]);

  const cycleRepeatMode = useCallback(() => {
    const nextMode =
      repeatModeRef.current === RepeatMode.OFF
        ? RepeatMode.ALL
        : repeatModeRef.current === RepeatMode.ALL
          ? RepeatMode.ONE
          : RepeatMode.OFF;
    repeatModeRef.current = nextMode;
    updateState((prev) => ({ ...prev, repeatMode: nextMode }));
  }, [updateState]);

  const setSleepTimerMinutes = useCallback(
    (minutes: number) => {
      const token = ++sleepTimerTokenRef.current;
      sleepEndOfTrackRef.current = false;
      setPlaybackVolume(1);

      const durationMs = Math.max(1, minutes) * 60_000;
      const endTimeMs = Date.now() + durationMs;

      updateState((prev) => ({
        ...prev,
        sleepTimerRemainingMs: durationMs,
        sleepTimerEndOfTrack: false,
      }));

      void (async () => {
        const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
        while (sleepTimerTokenRef.current === token) {
          const remaining = Math.max(0, endTimeMs - Date.now());
          updateState((prev) => ({ ...prev, sleepTimerRemainingMs: remaining }));
          if (remaining === 0) break;
          await sleep(1000);
        }

        if (sleepTimerTokenRef.current !== token) return;

        // Плавное затухание звука перед паузой (2.5 секунды)
        if (isCurrentlyPlaying()) {
          for (let step = 9; step >= 0; step--) {
            if (sleepTimerTokenRef.current !== token) return;
            setPlaybackVolume(step / 10);
            await sleep(250);
          }
          if (sleepTimerTokenRef.current !== token) return;
          pauseActivePlayer();
          setPlaybackVolume(1);
        }

        if (sleepTimerTokenRef.current !== token) return;
        updateState((prev) => ({
          ...prev,
          sleepTimerRemainingMs: null,
          sleepTimerEndOfTrack: false,
        }));
      })();
    },
    [isCurrentlyPlaying, pauseActivePlayer, setPlaybackVolume, updateState]
  );

  const setSleepTimerEndOfTrack = useCallback(() => {
    sleepTimerTokenRef.current++;
    sleepEndOfTrackRef.current = true;
    setPlaybackVolume(1);
    updateState((prev) => ({
      ...prev,
      sleepTimerRemainingMs: null,
      sleepTimerEndOfTrack: true,
    }));
  }, [setPlaybackVolume, updateState]);

  const togglePlayPause = useCallback(() => {
    if (modeRef.current === 'youtube') {
      const yt = ytPlayerRef.current;
      if (!yt || !ytReadyRef.current) return;
      try {
        const st = yt.getPlayerState();
        if (st === 1) {
          yt.pauseVideo();
        } else {
          yt.playVideo();
        }
      } catch {
        // Ignore YT state errors
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio || (!audio.src && !hlsRef.current)) return;
    if (!audio.paused) {
      audio.pause();
    } else {
      audio.play().catch(() => {});
    }
  }, []);

  const seekTo = useCallback(
    (positionMs: number) => {
      const safeMs = Math.max(0, positionMs);
      if (modeRef.current === 'youtube') {
        const yt = ytPlayerRef.current;
        if (yt && ytReadyRef.current && Number.isFinite(safeMs)) {
          try {
            yt.seekTo(safeMs / 1000, true);
          } catch {
            // Ignore YT seek errors
          }
        }
        updateState((prev) => ({ ...prev, positionMs: safeMs }));
        return;
      }

      const audio = audioRef.current;
      if (audio && Number.isFinite(safeMs)) {
        audio.currentTime = safeMs / 1000;
      }
      updateState((prev) => ({ ...prev, positionMs: safeMs }));
    },
    [updateState]
  );

  const next = useCallback(() => {
    if (indexRef.current + 1 < queueRef.current.length) {
      void playAtIndex(indexRef.current + 1);
    } else if (repeatModeRef.current === RepeatMode.ALL && queueRef.current.length > 0) {
      void playAtIndex(0);
    }
  }, [playAtIndex]);

  const previous = useCallback(() => {
    if (modeRef.current === 'youtube') {
      const yt = ytPlayerRef.current;
      let curMs = 0;
      try {
        curMs = yt && ytReadyRef.current ? yt.getCurrentTime() * 1000 : 0;
      } catch {
        curMs = 0;
      }
      if (curMs > 3000 && yt && ytReadyRef.current) {
        yt.seekTo(0, true);
        updateState((prev) => ({ ...prev, positionMs: 0 }));
      } else if (indexRef.current - 1 >= 0) {
        void playAtIndex(indexRef.current - 1);
      } else if (repeatModeRef.current === RepeatMode.ALL && queueRef.current.length > 0) {
        void playAtIndex(queueRef.current.length - 1);
      }
      return;
    }

    const audio = audioRef.current;
    if (audio && audio.currentTime * 1000 > 3000) {
      audio.currentTime = 0;
      updateState((prev) => ({ ...prev, positionMs: 0 }));
    } else if (indexRef.current - 1 >= 0) {
      void playAtIndex(indexRef.current - 1);
    } else if (repeatModeRef.current === RepeatMode.ALL && queueRef.current.length > 0) {
      void playAtIndex(queueRef.current.length - 1);
    }
  }, [playAtIndex, updateState]);

  const clearError = useCallback(() => {
    updateState((prev) => ({ ...prev, errorMessage: null }));
  }, [updateState]);

  // Android: сообщаем приложению о воспроизведении, чтобы оно не уснуло в фоне
  const activeTitle = state.currentTrack?.title ?? '';
  const activeArtist = state.currentTrack?.artist ?? '';
  const keepAwake = state.isPlaying || state.isBuffering;
  useEffect(() => {
    window.VibeAndroid?.playbackChanged(keepAwake, activeTitle, activeArtist);
  }, [keepAwake, activeTitle, activeArtist]);

  useEffect(() => {
    const onVisibility = () => {
      if (window.vibeInBackground && modeRef.current === 'youtube') pauseActivePlayer();
    };
    window.addEventListener('vibe-visibility', onVisibility);
    return () => window.removeEventListener('vibe-visibility', onVisibility);
  }, [pauseActivePlayer]);

  // Wire OS media session actions
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => {
        if (modeRef.current === 'youtube') {
          ytPlayerRef.current?.playVideo();
        } else {
          audioRef.current?.play().catch(() => {});
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (modeRef.current === 'youtube') {
          ytPlayerRef.current?.pauseVideo();
        } else {
          audioRef.current?.pause();
        }
      });
      navigator.mediaSession.setActionHandler('previoustrack', previous);
      navigator.mediaSession.setActionHandler('nexttrack', next);
    } catch {
      // Some browsers don't support all handlers
    }
  }, [next, previous]);

  return {
    state,
    playQueue,
    playFromQueue,
    playNext,
    addToQueue,
    moveQueueItem,
    removeFromQueue,
    clearUpcomingQueue,
    toggleShuffle,
    cycleRepeatMode,
    setSleepTimerMinutes,
    setSleepTimerEndOfTrack,
    cancelSleepTimer,
    togglePlayPause,
    seekTo,
    next,
    previous,
    clearError,
  };
}
