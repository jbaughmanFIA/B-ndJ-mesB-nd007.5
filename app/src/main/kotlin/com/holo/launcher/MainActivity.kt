package com.holo.launcher

import android.app.ActivityOptions
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.holo.launcher.data.AppEntry
import com.holo.launcher.ui.HoloTheme
import com.holo.launcher.ui.LauncherScreen

class MainActivity : ComponentActivity() {
    private val vm: LauncherViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            HoloTheme {
                LauncherScreen(vm, onLaunch = ::launchApp)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        vm.launch = null
        vm.refresh()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Home button pressed while already on the launcher: collapse overlays.
        if (intent.hasCategory(Intent.CATEGORY_HOME)) {
            vm.openFolderId = null
            vm.query = ""
        }
    }

    private fun launchApp(app: AppEntry) {
        val intent = Intent(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .setComponent(app.component)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        val opts = ActivityOptions.makeCustomAnimation(this, android.R.anim.fade_in, android.R.anim.fade_out)
        runCatching { startActivity(intent, opts.toBundle()) }.onFailure { vm.launch = null }
    }
}
