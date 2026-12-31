package com.vibe.music.data

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey
import com.vibe.music.model.SourceType
import com.vibe.music.model.Track

@Entity(tableName = "tracks")
data class TrackEntity(
    @PrimaryKey val id: String,
    val source: String,
    val title: String,
    val artist: String,
    val durationMs: Long,
    val artworkUrl: String?,
    val sourceUrl: String?,
    val streamUrl: String?,
    val isLiked: Boolean = false,
    val likedAt: Long = 0L,
    val isDownloaded: Boolean = false,
    val downloadedAt: Long = 0L
)

@Entity(tableName = "playlists")
data class PlaylistEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val name: String,
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "playlist_tracks",
    primaryKeys = ["playlistId", "trackId"],
    foreignKeys = [
        ForeignKey(
            entity = PlaylistEntity::class,
            parentColumns = ["id"],
            childColumns = ["playlistId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index("playlistId"), Index("trackId")]
)
data class PlaylistTrackCrossRef(
    val playlistId: Long,
    val trackId: String,
    val addedAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "play_history",
    indices = [Index("trackId"), Index("playedAt")]
)
data class PlayHistoryEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val trackId: String,
    val playedAt: Long = System.currentTimeMillis()
)

data class PlaylistSummary(
    val id: Long,
    val name: String,
    val createdAt: Long,
    val trackCount: Int,
    val coverUrl: String?
)

fun Track.toEntity(): TrackEntity = TrackEntity(
    id = id,
    source = source.name,
    title = title,
    artist = artist,
    durationMs = durationMs,
    artworkUrl = artworkUrl,
    sourceUrl = sourceUrl,
    streamUrl = streamUrl
)

fun TrackEntity.toTrack(): Track = Track(
    id = id,
    source = runCatching { SourceType.valueOf(source) }.getOrDefault(SourceType.DEMO),
    title = title,
    artist = artist,
    durationMs = durationMs,
    artworkUrl = artworkUrl,
    sourceUrl = sourceUrl,
    streamUrl = streamUrl
)
