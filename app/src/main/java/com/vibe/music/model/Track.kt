package com.vibe.music.model

enum class SourceType(val badge: String) {
    DEMO("DEMO"),
    YT_MUSIC("YTM"),
    YOUTUBE("YT"),
    SOUNDCLOUD("SC"),
    VK("VK"),
    LOCAL("LOCAL")
}

data class Track(
    val id: String,
    val source: SourceType,
    val title: String,
    val artist: String,
    val durationMs: Long = 0L,
    val artworkUrl: String? = null,
    val sourceUrl: String? = null,
    val streamUrl: String? = null
)

interface MusicSourceProvider {
    val sourceType: SourceType
    suspend fun search(query: String): List<Track>
    suspend fun resolveStreamUrl(track: Track): String?
}
