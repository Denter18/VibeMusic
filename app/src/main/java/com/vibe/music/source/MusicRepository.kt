package com.vibe.music.source

import com.vibe.music.model.MusicSourceProvider
import com.vibe.music.model.SourceType
import com.vibe.music.model.Track
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import java.util.concurrent.ConcurrentHashMap

enum class SearchFilter(val label: String) {
    ALL("Всё"),
    YT_MUSIC("YT Music"),
    YOUTUBE("YouTube"),
    SOUNDCLOUD("SoundCloud")
}

class MusicRepository {

    private val providers: Map<SourceType, MusicSourceProvider> = mapOf(
        SourceType.YT_MUSIC to YouTubeSourceProvider(musicOnly = true),
        SourceType.YOUTUBE to YouTubeSourceProvider(musicOnly = false),
        SourceType.SOUNDCLOUD to SoundCloudSourceProvider()
    )

    private data class CachedStream(val url: String, val expiresAtMs: Long)
    private val urlCache = ConcurrentHashMap<String, CachedStream>()

    suspend fun search(query: String, filter: SearchFilter): List<Track> = coroutineScope {
        val cleanQuery = query.trim()
        if (cleanQuery.isEmpty()) return@coroutineScope emptyList()

        val targets: List<MusicSourceProvider> = when (filter) {
            SearchFilter.ALL -> listOfNotNull(
                providers[SourceType.YT_MUSIC],
                providers[SourceType.SOUNDCLOUD],
                providers[SourceType.YOUTUBE]
            )
            SearchFilter.YT_MUSIC -> listOfNotNull(providers[SourceType.YT_MUSIC])
            SearchFilter.YOUTUBE -> listOfNotNull(providers[SourceType.YOUTUBE])
            SearchFilter.SOUNDCLOUD -> listOfNotNull(providers[SourceType.SOUNDCLOUD])
        }

        val results = targets.map { provider ->
            async {
                runCatching { provider.search(cleanQuery) }.getOrElse { emptyList() }
            }
        }.awaitAll()

        if (filter == SearchFilter.ALL) {
            interleave(results).distinctBy { it.sourceUrl ?: it.id }
        } else {
            results.flatten()
        }
    }

    suspend fun resolveStreamUrl(track: Track): String? {
        if (!track.streamUrl.isNullOrBlank()) return track.streamUrl
        val now = System.currentTimeMillis()
        urlCache[track.id]?.let { cached ->
            if (cached.expiresAtMs > now) return cached.url
        }

        val provider = providers[track.source] ?: return null
        val resolved = provider.resolveStreamUrl(track) ?: return null
        urlCache[track.id] = CachedStream(
            url = resolved,
            expiresAtMs = now + 30 * 60 * 1000L // кэш ссылки на 30 минут
        )
        return resolved
    }

    private fun interleave(lists: List<List<Track>>): List<Track> {
        val maxSize = lists.maxOfOrNull { it.size } ?: 0
        val out = ArrayList<Track>()
        for (i in 0 until maxSize) {
            for (list in lists) {
                if (i < list.size) out.add(list[i])
            }
        }
        return out
    }
}
