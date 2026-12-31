package com.vibe.music.player

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import com.vibe.music.data.LibraryRepository
import com.vibe.music.model.Track
import com.vibe.music.source.MusicRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class PlayerUiState(
    val currentTrack: Track? = null,
    val isPlaying: Boolean = false,
    val isBuffering: Boolean = false,
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val queue: List<Track> = emptyList(),
    val errorMessage: String? = null
)

class PlayerController(
    context: Context,
    private val repository: MusicRepository,
    private val libraryRepository: LibraryRepository
) {
    private val appContext = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private val _uiState = MutableStateFlow(PlayerUiState())
    val uiState: StateFlow<PlayerUiState> = _uiState.asStateFlow()

    private var controllerFuture: ListenableFuture<MediaController>
    private var mediaController: MediaController? = null
    private var currentQueue: List<Track> = emptyList()
    private var currentIndex: Int = -1
    private var resolveJob: Job? = null

    private val listener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            _uiState.update { it.copy(isPlaying = isPlaying) }
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            val ctrl = mediaController ?: return
            when (playbackState) {
                Player.STATE_BUFFERING -> _uiState.update { it.copy(isBuffering = true) }
                Player.STATE_READY -> _uiState.update {
                    it.copy(
                        isBuffering = false,
                        durationMs = ctrl.duration.coerceAtLeast(
                            it.currentTrack?.durationMs ?: 0L
                        )
                    )
                }
                Player.STATE_ENDED -> {
                    if (currentIndex + 1 < currentQueue.size) {
                        next()
                    } else {
                        _uiState.update { it.copy(isPlaying = false, isBuffering = false) }
                    }
                }
                Player.STATE_IDLE -> _uiState.update { it.copy(isBuffering = false) }
            }
        }
    }

    init {
        val sessionToken = SessionToken(appContext, ComponentName(appContext, PlaybackService::class.java))
        controllerFuture = MediaController.Builder(appContext, sessionToken).buildAsync()
        controllerFuture.addListener(
            {
                mediaController = controllerFuture.get().also { ctrl ->
                    ctrl.addListener(listener)
                }
            },
            ContextCompat.getMainExecutor(appContext)
        )

        scope.launch {
            while (isActive) {
                mediaController?.let { ctrl ->
                    if (ctrl.isPlaying) {
                        _uiState.update {
                            it.copy(
                                positionMs = ctrl.currentPosition.coerceAtLeast(0L),
                                durationMs = ctrl.duration.coerceAtLeast(
                                    it.currentTrack?.durationMs ?: 0L
                                )
                            )
                        }
                    }
                }
                delay(500)
            }
        }
    }

    fun playQueue(tracks: List<Track>, startIndex: Int) {
        if (tracks.isEmpty()) return
        currentQueue = tracks
        playAtIndex(startIndex.coerceIn(0, tracks.lastIndex))
    }

    private fun playAtIndex(index: Int) {
        val track = currentQueue.getOrNull(index) ?: return
        currentIndex = index
        resolveJob?.cancel()

        _uiState.update {
            it.copy(
                currentTrack = track,
                queue = currentQueue,
                isBuffering = true,
                positionMs = 0L,
                durationMs = track.durationMs,
                errorMessage = null
            )
        }

        resolveJob = scope.launch {
            // Записываем трек в историю (в фоне, не блокируем старт)
            launch(Dispatchers.IO) { runCatching { libraryRepository.recordPlay(track) } }

            val isOfflineCached = AudioCacheManager.isFullyCached(appContext, track.id)
            val playbackUri = if (isOfflineCached) {
                "https://cached.local/${track.id}"
            } else {
                runCatching { repository.resolveStreamUrl(track) }.getOrNull()
            }

            if (playbackUri.isNullOrBlank()) {
                _uiState.update {
                    it.copy(
                        isBuffering = false,
                        isPlaying = false,
                        errorMessage = "Нет сети или не удалось получить поток: ${track.title}"
                    )
                }
                return@launch
            }

            val ctrl = mediaController ?: return@launch
            val mediaItem = MediaItem.Builder()
                .setMediaId(track.id)
                .setUri(playbackUri)
                .setCustomCacheKey(track.id)
                .setMediaMetadata(
                    MediaMetadata.Builder()
                        .setTitle(track.title)
                        .setArtist(track.artist)
                        .setArtworkUri(track.artworkUrl?.let(Uri::parse))
                        .build()
                )
                .build()

            ctrl.setMediaItem(mediaItem)
            ctrl.prepare()
            ctrl.play()
        }
    }

    fun togglePlayPause() {
        val ctrl = mediaController ?: return
        if (ctrl.isPlaying) ctrl.pause() else ctrl.play()
    }

    fun seekTo(positionMs: Long) {
        mediaController?.seekTo(positionMs)
        _uiState.update { it.copy(positionMs = positionMs) }
    }

    fun next() {
        if (currentIndex + 1 < currentQueue.size) {
            playAtIndex(currentIndex + 1)
        }
    }

    fun previous() {
        val ctrl = mediaController
        if (ctrl != null && ctrl.currentPosition > 3000) {
            ctrl.seekTo(0)
        } else if (currentIndex - 1 >= 0) {
            playAtIndex(currentIndex - 1)
        }
    }

    fun clearError() {
        _uiState.update { it.copy(errorMessage = null) }
    }

    fun release() {
        resolveJob?.cancel()
        scope.cancel()
        mediaController?.removeListener(listener)
        MediaController.releaseFuture(controllerFuture)
    }
}
