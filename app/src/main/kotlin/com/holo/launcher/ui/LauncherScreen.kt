package com.holo.launcher.ui

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.ui.zIndex
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import com.holo.launcher.DrawerItem
import com.holo.launcher.LaunchRequest
import com.holo.launcher.LauncherViewModel
import com.holo.launcher.data.AppEntry
import com.holo.launcher.data.Folder
import kotlin.math.abs
import com.holo.launcher.data.Arrangement as Arr

/** Mutable holder so screen bounds are readable at draw time without recomposition. */
private class BoundsHolder {
    var rect: Rect = Rect.Zero
    var positioned = false
}

private data class NameRequest(val title: String, val initial: String, val onConfirm: (String) -> Unit)

@Composable
fun LauncherScreen(vm: LauncherViewModel, onLaunch: (AppEntry) -> Unit) {
    val gridState = rememberLazyGridState()
    val viewportH = LocalWindowInfo.current.containerSize.height.toFloat()
    var naming by remember { mutableStateOf<NameRequest?>(null) }
    val items = remember(vm.apps, vm.folders, vm.arrangement, vm.query, vm.usage, vm.customOrder) { vm.items() }

    BackHandler(vm.openFolderId != null || vm.query.isNotEmpty()) {
        if (vm.openFolderId != null) vm.openFolderId = null else vm.query = ""
    }

    var dragCenter by remember { mutableStateOf(Offset.Zero) }
    var dragMoved by remember { mutableStateOf(false) }
    val customMode = vm.arrangement == Arr.CUSTOM && vm.query.isEmpty()

    val open: (AppEntry, Rect) -> Unit = { app, bounds ->
        if (vm.launch == null) vm.launch = LaunchRequest(app, bounds)
    }

    Box(Modifier.fillMaxSize()) {
        HoloBackground(Modifier.fillMaxSize())
        Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.systemBars)) {
            TopBar(vm)
            LazyVerticalGrid(
                columns = GridCells.Fixed(vm.columns),
                state = gridState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(12.dp),
            ) {
                items(items, key = { it.key }, span = {
                    if (it is DrawerItem.Header) GridItemSpan(maxLineSpan) else GridItemSpan(1)
                }) { item ->
                    when (item) {
                        is DrawerItem.Header -> Text(
                            item.title.uppercase(), color = Neon, fontSize = 12.sp, fontWeight = FontWeight.Bold,
                            letterSpacing = 3.sp, modifier = Modifier.padding(start = 8.dp, top = 16.dp, bottom = 4.dp),
                        )
                        is DrawerItem.App -> {
                            val key = item.key
                            val dragMod = if (!customMode) Modifier else Modifier
                                .then(
                                    if (vm.draggingKey == key) Modifier.zIndex(1f).graphicsLayer {
                                        val info = gridState.layoutInfo.visibleItemsInfo.firstOrNull { it.key == key }
                                        if (info != null) {
                                            translationX = dragCenter.x - (info.offset.x + info.size.width / 2f)
                                            translationY = dragCenter.y - (info.offset.y + info.size.height / 2f)
                                        }
                                    } else Modifier.animateItem(),
                                )
                                .pointerInput(key) {
                                    detectDragGesturesAfterLongPress(
                                        onDragStart = {
                                            gridState.layoutInfo.visibleItemsInfo.firstOrNull { it.key == key }?.let {
                                                dragCenter = Offset(it.offset.x + it.size.width / 2f, it.offset.y + it.size.height / 2f)
                                            }
                                            dragMoved = false
                                            vm.draggingKey = key
                                        },
                                        onDrag = { change, amount ->
                                            change.consume()
                                            dragCenter += amount
                                            dragMoved = true
                                            val target = gridState.layoutInfo.visibleItemsInfo.firstOrNull {
                                                val k = it.key as? String
                                                k != null && k != key && k.startsWith("a:") &&
                                                    dragCenter.x >= it.offset.x && dragCenter.x < it.offset.x + it.size.width &&
                                                    dragCenter.y >= it.offset.y && dragCenter.y < it.offset.y + it.size.height
                                            }
                                            (target?.key as? String)?.let {
                                                vm.moveInCustom(item.entry.packageName, it.removePrefix("a:"))
                                            }
                                        },
                                        onDragEnd = {
                                            // A long-press without movement opens the context menu.
                                            if (!dragMoved) vm.menuApp = item.entry
                                            vm.draggingKey = null
                                        },
                                        onDragCancel = { vm.draggingKey = null },
                                    )
                                }
                            Tile3D(gridState, viewportH, item.entry.label,
                                modifier = dragMod,
                                onClick = { b -> open(item.entry, b) },
                                onLongClick = if (customMode) null else ({ vm.menuApp = item.entry }),
                            ) { AppIcon(item.entry, 60.dp) }
                        }
                        is DrawerItem.FolderTile -> Tile3D(gridState, viewportH, item.folder.name,
                            onClick = { vm.openFolderId = item.folder.id },
                            onLongClick = { vm.menuFolder = item.folder },
                        ) { FolderIcon(item.previews) }
                    }
                }
            }
        }

        vm.openFolder?.let { folder ->
            FolderPanel(
                folder = folder,
                apps = vm.appsOf(folder),
                onClose = { vm.openFolderId = null },
                onOpen = open,
                onLongPress = { vm.menuApp = it },
                onRename = {
                    naming = NameRequest("Rename folder", folder.name) { vm.renameFolder(folder.id, it) }
                },
            )
        }

        vm.launch?.let { req -> LaunchOverlay(req) { onLaunch(req.app) } }
    }

    vm.menuApp?.let { app -> AppMenu(vm, app, onNewFolder = {
        naming = NameRequest("New folder", "") { vm.createFolder(it, app.packageName) }
    }) }

    vm.menuFolder?.let { folder ->
        AlertDialog(
            onDismissRequest = { vm.menuFolder = null },
            title = { Text(folder.name) },
            text = {
                Column {
                    TextButton({
                        vm.menuFolder = null
                        naming = NameRequest("Rename folder", folder.name) { vm.renameFolder(folder.id, it) }
                    }) { Text("Rename") }
                    TextButton({ vm.deleteFolder(folder.id); vm.menuFolder = null }) { Text("Dissolve folder") }
                }
            },
            confirmButton = { TextButton({ vm.menuFolder = null }) { Text("Close") } },
        )
    }

    if (vm.usagePrompt) {
        val ctx = LocalContext.current
        AlertDialog(
            onDismissRequest = { vm.usagePrompt = false },
            title = { Text("Usage access needed") },
            text = { Text("To sort by most used, allow Holo Launcher under Usage access. Until then apps are shown A → Z.") },
            confirmButton = {
                TextButton({
                    vm.usagePrompt = false
                    ctx.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS,
                        Uri.fromParts("package", ctx.packageName, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }) { Text("Open settings") }
            },
            dismissButton = { TextButton({ vm.usagePrompt = false }) { Text("Not now") } },
        )
    }

    naming?.let { req ->
        var text by remember(req) { mutableStateOf(req.initial) }
        AlertDialog(
            onDismissRequest = { naming = null },
            title = { Text(req.title) },
            text = {
                OutlinedTextField(text, { text = it }, singleLine = true,
                    keyboardOptions = KeyboardOptions.Default)
            },
            confirmButton = { TextButton({ req.onConfirm(text); naming = null }) { Text("OK") } },
            dismissButton = { TextButton({ naming = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun TopBar(vm: LauncherViewModel) {
    var menu by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        OutlinedTextField(
            value = vm.query,
            onValueChange = { vm.query = it },
            modifier = Modifier.weight(1f),
            singleLine = true,
            placeholder = { Text("Search apps") },
            leadingIcon = { Icon(Icons.Default.Search, null) },
            shape = RoundedCornerShape(28.dp),
        )
        Box {
            IconButton({ menu = true }) { Icon(Icons.Default.Tune, "Arrange") }
            DropdownMenu(menu, { menu = false }) {
                Text("ARRANGE", Modifier.padding(horizontal = 16.dp, vertical = 4.dp), color = Neon, fontSize = 11.sp)
                Arr.entries.forEach { a ->
                    DropdownMenuItem(
                        text = { Text(a.title) },
                        trailingIcon = { if (a == vm.arrangement) Icon(Icons.Default.Check, null) },
                        onClick = { vm.setArrangement(a); menu = false },
                    )
                }
                HorizontalDivider()
                Text("COLUMNS", Modifier.padding(horizontal = 16.dp, vertical = 4.dp), color = Neon, fontSize = 11.sp)
                listOf(3, 4, 5).forEach { c ->
                    DropdownMenuItem(
                        text = { Text("$c columns") },
                        trailingIcon = { if (c == vm.columns) Icon(Icons.Default.Check, null) },
                        onClick = { vm.setColumns(c); menu = false },
                    )
                }
                HorizontalDivider()
                DropdownMenuItem(
                    text = { Text("Show system apps") },
                    trailingIcon = { Switch(vm.showSystem, { vm.setShowSystem(it) }) },
                    onClick = { vm.setShowSystem(!vm.showSystem) },
                )
            }
        }
    }
}

/**
 * Grid cell that tilts and shrinks away from the screen's vertical centre, giving the
 * drawer a curved, cylindrical depth as it scrolls.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Tile3D(
    state: LazyGridState,
    viewportH: Float,
    label: String,
    onClick: (Rect) -> Unit,
    onLongClick: (() -> Unit)?,
    modifier: Modifier = Modifier,
    icon: @Composable () -> Unit,
) {
    val holder = remember { BoundsHolder() }
    val camera = with(LocalDensity.current) { 16.dp.toPx() }
    Column(
        modifier
            .padding(vertical = 8.dp)
            .onGloballyPositioned { holder.rect = it.boundsInRoot(); holder.positioned = true }
            .graphicsLayer {
                // Reading scroll state subscribes this layer to scroll changes.
                state.firstVisibleItemScrollOffset; state.firstVisibleItemIndex
                val t = if (holder.positioned && viewportH > 0f)
                    ((holder.rect.center.y - viewportH / 2) / (viewportH / 2)).coerceIn(-1f, 1f) else 0f
                rotationX = -t * 40f
                val s = 1f - 0.18f * abs(t)
                scaleX = s; scaleY = s
                alpha = 1f - 0.35f * abs(t)
                cameraDistance = camera
            }
            .combinedClickable(onLongClick = onLongClick) { onClick(holder.rect) },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        icon()
        Text(label, Modifier.padding(top = 6.dp), fontSize = 11.sp, maxLines = 1,
            overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center, color = Color.White)
    }
}

private val glowShape = RoundedCornerShape(18.dp)

@Composable
private fun AppIcon(app: AppEntry, size: androidx.compose.ui.unit.Dp) {
    Image(
        app.icon, app.label,
        Modifier.size(size)
            .shadow(14.dp, glowShape, ambientColor = Neon, spotColor = Neon)
            .border(1.dp, Neon.copy(alpha = 0.4f), glowShape),
    )
}

@Composable
private fun FolderIcon(previews: List<AppEntry>) {
    Box(
        Modifier.size(60.dp)
            .shadow(14.dp, glowShape, ambientColor = Violet, spotColor = Violet)
            .background(Brush.linearGradient(listOf(Violet.copy(0.35f), Neon.copy(0.2f))), glowShape)
            .border(1.dp, Violet.copy(alpha = 0.7f), glowShape)
            .padding(5.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            previews.chunked(2).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                    row.forEach { Image(it.icon, null, Modifier.size(23.dp)) }
                }
            }
        }
    }
}

@Composable
private fun FolderPanel(
    folder: Folder,
    apps: List<AppEntry>,
    onClose: () -> Unit,
    onOpen: (AppEntry, Rect) -> Unit,
    onLongPress: (AppEntry) -> Unit,
    onRename: () -> Unit,
) {
    val enter = remember { Animatable(0f) }
    LaunchedEffect(Unit) { enter.animateTo(1f, spring(0.7f, Spring.StiffnessMediumLow)) }
    val camera = with(LocalDensity.current) { 16.dp.toPx() }
    Box(
        Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.6f * enter.value.coerceIn(0f, 1f)))
            .clickable(indication = null, interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, onClick = onClose),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.padding(24.dp)
                .graphicsLayer {
                    val e = enter.value
                    scaleX = lerp(0.6f, 1f, e); scaleY = scaleX
                    rotationX = (1f - e) * 40f
                    alpha = e.coerceIn(0f, 1f)
                    cameraDistance = camera
                }
                .shadow(24.dp, RoundedCornerShape(28.dp), ambientColor = Violet, spotColor = Neon)
                .background(Color(0xE6101433), RoundedCornerShape(28.dp))
                .border(1.dp, Neon.copy(alpha = 0.5f), RoundedCornerShape(28.dp))
                .clickable(indication = null, interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }) {}
                .padding(16.dp),
        ) {
            Text(folder.name, Modifier.clickable(onClick = onRename).padding(8.dp),
                fontSize = 20.sp, fontWeight = FontWeight.Bold, color = Neon)
            LazyVerticalGrid(GridCells.Fixed(4), Modifier.heightIn(max = 420.dp)) {
                items(apps, key = { it.packageName }) { app ->
                    val holder = remember { BoundsHolder() }
                    Column(
                        Modifier.padding(6.dp)
                            .onGloballyPositioned { holder.rect = it.boundsInRoot() }
                            .combinedClickable(onLongClick = { onLongPress(app) }) { onOpen(app, holder.rect) },
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        AppIcon(app, 52.dp)
                        Text(app.label, Modifier.padding(top = 4.dp), fontSize = 10.sp, maxLines = 1,
                            overflow = TextOverflow.Ellipsis, color = Color.White)
                    }
                }
            }
        }
    }
}

/**
 * Expands from the tapped icon's bounds to fill the screen, tilting up toward the viewer
 * (rotationX 35° → 0°) while the icon zooms past the camera, then hands off to [onFullyOpen].
 */
@Composable
private fun LaunchOverlay(req: LaunchRequest, onFullyOpen: () -> Unit) {
    val progress = remember(req) { Animatable(0f) }
    val camera = with(LocalDensity.current) { 12.dp.toPx() }
    LaunchedEffect(req) {
        progress.animateTo(1f, tween(380, easing = FastOutSlowInEasing))
        onFullyOpen()
    }
    val b = req.bounds
    val screenW = LocalWindowInfo.current.containerSize.width.toFloat()
    val screenH = LocalWindowInfo.current.containerSize.height.toFloat()
    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier.fillMaxSize()
                .graphicsLayer {
                    val f = progress.value
                    scaleX = lerp(b.width / size.width, 1f, f)
                    scaleY = lerp(b.height / size.height, 1f, f)
                    translationX = lerp(b.center.x - size.width / 2, 0f, f)
                    translationY = lerp(b.center.y - size.height / 2, 0f, f)
                    rotationX = (1f - f) * 35f
                    cameraDistance = camera
                    shape = RoundedCornerShape((lerp(18.dp.toPx(), 0f, f)))
                    clip = true
                }
                .background(Brush.radialGradient(listOf(Neon.copy(0.35f), Violet.copy(0.5f), Void))),
        )
        Image(
            req.app.icon, null,
            Modifier.size(with(LocalDensity.current) { b.width.toDp() })
                .align(Alignment.TopStart)
                .graphicsLayer {
                    val f = progress.value
                    val s = lerp(1f, 9f, f)
                    scaleX = s; scaleY = s
                    translationX = lerp(b.left, screenW / 2 - size.width / 2, f)
                    translationY = lerp(b.top, screenH / 2 - size.height / 2, f)
                    alpha = (1f - f * f * f)
                },
        )
    }
}

@Composable
private fun AppMenu(vm: LauncherViewModel, app: AppEntry, onNewFolder: () -> Unit) {
    val ctx = LocalContext.current
    val dismiss = { vm.menuApp = null }
    val current = vm.folderOf(app.packageName)
    AlertDialog(
        onDismissRequest = dismiss,
        title = { Text(app.label) },
        text = {
            Column {
                vm.folders.filter { it.id != current?.id }.forEach { f ->
                    TextButton({ vm.moveToFolder(app.packageName, f.id); dismiss() }) { Text("Add to \"${f.name}\"") }
                }
                TextButton({ dismiss(); onNewFolder() }) { Text("New folder…") }
                if (current != null) {
                    TextButton({ vm.moveToFolder(app.packageName, null); dismiss() }) { Text("Remove from folder") }
                }
                TextButton({
                    ctx.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", app.packageName, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    dismiss()
                }) { Text("App info") }
                TextButton({
                    ctx.startActivity(Intent(Intent.ACTION_DELETE, Uri.fromParts("package", app.packageName, null))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    dismiss()
                }) { Text("Uninstall") }
            }
        },
        confirmButton = { TextButton(dismiss) { Text("Close") } },
    )
}
