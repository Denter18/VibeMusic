import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  CheckCircle2,
  Download,
  Heart,
  Home,
  Library,
  ListPlus,
  Loader2,
  Music,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { DEMO_TRACKS, Track, formatTrackTime } from '../model/track';
import { libraryRepository } from '../data/libraryRepository';
import { PlayerUiState, usePlayerController } from '../player/usePlayerController';
import { SearchScreen } from './SearchScreen';
import { LibraryScreen } from './LibraryScreen';
import {
  ColoredSourceBadge,
  PlaylistPickerSheet,
  TrackItemRow,
} from './TrackComponents';

export function PlayerApp() {
  const player = usePlayerController();
  const { state } = player;

  const library = useSyncExternalStore(
    libraryRepository.subscribe,
    libraryRepository.getSnapshot
  );

  const [selectedTab, setSelectedTab] = useState<0 | 1 | 2>(0);
  const [showFullPlayer, setShowFullPlayer] = useState(false);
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
            />
          )}
          {selectedTab === 1 && (
            <SearchScreen
              currentTrackId={currentTrack?.id ?? null}
              likedIds={library.likedTrackIds}
              downloadedIds={library.downloadedTrackIds}
              downloadingIds={library.downloadingIds}
              onTrackClick={player.playQueue}
              onToggleLike={handleToggleLike}
              onAddToPlaylist={setTrackForPlaylist}
              onDownloadClick={handleDownloadClick}
            />
          )}
          {selectedTab === 2 && (
            <LibraryScreen
              library={library}
              currentTrackId={currentTrack?.id ?? null}
              onPlayQueue={player.playQueue}
              onToggleLike={handleToggleLike}
              onAddToPlaylist={setTrackForPlaylist}
              onDownloadClick={handleDownloadClick}
              onNotify={notify}
            />
          )}
        </main>

        {/* Snackbar toast */}
        {snackbar && (
          <div className="pointer-events-none absolute inset-x-4 bottom-[140px] z-30 flex justify-center">
            <div className="max-w-full rounded-xl bg-[#2A2A35] px-4 py-2.5 text-[13px] font-medium text-white shadow-xl">
              {snackbar}
            </div>
          </div>
        )}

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

          <nav className="grid grid-cols-3 bg-[#141418] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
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
          </nav>
        </div>
      </div>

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
          onToggleLike={() => handleToggleLike(currentTrack)}
          onAddToPlaylist={() => setTrackForPlaylist(currentTrack)}
          onDownloadClick={() => handleDownloadClick(currentTrack)}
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
  onToggleLike: () => void;
  onAddToPlaylist: () => void;
  onDownloadClick: () => void;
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
  onToggleLike,
  onAddToPlaylist,
  onDownloadClick,
}: FullPlayerSheetProps) {
  const track = state.currentTrack;
  if (!track) return null;

  const duration = Math.max(1, state.durationMs);
  const clampedPos = Math.max(0, Math.min(state.positionMs, duration));
  const pct = (clampedPos / duration) * 100;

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
            className="absolute right-4 top-2.5 flex h-8 w-8 items-center justify-center rounded-full text-neutral-300 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center bg-gradient-to-b from-[#252834] to-[#111115] px-6 pb-8 pt-3">
          {/* Square cover artwork */}
          <div className="flex aspect-square w-full max-w-[330px] items-center justify-center overflow-hidden rounded-[20px] bg-neutral-800 shadow-2xl">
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
          <div className="mt-5 flex w-full items-center gap-3">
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
            <div className="mt-1.5 flex justify-between text-[12px] text-[#A0A0AB]">
              <span>{formatTrackTime(state.positionMs)}</span>
              <span>{formatTrackTime(state.durationMs)}</span>
            </div>
          </div>

          {/* Transport Controls */}
          <div className="mt-4 flex w-full items-center justify-between">
            <button
              type="button"
              onClick={onAddToPlaylist}
              aria-label="В плейлист"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#A0A0AB] hover:bg-white/10 hover:text-white"
            >
              <ListPlus className="h-[26px] w-[26px]" />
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
              onClick={onDownloadClick}
              aria-label="Офлайн"
              className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10"
            >
              {isDownloading ? (
                <Loader2 className="h-5 w-5 animate-spin text-[#1ED760]" />
              ) : isDownloaded ? (
                <CheckCircle2 className="h-[26px] w-[26px] text-[#1ED760]" />
              ) : (
                <Download className="h-[26px] w-[26px] text-[#A0A0AB] hover:text-white" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
