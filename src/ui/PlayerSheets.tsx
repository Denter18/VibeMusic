import React from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Moon,
  Music,
  Trash2,
  X,
} from 'lucide-react';
import { Track } from '../model/track';
import { PlayerUiState } from '../player/usePlayerController';
import { ColoredSourceBadge } from './TrackComponents';

export function formatSleepCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

interface QueueBottomSheetProps {
  state: PlayerUiState;
  onDismiss: () => void;
  onSelectTrack: (index: number) => void;
  onMoveItem: (fromIndex: number, toIndex: number) => void;
  onRemoveItem: (index: number) => void;
  onClearUpcoming: () => void;
}

export function QueueBottomSheet({
  state,
  onDismiss,
  onSelectTrack,
  onMoveItem,
  onRemoveItem,
  onClearUpcoming,
}: QueueBottomSheetProps) {
  return (
    <div
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[80dvh] w-full max-w-lg flex-col rounded-t-3xl bg-[#17171E] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl"
      >
        <div className="mx-auto mb-3.5 h-1 w-10 shrink-0 rounded-full bg-neutral-500" />

        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <div>
            <h2 className="text-[19px] font-bold text-white">Очередь воспроизведения</h2>
            <p className="text-[12px] text-[#A0A0AB]">
              Треков в очереди: {state.queue.length}
            </p>
          </div>
          {state.queue.length > 1 && (
            <button
              type="button"
              onClick={onClearUpcoming}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[#FF7A7A] transition-colors hover:bg-white/5"
            >
              <Trash2 className="h-[17px] w-[17px]" />
              <span>Очистить</span>
            </button>
          )}
        </div>

        {state.queue.length === 0 ? (
          <div className="flex flex-1 items-center justify-center">
            <p className="text-[14px] text-[#A0A0AB]">Очередь пуста</p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-2">
            {state.queue.map((track, index) => {
              const isCurrent = index === state.currentIndex;
              return (
                <QueueTrackRow
                  key={`${track.id}_${index}`}
                  track={track}
                  index={index}
                  totalSize={state.queue.length}
                  isCurrent={isCurrent}
                  onClick={() => onSelectTrack(index)}
                  onMoveUp={() => onMoveItem(index, index - 1)}
                  onMoveDown={() => onMoveItem(index, index + 1)}
                  onRemove={() => onRemoveItem(index)}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface QueueTrackRowProps {
  track: Track;
  index: number;
  totalSize: number;
  isCurrent: boolean;
  onClick: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}

function QueueTrackRow({
  track,
  index,
  totalSize,
  isCurrent,
  onClick,
  onMoveUp,
  onMoveDown,
  onRemove,
}: QueueTrackRowProps) {
  return (
    <div
      onClick={onClick}
      className={`flex w-full cursor-pointer items-center rounded-xl py-2 pl-2.5 pr-1 transition-colors ${
        isCurrent ? 'bg-[#232E26]' : 'bg-[#1A1A20] hover:bg-[#22222A]'
      }`}
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#2A2A34]">
        {track.artworkUrl ? (
          <img
            src={track.artworkUrl}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <Music className="h-5 w-5 text-[#A0A0AB]" />
        )}
      </div>

      <div className="ml-2.5 min-w-0 flex-1">
        <div
          className={`truncate text-[14px] leading-snug ${
            isCurrent ? 'font-bold text-[#1ED760]' : 'font-medium text-white'
          }`}
        >
          {track.title}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <ColoredSourceBadge source={track.source} />
          <span
            className={`truncate text-[12px] ${
              isCurrent ? 'text-[#1ED760]/85' : 'text-[#A0A0AB]'
            }`}
          >
            {isCurrent ? `Сейчас играет • ${track.artist}` : track.artist}
          </span>
        </div>
      </div>

      {!isCurrent && (
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            disabled={index <= 0}
            onClick={(e) => {
              e.stopPropagation();
              onMoveUp();
            }}
            aria-label="Выше"
            className="flex h-[30px] w-[30px] items-center justify-center rounded-full transition-colors hover:bg-white/10 disabled:pointer-events-none"
          >
            <ChevronUp
              className={`h-5 w-5 ${index > 0 ? 'text-[#A0A0AB]' : 'text-[#3E3E48]'}`}
            />
          </button>
          <button
            type="button"
            disabled={index >= totalSize - 1}
            onClick={(e) => {
              e.stopPropagation();
              onMoveDown();
            }}
            aria-label="Ниже"
            className="flex h-[30px] w-[30px] items-center justify-center rounded-full transition-colors hover:bg-white/10 disabled:pointer-events-none"
          >
            <ChevronDown
              className={`h-5 w-5 ${
                index < totalSize - 1 ? 'text-[#A0A0AB]' : 'text-[#3E3E48]'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            aria-label="Убрать"
            className="flex h-[30px] w-[30px] items-center justify-center rounded-full text-[#FF7A7A] transition-colors hover:bg-white/10"
          >
            <X className="h-[18px] w-[18px]" />
          </button>
        </div>
      )}
    </div>
  );
}

interface SleepTimerSheetProps {
  state: PlayerUiState;
  onDismiss: () => void;
  onSelectMinutes: (minutes: number) => void;
  onSelectEndOfTrack: () => void;
  onCancelTimer: () => void;
}

const SLEEP_PRESETS = [10, 15, 30, 45, 60];

export function SleepTimerSheet({
  state,
  onDismiss,
  onSelectMinutes,
  onSelectEndOfTrack,
  onCancelTimer,
}: SleepTimerSheetProps) {
  const statusText = state.sleepTimerEndOfTrack
    ? 'Остановится после текущего трека'
    : state.sleepTimerRemainingMs !== null
      ? `Осталось: ${formatSleepCountdown(state.sleepTimerRemainingMs)}`
      : '';

  return (
    <div
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-3xl bg-[#17171E] px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl"
      >
        <div className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-neutral-500" />

        <div className="space-y-2">
          <div className="mb-1 flex items-center gap-2.5">
            <Moon className="h-5 w-5 text-[#1ED760]" />
            <h2 className="text-[19px] font-bold text-white">Таймер сна</h2>
          </div>

          {state.isSleepTimerActive && (
            <div className="flex items-center justify-between rounded-xl bg-[#232E26] px-3.5 py-3">
              <span className="text-[14px] font-semibold text-[#1ED760]">
                {statusText}
              </span>
              <button
                type="button"
                onClick={() => {
                  onCancelTimer();
                  onDismiss();
                }}
                className="text-[13px] font-bold text-[#FF7A7A] hover:underline"
              >
                Выключить
              </button>
            </div>
          )}

          <div className="space-y-2 pt-1">
            {SLEEP_PRESETS.map((minutes) => (
              <SleepPresetRow
                key={minutes}
                label={`Через ${minutes} минут`}
                onClick={() => {
                  onSelectMinutes(minutes);
                  onDismiss();
                }}
              />
            ))}

            <SleepPresetRow
              label="До конца текущего трека"
              highlighted={state.sleepTimerEndOfTrack}
              onClick={() => {
                onSelectEndOfTrack();
                onDismiss();
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function SleepPresetRow({
  label,
  highlighted = false,
  onClick,
}: {
  label: string;
  highlighted?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left transition-colors ${
        highlighted
          ? 'bg-[#232E26] text-[#1ED760]'
          : 'bg-[#1A1A20] text-white hover:bg-[#23232C]'
      }`}
    >
      <span className="text-[15px] font-medium">{label}</span>
      {highlighted && <Check className="h-5 w-5 text-[#1ED760]" />}
    </button>
  );
}
