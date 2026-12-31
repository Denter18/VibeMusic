package com.vibe.music.source

import com.vibe.music.model.MusicSourceProvider
import com.vibe.music.model.SourceType
import com.vibe.music.model.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.search.SearchInfo
import org.schabi.newpipe.extractor.services.youtube.linkHandler.YoutubeSearchQueryHandlerFactory
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.StreamInfoItem
import org.schabi.newpipe.extractor.stream.StreamType

class YouTubeSourceProvider(
    private val musicOnly: Boolean
) : MusicSourceProvider {

    override val sourceType: SourceType =
        if (musicOnly) SourceType.YT_MUSIC else SourceType.YOUTUBE

    override suspend fun search(query: String): List<Track> = withContext(Dispatchers.IO) {
        NewPipeInitializer.ensureInitialized()
        val filter = if (musicOnly) {
            YoutubeSearchQueryHandlerFactory.MUSIC_SONGS
        } else {
            YoutubeSearchQueryHandlerFactory.VIDEOS
        }

        val handler = ServiceList.YouTube.searchQHFactory.fromQuery(
            query,
            listOf(filter),
            ""
        )
        val searchInfo = SearchInfo.getInfo(ServiceList.YouTube, handler)

        searchInfo.relatedItems
            .filterIsInstance<StreamInfoItem>()
            .filter { item ->
                item.streamType == StreamType.VIDEO_STREAM ||
                    item.streamType == StreamType.AUDIO_STREAM
            }
            .map { item ->
                val artwork = item.thumbnails
                    .maxByOrNull { it.width }?.url
                    ?: item.thumbnails.lastOrNull()?.url

                Track(
                    id = "${sourceType.name.lowercase()}_${item.url.hashCode()}",
                    source = sourceType,
                    title = item.name.orEmpty(),
                    artist = item.uploaderName?.removeSuffix(" - Topic").orEmpty().ifBlank { "YouTube" },
                    durationMs = (item.duration.coerceAtLeast(0L)) * 1000L,
                    artworkUrl = artwork,
                    sourceUrl = item.url
                )
            }
    }

    override suspend fun resolveStreamUrl(track: Track): String? = withContext(Dispatchers.IO) {
        val pageUrl = track.sourceUrl ?: return@withContext track.streamUrl
        NewPipeInitializer.ensureInitialized()
        val streamInfo = StreamInfo.getInfo(ServiceList.YouTube, pageUrl)
        val bestAudio = streamInfo.audioStreams
            .filter { it.isUrl && it.content.isNotBlank() }
            .maxByOrNull { it.averageBitrate }
        bestAudio?.content ?: streamInfo.hlsUrl?.takeIf { it.isNotBlank() }
    }
}
