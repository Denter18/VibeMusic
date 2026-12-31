import React, { useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { SEARCH_FILTER_OPTIONS, SearchFilter, Track } from '../model/track';
import { MusicRepository, musicRepository } from '../source/musicRepository';
import { TrackItemRow } from './TrackComponents';

interface SearchScreenProps {
  repository?: MusicRepository;
  currentTrackId: string | null;
  likedIds: Set<string>;
  downloadedIds: Set<string>;
  downloadingIds: Set<string>;
  onTrackClick: (tracks: Track[], index: number) => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
  onDownloadClick: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
}

export function SearchScreen({
  repository = musicRepository,
  currentTrackId,
  likedIds,
  downloadedIds,
  downloadingIds,
  onTrackClick,
  onToggleLike,
  onAddToPlaylist,
  onDownloadClick,
  onPlayNext,
  onAddToQueue,
}: SearchScreenProps) {
  const [query, setQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<SearchFilter>(SearchFilter.ALL);
  const [results, setResults] = useState<Track[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  const triggerSearch = async (newFilter: SearchFilter = selectedFilter) => {
    const trimmed = query.trim();
    if (!trimmed) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setErrorText(null);
    setHasSearched(true);

    try {
      const list = await repository.search(trimmed, newFilter, controller.signal);
      if (!controller.signal.aborted) {
        setResults(list);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setResults([]);
      const msg = err instanceof Error ? err.message : 'проверь соединение';
      setErrorText(`Ошибка поиска: ${msg}`);
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    triggerSearch();
  };

  return (
    <div className="flex h-full flex-col px-4 py-3">
      <h1 className="mb-3 text-[26px] font-bold leading-tight text-white">Поиск</h1>

      <form onSubmit={handleSubmit} className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#A0A0AB]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Трек, артист или ремикс..."
          className="w-full rounded-[14px] border border-[#2D2D36] bg-[#1A1A20] py-3 pl-11 pr-11 text-[15px] text-white placeholder-[#A0A0AB] outline-none transition-colors focus:border-[#1ED760]"
        />
        {query.length > 0 && (
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              setQuery('');
              setResults([]);
              setHasSearched(false);
              setErrorText(null);
              setIsLoading(false);
            }}
            aria-label="Очистить"
            className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#A0A0AB] hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </form>

      <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
        {SEARCH_FILTER_OPTIONS.map((opt) => {
          const selected = opt.value === selectedFilter;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setSelectedFilter(opt.value);
                if (query.trim()) {
                  triggerSearch(opt.value);
                }
              }}
              className={`shrink-0 rounded-lg border px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                selected
                  ? 'border-[#1ED760] bg-[#1ED760] text-black'
                  : 'border-[#2D2D36] bg-[#1A1A20] text-white hover:bg-[#24242D]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      <div className="mt-2.5 min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#1ED760]" />
          </div>
        ) : errorText ? (
          <div className="flex h-full items-center justify-center px-4 text-center">
            <p className="text-[14px] text-[#FF6B6B]">{errorText}</p>
          </div>
        ) : hasSearched && results.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <p className="text-[15px] text-[#A0A0AB]">Ничего не найдено</p>
          </div>
        ) : !hasSearched ? (
          <div className="flex h-full items-center justify-center px-6 text-center">
            <p className="text-[14px] text-[#A0A0AB]">
              Введи название трека и нажми Поиск на клавиатуре
            </p>
          </div>
        ) : (
          <div className="space-y-2 pb-4">
            {results.map((track, index) => (
              <TrackItemRow
                key={`${track.id}_${index}`}
                track={track}
                isCurrent={track.id === currentTrackId}
                isLiked={likedIds.has(track.id)}
                isDownloaded={downloadedIds.has(track.id)}
                isDownloading={downloadingIds.has(track.id)}
                onClick={() => onTrackClick(results, index)}
                onToggleLike={() => onToggleLike(track)}
                onAddToPlaylist={() => onAddToPlaylist(track)}
                onDownloadClick={() => onDownloadClick(track)}
                onPlayNext={() => onPlayNext(track)}
                onAddToQueue={() => onAddToQueue(track)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
