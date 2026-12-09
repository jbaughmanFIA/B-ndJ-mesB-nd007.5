# Holo Launcher

A futuristic, 3D-styled Android home launcher (Kotlin + Jetpack Compose) for **Android 15+ (API 35)**.

## Features
- **App drawer** of downloaded (user-installed) apps; toggle "Show system apps" in the Tune menu.
- **3D feel**: neon perspective-grid background; tiles tilt/shrink away from screen centre as you scroll.
- **Zoom-to-open**: tapping an app expands it from its icon toward the viewer to fill the screen, then launches it.
- **Folders**: long-press an app for *New folder…* / *Add to folder* / *Remove from folder*. Tap a folder to open it; long-press to rename or dissolve.
- **Preset arrangements**: A→Z, Z→A, Newest, Oldest, By category, **Most used** (asks for Usage Access), and **Custom** (long-press & drag to reorder; long-press without moving opens the menu); 3/4/5 column density. Choices persist.

## Build
Requires JDK 17 and the Android SDK (platform 35). Open in Android Studio, or run `gradle wrapper` once and then `./gradlew assembleDebug`.
Install, press Home, and choose *Holo Launcher* as the default home app.
