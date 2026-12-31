import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Heart,
  ListEnd,
  ListMusic,
  ListPlus,
  ListStart,
  ListX,
  Loader2,
  MoreVertical,
  Music,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  PlaylistSummary,
  SOURCE_BADGE,
  SourceType,
  Track,
  formatTrackTime,
} from '../model/track';

export function ColoredSourceBadge({ source }: { source: SourceType }) {
  const bgClass =
    source === SourceType.YT_MUSIC
      ? 'bg-[#D92B2B]'
      : source === SourceType.YOUTUBE
        ? 'bg-[#9E1F1F]'
        : source === SourceType.SOUNDCLOUD
          ? 'bg-[#FF5500]'
          : source === SourceType.VK
            ? 'bg-[#0077FF]'
            : 'bg-[#32323D]';

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded px-[5px] py-[1px] text-[9px] font-bold leading-tight text-white ${bgClass}`}
    >
      {SOURCE_BADGE[source] ?? source}
    </span>
  );
}

interface TrackItemRowProps {
  track: Track;
  isCurrent: boolean;
  isLiked: boolean;
  isDownloaded: boolean;
  isDownloading: boolean;
  onClick: () => void;
  onToggleLike: () => void;
  onAddToPlaylist: () => void;
  onDownloadClick: () => void;
  onPlayNext?: () => void;
  onAddToQueue?: () => void;
  onRemoveFromPlaylist?: () => void;
}

export function TrackItemRow({
  track,
  isCurrent,
  isLiked,
  isDownloaded,
  isDownloading,
  onClick,
  onToggleLike,
  onAddToPlaylist,
  onDownloadClick,
  onPlayNext,
  onAddToQueue,
  onRemoveFromPlaylist,
}: TrackItemRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  return (
    <div
      onClick={onClick}
      className={`relative flex w-full cursor-pointer items-center rounded-xl py-2 pl-2.5 pr-1 transition-colors ${
        isCurrent ? 'bg-[#232924]' : 'bg-[#1A1A20] hover:bg-[#22222A]'
      }`}
    >
      <div className="flex h-[50px] w-[50px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#2A2A34]">
        {track.artworkUrl && !imgError ? (
          <img
            src={track.artworkUrl}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <Music className="h-5 w-5 text-[#A0A0AB]" />
        )}
      </div>

      <div className="ml-3 min-w-0 flex-1">
        <div
          className={`truncate text-[14px] font-semibold leading-snug ${
            isCurrent ? 'text-[#1ED760]' : 'text-white'
          }`}
        >
          {track.title}
        </div>
        <div className="mt-[3px] flex items-center gap-1.5">
          <ColoredSourceBadge source={track.source} />
          {track.isPreview && (
            <span className="inline-flex shrink-0 items-center rounded bg-[#2B2B36] px-1 py-[1px] text-[9px] font-semibold leading-tight text-[#A0A0AB]">
              30с
            </span>
          )}
          {isDownloading ? (
            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#1ED760]" />
          ) : isDownloaded ? (
            <CheckCircle2
              className="h-3.5 w-3.5 shrink-0 text-[#1ED760]"
              aria-label="Офлайн"
            />
          ) : null}
          <span className="truncate text-[12px] text-[#A0A0AB]">
            {track.artist}
            {track.durationMs > 0 ? ` • ${formatTrackTime(track.durationMs)}` : ''}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleLike();
        }}
        aria-label="Лайк"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/10"
      >
        <Heart
          className={`h-5 w-5 ${
            isLiked ? 'fill-[#1ED760] text-[#1ED760]' : 'text-[#A0A0AB]'
          }`}
        />
      </button>

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((v) => !v);
          }}
          aria-label="Меню"
          className="flex h-9 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/10"
        >
          <MoreVertical className="h-5 w-5 text-[#A0A0AB]" />
        </button>

        {menuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-10 z-40 w-52 overflow-hidden rounded-xl border border-white/10 bg-[#24242D] py-1 shadow-2xl"
          >
            {onPlayNext && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onPlayNext();
                }}
                className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[14px] text-white transition-colors hover:bg-white/10"
              >
                <ListStart className="h-4 w-4 shrink-0 text-[#1ED760]" />
                <span>Играть следующим</span>
              </button>
            )}

            {onAddToQueue && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onAddToQueue();
                }}
                className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[14px] text-white transition-colors hover:bg-white/10"
              >
                <ListEnd className="h-4 w-4 shrink-0 text-white" />
                <span>Добавить в очередь</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onAddToPlaylist();
              }}
              className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[14px] text-white transition-colors hover:bg-white/10"
            >
              <ListPlus className="h-4 w-4 shrink-0 text-white" />
              <span>Добавить в плейлист</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onDownloadClick();
              }}
              className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[14px] text-white transition-colors hover:bg-white/10"
            >
              {isDownloaded ? (
                <Trash2 className="h-4 w-4 shrink-0 text-[#FF6B6B]" />
              ) : (
                <Download className="h-4 w-4 shrink-0 text-[#1ED760]" />
              )}
              <span>{isDownloaded ? 'Удалить из офлайна' : 'Скачать офлайн'}</span>
            </button>

            {onRemoveFromPlaylist && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onRemoveFromPlaylist();
                }}
                className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[14px] text-[#FF6B6B] transition-colors hover:bg-white/10"
              >
                <ListX className="h-4 w-4 shrink-0 text-[#FF6B6B]" />
                <span>Убрать из плейлиста</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface PlaylistPickerSheetProps {
  track: Track;
  playlists: PlaylistSummary[];
  onDismiss: () => void;
  onSelectPlaylist: (playlistId: number) => void;
  onCreateAndAdd: (name: string) => void;
}

export function PlaylistPickerSheet({
  track,
  playlists,
  onDismiss,
  onSelectPlaylist,
  onCreateAndAdd,
}: PlaylistPickerSheetProps) {
  const [showCreateDialog, setShowCreateDialog] = useState(false);

  return (
    <>
      <div
        onClick={onDismiss}
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-[2px]"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-lg rounded-t-3xl bg-[#1A1A22] px-5 pb-6 pt-3 shadow-2xl"
        >
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-neutral-500" />
          <h2 className="text-[18px] font-bold text-white">Добавить в плейлист</h2>
          <p className="mt-0.5 mb-3.5 truncate text-[13px] text-[#A0A0AB]">
            {track.artist} — {track.title}
          </p>

          <button
            type="button"
            onClick={() => setShowCreateDialog(true)}
            className="flex w-full items-center gap-3 rounded-xl bg-[#252530] p-3.5 text-left transition-colors hover:bg-[#2E2E3B]"
          >
            <Plus className="h-5 w-5 text-[#1ED760]" />
            <span className="text-[15px] font-semibold text-[#1ED760]">Новый плейлист</span>
          </button>

          <div className="mt-3">
            {playlists.length === 0 ? (
              <p className="py-4 text-[14px] text-[#A0A0AB]">
                Пока нет плейлистов — создай первый выше
              </p>
            ) : (
              <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => onSelectPlaylist(pl.id)}
                    className="flex w-full items-center gap-3 rounded-[10px] bg-[#1A1A20] p-3 text-left transition-colors hover:bg-[#23232C]"
                  >
                    <ListMusic className="h-5 w-5 shrink-0 text-white" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-medium text-white">
                        {pl.name}
                      </div>
                      <div className="text-[12px] text-[#A0A0AB]">
                        {pl.trackCount} треков
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {showCreateDialog && (
        <CreatePlaylistDialog
          onDismiss={() => setShowCreateDialog(false)}
          onCreate={(name) => {
            setShowCreateDialog(false);
            onCreateAndAdd(name);
          }}
        />
      )}
    </>
  );
}

interface CreatePlaylistDialogProps {
  onDismiss: () => void;
  onCreate: (name: string) => void;
}

export function CreatePlaylistDialog({ onDismiss, onCreate }: CreatePlaylistDialogProps) {
  const [name, setName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (clean) onCreate(clean);
  };

  return (
    <div
      onClick={onDismiss}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-6 backdrop-blur-[2px]"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-[#1F1F28] p-6 shadow-2xl"
      >
        <h3 className="text-[20px] font-semibold text-white">Новый плейлист</h3>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Например: В машину / Зал"
          autoFocus
          className="mt-4 w-full rounded-xl border border-[#3A3A46] bg-transparent px-3.5 py-2.5 text-[15px] text-white placeholder-[#A0A0AB] outline-none transition-colors focus:border-[#1ED760]"
        />
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg px-4 py-2 text-[14px] font-medium text-[#A0A0AB] transition-colors hover:bg-white/5"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="rounded-lg px-4 py-2 text-[14px] font-bold text-[#1ED760] transition-colors hover:bg-[#1ED760]/10 disabled:opacity-40"
          >
            Создать
          </button>
        </div>
      </form>
    </div>
  );
}
