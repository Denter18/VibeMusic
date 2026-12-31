package com.vibe.music.source

import com.vibe.music.model.MusicSourceProvider
import com.vibe.music.model.SourceType
import com.vibe.music.model.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.search.SearchInfo
import org.schabi.newpipe.extractor.services.soundcloud.linkHandler.SoundcloudSearchQueryHandlerFactory
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.StreamInfoItem

class SoundCloudSourceProvider : MusicSourceProvider {

    override val sourceType: SourceType = SourceType.SOUNDCLOUD

    override suspend fun search(query: String): List<Track> = withContext(Dispatchers.IO) {
        NewPipeInitializer.ensureInitialized()
        val handler = ServiceList.SoundCloud.searchQHFactory.fromQuery(
            query,
            listOf(SoundcloudSearchQueryHandlerFactory.TRACKS),
            ""
        )
        val searchInfo = SearchInfo.getInfo(ServiceList.SoundCloud, handler)

        searchInfo.relatedItems
            .filterIsInstance<StreamInfoItem>()
            .map { item ->
                val artwork = item.thumbnails
                    .maxByOrNull { it.width }?.url
                    ?: item.thumbnails.lastOrNull()?.url

                Track(
                    id = "sc_${item.url.hashCode()}",
                    source = SourceType.SOUNDCLOUD,
                    title = item.name.orEmpty(),
                    artist = item.uploaderName.orEmpty().ifBlank { "SoundCloud" },
                    durationMs = (item.duration.coerceAtLeast(0L)) * 1000L,
                    artworkUrl = artwork,
                    sourceUrl = item.url
                )
            }
    }

    override suspend fun resolveStreamUrl(track: Track): String? = withContext(Dispatchers.IO) {
        val pageUrl = track.sourceUrl ?: return@withContext track.streamUrl
        NewPipeInitializer.ensureInitialized()
        val streamInfo = StreamInfo.getInfo(ServiceList.SoundCloud, pageUrl)
        val bestAudio = streamInfo.audioStreams
            .filter { it.isUrl && it.content.isNotBlank() }
            .maxByOrNull { it.averageBitrate }
        bestAudio?.content ?: streamInfo.hlsUrl?.takeIf { it.isNotBlank() }
    }
}
