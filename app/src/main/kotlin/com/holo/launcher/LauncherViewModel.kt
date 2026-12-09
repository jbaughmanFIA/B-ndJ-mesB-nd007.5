package com.holo.launcher

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Rect
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.holo.launcher.data.AppEntry
import com.holo.launcher.data.AppRepository
import com.holo.launcher.data.Arrangement
import com.holo.launcher.data.Folder
import com.holo.launcher.data.LauncherStore
import com.holo.launcher.data.UsageRepository
import kotlinx.coroutines.launch
import java.util.UUID

sealed interface DrawerItem {
    val key: String
    data class Header(val title: String) : DrawerItem { override val key get() = "h:$title" }
    data class App(val entry: AppEntry) : DrawerItem { override val key get() = "a:${entry.packageName}" }
    data class FolderTile(val folder: Folder, val previews: List<AppEntry>) : DrawerItem {
        override val key get() = "f:${folder.id}"
    }
}

data class LaunchRequest(val app: AppEntry, val bounds: Rect)

class LauncherViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = AppRepository(app)
    private val store = LauncherStore(app)
    private val usageRepo = UsageRepository(app)

    var apps by mutableStateOf<List<AppEntry>>(emptyList()); private set
    var folders by mutableStateOf(store.folders); private set
    var arrangement by mutableStateOf(store.arrangement); private set
    var columns by mutableStateOf(store.columns); private set
    var showSystem by mutableStateOf(store.showSystem); private set
    var query by mutableStateOf("")
    var openFolderId by mutableStateOf<String?>(null)
    var menuApp by mutableStateOf<AppEntry?>(null)
    var menuFolder by mutableStateOf<Folder?>(null)
    var usage by mutableStateOf<Map<String, Long>>(emptyMap()); private set
    var customOrder by mutableStateOf(store.customOrder); private set
    var usagePrompt by mutableStateOf(false)
    var draggingKey by mutableStateOf<String?>(null)
    var launch by mutableStateOf<LaunchRequest?>(null)

    fun refresh() = viewModelScope.launch {
        apps = repo.load(showSystem)
        usage = usageRepo.load()
        // Drop folder members that were uninstalled.
        val installed = apps.map { it.packageName }.toSet()
        updateFolders(folders.map { f -> f.copy(apps = f.apps.filter { it in installed }) })
    }

    fun hasUsageAccess() = usageRepo.hasAccess()

    fun setArrangement(a: Arrangement) {
        arrangement = a; store.arrangement = a
        if (a == Arrangement.MOST_USED && !hasUsageAccess()) usagePrompt = true
    }

    /** Package names of loose (non-folder) apps in custom order; unseen apps follow A-Z. */
    fun customOrdered(): List<String> {
        val inFolders = folders.flatMap { it.apps }.toSet()
        val loose = apps.filter { it.packageName !in inFolders }
        val rank = customOrder.withIndex().associate { it.value to it.index }
        return loose.sortedWith(compareBy({ rank[it.packageName] ?: Int.MAX_VALUE }, { it.label.lowercase() }))
            .map { it.packageName }
    }

    /** Moves [pkg] to the slot currently held by [target]. */
    fun moveInCustom(pkg: String, target: String) {
        val list = customOrdered().toMutableList()
        val to = list.indexOf(target)
        if (to < 0 || !list.remove(pkg)) return
        list.add(to, pkg)
        customOrder = list
        store.customOrder = list
    }
    fun setColumns(c: Int) { columns = c; store.columns = c }
    fun setShowSystem(v: Boolean) { showSystem = v; store.showSystem = v; refresh() }

    val openFolder: Folder? get() = folders.firstOrNull { it.id == openFolderId }

    fun appsOf(folder: Folder): List<AppEntry> =
        folder.apps.mapNotNull { pkg -> apps.firstOrNull { it.packageName == pkg } }

    fun folderOf(pkg: String): Folder? = folders.firstOrNull { pkg in it.apps }

    fun createFolder(name: String, firstApp: String) {
        moveToFolder(firstApp, null)
        updateFolders(folders + Folder(UUID.randomUUID().toString(), name.ifBlank { "Folder" }, listOf(firstApp)))
    }

    fun moveToFolder(pkg: String, folderId: String?) {
        updateFolders(folders.map { f ->
            val without = f.apps - pkg
            if (f.id == folderId) f.copy(apps = without + pkg) else f.copy(apps = without)
        })
    }

    fun renameFolder(id: String, name: String) =
        updateFolders(folders.map { if (it.id == id) it.copy(name = name.ifBlank { it.name }) else it })

    fun deleteFolder(id: String) {
        if (openFolderId == id) openFolderId = null
        updateFolders(folders.filterNot { it.id == id })
    }

    private fun updateFolders(new: List<Folder>) {
        // Empty folders are removed automatically.
        folders = new.filter { it.apps.isNotEmpty() }
        store.folders = folders
    }

    /** Flat list shown in the drawer for the current query/arrangement. */
    fun items(): List<DrawerItem> {
        val q = query.trim()
        if (q.isNotEmpty()) {
            return apps.filter { it.label.contains(q, ignoreCase = true) }
                .sortedBy { it.label.lowercase() }.map { DrawerItem.App(it) }
        }
        val inFolders = folders.flatMap { it.apps }.toSet()
        val folderTiles = folders
            .sortedBy { it.name.lowercase() }
            .map { DrawerItem.FolderTile(it, appsOf(it).take(4)) }
        val loose = apps.filter { it.packageName !in inFolders }
        val body: List<DrawerItem> = when (arrangement) {
            Arrangement.AZ -> loose.sortedBy { it.label.lowercase() }.map { DrawerItem.App(it) }
            Arrangement.ZA -> loose.sortedByDescending { it.label.lowercase() }.map { DrawerItem.App(it) }
            Arrangement.NEWEST -> loose.sortedByDescending { it.installTime }.map { DrawerItem.App(it) }
            Arrangement.OLDEST -> loose.sortedBy { it.installTime }.map { DrawerItem.App(it) }
            Arrangement.MOST_USED -> loose.sortedWith(
                compareByDescending<AppEntry> { usage[it.packageName] ?: 0L }.thenBy { it.label.lowercase() },
            ).map { DrawerItem.App(it) }
            Arrangement.CUSTOM -> customOrdered().mapNotNull { pkg -> loose.firstOrNull { it.packageName == pkg } }
                .map { DrawerItem.App(it) }
            Arrangement.CATEGORY -> loose.groupBy { it.category }.toSortedMap().flatMap { (cat, list) ->
                listOf<DrawerItem>(DrawerItem.Header(cat)) +
                    list.sortedBy { it.label.lowercase() }.map { DrawerItem.App(it) }
            }
        }
        return folderTiles + body
    }
}
