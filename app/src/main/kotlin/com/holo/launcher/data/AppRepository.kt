package com.holo.launcher.data

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.core.graphics.drawable.toBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class AppEntry(
    val packageName: String,
    val component: ComponentName,
    val label: String,
    val icon: ImageBitmap,
    val installTime: Long,
    val category: String,
)

data class Folder(val id: String, val name: String, val apps: List<String>)

enum class Arrangement(val title: String) {
    AZ("A → Z"),
    ZA("Z → A"),
    NEWEST("Newest first"),
    OLDEST("Oldest first"),
    CATEGORY("By category"),
    MOST_USED("Most used"),
    CUSTOM("Custom (long-press & drag)"),
}

class AppRepository(private val context: Context) {

    /** Launchable apps. Only user-installed (downloaded) apps unless [includeSystem]. */
    suspend fun load(includeSystem: Boolean): List<AppEntry> = withContext(Dispatchers.Default) {
        val pm = context.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        pm.queryIntentActivities(intent, PackageManager.MATCH_ALL)
            .asSequence()
            .filter { it.activityInfo.packageName != context.packageName }
            .filter { includeSystem || !it.activityInfo.applicationInfo.isSystemApp() }
            .distinctBy { it.activityInfo.packageName }
            .map { ri ->
                val info = ri.activityInfo
                val pkgInfo = runCatching { pm.getPackageInfo(info.packageName, 0) }.getOrNull()
                AppEntry(
                    packageName = info.packageName,
                    component = ComponentName(info.packageName, info.name),
                    label = ri.loadLabel(pm).toString(),
                    icon = ri.loadIcon(pm).toBitmap(192, 192).asImageBitmap(),
                    installTime = pkgInfo?.firstInstallTime ?: 0L,
                    category = ApplicationInfo.getCategoryTitle(context, info.applicationInfo.category)
                        ?.toString() ?: "Other",
                )
            }
            .toList()
    }

    private fun ApplicationInfo.isSystemApp() =
        flags and ApplicationInfo.FLAG_SYSTEM != 0 && flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP == 0
}
