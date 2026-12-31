package com.vibe.music.source

import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.localization.Localization
import java.util.Locale

object NewPipeInitializer {

    @Volatile
    private var initialized = false

    fun ensureInitialized() {
        if (initialized) return
        synchronized(this) {
            if (!initialized) {
                NewPipe.init(OkHttpDownloader(), Localization.fromLocale(Locale.getDefault()))
                initialized = true
            }
        }
    }
}
