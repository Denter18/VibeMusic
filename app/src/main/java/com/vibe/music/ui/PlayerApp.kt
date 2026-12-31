package com.vibe.music.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.vibe.music.data.LibraryRepository
import com.vibe.music.model.SourceType
import com.vibe.music.model.Track
import com.vibe.music.player.PlayerController
import com.vibe.music.player.PlayerUiState
import com.vibe.music.source.MusicRepository
import kotlinx.coroutines.launch

private val demoTracks = listOf(
    Track(
        id = "demo_1",
        source = SourceType.DEMO,
        title = "SoundHelix Song 1",
        artist = "T. Schürger",
        artworkUrl = "https://picsum.photos/seed/vibe1/500/500",
        streamUrl = "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3"
    ),
    Track(
        id = "demo_2",
        source = SourceType.DEMO,
        title = "SoundHelix Song 2",
        artist = "T. Schürger",
        artworkUrl = "https://picsum.photos/seed/vibe2/500/500",
        streamUrl = "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3"
    )
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlayerApp(
    playerController: PlayerController,
    repository: MusicRepository,
    libraryRepository: LibraryRepository
) {
    val state by playerController.uiState.collectAsState()
    val likedIds by libraryRepository.likedTrackIds.collectAsState(initial = emptySet())
    val downloadedIds by libraryRepository.downloadedTrackIds.collectAsState(initial = emptySet())
    val downloadingIds by libraryRepository.downloadingIds.collectAsState()
    val playlists by libraryRepository.playlists.collectAsState(initial = emptyList())
    val recentTracks by libraryRepository.recentTracks.collectAsState(initial = emptyList())

    var selectedTab by remember { mutableIntStateOf(0) }
    var showFullPlayer by remember { mutableStateOf(false) }
    var trackForPlaylist by remember { mutableStateOf<Track?>(null) }

    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    fun notify(message: String) {
        scope.launch {
            snackbarHostState.currentSnackbarData?.dismiss()
            snackbarHostState.showSnackbar(message)
        }
    }

    fun handleToggleLike(track: Track) {
        scope.launch {
            val liked = libraryRepository.toggleLike(track)
            notify(if (liked) "Добавлено в «Мне нравится»" else "Убрано из «Мне нравится»")
        }
    }

    fun handleDownloadClick(track: Track) {
        scope.launch {
            if (track.id in downloadedIds) {
                libraryRepository.removeDownload(track.id)
                notify("Удалено из офлайна")
            } else {
                notify("Скачиваю «${track.title}»...")
                val res = libraryRepository.downloadTrack(track)
                if (res.isSuccess) {
                    notify("Сохранено для офлайна: ${track.title}")
                } else {
                    notify("Не удалось скачать: ${res.exceptionOrNull()?.localizedMessage ?: "ошибка"}")
                }
            }
        }
    }

    LaunchedEffect(state.errorMessage) {
        state.errorMessage?.let { msg ->
            snackbarHostState.showSnackbar(msg)
            playerController.clearError()
        }
    }

    Scaffold(
        containerColor = AppBgDark,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        bottomBar = {
            Column(modifier = Modifier.background(AppBgDark)) {
                state.currentTrack?.let { track ->
                    MiniPlayerBar(
                        track = track,
                        state = state,
                        onTogglePlay = playerController::togglePlayPause,
                        onClick = { showFullPlayer = true }
                    )
                }
                NavigationBar(containerColor = Color(0xFF141418)) {
                    NavigationBarItem(
                        selected = selectedTab == 0,
                        onClick = { selectedTab = 0 },
                        icon = { Icon(Icons.Rounded.Home, null) },
                        label = { Text("Главная") },
                        colors = navItemColors()
                    )
                    NavigationBarItem(
                        selected = selectedTab == 1,
                        onClick = { selectedTab = 1 },
                        icon = { Icon(Icons.Rounded.Search, null) },
                        label = { Text("Поиск") },
                        colors = navItemColors()
                    )
                    NavigationBarItem(
                        selected = selectedTab == 2,
                        onClick = { selectedTab = 2 },
                        icon = { Icon(Icons.Rounded.LibraryMusic, null) },
                        label = { Text("Медиатека") },
                        colors = navItemColors()
                    )
                }
            }
        }
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            when (selectedTab) {
                0 -> HomeScreen(
                    recentTracks = recentTracks,
                    currentTrackId = state.currentTrack?.id,
                    likedIds = likedIds,
                    downloadedIds = downloadedIds,
                    downloadingIds = downloadingIds,
                    onPlayQueue = playerController::playQueue,
                    onToggleLike = ::handleToggleLike,
                    onAddToPlaylist = { trackForPlaylist = it },
                    onDownloadClick = ::handleDownloadClick
                )
                1 -> SearchScreen(
                    repository = repository,
                    currentTrackId = state.currentTrack?.id,
                    likedIds = likedIds,
                    downloadedIds = downloadedIds,
                    downloadingIds = downloadingIds,
                    onTrackClick = playerController::playQueue,
                    onToggleLike = ::handleToggleLike,
                    onAddToPlaylist = { trackForPlaylist = it },
                    onDownloadClick = ::handleDownloadClick
                )
                2 -> LibraryScreen(
                    libraryRepository = libraryRepository,
                    currentTrackId = state.currentTrack?.id,
                    likedIds = likedIds,
                    downloadedIds = downloadedIds,
                    downloadingIds = downloadingIds,
                    onPlayQueue = playerController::playQueue,
                    onToggleLike = ::handleToggleLike,
                    onAddToPlaylist = { trackForPlaylist = it },
                    onDownloadClick = ::handleDownloadClick,
                    onNotify = ::notify
                )
            }
        }
    }

    if (showFullPlayer && state.currentTrack != null) {
        val currentTrack = state.currentTrack!!
        ModalBottomSheet(
            onDismissRequest = { showFullPlayer = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = Color(0xFF16161C),
            dragHandle = { BottomSheetDefaults.DragHandle(color = Color.Gray) }
        ) {
            FullPlayerContent(
                state = state,
                isLiked = currentTrack.id in likedIds,
                isDownloaded = currentTrack.id in downloadedIds,
                isDownloading = currentTrack.id in downloadingIds,
                onTogglePlay = playerController::togglePlayPause,
                onNext = playerController::next,
                onPrevious = playerController::previous,
                onSeek = playerController::seekTo,
                onToggleLike = { handleToggleLike(currentTrack) },
                onAddToPlaylist = { trackForPlaylist = currentTrack },
                onDownloadClick = { handleDownloadClick(currentTrack) }
            )
        }
    }

    trackForPlaylist?.let { targetTrack ->
        PlaylistPickerSheet(
            track = targetTrack,
            playlists = playlists,
            onDismiss = { trackForPlaylist = null },
            onSelectPlaylist = { playlistId ->
                trackForPlaylist = null
                scope.launch {
                    libraryRepository.addTrackToPlaylist(playlistId, targetTrack)
                    notify("Добавлено в плейлист")
                }
            },
            onCreateAndAdd = { newName ->
                trackForPlaylist = null
                scope.launch {
                    val newId = libraryRepository.createPlaylist(newName)
                    libraryRepository.addTrackToPlaylist(newId, targetTrack)
                    notify("Создан плейлист «$newName» и трек добавлен")
                }
            }
        )
    }
}

@Composable
private fun HomeScreen(
    recentTracks: List<Track>,
    currentTrackId: String?,
    likedIds: Set<String>,
    downloadedIds: Set<String>,
    downloadingIds: Set<String>,
    onPlayQueue: (List<Track>, Int) -> Unit,
    onToggleLike: (Track) -> Unit,
    onAddToPlaylist: (Track) -> Unit,
    onDownloadClick: (Track) -> Unit
) {
    val listToShow = recentTracks.ifEmpty { demoTracks }
    val subtitle = if (recentTracks.isNotEmpty()) "Недавно слушали" else "Демо-треки (начни с Поиска)"

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        item {
            Text(
                text = "VibeMusic",
                color = Color.White,
                fontSize = 26.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 4.dp)
            )
            Text(
                text = subtitle,
                color = AppTextSecondary,
                fontSize = 14.sp,
                modifier = Modifier.padding(bottom = 8.dp)
            )
        }
        itemsIndexed(listToShow, key = { idx, t -> "${t.id}_$idx" }) { index, track ->
            TrackItemRow(
                track = track,
                isCurrent = track.id == currentTrackId,
                isLiked = track.id in likedIds,
                isDownloaded = track.id in downloadedIds,
                isDownloading = track.id in downloadingIds,
                onClick = { onPlayQueue(listToShow, index) },
                onToggleLike = { onToggleLike(track) },
                onAddToPlaylist = { onAddToPlaylist(track) },
                onDownloadClick = { onDownloadClick(track) }
            )
        }
    }
}

