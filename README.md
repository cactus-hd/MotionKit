# Motion Kit — Flutter edition

Native Flutter foundation for the Motion Kit 4.5.0 web project. This edition is local-first and does not use a WebView.

## What is included

- Home, Templates, Projects and Settings sections.
- Motion Editor with all 12 named reveal modes, a shared `CustomPainter` preview/render path, timeline seeking, image ordering, text/canvas/timing controls, four-way compare, undo/redo and local autosave.
- Still-image, GIF and MP4 export for motion compositions.
- Video Studio foundation with media import, clip ordering, trim in/out, midpoint split, speed, soundtrack, volume, text overlay, filter presets, aspect ratios and local MP4 render/concatenation.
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
    video_studio_screen.dart
  services/project_store.dart
  widgets/
    motion_preview.dart
    motion_ui.dart
assets/images/
```

## Backup formats

- `.motionkit`: ZIP archive containing `project.json` and referenced files under `media/`.
- `.wcap`: browser backup format (`word-capsule-project`, version 1). Image and background data URLs are imported into the app's private media folder.
- `.json`: this Flutter edition's JSON project representation. Older JSON files that only contain paths can only restore media that is still reachable at those paths.

The importer currently caps a selected backup at 140 MB. ZIP backup creation/restoration reads file content into memory, so very large video projects may need a streaming archive implementation before production use.

## Important implementation notes

This is a native migration foundation, not a claim of pixel-perfect parity with the browser renderer. Layouts and interaction flows have been recreated for phone-sized screens, and the 12 reveal modes share one Flutter painter for preview and frame capture. The painter is an approximation of the web Canvas renderer; individual masks, Arabic typography, per-word color, per-photo framing, and fine timing/easing details still need visual comparison against reference frames.

The original Ravi font files are not included in the supplied web ZIP. The app currently uses Figtree through `google_fonts` plus the device's fallback fonts for Arabic-script text. Bundle licensed font files locally before a deterministic offline/store release. The original project can also contain a custom font; its binary is retained in imported project metadata, but custom-font application is not wired into the Flutter painter yet.

The video editor is an initial mobile implementation. It does not yet reproduce the browser editor's full transition, waveform, multi-layer/keyframe and per-clip effect system. The preview filter treatment is simplified compared with final FFmpeg processing. Motion MP4 output currently uses the MPEG-4 Part 2 encoder rather than H.264. The selected `ffmpeg_kit_flutter_new_full` package is the Full (non-GPL-codec) variant; verify the exact codec set, package license obligations and distribution terms for every target before release.

Check the Android runner and plugin setup with `flutter analyze`, `flutter test` and a debug build before distributing the app. A successful debug run does not replace release signing, codec/license checks, or iOS-specific validation.
