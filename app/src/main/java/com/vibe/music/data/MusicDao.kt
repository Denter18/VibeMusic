package com.vibe.music.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface MusicDao {

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertTrackIfAbsent(track: TrackEntity)

    @Query("SELECT * FROM tracks WHERE id = :trackId LIMIT 1")
    suspend fun getTrackById(trackId: String): TrackEntity?

    // --- Лайки ---
    @Query("UPDATE tracks SET isLiked = :liked, likedAt = :timestamp WHERE id = :trackId")
    suspend fun setLiked(trackId: String, liked: Boolean, timestamp: Long)

    @Query("SELECT * FROM tracks WHERE isLiked = 1 ORDER BY likedAt DESC")
    fun observeLikedTracks(): Flow<List<TrackEntity>>

    @Query("SELECT id FROM tracks WHERE isLiked = 1")
    fun observeLikedTrackIds(): Flow<List<String>>

    // --- Офлайн ---
    @Query("UPDATE tracks SET isDownloaded = :downloaded, downloadedAt = :timestamp WHERE id = :trackId")
    suspend fun setDownloaded(trackId: String, downloaded: Boolean, timestamp: Long)

    @Query("UPDATE tracks SET isDownloaded = 0, downloadedAt = 0")
    suspend fun clearAllDownloadedFlags()

    @Query("SELECT * FROM tracks WHERE isDownloaded = 1 ORDER BY downloadedAt DESC")
    fun observeDownloadedTracks(): Flow<List<TrackEntity>>

    @Query("SELECT id FROM tracks WHERE isDownloaded = 1")
    fun observeDownloadedTrackIds(): Flow<List<String>>

    // --- Плейлисты ---
    @Insert
    suspend fun insertPlaylist(playlist: PlaylistEntity): Long

    @Query("DELETE FROM playlists WHERE id = :playlistId")
    suspend fun deletePlaylist(playlistId: Long)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun addTrackToPlaylist(crossRef: PlaylistTrackCrossRef)

    @Query("DELETE FROM playlist_tracks WHERE playlistId = :playlistId AND trackId = :trackId")
    suspend fun removeTrackFromPlaylist(playlistId: Long, trackId: String)

    @Query(
        """
        SELECT p.id, p.name, p.createdAt,
               COUNT(pt.trackId) AS trackCount,
               (SELECT t.artworkUrl FROM tracks t
                INNER JOIN playlist_tracks pt2 ON t.id = pt2.trackId
                WHERE pt2.playlistId = p.id
                ORDER BY pt2.addedAt DESC LIMIT 1) AS coverUrl
        FROM playlists p
        LEFT JOIN playlist_tracks pt ON p.id = pt.playlistId
        GROUP BY p.id
        ORDER BY p.createdAt DESC
        """
    )
    fun observePlaylists(): Flow<List<PlaylistSummary>>

    @Query(
        """
        SELECT t.* FROM tracks t
        INNER JOIN playlist_tracks pt ON t.id = pt.trackId
        WHERE pt.playlistId = :playlistId
        ORDER BY pt.addedAt DESC
        """
    )
    fun observeTracksInPlaylist(playlistId: Long): Flow<List<TrackEntity>>

    // --- История прослушиваний ---
    @Insert
    suspend fun insertHistory(entry: PlayHistoryEntity)

    @Query(
        """
        SELECT t.* FROM tracks t
        INNER JOIN (
            SELECT trackId, MAX(playedAt) AS lastPlayed
            FROM play_history
            GROUP BY trackId
        ) h ON t.id = h.trackId
        ORDER BY h.lastPlayed DESC
        LIMIT :limit
        """
    )
    fun observeRecentTracks(limit: Int = 15): Flow<List<TrackEntity>>
}
