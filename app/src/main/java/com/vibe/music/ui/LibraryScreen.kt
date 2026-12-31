package com.vibe.music.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.vibe.music.data.LibraryRepository
import com.vibe.music.data.PlaylistSummary
import com.vibe.music.model.Track
import kotlinx.coroutines.launch

private sealed interface LibrarySection {
    data object Overview : LibrarySection
    data object Liked : LibrarySection
    data object Offline : LibrarySection
    data class CustomPlaylist(val id: Long, val name: String) : LibrarySection
}

@Composable
fun LibraryScreen(
    libraryRepository: LibraryRepository,
    currentTrackId: String?,
    likedIds: Set<String>,
    downloadedIds: Set<String>,
    downloadingIds: Set<String>,
    onPlayQueue: (List<Track>, Int) -> Unit,
    onToggleLike: (Track) -> Unit,
    onAddToPlaylist: (Track) -> Unit,
    onDownloadClick: (Track) -> Unit,
    onNotify: (String) -> Unit
) {
    var section by remember { mutableStateOf<LibrarySection>(LibrarySection.Overview) }
    var showCreateDialog by remember { mutableStateOf(false) }
    var cacheSizeBytes by remember { mutableLongStateOf(0L) }

    val likedTracks by libraryRepository.likedTracks.collectAsState(initial = emptyList())
    val downloadedTracks by libraryRepository.downloadedTracks.collectAsState(initial = emptyList())
    val playlists by libraryRepository.playlists.collectAsState(initial = emptyList())
    val scope = rememberCoroutineScope()

    LaunchedEffect(section, downloadedIds.size) {
        cacheSizeBytes = libraryRepository.getCacheSizeBytes()
    }

    when (val current = section) {
        LibrarySection.Overview -> {
            LibraryOverview(
                likedCount = likedTracks.size,
                offlineCount = downloadedTracks.size,
                cacheSizeBytes = cacheSizeBytes,
                playlists = playlists,
                onOpenLiked = { section = LibrarySection.Liked },
                onOpenOffline = { section = LibrarySection.Offline },
                onOpenPlaylist = { pl -> section = LibrarySection.CustomPlaylist(pl.id, pl.name) },
                onCreateClick = { showCreateDialog = true },
                onDeletePlaylist = { pl ->
                    scope.launch {
                        libraryRepository.deletePlaylist(pl.id)
                        onNotify("Плейлист «${pl.name}» удалён")
                    }
                },
                onClearCache = {
                    scope.launch {
                        libraryRepository.clearAllCache()
                        cacheSizeBytes = libraryRepository.getCacheSizeBytes()
                        onNotify("Аудиокэш очищен")
                    }
                }
            )
        }
        LibrarySection.Liked -> {
            PlaylistDetailView(
                title = "Мне нравится",
                tracks = likedTracks,
                currentTrackId = currentTrackId,
                likedIds = likedIds,
                downloadedIds = downloadedIds,
                downloadingIds = downloadingIds,
                onBack = { section = LibrarySection.Overview },
                onPlayQueue = onPlayQueue,
                onToggleLike = onToggleLike,
                onAddToPlaylist = onAddToPlaylist,
                onDownloadClick = onDownloadClick,
                onDownloadAll = {
                    scope.launch {
                        onNotify("Скачиваю «Мне нравится» в офлайн...")
                        val count = libraryRepository.downloadPlaylist(likedTracks)
                        onNotify("Готово для офлайна: $count треков")
                    }
                }
            )
        }
        LibrarySection.Offline -> {
            PlaylistDetailView(
                title = "Офлайн-кэш",
                tracks = downloadedTracks,
                currentTrackId = currentTrackId,
                likedIds = likedIds,
                downloadedIds = downloadedIds,
                downloadingIds = downloadingIds,
                onBack = { section = LibrarySection.Overview },
                onPlayQueue = onPlayQueue,
                onToggleLike = onToggleLike,
                onAddToPlaylist = onAddToPlaylist,
                onDownloadClick = onDownloadClick,
                onDownloadAll = null
            )
        }
        is LibrarySection.CustomPlaylist -> {
            val tracks by remember(current.id) {
                libraryRepository.observePlaylistTracks(current.id)
            }.collectAsState(initial = emptyList())

            PlaylistDetailView(
                title = current.name,
                tracks = tracks,
                currentTrackId = currentTrackId,
                likedIds = likedIds,
                downloadedIds = downloadedIds,
                downloadingIds = downloadingIds,
                onBack = { section = LibrarySection.Overview },
                onPlayQueue = onPlayQueue,
                onToggleLike = onToggleLike,
                onAddToPlaylist = onAddToPlaylist,
                onDownloadClick = onDownloadClick,
                onRemoveFromPlaylist = { track ->
                    scope.launch {
                        libraryRepository.removeTrackFromPlaylist(current.id, track.id)
                    }
                },
                onDownloadAll = {
                    scope.launch {
                        onNotify("Скачиваю «${current.name}» в офлайн...")
                        val count = libraryRepository.downloadPlaylist(tracks)
                        onNotify("Скачано в офлайн: $count треков")
                    }
                }
            )
        }
    }

    if (showCreateDialog) {
        CreatePlaylistDialog(
            onDismiss = { showCreateDialog = false },
            onCreate = { name ->
                showCreateDialog = false
                scope.launch {
                    libraryRepository.createPlaylist(name)
                    onNotify("Плейлист «$name» создан")
                }
            }
        )
    }
}

