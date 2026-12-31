package com.vibe.music.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vibe.music.model.Track
import com.vibe.music.source.MusicRepository
import com.vibe.music.source.SearchFilter
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

@Composable
fun SearchScreen(
    repository: MusicRepository,
    currentTrackId: String?,
    likedIds: Set<String>,
    downloadedIds: Set<String>,
    downloadingIds: Set<String>,
    onTrackClick: (List<Track>, Int) -> Unit,
    onToggleLike: (Track) -> Unit,
    onAddToPlaylist: (Track) -> Unit,
    onDownloadClick: (Track) -> Unit
) {
    var query by remember { mutableStateOf("") }
    var selectedFilter by remember { mutableStateOf(SearchFilter.ALL) }
    var results by remember { mutableStateOf<List<Track>>(emptyList()) }
    var isLoading by remember { mutableStateOf(false) }
    var errorText by remember { mutableStateOf<String?>(null) }
    var hasSearched by remember { mutableStateOf(false) }

    val scope = rememberCoroutineScope()
    val focusManager = LocalFocusManager.current
    var searchJob by remember { mutableStateOf<Job?>(null) }

    fun triggerSearch(newFilter: SearchFilter = selectedFilter) {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) return
        focusManager.clearFocus()
        searchJob?.cancel()
        searchJob = scope.launch {
            isLoading = true
            errorText = null
            hasSearched = true
            runCatching { repository.search(trimmed, newFilter) }
                .onSuccess { list -> results = list }
                .onFailure { err ->
                    results = emptyList()
                    errorText = "Ошибка поиска: ${err.localizedMessage ?: "проверь соединение"}"
                }
            isLoading = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp, vertical = 12.dp)
    ) {
        Text(
            text = "Поиск",
            color = Color.White,
            fontSize = 26.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(bottom = 12.dp)
        )

        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Трек, артист или ремикс...", color = AppTextSecondary) },
            singleLine = true,
            leadingIcon = { Icon(Icons.Rounded.Search, null, tint = AppTextSecondary) },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = {
                        query = ""
                        results = emptyList()
                        hasSearched = false
                        errorText = null
                    }) {
                        Icon(Icons.Rounded.Close, null, tint = AppTextSecondary)
                    }
                }
            },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { triggerSearch() }),
            shape = RoundedCornerShape(14.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = AppCardDark,
                unfocusedContainerColor = AppCardDark,
                focusedBorderColor = AppAccent,
                unfocusedBorderColor = Color(0xFF2D2D36),
                focusedTextColor = Color.White,
                unfocusedTextColor = Color.White
            )
        )

        Spacer(Modifier.height(10.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            SearchFilter.entries.forEach { filter ->
                FilterChip(
                    selected = filter == selectedFilter,
                    onClick = {
                        selectedFilter = filter
                        if (query.isNotBlank()) triggerSearch(filter)
                    },
                    label = { Text(filter.label) },
                    colors = FilterChipDefaults.filterChipColors(
                        containerColor = AppCardDark,
                        labelColor = Color.White,
                        selectedContainerColor = AppAccent,
                        selectedLabelColor = Color.Black
                    )
                )
            }
        }

        Spacer(Modifier.height(10.dp))

        when {
            isLoading -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = AppAccent)
                }
            }
            errorText != null -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text(text = errorText!!, color = Color(0xFFFF6B6B), fontSize = 14.sp)
                }
            }
            hasSearched && results.isEmpty() -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("Ничего не найдено", color = AppTextSecondary, fontSize = 15.sp)
                }
            }
            !hasSearched -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text(
                        text = "Введи название трека и нажми Поиск на клавиатуре",
                        color = AppTextSecondary,
                        fontSize = 14.sp
                    )
                }
            }
            else -> {
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(bottom = 16.dp)
                ) {
                    itemsIndexed(results, key = { idx, item -> "${item.id}_$idx" }) { index, track ->
                        TrackItemRow(
                            track = track,
                            isCurrent = track.id == currentTrackId,
                            isLiked = track.id in likedIds,
                            isDownloaded = track.id in downloadedIds,
                            isDownloading = track.id in downloadingIds,
                            onClick = { onTrackClick(results, index) },
                            onToggleLike = { onToggleLike(track) },
                            onAddToPlaylist = { onAddToPlaylist(track) },
                            onDownloadClick = { onDownloadClick(track) }
                        )
                    }
                }
            }
        }
    }
}
