package com.vibe.music.player

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.CacheWriter
import androidx.media3.datasource.cache.ContentMetadata
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

@OptIn(UnstableApi::class)
object AudioCacheManager {

    private const val MAX_CACHE_BYTES = 1024L * 1024L * 1024L // 1 ГБ
    private const val USER_AGENT =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0"

    @Volatile
    private var simpleCache: SimpleCache? = null

    fun getCache(context: Context): SimpleCache {
        return simpleCache ?: synchronized(this) {
            simpleCache ?: run {
                val appContext = context.applicationContext
                val cacheDir = File(appContext.filesDir, "audio_cache")
                val evictor = LeastRecentlyUsedCacheEvictor(MAX_CACHE_BYTES)
                val dbProvider = StandaloneDatabaseProvider(appContext)
                SimpleCache(cacheDir, evictor, dbProvider).also { simpleCache = it }
            }
        }
    }

    fun buildCacheDataSourceFactory(context: Context): CacheDataSource.Factory {
        val upstreamFactory = DefaultHttpDataSource.Factory()
            .setUserAgent(USER_AGENT)
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(15_000)
            .setReadTimeoutMs(30_000)

        return CacheDataSource.Factory()
            .setCache(getCache(context))
            .setUpstreamDataSourceFactory(upstreamFactory)
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
    }

    suspend fun isFullyCached(context: Context, trackId: String): Boolean =
        withContext(Dispatchers.IO) {
            val cache = getCache(context)
            val contentLength = ContentMetadata.getContentLength(cache.getContentMetadata(trackId))
            contentLength != C.LENGTH_UNSET.toLong() &&
                contentLength > 0L &&
                cache.isCached(trackId, 0L, contentLength)
        }

    suspend fun downloadToCache(context: Context, trackId: String, streamUrl: String) =
        withContext(Dispatchers.IO) {
            val cacheDataSource = buildCacheDataSourceFactory(context).createDataSource()
            val dataSpec = DataSpec.Builder()
                .setUri(streamUrl)
                .setKey(trackId)
                .build()
            CacheWriter(cacheDataSource, dataSpec, null, null).cache()
        }

    suspend fun removeFromCache(context: Context, trackId: String) =
        withContext(Dispatchers.IO) {
            getCache(context).removeResource(trackId)
        }

    suspend fun getCacheSizeBytes(context: Context): Long =
        withContext(Dispatchers.IO) {
            getCache(context).cacheSpace
        }

    suspend fun clearAll(context: Context) = withContext(Dispatchers.IO) {
        val cache = getCache(context)
        cache.keys.toList().forEach { key ->
            cache.removeResource(key)
        }
    }
}