@Composable
private fun MiniPlayerBar(
    track: Track,
    state: PlayerUiState,
    onTogglePlay: () -> Unit,
    onClick: () -> Unit
) {
    val progress = if (state.durationMs > 0) {
        (state.positionMs.toFloat() / state.durationMs.toFloat()).coerceIn(0f, 1f)
    } else 0f

    Column(
        modifier = Modifier
            .padding(horizontal = 8.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(Color(0xFF23232B))
            .clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            AsyncImage(
                model = track.artworkUrl,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(8.dp))
            )
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = track.title,
                    color = Color.White,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = track.artist,
                    color = AppTextSecondary,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            if (state.isBuffering) {
                CircularProgressIndicator(
                    modifier = Modifier.size(24.dp),
                    color = AppAccent,
                    strokeWidth = 2.dp
                )
            } else {
                IconButton(onClick = onTogglePlay) {
                    Icon(
                        imageVector = if (state.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(28.dp)
                    )
                }
            }
        }
        LinearProgressIndicator(
            progress = { progress },
            modifier = Modifier
                .fillMaxWidth()
                .height(2.dp),
            color = AppAccent,
            trackColor = Color(0xFF3A3A44)
        )
    }
}

@Composable
private fun FullPlayerContent(
    state: PlayerUiState,
    isLiked: Boolean,
    isDownloaded: Boolean,
    isDownloading: Boolean,
    onTogglePlay: () -> Unit,
    onNext: () -> Unit,
    onPrevious: () -> Unit,
    onSeek: (Long) -> Unit,
    onToggleLike: () -> Unit,
    onAddToPlaylist: () -> Unit,
    onDownloadClick: () -> Unit
) {
    val track = state.currentTrack ?: return
    val duration = state.durationMs.coerceAtLeast(1L)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(
                Brush.verticalGradient(listOf(Color(0xFF252834), Color(0xFF111115)))
            )
            .padding(horizontal = 24.dp, vertical = 14.dp)
            .navigationBarsPadding(),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        AsyncImage(
            model = track.artworkUrl,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1f)
                .clip(RoundedCornerShape(20.dp))
                .background(Color.DarkGray)
        )
        Spacer(Modifier.height(20.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = track.title,
                    color = Color.White,
                    fontSize = 21.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(Modifier.height(2.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    ColoredSourceBadge(track.source)
                    Text(
                        text = track.artist,
                        color = AppTextSecondary,
                        fontSize = 14.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            IconButton(onClick = onToggleLike) {
                Icon(
                    imageVector = if (isLiked) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                    contentDescription = "Лайк",
                    tint = if (isLiked) AppAccent else Color.White,
                    modifier = Modifier.size(28.dp)
                )
            }
        }
        Spacer(Modifier.height(12.dp))
        Slider(
            value = state.positionMs.coerceIn(0L, duration).toFloat(),
            onValueChange = { onSeek(it.toLong()) },
            valueRange = 0f..duration.toFloat(),
            colors = SliderDefaults.colors(
                thumbColor = Color.White,
                activeTrackColor = AppAccent,
                inactiveTrackColor = Color(0xFF3E3E48)
            )
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(formatTrackTime(state.positionMs), color = AppTextSecondary, fontSize = 12.sp)
            Text(formatTrackTime(state.durationMs), color = AppTextSecondary, fontSize = 12.sp)
        }
        Spacer(Modifier.height(12.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            IconButton(onClick = onAddToPlaylist) {
                Icon(
                    Icons.Rounded.PlaylistAdd,
                    contentDescription = "В плейлист",
                    tint = AppTextSecondary,
                    modifier = Modifier.size(26.dp)
                )
            }
            IconButton(onClick = onPrevious) {
                Icon(Icons.Rounded.SkipPrevious, null, tint = Color.White, modifier = Modifier.size(38.dp))
            }
            Box(
                modifier = Modifier
                    .size(66.dp)
                    .clip(CircleShape)
                    .background(AppAccent)
                    .clickable(onClick = onTogglePlay),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (state.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                    contentDescription = null,
                    tint = Color.Black,
                    modifier = Modifier.size(38.dp)
                )
            }
            IconButton(onClick = onNext) {
                Icon(Icons.Rounded.SkipNext, null, tint = Color.White, modifier = Modifier.size(38.dp))
            }
            IconButton(onClick = onDownloadClick) {
                if (isDownloading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(22.dp),
                        color = AppAccent,
                        strokeWidth = 2.dp
                    )
                } else {
                    Icon(
                        imageVector = if (isDownloaded) Icons.Rounded.DownloadDone else Icons.Rounded.Download,
                        contentDescription = "Офлайн",
                        tint = if (isDownloaded) AppAccent else AppTextSecondary,
                        modifier = Modifier.size(26.dp)
                    )
                }
            }
        }
        Spacer(Modifier.height(16.dp))
    }
}

@Composable
private fun navItemColors() = NavigationBarItemDefaults.colors(
    selectedIconColor = AppAccent,
    selectedTextColor = AppAccent,
    unselectedIconColor = AppTextSecondary,
    unselectedTextColor = AppTextSecondary,
    indicatorColor = Color(0xFF22222A)
)
