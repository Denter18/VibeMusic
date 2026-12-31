package com.vibe.music.data

import android.content.Context
import com.vibe.music.model.Track
import com.vibe.music.player.AudioCacheManager
import com.vibe.music.source.MusicRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update

class LibraryRepository(
    context: Context,
    private val dao: MusicDao,
    private val musicRepository: MusicRepository
) {
    private val appContext = context.applicationContext

    private val _downloadingIds = MutableStateFlow<Set<String>>(emptySet())
    val downloadingIds: StateFlow<Set<String>> = _downloadingIds.asStateFlow()

    val likedTracks: Flow<List<Track>> =
        dao.observeLikedTracks().map { list -> list.map { it.toTrack() } }

    val likedTrackIds: Flow<Set<String>> =
        dao.observeLikedTrackIds().map { it.toSet() }

    val downloadedTracks: Flow<List<Track>> =
        dao.observeDownloadedTracks().map { list -> list.map { it.toTrack() } }

    val downloadedTrackIds: Flow<Set<String>> =
        dao.observeDownloadedTrackIds().map { it.toSet() }

    val playlists: Flow<List<PlaylistSummary>> = dao.observePlaylists()

    val recentTracks: Flow<List<Track>> =
        dao.observeRecentTracks(15).map { list -> list.map { it.toTrack() } }

    fun observePlaylistTracks(playlistId: Long): Flow<List<Track>> =
        dao.observeTracksInPlaylist(playlistId).map { list -> list.map { it.toTrack() } }

    suspend fun toggleLike(track: Track): Boolean {
        dao.insertTrackIfAbsent(track.toEntity())
        val existing = dao.getTrackById(track.id)
        val newLiked = !(existing?.isLiked ?: false)
        dao.setLiked(track.id, newLiked, if (newLiked) System.currentTimeMillis() else 0L)
        return newLiked
    }

    suspend fun createPlaylist(name: String): Long {
        val clean = name.trim()
        require(clean.isNotEmpty())
        return dao.insertPlaylist(PlaylistEntity(name = clean))
    }

    suspend fun deletePlaylist(playlistId: Long) {
        dao.deletePlaylist(playlistId)
    }

    suspend fun addTrackToPlaylist(playlistId: Long, track: Track) {
        dao.insertTrackIfAbsent(track.toEntity())
        dao.addTrackToPlaylist(PlaylistTrackCrossRef(playlistId = playlistId, trackId = track.id))
    }

    suspend fun removeTrackFromPlaylist(playlistId: Long, trackId: String) {
        dao.removeTrackFromPlaylist(playlistId, trackId)
    }

    suspend fun recordPlay(track: Track) {
        dao.insertTrackIfAbsent(track.toEntity())
        dao.insertHistory(PlayHistoryEntity(trackId = track.id))
    }

    suspend fun downloadTrack(track: Track): Result<Unit> {
        if (track.id in _downloadingIds.value) return Result.success(Unit)
        _downloadingIds.update { it + track.id }
        return try {
            dao.insertTrackIfAbsent(track.toEntity())
            val alreadyCached = AudioCacheManager.isFullyCached(appContext, track.id)
            if (!alreadyCached) {
                val url = musicRepository.resolveStreamUrl(track)
                    ?: return Result.failure(IllegalStateException("Не удалось получить ссылку на аудио"))
                AudioCacheManager.downloadToCache(appContext, track.id, url)
            }
            dao.setDownloaded(track.id, true, System.currentTimeMillis())
            Result.success(Unit)
        } catch (e: Exception) {
            Result.failure(e)
        } finally {
            _downloadingIds.update { it - track.id }
        }
    }

    suspend fun downloadPlaylist(tracks: List<Track>): Int {
        var successCount = 0
        for (track in tracks) {
            if (downloadTrack(track).isSuccess) successCount++
        }
        return successCount
    }

    suspend fun removeDownload(trackId: String) {
        AudioCacheManager.removeFromCache(appContext, trackId)
        dao.setDownloaded(trackId, false, 0L)
    }

    suspend fun getCacheSizeBytes(): Long = AudioCacheManager.getCacheSizeBytes(appContext)

    suspend fun clearAllCache() {
        AudioCacheManager.clearAll(appContext)
        dao.clearAllDownloadedFlags()
    }
}
