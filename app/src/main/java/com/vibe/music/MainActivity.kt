package com.vibe.music

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import com.vibe.music.data.AppDatabase
import com.vibe.music.data.LibraryRepository
import com.vibe.music.player.PlayerController
import com.vibe.music.source.MusicRepository
import com.vibe.music.ui.PlayerApp

class MainActivity : ComponentActivity() {
    private lateinit var repository: MusicRepository
    private lateinit var libraryRepository: LibraryRepository
    private lateinit var playerController: PlayerController

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
        )
        val db = AppDatabase.getInstance(applicationContext)
        repository = MusicRepository()
        libraryRepository = LibraryRepository(applicationContext, db.musicDao(), repository)
        playerController = PlayerController(applicationContext, repository, libraryRepository)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme()) {
                PlayerApp(
                    playerController = playerController,
                    repository = repository,
                    libraryRepository = libraryRepository
                )
            }
        }
    }

    override fun onDestroy() {
        playerController.release()
        super.onDestroy()
    }
}
