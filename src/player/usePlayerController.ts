import { useCallback, useEffect, useRef, useState } from 'react';
import { Track } from '../model/track';
import { audioCacheManager } from './audioCacheManager';
import { musicRepository } from '../source/musicRepository';
import { libraryRepository } from '../data/libraryRepository';

export interface PlayerUiState {
  currentTrack: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  positionMs: number;
  durationMs: number;
  queue: Track[];
  errorMessage: string | null;
}

export interface PlayerControllerApi {
  state: PlayerUiState;
  playQueue: (tracks: Track[], startIndex: number) => void;
  togglePlayPause: () => void;
  seekTo: (positionMs: number) => void;
  next: () => void;
  previous: () => void;
  clearError: () => void;
}

export function usePlayerController(): PlayerControllerApi {
  const [state, setState] = useState<PlayerUiState>({
    currentTrack: null,
    isPlaying: false,
    isBuffering: false,
    positionMs: 0,
    durationMs: 0,
    queue: [],
    errorMessage: null,
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef<number>(-1);
  const loadTokenRef = useRef<number>(0);
  const activeBlobUrlRef = useRef<string | null>(null);

  const revokeBlobUrl = useCallback(() => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
  }, []);

  const playAtIndexRef = useRef<(idx: number) => void>(() => {});

  const playAtIndex = useCallback(
    async (index: number) => {
      const queue = queueRef.current;
      const track = queue[index];
      if (!track) return;

      indexRef.current = index;
      const token = ++loadTokenRef.current;

      setState((prev) => ({
        ...prev,
        currentTrack: track,
        queue,
        isBuffering: true,
        positionMs: 0,
        durationMs: track.durationMs,
        errorMessage: null,
      }));

      // Record play history
      try {
        libraryRepository.recordPlay(track);
      } catch {
        // Ignore history errors
      }

      // Check offline cache first, then resolve network stream
      revokeBlobUrl();
      let playbackUrl = await audioCacheManager.getCachedBlobUrl(track.id);
      if (playbackUrl) {
        activeBlobUrlRef.current = playbackUrl;
      } else {
        playbackUrl = await musicRepository.resolveStreamUrl(track);
      }

      if (loadTokenRef.current !== token) {
        if (playbackUrl && playbackUrl.startsWith('blob:')) {
          URL.revokeObjectURL(playbackUrl);
        }
        return;
      }

      if (!playbackUrl) {
        setState((prev) => ({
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
      audio.src = playbackUrl;
      audio.currentTime = 0;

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

      try {
        await audio.play();
      } catch (err) {
        if (loadTokenRef.current !== token) return;
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Нажмите Play для запуска воспроизведения'
            : `Нет сети или не удалось получить поток: ${track.title}`;
        setState((prev) => ({
          ...prev,
          isBuffering: false,
          isPlaying: false,
          errorMessage: msg,
        }));
      }
    },
    [revokeBlobUrl]
  );

  playAtIndexRef.current = playAtIndex;

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;

    const onPlay = () => {
      setState((prev) => ({ ...prev, isPlaying: true }));
    };
    const onPause = () => {
      setState((prev) => ({ ...prev, isPlaying: false }));
    };
    const onWaiting = () => {
      setState((prev) => ({ ...prev, isBuffering: true }));
    };
    const onCanPlay = () => {
      setState((prev) => ({
        ...prev,
        isBuffering: false,
        durationMs:
          Number.isFinite(audio.duration) && audio.duration > 0
            ? Math.round(audio.duration * 1000)
            : prev.currentTrack?.durationMs ?? prev.durationMs,
      }));
    };
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setState((prev) => ({
          ...prev,
          durationMs: Math.round(audio.duration * 1000),
        }));
      }
    };
    const onTimeUpdate = () => {
      setState((prev) => ({
        ...prev,
        positionMs: Math.max(0, Math.round(audio.currentTime * 1000)),
        durationMs:
          Number.isFinite(audio.duration) && audio.duration > 0
            ? Math.round(audio.duration * 1000)
            : prev.currentTrack?.durationMs ?? prev.durationMs,
      }));
    };
    const onEnded = () => {
      if (indexRef.current + 1 < queueRef.current.length) {
        playAtIndexRef.current(indexRef.current + 1);
      } else {
        setState((prev) => ({ ...prev, isPlaying: false, isBuffering: false }));
      }
    };
    const onError = () => {
      setState((prev) => ({
        ...prev,
        isBuffering: false,
        isPlaying: false,
        errorMessage: prev.currentTrack
          ? `Нет сети или не удалось получить поток: ${prev.currentTrack.title}`
          : 'Ошибка воспроизведения',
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
      audio.pause();
      audio.src = '';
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
  }, [revokeBlobUrl]);

  const playQueue = useCallback(
    (tracks: Track[], startIndex: number) => {
      if (tracks.length === 0) return;
      queueRef.current = tracks;
      const clamped = Math.max(0, Math.min(startIndex, tracks.length - 1));
      playAtIndex(clamped);
    },
    [playAtIndex]
  );

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audio.src) return;
    if (!audio.paused) {
      audio.pause();
    } else {
      audio.play().catch(() => {});
    }
  }, []);

  const seekTo = useCallback((positionMs: number) => {
    const audio = audioRef.current;
    if (audio && Number.isFinite(positionMs)) {
      audio.currentTime = Math.max(0, positionMs / 1000);
    }
    setState((prev) => ({ ...prev, positionMs: Math.max(0, positionMs) }));
  }, []);

  const next = useCallback(() => {
    if (indexRef.current + 1 < queueRef.current.length) {
      playAtIndex(indexRef.current + 1);
    }
  }, [playAtIndex]);

  const previous = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime * 1000 > 3000) {
      audio.currentTime = 0;
      setState((prev) => ({ ...prev, positionMs: 0 }));
    } else if (indexRef.current - 1 >= 0) {
      playAtIndex(indexRef.current - 1);
    }
  }, [playAtIndex]);

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, errorMessage: null }));
  }, []);

  // Wire OS media session actions
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => audioRef.current?.play().catch(() => {}));
      navigator.mediaSession.setActionHandler('pause', () => audioRef.current?.pause());
      navigator.mediaSession.setActionHandler('previoustrack', previous);
      navigator.mediaSession.setActionHandler('nexttrack', next);
    } catch {
      // Some browsers don't support all handlers
    }
  }, [next, previous]);

  return {
    state,
    playQueue,
    togglePlayPause,
    seekTo,
    next,
    previous,
    clearError,
  };
}
