import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  Heart,
  Home,
  Library,
  ListMusic,
  ListPlus,
  Loader2,
  Moon,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { DEMO_TRACKS, Track, formatTrackTime } from '../model/track';
import {
  LibraryRepository,
  libraryRepository as defaultLibraryRepository,
} from '../data/libraryRepository';
import {
  PlayerUiState,
  RepeatMode,
  usePlayerController,
} from '../player/usePlayerController';
import { MusicRepository, musicRepository } from '../source/musicRepository';
import { VkSessionManager, vkSessionManager } from '../source/vkSessionManager';
import { SearchScreen } from './SearchScreen';
import { LibraryScreen } from './LibraryScreen';
import { VkScreen } from './VkScreen';
import {
  QueueBottomSheet,
  SleepTimerSheet,
  formatSleepCountdown,
} from './PlayerSheets';
import {
  ColoredSourceBadge,
  PlaylistPickerSheet,
  TrackItemRow,
} from './TrackComponents';

interface PlayerAppProps {
  repository?: MusicRepository;
  libraryRepository?: LibraryRepository;
  vkSessionManager?: VkSessionManager;
}

export function PlayerApp({
  repository = musicRepository,
  libraryRepository = defaultLibraryRepository,
  vkSessionManager: sessionManager = vkSessionManager,
}: PlayerAppProps) {
  const player = usePlayerController(repository, libraryRepository);
  const { state } = player;

  const library = useSyncExternalStore(
    libraryRepository.subscribe,
    libraryRepository.getSnapshot
  );

  const [selectedTab, setSelectedTab] = useState<0 | 1 | 2 | 3>(0);
  const [showFullPlayer, setShowFullPlayer] = useState(false);
  const [showQueueSheet, setShowQueueSheet] = useState(false);
  const [showSleepTimerSheet, setShowSleepTimerSheet] = useState(false);
  const [trackForPlaylist, setTrackForPlaylist] = useState<Track | null>(null);
  const [snackbar, setSnackbar] = useState<string | null>(null);
  const snackbarTimerRef = useRef<number | null>(null);

  const notify = (message: string) => {
    setSnackbar(message);
    if (snackbarTimerRef.current !== null) {
      window.clearTimeout(snackbarTimerRef.current);
    }
    snackbarTimerRef.current = window.setTimeout(() => {
      setSnackbar(null);
      snackbarTimerRef.current = null;
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (snackbarTimerRef.current !== null) {
        window.clearTimeout(snackbarTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (state.errorMessage) {
      notify(state.errorMessage);
      player.clearError();
    }
  }, [state.errorMessage]);

  const handleToggleLike = (track: Track) => {
    const liked = libraryRepository.toggleLike(track);
    notify(liked ? 'Добавлено в «Мне нравится»' : 'Убрано из «Мне нравится»');
  };

  const handleDownloadClick = async (track: Track) => {
    if (library.downloadedTrackIds.has(track.id)) {
      await libraryRepository.removeDownload(track.id);
      notify('Удалено из офлайна');
    } else {
      notify(`Скачиваю «${track.title}»...`);
      const res = await libraryRepository.downloadTrack(track);
      if (res.ok) {
        notify(`Сохранено для офлайна: ${track.title}`);
      } else {
        notify(`Не удалось скачать: ${res.error ?? 'ошибка'}`);
      }
    }
  };

  const handlePlayNext = (track: Track) => {
    player.playNext(track);
    notify(`Сыграет следующим: ${track.title}`);
  };

  const handleAddToQueue = (track: Track) => {
    player.addToQueue(track);
    notify(`Добавлено в очередь: ${track.title}`);
  };

  const currentTrack = state.currentTrack;

  return (
    <div className="flex h-dvh w-full justify-center bg-[#0E0E11]">
      <div className="relative flex h-full w-full max-w-lg flex-col bg-[#0E0E11] sm:border-x sm:border-white/[0.06]">
        {/* Main content area */}
        <main className="min-h-0 flex-1 overflow-hidden">
          {selectedTab === 0 && (
            <HomeScreen
              recentTracks={library.recentTracks}
              currentTrackId={currentTrack?.id ?? null}
              likedIds={library.likedTrackIds}
              downloadedIds={library.downloadedTrackIds}
              downloadingIds={library.downloadingIds}
              onPlayQueue={player.playQueue}
              onToggleLike={handleToggleLike}
              onAddToPlaylist={setTrackForPlaylist}
              onDownloadClick={handleDownloadClick}
              onPlayNext={handlePlayNext}
              onAddToQueue={handleAddToQueue}
            />
          )}
          {selectedTab === 1 && (
            <SearchScreen
              repository={repository}
              currentTrackId={currentTrack?.id ?? null}
              likedIds={library.likedTrackIds}
              downloadedIds={library.downloadedTrackIds}
              downloadingIds={library.downloadingIds}
              onTrackClick={player.playQueue}
              onToggleLike={handleToggleLike}
              onAddToPlaylist={setTrackForPlaylist}
              onDownloadClick={handleDownloadClick}
              onPlayNext={handlePlayNext}
              onAddToQueue={handleAddToQueue}
            />
          )}
          {selectedTab === 2 && (
            <LibraryScreen
              libraryRepository={libraryRepository}
              library={library}
              currentTrackId={currentTrack?.id ?? null}
              onPlayQueue={player.playQueue}
              onToggleLike={handleToggleLike}
              onAddToPlaylist={setTrackForPlaylist}
              onDownloadClick={handleDownloadClick}
              onPlayNext={handlePlayNext}
              onAddToQueue={handleAddToQueue}
              onNotify={notify}
            />
          )}
          {selectedTab === 3 && (
            <VkScreen
              sessionManager={sessionManager}
              vkProvider={repository.vkProvider}
              repository={repository}
              currentTrackId={currentTrack?.id ?? null}
              likedIds={library.likedTrackIds}
              downloadedIds={library.downloadedTrackIds}
              downloadingIds={library.downloadingIds}
              onPlayQueue={player.playQueue}
              onToggleLike={handleToggleLike}
              onAddToPlaylist={setTrackForPlaylist}
              onDownloadClick={handleDownloadClick}
              onPlayNext={handlePlayNext}
              onAddToQueue={handleAddToQueue}
              onNotify={notify}
            />
          )}
        </main>

        {/* Bottom bar: MiniPlayer + NavigationBar */}
        <div className="shrink-0 bg-[#0E0E11]">
          {currentTrack && (
            <MiniPlayerBar
              track={currentTrack}
              state={state}
              onTogglePlay={player.togglePlayPause}
              onClick={() => setShowFullPlayer(true)}
            />
          )}

          <nav className="grid grid-cols-4 bg-[#141418] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
            <NavButton
              selected={selectedTab === 0}
              onClick={() => setSelectedTab(0)}
              icon={<Home className="h-5 w-5" />}
              label="Главная"
            />
            <NavButton
              selected={selectedTab === 1}
              onClick={() => setSelectedTab(1)}
              icon={<Search className="h-5 w-5" />}
              label="Поиск"
            />
            <NavButton
              selected={selectedTab === 2}
              onClick={() => setSelectedTab(2)}
              icon={<Library className="h-5 w-5" />}
              label="Медиатека"
            />
            <NavButton
              selected={selectedTab === 3}
              onClick={() => setSelectedTab(3)}
              icon={<Cloud className="h-5 w-5" />}
              label="ВК"
            />
          </nav>
        </div>
      </div>

      {/* Snackbar toast (above sheets too) */}
      {snackbar && (
        <div className="pointer-events-none fixed inset-x-4 bottom-[140px] z-[60] flex justify-center">
          <div className="max-w-md rounded-xl bg-[#2A2A35] px-4 py-2.5 text-center text-[13px] font-medium text-white shadow-xl">
            {snackbar}
          </div>
        </div>
      )}

      {/* Full Player Modal Bottom Sheet */}
      {showFullPlayer && currentTrack && (
        <FullPlayerSheet
          state={state}
          isLiked={library.likedTrackIds.has(currentTrack.id)}
          isDownloaded={library.downloadedTrackIds.has(currentTrack.id)}
          isDownloading={library.downloadingIds.has(currentTrack.id)}
          onClose={() => setShowFullPlayer(false)}
          onTogglePlay={player.togglePlayPause}
          onNext={player.next}
          onPrevious={player.previous}
          onSeek={player.seekTo}
          onToggleShuffle={player.toggleShuffle}
          onCycleRepeat={player.cycleRepeatMode}
          onToggleLike={() => handleToggleLike(currentTrack)}
          onAddToPlaylist={() => setTrackForPlaylist(currentTrack)}
          onDownloadClick={() => handleDownloadClick(currentTrack)}
          onOpenQueue={() => setShowQueueSheet(true)}
          onOpenSleepTimer={() => setShowSleepTimerSheet(true)}
        />
      )}

      {/* Queue Bottom Sheet */}
      {showQueueSheet && (
        <QueueBottomSheet
          state={state}
          onDismiss={() => setShowQueueSheet(false)}
          onSelectTrack={(idx) => {
            player.playFromQueue(idx);
            setShowQueueSheet(false);
          }}
          onMoveItem={player.moveQueueItem}
          onRemoveItem={player.removeFromQueue}
          onClearUpcoming={() => {
            player.clearUpcomingQueue();
            notify('Следующие треки убраны из очереди');
          }}
        />
      )}

      {/* Sleep Timer Sheet */}
      {showSleepTimerSheet && (
        <SleepTimerSheet
          state={state}
          onDismiss={() => setShowSleepTimerSheet(false)}
          onSelectMinutes={(min) => {
            player.setSleepTimerMinutes(min);
            notify(`Таймер сна установлен на ${min} мин`);
          }}
          onSelectEndOfTrack={() => {
            player.setSleepTimerEndOfTrack();
            notify('Пауза после окончания текущего трека');
          }}
          onCancelTimer={() => {
            player.cancelSleepTimer();
            notify('Таймер сна выключен');
          }}
        />
      )}

      {/* Playlist Picker Sheet */}
      {trackForPlaylist && (
        <PlaylistPickerSheet
          track={trackForPlaylist}
          playlists={library.playlists}
          onDismiss={() => setTrackForPlaylist(null)}
          onSelectPlaylist={(playlistId) => {
            const target = trackForPlaylist;
            setTrackForPlaylist(null);
            libraryRepository.addTrackToPlaylist(playlistId, target);
            notify('Добавлено в плейлист');
          }}
          onCreateAndAdd={(newName) => {
            const target = trackForPlaylist;
            setTrackForPlaylist(null);
            const newId = libraryRepository.createPlaylist(newName);
            libraryRepository.addTrackToPlaylist(newId, target);
            notify(`Создан плейлист «${newName}» и трек добавлен`);
          }}
        />
      )}
    </div>
  );
}

function NavButton({
  selected,
  onClick,
  icon,
  label,
}: {
  selected: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1 py-1"
    >
      <div
        className={`flex h-8 w-16 items-center justify-center rounded-full transition-colors ${
          selected
            ? 'bg-[#22222A] text-[#1ED760]'
            : 'text-[#A0A0AB] hover:text-white'
        }`}
      >
        {icon}
      </div>
      <span
        className={`text-[11px] font-medium ${
          selected ? 'text-[#1ED760]' : 'text-[#A0A0AB]'
        }`}
      >
        {label}
      </span>
    </button>
  );
}

interface HomeScreenProps {
  recentTracks: Track[];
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
}

function HomeScreen({
  recentTracks,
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
}: HomeScreenProps) {
  const listToShow = recentTracks.length > 0 ? recentTracks : DEMO_TRACKS;
  const subtitle =
    recentTracks.length > 0
      ? 'Недавно слушали'
      : 'Демо-треки (начни с Поиска)';

  return (
    <div className="h-full overflow-y-auto p-4">
      <div className="mb-3">
        <h1 className="text-[26px] font-bold leading-tight text-white">VibeMusic</h1>
        <p className="mt-1 text-[14px] text-[#A0A0AB]">{subtitle}</p>
      </div>
      <div className="space-y-2 pb-4">
        {listToShow.map((track, index) => (
          <TrackItemRow
            key={`${track.id}_${index}`}
            track={track}
            isCurrent={track.id === currentTrackId}
            isLiked={likedIds.has(track.id)}
            isDownloaded={downloadedIds.has(track.id)}
            isDownloading={downloadingIds.has(track.id)}
            onClick={() => onPlayQueue(listToShow, index)}
            onToggleLike={() => onToggleLike(track)}
            onAddToPlaylist={() => onAddToPlaylist(track)}
            onDownloadClick={() => onDownloadClick(track)}
            onPlayNext={() => onPlayNext(track)}
            onAddToQueue={() => onAddToQueue(track)}
          />
        ))}
      </div>
    </div>
  );
}

function MiniPlayerBar({
  track,
  state,
  onTogglePlay,
  onClick,
}: {
  track: Track;
  state: PlayerUiState;
  onTogglePlay: () => void;
  onClick: () => void;
}) {
  const progress =
    state.durationMs > 0
      ? Math.max(0, Math.min(1, state.positionMs / state.durationMs))
      : 0;

  return (
    <div className="px-2 py-1">
      <div
        onClick={onClick}
        className="cursor-pointer overflow-hidden rounded-[14px] bg-[#23232B] transition-colors hover:bg-[#2A2A34]"
      >
        <div className="flex items-center px-2.5 py-2">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#2E2E38]">
            {track.artworkUrl ? (
              <img
                src={track.artworkUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <Music className="h-5 w-5 text-[#A0A0AB]" />
            )}
          </div>
          <div className="ml-2.5 min-w-0 flex-1">
            <div className="truncate text-[14px] font-semibold text-white">
              {track.title}
            </div>
            <div className="truncate text-[12px] text-[#A0A0AB]">
              {track.artist}
            </div>
          </div>

          {state.isSleepTimerActive && (
            <Moon
              aria-label="Таймер сна"
              className="mr-1 h-[18px] w-[18px] shrink-0 text-[#1ED760]"
            />
          )}

          {state.isBuffering ? (
            <div className="flex h-10 w-10 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#1ED760]" />
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
              }}
              aria-label={state.isPlaying ? 'Пауза' : 'Воспроизвести'}
              className="flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/10"
            >
              {state.isPlaying ? (
                <Pause className="h-6 w-6 fill-white" />
              ) : (
                <Play className="ml-0.5 h-6 w-6 fill-white" />
              )}
            </button>
          )}
        </div>

        <div className="h-[2px] w-full bg-[#3A3A44]">
          <div
            className="h-full bg-[#1ED760] transition-[width] duration-200"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      </div>
    </div>
  );
}

interface FullPlayerSheetProps {
  state: PlayerUiState;
  isLiked: boolean;
  isDownloaded: boolean;
  isDownloading: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (positionMs: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: () => void;
  onAddToPlaylist: () => void;
  onDownloadClick: () => void;
  onOpenQueue: () => void;
  onOpenSleepTimer: () => void;
}

function FullPlayerSheet({
  state,
  isLiked,
  isDownloaded,
  isDownloading,
  onClose,
  onTogglePlay,
  onNext,
  onPrevious,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onAddToPlaylist,
  onDownloadClick,
  onOpenQueue,
  onOpenSleepTimer,
}: FullPlayerSheetProps) {
  const track = state.currentTrack;
  if (!track) return null;

  const duration = Math.max(1, state.durationMs);
  const clampedPos = Math.max(0, Math.min(state.positionMs, duration));
  const pct = (clampedPos / duration) * 100;

  const sleepLabel = state.sleepTimerEndOfTrack
    ? 'До конца'
    : state.sleepTimerRemainingMs !== null
      ? formatSleepCountdown(state.sleepTimerRemainingMs)
      : 'Таймер';

  const repeatLabel =
    state.repeatMode === RepeatMode.ONE
      ? 'Повтор трека'
      : state.repeatMode === RepeatMode.ALL
        ? 'Повтор очереди'
        : 'Повтор выключен';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/75 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-t-3xl bg-[#16161C] shadow-2xl"
      >
        {/* Drag handle & close */}
        <div className="relative flex items-center justify-center bg-[#252834] pb-1 pt-3">
          <div className="h-1 w-10 rounded-full bg-neutral-400/60" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть плеер"
            className="absolute right-4 top-2 flex h-8 w-8 items-center justify-center rounded-full text-neutral-300 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center bg-gradient-to-b from-[#252834] to-[#111115] px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
          {/* Top action row: Sleep Timer with live countdown & Queue */}
          <div className="mb-3 flex w-full items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenSleepTimer}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                state.isSleepTimerActive
                  ? 'bg-[#1ED760]/15 text-[#1ED760] hover:bg-[#1ED760]/25'
                  : 'bg-white/[0.06] text-[#D2D2DC] hover:bg-white/[0.12]'
              }`}
            >
              <Moon className="h-4 w-4" />
              <span className="tabular-nums">{sleepLabel}</span>
            </button>

            <button
              type="button"
              onClick={onOpenQueue}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1.5 text-[12px] font-semibold text-[#D2D2DC] transition-colors hover:bg-white/[0.12]"
            >
              <ListMusic className="h-4 w-4" />
              <span>
                Очередь{state.queue.length > 0 ? ` (${state.queue.length})` : ''}
              </span>
            </button>
          </div>

          {/* Square cover artwork */}
          <div className="flex aspect-square w-full max-w-[310px] items-center justify-center overflow-hidden rounded-[20px] bg-neutral-800 shadow-2xl">
            {track.artworkUrl ? (
              <img
                src={track.artworkUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <Music className="h-16 w-16 text-[#A0A0AB]" />
            )}
          </div>

          {/* Title, artist, source badge, and Like button */}
          <div className="mt-4 flex w-full items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[21px] font-bold text-white">
                {track.title}
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <ColoredSourceBadge source={track.source} />
                <span className="truncate text-[14px] text-[#A0A0AB]">
                  {track.artist}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleLike}
              aria-label="Лайк"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10"
            >
              <Heart
                className={`h-7 w-7 ${
                  isLiked ? 'fill-[#1ED760] text-[#1ED760]' : 'text-white'
                }`}
              />
            </button>
          </div>

          {/* Seek Slider */}
          <div className="mt-4 w-full">
            <input
              type="range"
              min={0}
              max={duration}
              value={clampedPos}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="vibe-slider"
              style={{
                background: `linear-gradient(to right, #1ED760 ${pct}%, #3E3E48 ${pct}%)`,
              }}
            />
            <div className="mt-1.5 flex justify-between text-[12px] text-[#A0A0AB] tabular-nums">
              <span>{formatTrackTime(state.positionMs)}</span>
              <span>{formatTrackTime(state.durationMs)}</span>
            </div>
          </div>

          {/* Spotify-style Transport Controls: Shuffle - Prev - Play - Next - Repeat */}
          <div className="mt-3 flex w-full items-center justify-between">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Перемешать"
              className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
                state.isShuffleEnabled ? 'text-[#1ED760]' : 'text-[#A0A0AB] hover:text-white'
              }`}
            >
              <Shuffle className="h-[22px] w-[22px]" />
              {state.isShuffleEnabled && (
                <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-[#1ED760]" />
              )}
            </button>

            <button
              type="button"
              onClick={onPrevious}
              aria-label="Предыдущий трек"
              className="flex h-12 w-12 items-center justify-center rounded-full text-white hover:bg-white/10"
            >
              <SkipBack className="h-8 w-8 fill-white" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={state.isPlaying ? 'Пауза' : 'Воспроизвести'}
              className="flex h-[66px] w-[66px] items-center justify-center rounded-full bg-[#1ED760] text-black shadow-lg transition-transform hover:scale-105 active:scale-95"
            >
              {state.isBuffering ? (
                <Loader2 className="h-8 w-8 animate-spin text-black" />
              ) : state.isPlaying ? (
                <Pause className="h-8 w-8 fill-black" />
              ) : (
                <Play className="ml-1 h-8 w-8 fill-black" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Следующий трек"
              className="flex h-12 w-12 items-center justify-center rounded-full text-white hover:bg-white/10"
            >
              <SkipForward className="h-8 w-8 fill-white" />
            </button>

            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label={repeatLabel}
              className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
                state.repeatMode !== RepeatMode.OFF
                  ? 'text-[#1ED760]'
                  : 'text-[#A0A0AB] hover:text-white'
              }`}
            >
              {state.repeatMode === RepeatMode.ONE ? (
                <Repeat1 className="h-[22px] w-[22px]" />
              ) : (
                <Repeat className="h-[22px] w-[22px]" />
              )}
              {state.repeatMode !== RepeatMode.OFF && (
                <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-[#1ED760]" />
              )}
            </button>
          </div>

          {/* Secondary Actions Row: Add to Playlist & Offline Download */}
          <div className="mt-4 flex w-full items-center justify-around border-t border-white/[0.06] pt-3">
            <button
              type="button"
              onClick={onAddToPlaylist}
              className="inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-[13px] font-medium text-[#A0A0AB] transition-colors hover:bg-white/5 hover:text-white"
            >
              <ListPlus className="h-5 w-5" />
              <span>В плейлист</span>
            </button>

            <button
              type="button"
              onClick={onDownloadClick}
              className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-[13px] font-medium transition-colors hover:bg-white/5 ${
                isDownloaded ? 'text-[#1ED760]' : 'text-[#A0A0AB] hover:text-white'
              }`}
            >
              {isDownloading ? (
                <Loader2 className="h-5 w-5 animate-spin text-[#1ED760]" />
              ) : isDownloaded ? (
                <CheckCircle2 className="h-5 w-5 text-[#1ED760]" />
              ) : (
                <Download className="h-5 w-5" />
              )}
              <span>{isDownloaded ? 'В офлайне' : 'Скачать'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

