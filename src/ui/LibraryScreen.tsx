import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Heart,
  ListMusic,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { PlaylistSummary, Track, formatSizeMb } from '../model/track';
import {
  LibraryRepository,
  LibrarySnapshot,
  libraryRepository as defaultLibraryRepository,
} from '../data/libraryRepository';
import { CreatePlaylistDialog, TrackItemRow } from './TrackComponents';

type LibrarySection =
  | { type: 'overview' }
  | { type: 'liked' }
  | { type: 'offline' }
  | { type: 'playlist'; id: number; name: string };

interface LibraryScreenProps {
  libraryRepository?: LibraryRepository;
  library: LibrarySnapshot;
  currentTrackId: string | null;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
  onDownloadClick: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onNotify: (message: string) => void;
}

export function LibraryScreen({
  libraryRepository = defaultLibraryRepository,
  library,
  currentTrackId,
  onPlayQueue,
  onToggleLike,
  onAddToPlaylist,
  onDownloadClick,
  onPlayNext,
  onAddToQueue,
  onNotify,
}: LibraryScreenProps) {
  const [section, setSection] = useState<LibrarySection>({ type: 'overview' });
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [cacheSizeBytes, setCacheSizeBytes] = useState(0);

  useEffect(() => {
    let active = true;
    libraryRepository.getCacheSizeBytes().then((bytes) => {
      if (active) setCacheSizeBytes(bytes);
    });
    return () => {
      active = false;
    };
  }, [libraryRepository, section, library.downloadedTrackIds.size]);

  const handleDeletePlaylist = (pl: PlaylistSummary) => {
    libraryRepository.deletePlaylist(pl.id);
    onNotify(`Плейлист «${pl.name}» удалён`);
  };

  const handleClearCache = async () => {
    await libraryRepository.clearAllCache();
    const bytes = await libraryRepository.getCacheSizeBytes();
    setCacheSizeBytes(bytes);
    onNotify('Аудиокэш очищен');
  };

  return (
    <div className="h-full overflow-y-auto">
      {section.type === 'overview' && (
        <div className="space-y-2.5 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h1 className="text-[26px] font-bold leading-tight text-white">Медиатека</h1>
            <button
              type="button"
              onClick={() => setShowCreateDialog(true)}
              className="inline-flex items-center gap-1 rounded-full bg-[#232B25] px-4 py-2 text-[14px] font-medium text-[#1ED760] transition-colors hover:bg-[#2B362E]"
            >
              <Plus className="h-[18px] w-[18px]" />
              <span>Плейлист</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setSection({ type: 'liked' })}
              className="flex flex-col items-start rounded-2xl bg-gradient-to-br from-[#6B2CF5] to-[#2E1E59] p-3.5 text-left transition-opacity hover:opacity-95"
            >
              <Heart className="h-[26px] w-[26px] fill-white text-white" />
              <div className="mt-3.5 text-[16px] font-bold text-white">Мне нравится</div>
              <div className="text-[12px] text-white/80">
                {library.likedTracks.length} треков
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSection({ type: 'offline' })}
              className="flex flex-col items-start rounded-2xl bg-gradient-to-br from-[#147A40] to-[#0E3D23] p-3.5 text-left transition-opacity hover:opacity-95"
            >
              <CheckCircle2 className="h-[26px] w-[26px] text-white" />
              <div className="mt-3.5 text-[16px] font-bold text-white">Офлайн</div>
              <div className="text-[12px] text-white/80">
                {library.downloadedTracks.length} • {formatSizeMb(cacheSizeBytes)}
              </div>
            </button>
          </div>

          {cacheSizeBytes > 0 && (
            <div className="flex items-center justify-between rounded-[10px] bg-[#1A1A20] px-3 py-2">
              <span className="text-[12px] text-[#A0A0AB]">
                Кэш на диске: {formatSizeMb(cacheSizeBytes)} / 1 ГБ
              </span>
              <button
                type="button"
                onClick={handleClearCache}
                className="text-[12px] font-semibold text-[#FF7A7A] hover:underline"
              >
                Очистить
              </button>
            </div>
          )}

          <h2 className="pt-2.5 text-[18px] font-semibold text-white">Мои плейлисты</h2>

          {library.playlists.length === 0 ? (
            <div className="rounded-xl bg-[#1A1A20] p-5 text-center">
              <p className="text-[13px] text-[#A0A0AB]">
                Создай плейлист и миксуй туда треки из YouTube, SoundCloud и ВК
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 pb-4">
              {library.playlists.map((pl) => (
                <div
                  key={pl.id}
                  onClick={() =>
                    setSection({ type: 'playlist', id: pl.id, name: pl.name })
                  }
                  className="flex cursor-pointer items-center rounded-xl bg-[#1A1A20] p-2.5 transition-colors hover:bg-[#22222A]"
                >
                  {pl.coverUrl ? (
                    <img
                      src={pl.coverUrl}
                      alt=""
                      className="h-[52px] w-[52px] shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-lg bg-[#282834]">
                      <ListMusic className="h-6 w-6 text-[#A0A0AB]" />
                    </div>
                  )}
                  <div className="ml-3 min-w-0 flex-1">
                    <div className="truncate text-[15px] font-semibold text-white">
                      {pl.name}
                    </div>
                    <div className="text-[12px] text-[#A0A0AB]">
                      {pl.trackCount} треков
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeletePlaylist(pl);
                    }}
                    aria-label="Удалить"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#A0A0AB] transition-colors hover:bg-white/10 hover:text-[#FF6B6B]"
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section.type === 'liked' && (
        <PlaylistDetailView
          title="Мне нравится"
          tracks={library.likedTracks}
          currentTrackId={currentTrackId}
          likedIds={library.likedTrackIds}
          downloadedIds={library.downloadedTrackIds}
          downloadingIds={library.downloadingIds}
          onBack={() => setSection({ type: 'overview' })}
          onPlayQueue={onPlayQueue}
          onToggleLike={onToggleLike}
          onAddToPlaylist={onAddToPlaylist}
          onDownloadClick={onDownloadClick}
          onPlayNext={onPlayNext}
          onAddToQueue={onAddToQueue}
          onDownloadAll={async () => {
            onNotify('Скачиваю «Мне нравится» в офлайн...');
            const count = await libraryRepository.downloadPlaylist(library.likedTracks);
            onNotify(`Готово для офлайна: ${count} треков`);
          }}
        />
      )}

      {section.type === 'offline' && (
        <PlaylistDetailView
          title="Офлайн-кэш"
          tracks={library.downloadedTracks}
          currentTrackId={currentTrackId}
          likedIds={library.likedTrackIds}
          downloadedIds={library.downloadedTrackIds}
          downloadingIds={library.downloadingIds}
          onBack={() => setSection({ type: 'overview' })}
          onPlayQueue={onPlayQueue}
          onToggleLike={onToggleLike}
          onAddToPlaylist={onAddToPlaylist}
          onDownloadClick={onDownloadClick}
          onPlayNext={onPlayNext}
          onAddToQueue={onAddToQueue}
        />
      )}

      {section.type === 'playlist' && (
        <PlaylistDetailView
          title={section.name}
          tracks={libraryRepository.getPlaylistTracks(section.id)}
          currentTrackId={currentTrackId}
          likedIds={library.likedTrackIds}
          downloadedIds={library.downloadedTrackIds}
          downloadingIds={library.downloadingIds}
          onBack={() => setSection({ type: 'overview' })}
          onPlayQueue={onPlayQueue}
          onToggleLike={onToggleLike}
          onAddToPlaylist={onAddToPlaylist}
          onDownloadClick={onDownloadClick}
          onPlayNext={onPlayNext}
          onAddToQueue={onAddToQueue}
          onRemoveFromPlaylist={(track) => {
            libraryRepository.removeTrackFromPlaylist(section.id, track.id);
          }}
          onDownloadAll={async () => {
            const tracks = libraryRepository.getPlaylistTracks(section.id);
            onNotify(`Скачиваю «${section.name}» в офлайн...`);
            const count = await libraryRepository.downloadPlaylist(tracks);
            onNotify(`Скачано в офлайн: ${count} треков`);
          }}
        />
      )}

      {showCreateDialog && (
        <CreatePlaylistDialog
          onDismiss={() => setShowCreateDialog(false)}
          onCreate={(name) => {
            setShowCreateDialog(false);
            libraryRepository.createPlaylist(name);
            onNotify(`Плейлист «${name}» создан`);
          }}
        />
      )}
    </div>
  );
}

interface PlaylistDetailViewProps {
  title: string;
  tracks: Track[];
  currentTrackId: string | null;
  likedIds: Set<string>;
  downloadedIds: Set<string>;
  downloadingIds: Set<string>;
  onBack: () => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
  onDownloadClick: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onRemoveFromPlaylist?: (track: Track) => void;
  onDownloadAll?: () => void;
}

function PlaylistDetailView({
  title,
  tracks,
  currentTrackId,
  likedIds,
  downloadedIds,
  downloadingIds,
  onBack,
  onPlayQueue,
  onToggleLike,
  onAddToPlaylist,
  onDownloadClick,
  onPlayNext,
  onAddToQueue,
  onRemoveFromPlaylist,
  onDownloadAll,
}: PlaylistDetailViewProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 px-2 py-2.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Назад"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white hover:bg-white/10"
        >
          <ArrowLeft className="h-6 w-6" />
        </button>

        <div className="min-w-0 flex-1 pl-1">
          <h2 className="truncate text-[20px] font-bold text-white">{title}</h2>
          <p className="text-[12px] text-[#A0A0AB]">{tracks.length} треков</p>
        </div>

        {onDownloadAll && tracks.length > 0 && (
          <button
            type="button"
            onClick={onDownloadAll}
            aria-label="Скачать всё"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#1ED760] hover:bg-white/10"
          >
            <Download className="h-6 w-6" />
          </button>
        )}

        {tracks.length > 0 && (
          <button
            type="button"
            onClick={() => onPlayQueue(tracks, 0)}
            aria-label="Слушать всё"
            className="mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1ED760] text-black transition-transform hover:scale-105"
          >
            <Play className="ml-0.5 h-5 w-5 fill-black" />
          </button>
        )}
      </div>

      {tracks.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <p className="text-[15px] text-[#A0A0AB]">Тут пока пусто</p>
        </div>
      ) : (
        <div className="flex-1 space-y-2 overflow-y-auto px-4 py-2 pb-4">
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
              onRemoveFromPlaylist={
                onRemoveFromPlaylist ? () => onRemoveFromPlaylist(track) : undefined
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