@Composable
private fun LibraryOverview(
    likedCount: Int,
    offlineCount: Int,
    cacheSizeBytes: Long,
    playlists: List<PlaylistSummary>,
    onOpenLiked: () -> Unit,
    onOpenOffline: () -> Unit,
    onOpenPlaylist: (PlaylistSummary) -> Unit,
    onCreateClick: () -> Unit,
    onDeletePlaylist: (PlaylistSummary) -> Unit,
    onClearCache: () -> Unit
) {
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Медиатека",
                    color = Color.White,
                    fontSize = 26.sp,
                    fontWeight = FontWeight.Bold
                )
                FilledTonalButton(
                    onClick = onCreateClick,
                    colors = ButtonDefaults.filledTonalButtonColors(
                        containerColor = Color(0xFF232B25),
                        contentColor = AppAccent
                    )
                ) {
                    Icon(Icons.Rounded.Add, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Плейлист")
                }
            }
            Spacer(Modifier.height(12.dp))
        }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                SmartLibraryCard(
                    title = "Мне нравится",
                    subtitle = "$likedCount треков",
                    icon = Icons.Rounded.Favorite,
                    gradient = listOf(Color(0xFF6B2CF5), Color(0xFF2E1E59)),
                    onClick = onOpenLiked,
                    modifier = Modifier.weight(1f)
                )
                SmartLibraryCard(
                    title = "Офлайн",
                    subtitle = "$offlineCount • ${formatSizeMb(cacheSizeBytes)}",
                    icon = Icons.Rounded.DownloadDone,
                    gradient = listOf(Color(0xFF147A40), Color(0xFF0E3D23)),
                    onClick = onOpenOffline,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        if (cacheSizeBytes > 0L) {
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(AppCardDark)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Кэш на диске: ${formatSizeMb(cacheSizeBytes)} / 1 ГБ",
                        color = AppTextSecondary,
                        fontSize = 12.sp
                    )
                    Text(
                        text = "Очистить",
                        color = Color(0xFFFF7A7A),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable(onClick = onClearCache)
                    )
                }
            }
        }

        item {
            Text(
                text = "Мои плейлисты",
                color = Color.White,
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(top = 10.dp, bottom = 2.dp)
            )
        }

        if (playlists.isEmpty()) {
            item {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(AppCardDark)
                        .padding(20.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = "Создай плейлист и миксуй туда треки из YouTube, SoundCloud и ВК",
                        color = AppTextSecondary,
                        fontSize = 13.sp
                    )
                }
            }
        } else {
            items(playlists, key = { it.id }) { pl ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(AppCardDark)
                        .clickable { onOpenPlaylist(pl) }
                        .padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (pl.coverUrl != null) {
                        AsyncImage(
                            model = pl.coverUrl,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(52.dp)
                                .clip(RoundedCornerShape(8.dp))
                        )
                    } else {
                        Box(
                            modifier = Modifier
                                .size(52.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color(0xFF282834)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Rounded.QueueMusic, null, tint = AppTextSecondary)
                        }
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = pl.name,
                            color = Color.White,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 15.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "${pl.trackCount} треков",
                            color = AppTextSecondary,
                            fontSize = 12.sp
                        )
                    }
                    IconButton(onClick = { onDeletePlaylist(pl) }) {
                        Icon(
                            Icons.Rounded.DeleteOutline,
                            contentDescription = "Удалить",
                            tint = AppTextSecondary,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SmartLibraryCard(
    title: String,
    subtitle: String,
    icon: ImageVector,
    gradient: List<Color>,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(Brush.linearGradient(gradient))
            .clickable(onClick = onClick)
            .padding(14.dp)
    ) {
        Icon(icon, null, tint = Color.White, modifier = Modifier.size(26.dp))
        Spacer(Modifier.height(14.dp))
        Text(title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
        Text(subtitle, color = Color.White.copy(alpha = 0.8f), fontSize = 12.sp)
    }
}

@Composable
private fun PlaylistDetailView(
    title: String,
    tracks: List<Track>,
    currentTrackId: String?,
    likedIds: Set<String>,
    downloadedIds: Set<String>,
    downloadingIds: Set<String>,
    onBack: () -> Unit,
    onPlayQueue: (List<Track>, Int) -> Unit,
    onToggleLike: (Track) -> Unit,
    onAddToPlaylist: (Track) -> Unit,
    onDownloadClick: (Track) -> Unit,
    onRemoveFromPlaylist: ((Track) -> Unit)? = null,
    onDownloadAll: (() -> Unit)?
) {
    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Назад", tint = Color.White)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    color = Color.White,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text("${tracks.size} треков", color = AppTextSecondary, fontSize = 12.sp)
            }
            if (onDownloadAll != null && tracks.isNotEmpty()) {
                IconButton(onClick = onDownloadAll) {
                    Icon(Icons.Rounded.DownloadForOffline, "Скачать всё", tint = AppAccent)
                }
            }
            if (tracks.isNotEmpty()) {
                IconButton(onClick = { onPlayQueue(tracks, 0) }) {
                    Icon(
                        Icons.Rounded.PlayCircleFilled,
                        "Слушать всё",
                        tint = AppAccent,
                        modifier = Modifier.size(34.dp)
                    )
                }
            }
        }

        if (tracks.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("Тут пока пусто", color = AppTextSecondary, fontSize = 15.sp)
            }
        } else {
            LazyColumn(
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                itemsIndexed(tracks, key = { idx, t -> "${t.id}_$idx" }) { index, track ->
                    TrackItemRow(
                        track = track,
                        isCurrent = track.id == currentTrackId,
                        isLiked = track.id in likedIds,
                        isDownloaded = track.id in downloadedIds,
                        isDownloading = track.id in downloadingIds,
                        onClick = { onPlayQueue(tracks, index) },
                        onToggleLike = { onToggleLike(track) },
                        onAddToPlaylist = { onAddToPlaylist(track) },
                        onDownloadClick = { onDownloadClick(track) },
                        onRemoveFromPlaylist = onRemoveFromPlaylist?.let { cb -> { cb(track) } }
                    )
                }
            }
        }
    }
}

private fun formatSizeMb(bytes: Long): String {
    val mb = bytes / (1024.0 * 1024.0)
    return if (mb < 0.1) "0 МБ" else "%.1f МБ".format(mb)
}
