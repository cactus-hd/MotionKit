# Motion Kit — Mobile

A native, local-first Flutter studio for animated typography and photo reveals. Motion Kit creates motion compositions; it is not a video or audio clip editor.

## What is included

- Home, Templates and Projects sections.
- Motion Editor with 12 reveal modes, a shared `CustomPainter` preview/render path, timeline seeking, image ordering, text/canvas/timing controls, four-way compare, undo/redo and local autosave.
- Per-project custom TrueType (`.ttf`) and OpenType (`.otf`) font import.
- Still-image, GIF and MP4 export for motion compositions.
- Local project/media storage and portable `.motionkit` ZIP backups that include referenced media.
- Import compatibility for the browser app's version-1 `.wcap` JSON backup envelope, including embedded photo and background data URLs.

## Run on Android

```bash
flutter pub get
flutter run -d <android-device-id>
```

Requirements:

- Flutter `3.41` or newer (the selected FFmpeg package requires it), with Dart `3.11.0` or newer.
- The Android runner project is included in `android/`.
- Android Studio + Android SDK for Android builds.

To generate an iOS runner, use macOS with Xcode and run `flutter create --platforms=ios --project-name motion_kit_flutter .`.

Build commands after platform generation:

```bash
flutter build apk --release
flutter build appbundle --release
flutter build ios --release
```

For iOS, make sure `NSPhotoLibraryUsageDescription` is present in `ios/Runner/Info.plist` after generating the runner. Review the permissions and native setup required by every plugin before store submission.

## Project structure

```text
lib/
  main.dart
  models/motion_project.dart
  screens/
    home_shell.dart
    motion_editor_screen.dart
  services/project_store.dart
  services/motion_font_service.dart
  widgets/
    motion_preview.dart
    motion_ui.dart
assets/images/
```

## Backup formats

- `.motionkit`: ZIP archive containing `project.json` and referenced files under `media/`.
- `.wcap`: browser backup format (`word-capsule-project`, version 1). Image and background data URLs are imported into the app's private media folder.
- `.json`: this Flutter edition's JSON project representation. Older JSON files that only contain paths can only restore media that is still reachable at those paths.

The importer currently caps a selected backup at 140 MB. ZIP backup creation/restoration reads file content into memory, so very large photo projects may need a streaming archive implementation before production use.

## Important implementation notes

The 12 reveal modes share one Flutter painter for preview and frame capture. The painter is an approximation of the web Canvas renderer; Arabic typography, per-word color, per-photo framing, and fine timing/easing details still need visual comparison against reference frames.

The interface theme and new motion projects use Figtree by default; project-specific TTF/OTF fonts can be imported and are stored with their project. The selected `ffmpeg_kit_flutter_new_full` package is the Full (non-GPL-codec) variant; verify the exact codec set, package license obligations and distribution terms for every target before release.

Check the Android runner and plugin setup with `flutter analyze`, `flutter test` and a debug build before distributing the app. A successful debug run does not replace release signing, codec/license checks, or iOS-specific validation.
