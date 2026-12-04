import 'dart:convert';
import 'dart:io';
import 'package:archive/archive.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';
import '../models/motion_project.dart';
import '../services/project_store.dart';
import '../widgets/motion_ui.dart';
import 'motion_editor_screen.dart';
import 'video_studio_screen.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  final _store = ProjectStore();
  int _tab = 0;
  bool _loading = true;
  List<MotionProject> _projects = [];
  String _query = '';

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  Future<void> _refresh() async {
    final items = await _store.loadAll();
    if (!mounted) return;
    setState(() { _projects = items; _loading = false; });
  }

  MotionProject _newProject({Map<String, dynamic>? recipe, String kind = 'motion'}) {
    final settings = MotionSettings();
    if (recipe != null) {
      settings.animation = recipe['animation'] as String? ?? 'capsule';
      settings.ratio = recipe['ratio'] as String? ?? '1:1';
      settings.background = recipe['bg'] as String? ?? 'grain';
      settings.energy = (recipe['energy'] as num?)?.toDouble() ?? 55;
      settings.detail = (recipe['detail'] as num?)?.toDouble() ?? 45;
      settings.angle = (recipe['angle'] as num?)?.toDouble() ?? 18;
    }
    return MotionProject(
      id: compactId(),
      title: recipe?['name'] as String? ?? (kind == 'video' ? 'Untitled Video' : settings.text),
      createdAt: DateTime.now(), updatedAt: DateTime.now(), settings: settings, kind: kind,
    );
  }

  Future<void> _createMotion({Map<String, dynamic>? recipe}) async {
    final project = _newProject(recipe: recipe);
    await _store.save(project);
    await _open(project);
  }

  Future<void> _createVideo() async {
    final project = _newProject(kind: 'video');
    await _store.save(project);
    await _open(project);
  }

  Future<void> _open(MotionProject project) async {
    if (project.kind == 'video') {
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => VideoStudioScreen(project: project, store: _store)));
    } else {
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => MotionEditorScreen(project: project, store: _store)));
    }
    await _refresh();
  }

  Future<void> _createFromRecipe(Map<String, dynamic> recipe) => _createMotion(recipe: recipe);

  Future<void> _rename(MotionProject project) async {
    final controller = TextEditingController(text: project.title);
    final title = await showDialog<String>(context: context, builder: (dialogContext) => AlertDialog(
      title: const Text('Rename project'),
      content: TextField(controller: controller, autofocus: true, maxLength: 64, decoration: const InputDecoration(hintText: 'Project name')),
      actions: [TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(dialogContext, controller.text.trim()), child: const Text('Save'))],
    ));
    if (title == null || title.isEmpty) return;
    project.title = title;
    await _store.save(project);
    await _refresh();
  }

  Future<void> _duplicate(MotionProject project) async {
    final duplicate = MotionProject(
      id: compactId(), title: '${project.title} Copy', createdAt: DateTime.now(), updatedAt: DateTime.now(),
      settings: project.settings.clone(), photos: List.of(project.photos), kind: project.kind,
      extra: (jsonDecode(jsonEncode(project.extra)) as Map).cast<String, dynamic>(), thumbnailPath: project.thumbnailPath,
    );
    await _store.save(duplicate);
    await _refresh();
  }

  Future<void> _delete(MotionProject project) async {
    final confirm = await showDialog<bool>(context: context, builder: (dialogContext) => AlertDialog(
      title: const Text('Delete project?'),
      content: Text('“${project.title}” will be removed from this device.'),
      actions: [TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(dialogContext, true), style: FilledButton.styleFrom(backgroundColor: const Color(0xFFB93838)), child: const Text('Delete'))],
    ));
    if (confirm == true) { await _store.delete(project.id); await _refresh(); }
  }

  Future<void> _importProject() async {
    try {
      final selected = await FilePicker.pickFile(
        type: FileType.custom,
        allowedExtensions: ['motionkit', 'zip', 'json', 'wcap'],
      );
      if (selected == null) return;
      final size = await selected.length();
      if (size != null && size > 140 * 1024 * 1024) {
        throw const FormatException('Backup is too large to import safely on this device (140 MB limit).');
      }
      final bytes = await selected.readAsBytes();
      if (bytes.isEmpty) throw const FormatException('The selected file is empty.');
      if (bytes.length > 140 * 1024 * 1024) throw const FormatException('Backup is too large to import safely on this device (140 MB limit).');

      MotionProject imported;
      final archive = _tryDecodeArchive(bytes);
      if (archive != null) {
        ArchiveFile? projectFile;
        for (final entry in archive.files) {
          if (entry.isFile && entry.name == 'project.json') { projectFile = entry; break; }
        }
        if (projectFile == null) throw const FormatException('The archive does not contain project.json.');
        final projectBytes = projectFile.content;
        final decoded = jsonDecode(utf8.decode(projectBytes));
        imported = MotionProject.fromJson((decoded as Map).cast<String, dynamic>());

        final restoredMedia = <String, String>{};
        for (final entry in archive.files.where((item) => item.isFile && item.name.startsWith('media/'))) {
          final content = entry.content;
          restoredMedia[entry.name] = await _store.keepBytes(content, fileName: entry.name.split('/').last);
        }
        imported
          ..photos = imported.photos.map((path) => restoredMedia[path] ?? (File(path).existsSync() ? path : '')).where((path) => path.isNotEmpty).toList()
          ..thumbnailPath = imported.thumbnailPath == null ? null : restoredMedia[imported.thumbnailPath!] ?? (File(imported.thumbnailPath!).existsSync() ? imported.thumbnailPath : null);

        final extra = imported.extra;
        final rawClips = extra['clips'];
        if (rawClips is List) {
          extra['clips'] = rawClips.whereType<Map>().map((raw) {
            final clip = raw.cast<String, dynamic>();
            final oldPath = clip['path'];
            if (oldPath is String) {
              final newPath = restoredMedia[oldPath] ?? (File(oldPath).existsSync() ? oldPath : null);
              if (newPath == null) return null;
              clip['path'] = newPath;
            }
            return clip;
          }).whereType<Map<String, dynamic>>().toList();
        }
        final oldMusic = extra['music'];
        if (oldMusic is String && oldMusic.isNotEmpty) {
          extra['music'] = restoredMedia[oldMusic] ?? (File(oldMusic).existsSync() ? oldMusic : null);
        }
        for (final key in ['backgroundPath', 'fontPath']) {
          final oldPath = extra[key];
          if (oldPath is String && oldPath.isNotEmpty) {
            extra[key] = restoredMedia[oldPath] ?? (File(oldPath).existsSync() ? oldPath : null);
          }
        }
      } else {
        // Browser backups use a versioned JSON envelope with embedded data URLs.
        final decoded = jsonDecode(utf8.decode(bytes));
        final payload = (decoded as Map).cast<String, dynamic>();
        if (payload['format'] == 'word-capsule-project' && payload['version'] == 1 && payload['project'] is Map) {
          imported = await _importWebBackup((payload['project'] as Map).cast<String, dynamic>());
        } else {
          // Backward compatibility with this Flutter edition's JSON-only backups.
          imported = MotionProject.fromJson(payload);
          imported
            ..photos = imported.photos.where((path) => File(path).existsSync()).toList()
            ..thumbnailPath = imported.thumbnailPath != null && File(imported.thumbnailPath!).existsSync() ? imported.thumbnailPath : null;
        }
      }

      final restored = MotionProject(
        id: compactId(), title: '${imported.title} (Imported)', createdAt: DateTime.now(), updatedAt: DateTime.now(),
        settings: imported.settings.clone(), photos: List.of(imported.photos), kind: imported.kind,
        extra: (jsonDecode(jsonEncode(imported.extra)) as Map).cast<String, dynamic>(),
        thumbnailPath: imported.thumbnailPath,
      );
      await _store.save(restored);
      await _refresh();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Project imported')));
    } catch (error) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Could not import project: $error')));
    }
  }

  Archive? _tryDecodeArchive(List<int> bytes) {
    try {
      return ZipDecoder().decodeBytes(bytes);
    } catch (_) {
      return null;
    }
  }

  Future<MotionProject> _importWebBackup(Map<String, dynamic> source) async {
    final rawSettings = source['settings'];
    if (rawSettings is! Map) throw const FormatException('The web backup does not contain project settings.');
    final settings = rawSettings.cast<String, dynamic>();
    final motion = (settings['motion'] as Map?)?.cast<String, dynamic>() ?? <String, dynamic>{};
    String? backgroundPath;
    final rawBackground = source['background'];
    if (rawBackground is Map && rawBackground['dataUrl'] is String) {
      final data = _decodeDataUrl(rawBackground['dataUrl'] as String, requiredPrefix: 'image/');
      final name = rawBackground['name'] as String? ?? 'web-background.jpg';
      backgroundPath = await _store.keepBytes(data, fileName: name);
    }

    String? fontPath;
    final rawFont = source['font'];
    if (rawFont is Map && rawFont['dataUrl'] is String) {
      fontPath = await _store.keepBytes(_decodeDataUrl(rawFont['dataUrl'] as String), fileName: rawFont['name'] as String? ?? 'custom-font.woff2');
    }

    final photos = <String>[];
    final rawPhotos = source['photos'];
    if (rawPhotos is List) {
      for (var i = 0; i < rawPhotos.length; i++) {
        final photo = rawPhotos[i];
        if (photo is! Map || photo['dataUrl'] is! String) continue;
        final dataUrl = photo['dataUrl'] as String;
        final header = dataUrl.split(',').first;
        final mime = header.startsWith('data:') ? header.substring(5).split(';').first : '';
        final extension = switch (mime) {
          'image/png' => 'png',
          'image/webp' => 'webp',
          'image/gif' => 'gif',
          _ => 'jpg',
        };
        final bytes = _decodeDataUrl(dataUrl, requiredPrefix: 'image/');
        final rawId = photo['id'];
      final id = (rawId is String ? rawId : 'photo').replaceAll(RegExp(r'[^A-Za-z0-9_-]'), '');
        photos.add(await _store.keepBytes(bytes, fileName: 'wcap_${id}_$i.$extension'));
      }
    }

    final rawSplit = settings['splitAt'];
    final parsedSplit = rawSplit is int ? rawSplit : int.tryParse('$rawSplit');
    final rawBackgroundMode = settings['bg'] as String? ?? 'grain';
    final mappedBackground = const ['grain', 'photo', 'white', 'black', 'color'].contains(rawBackgroundMode)
        ? rawBackgroundMode
        : rawBackgroundMode == 'custom' && backgroundPath != null
            ? 'photo'
            : 'grain';
    final projectSettings = MotionSettings(
      text: settings['text'] as String? ?? 'MOTION',
      splitAt: parsedSplit ?? -1,
      weight: (settings['weight'] as num?)?.toInt() ?? 900,
      kashida: (settings['kashida'] as num?)?.toInt() ?? 2,
      ratio: const ['1:1', '4:5', '9:16', '16:9'].contains(settings['ratio']) ? settings['ratio'] as String : '1:1',
      textColor: settings['textColor'] as String? ?? 'auto',
      wordColors: (settings['wordColors'] as Map?)?.map((key, value) => MapEntry('$key', '$value')) ?? {},
      italic: settings['italic'] as bool? ?? false,
      textEffect: settings['textEffect'] as String? ?? 'none',
      textEffectAmount: (settings['textEffectAmount'] as num?)?.toDouble() ?? 4,
      alignX: settings['textAlignX'] as String? ?? 'center',
      alignY: settings['textAlignY'] as String? ?? 'center',
      background: mappedBackground,
      backgroundColor: settings['backgroundColor'] as String? ?? '#252b35',
      endHold: (settings['endHold'] as num?)?.toDouble() ?? 3,
      animation: motionKinds.contains(settings['animation']) ? settings['animation'] as String : 'capsule',
      curve: motion['curve'] as String? ?? 'native',
      energy: (motion['energy'] as num?)?.toDouble() ?? 55,
      detail: (motion['detail'] as num?)?.toDouble() ?? 45,
      angle: (motion['angle'] as num?)?.toDouble() ?? 18,
      speed: (source['speed'] as num?)?.toDouble() ?? 1,
      loop: source['looping'] as bool? ?? true,
    );
    return MotionProject(
      id: compactId(),
      title: source['title'] is String && (source['title'] as String).trim().isNotEmpty
          ? (source['title'] as String).trim()
          : 'Imported Motion',
      createdAt: DateTime.now(),
      updatedAt: DateTime.now(),
      settings: projectSettings,
      photos: photos,
      extra: {
        'sourceFormat': 'word-capsule-project',
        'backgroundPath': ?backgroundPath,
        'fontPath': ?fontPath,
        'photoFrames': source['photoFrames'] ?? {},
        'photoOrder': source['photoOrder'] ?? [],
        'export': source['export'] ?? {},
        'useMine': source['useMine'] ?? false,
      },
    );
  }

  List<int> _decodeDataUrl(String value, {String requiredPrefix = ''}) {
    final comma = value.indexOf(',');
    if (!value.startsWith('data:') || comma < 0 || !value.substring(0, comma).contains(';base64')) {
      throw const FormatException('The web backup contains an invalid embedded asset.');
    }
    final mime = value.substring(5, value.indexOf(';'));
    if (requiredPrefix.isNotEmpty && !mime.startsWith(requiredPrefix)) {
      throw const FormatException('The web backup contains an unexpected asset type.');
    }
    return base64Decode(value.substring(comma + 1));
  }

  Future<void> _exportProject(MotionProject project) async {
    try {
      final archive = Archive();
      final payload = project.toJson();
      final paths = <String>{...project.photos};
      if (project.thumbnailPath != null) paths.add(project.thumbnailPath!);
      final rawClips = project.extra['clips'];
      if (rawClips is List) {
        for (final clip in rawClips.whereType<Map>()) {
          final path = clip['path'];
          if (path is String && path.isNotEmpty) paths.add(path);
        }
      }
      final music = project.extra['music'];
      if (music is String && music.isNotEmpty) paths.add(music);
      for (final key in ['backgroundPath', 'fontPath']) {
        final path = project.extra[key];
        if (path is String && path.isNotEmpty) paths.add(path);
      }

      final pathToArchive = <String, String>{};
      var index = 0;
      for (final path in paths) {
        final source = File(path);
        if (!await source.exists()) continue;
        final basename = path.split(Platform.pathSeparator).last.replaceAll(RegExp(r'[^A-Za-z0-9._-]'), '_');
        final archiveName = 'media/${index.toString().padLeft(4, '0')}_$basename';
        final content = await source.readAsBytes();
        archive.addFile(ArchiveFile(archiveName, content.length, content));
        pathToArchive[path] = archiveName;
        index++;
      }

      payload['photos'] = project.photos.map((path) => pathToArchive[path] ?? path).toList();
      payload['thumbnailPath'] = project.thumbnailPath == null ? null : pathToArchive[project.thumbnailPath] ?? project.thumbnailPath;
      final extra = (payload['extra'] as Map).cast<String, dynamic>();
      for (final key in ['backgroundPath', 'fontPath']) {
        final path = extra[key];
        if (path is String) extra[key] = pathToArchive[path] ?? path;
      }
      if (extra['clips'] is List) {
        extra['clips'] = (extra['clips'] as List).map((raw) {
          if (raw is! Map) return raw;
          final clip = raw.cast<String, dynamic>();
          final path = clip['path'];
          if (path is String) clip['path'] = pathToArchive[path] ?? path;
          return clip;
        }).toList();
      }
      if (extra['music'] is String) {
        final path = extra['music'] as String;
        extra['music'] = pathToArchive[path] ?? path;
      }
      final projectBytes = utf8.encode(jsonEncode(payload));
      archive.addFile(ArchiveFile('project.json', projectBytes.length, projectBytes));

      final encoded = ZipEncoder().encode(archive);
      if (encoded.isEmpty) throw StateError('Could not create the backup archive.');
      final dir = await _store.projectOutputDirectory(project.id);
      final safeName = project.title.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
      final file = File('${dir.path}/$safeName.motionkit');
      await file.writeAsBytes(encoded, flush: true);
      await SharePlus.instance.share(ShareParams(files: [XFile(file.path)], text: 'Motion Kit portable project backup'));
    } catch (error) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Backup failed: $error')));
    }
  }

  void _openProjectActions(MotionProject project) {
    showModalBottomSheet<void>(context: context, backgroundColor: Colors.transparent, builder: (sheetContext) => Container(
      padding: const EdgeInsets.fromLTRB(18, 12, 18, 28),
      decoration: const BoxDecoration(color: Color(0xFFFAF9F7), borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Container(width: 36, height: 4, decoration: BoxDecoration(color: const Color(0xFFD4D3CF), borderRadius: BorderRadius.circular(8))),
        const SizedBox(height: 16),
        Text(project.title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        const SizedBox(height: 12),
        _actionRow(Icons.drive_file_rename_outline, 'Rename', () { Navigator.pop(sheetContext); _rename(project); }),
        _actionRow(Icons.copy_rounded, 'Duplicate', () { Navigator.pop(sheetContext); _duplicate(project); }),
        _actionRow(Icons.ios_share_rounded, 'Export backup', () { Navigator.pop(sheetContext); _exportProject(project); }),
        _actionRow(Icons.delete_outline_rounded, 'Delete', () { Navigator.pop(sheetContext); _delete(project); }, danger: true),
      ]),
    ));
  }

  Widget _actionRow(IconData icon, String label, VoidCallback action, {bool danger = false}) => ListTile(
    onTap: action, contentPadding: const EdgeInsets.symmetric(horizontal: 5),
    leading: Icon(icon, color: danger ? const Color(0xFFB93838) : ink),
    title: Text(label, style: TextStyle(color: danger ? const Color(0xFFB93838) : ink, fontWeight: FontWeight.w600, fontSize: 14)),
  );

  @override
  Widget build(BuildContext context) {
    final pages = [
      _HomePage(projects: _projects, loading: _loading, onCreate: () => _createMotion(), onTemplates: () => setState(() => _tab = 1), onVideo: _createVideo, onOpen: _open, onRecipe: _createFromRecipe, onImport: _importProject),
      _TemplatesPage(onRecipe: _createFromRecipe, onImport: _importProject),
      _ProjectsPage(projects: _projects, query: _query, onQuery: (value) => setState(() => _query = value), loading: _loading, onOpen: _open, onActions: _openProjectActions, onImport: _importProject),
      _SettingsPage(onImport: _importProject),
    ];
    return Scaffold(
      body: SafeArea(bottom: false, child: Column(children: [
        Expanded(child: AnimatedSwitcher(duration: const Duration(milliseconds: 220), switchInCurve: Curves.easeOutCubic, switchOutCurve: Curves.easeInCubic, child: KeyedSubtree(key: ValueKey(_tab), child: pages[_tab]))),
        _BottomDock(tab: _tab, onSelect: (index) => setState(() => _tab = index), onCreate: () => _createMotion()),
      ])),
    );
  }
}

class _HomePage extends StatelessWidget {
  const _HomePage({required this.projects, required this.loading, required this.onCreate, required this.onTemplates, required this.onVideo, required this.onOpen, required this.onRecipe, required this.onImport});
  final List<MotionProject> projects;
  final bool loading;
  final VoidCallback onCreate;
  final VoidCallback onTemplates;
  final VoidCallback onVideo;
  final ValueChanged<MotionProject> onOpen;
  final ValueChanged<Map<String, dynamic>> onRecipe;
  final VoidCallback onImport;

  @override
  Widget build(BuildContext context) => Column(children: [
    PageHeader(onImport: onImport),
    Expanded(child: ListView(padding: const EdgeInsets.fromLTRB(20, 22, 20, 24), children: [
      const Text('Your next cut.', style: TextStyle(fontSize: 30, height: 1.05, letterSpacing: -1.5, fontWeight: FontWeight.w800)),
      const SizedBox(height: 6),
      const Text('Pick up a draft or start something new.', style: TextStyle(color: muted, fontSize: 13, height: 1.5)),
      const SizedBox(height: 19),
      Row(children: [
        Expanded(child: _StartCard(title: 'New motion', subtitle: 'Animate a title', icon: Icons.add_rounded, color: Colors.white, onTap: onCreate)),
        const SizedBox(width: 10),
        Expanded(child: _StartCard(title: 'Edit video', subtitle: 'Build a timeline', icon: Icons.movie_creation_outlined, color: const Color(0xFFE9E8E4), onTap: onVideo)),
      ]),
      const SizedBox(height: 26),
      SectionHeading('Recent projects', count: '${projects.length}'),
      const SizedBox(height: 9),
      if (loading) const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
      else if (projects.isEmpty) _EmptyProjects(onCreate: onCreate)
      else ...projects.take(4).map((project) => _ProjectTile(project: project, onTap: () => onOpen(project))),
      const SizedBox(height: 18),
      SectionHeading('Start with a style', action: 'Browse templates', onAction: onTemplates),
      const SizedBox(height: 11),
      SizedBox(height: 89, child: ListView(scrollDirection: Axis.horizontal, children: [
        _QuickStyle(name: 'Capsule', mode: 'capsule', onTap: () => onRecipe(recipePresets[0])),
        _QuickStyle(name: 'Portal', mode: 'portal', onTap: () => onRecipe({'name': 'Portal', 'animation': 'portal', 'ratio': '1:1', 'bg': 'grain'})),
        _QuickStyle(name: 'Wave', mode: 'wave', onTap: () => onRecipe(recipePresets[4])),
        _QuickStyle(name: 'Shutter', mode: 'shutter', onTap: () => onRecipe({'name': 'Shutter', 'animation': 'shutter', 'ratio': '1:1', 'bg': 'grain'})),
      ])),
    ])),
  ]);
}

class _StartCard extends StatelessWidget {
  const _StartCard({required this.title, required this.subtitle, required this.icon, required this.color, required this.onTap});
  final String title, subtitle;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
    color: color, borderRadius: BorderRadius.circular(20), clipBehavior: Clip.antiAlias,
    child: InkWell(onTap: onTap, child: Container(
      height: 145, padding: const EdgeInsets.all(17), decoration: BoxDecoration(border: Border.all(color: line), borderRadius: BorderRadius.circular(20)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(width: 34, height: 34, decoration: BoxDecoration(color: const Color(0xFFECEBE8), borderRadius: BorderRadius.circular(11)), child: Icon(icon, size: 19)),
        const Spacer(), Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, letterSpacing: -.5)),
        const SizedBox(height: 4), Row(children: [Expanded(child: Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10, color: muted))), const Icon(Icons.north_east_rounded, size: 17)]),
      ]),
    )),
  );
}

class _QuickStyle extends StatelessWidget {
  const _QuickStyle({required this.name, required this.mode, required this.onTap});
  final String name, mode;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(right: 9), child: InkWell(onTap: onTap, borderRadius: BorderRadius.circular(16), child: Container(
    width: 88, padding: const EdgeInsets.all(10), decoration: BoxDecoration(color: Colors.white, border: Border.all(color: line), borderRadius: BorderRadius.circular(16)),
    child: Column(children: [Expanded(child: Center(child: _MotionGlyph(mode: mode))), const SizedBox(height: 7), Text(name, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700))]),
  )));
}

class _MotionGlyph extends StatelessWidget {
  const _MotionGlyph({required this.mode});
  final String mode;
  @override
  Widget build(BuildContext context) => CustomPaint(size: const Size(39, 33), painter: _GlyphPainter(mode));
}

class _GlyphPainter extends CustomPainter {
  _GlyphPainter(this.mode);
  final String mode;
  @override
  void paint(Canvas canvas, Size size) {
    final stroke = Paint()..color = const Color(0xFF29292D)..style = PaintingStyle.stroke..strokeWidth = 2;
    final fill = Paint()..color = const Color(0xFF29292D);
    final r = Rect.fromLTWH(2, 7, size.width - 4, 19);
    switch (mode) {
      case 'portal': canvas.drawCircle(Offset(size.width / 2, size.height / 2), 11, stroke); break;
      case 'wave':
        final path = Path()..moveTo(2, 18)..cubicTo(10, 1, 15, 29, 22, 15)..cubicTo(28, 3, 33, 26, 37, 13);
        canvas.drawPath(path, stroke); break;
      case 'shutter':
        canvas.drawRRect(RRect.fromRectAndRadius(r, const Radius.circular(8)), stroke);
        canvas.drawRect(const Rect.fromLTWH(2, 7, 8, 19), fill); canvas.drawRect(const Rect.fromLTWH(29, 7, 8, 19), fill); break;
      case 'capsule': canvas.drawRRect(RRect.fromRectAndRadius(r, const Radius.circular(12)), fill); break;
      default: canvas.drawRect(r, stroke);
    }
  }
  @override
  bool shouldRepaint(covariant _GlyphPainter oldDelegate) => oldDelegate.mode != mode;
}

class _ProjectTile extends StatelessWidget {
  const _ProjectTile({required this.project, required this.onTap});
  final MotionProject project;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(15),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(15),
        child: Padding(
          padding: const EdgeInsets.all(11),
          child: Row(children: [
            Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(color: const Color(0xFFE9E8E5), borderRadius: BorderRadius.circular(10)),
              child: Icon(project.kind == 'video' ? Icons.movie_creation_outlined : Icons.motion_photos_on_outlined, size: 20),
            ),
            const SizedBox(width: 11),
            Expanded(child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(project.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                const SizedBox(height: 4),
                Text('${project.kind == 'video' ? 'Video Studio' : project.settings.animation.toUpperCase()}  ·  ${_relativeDate(project.updatedAt)}', style: const TextStyle(fontSize: 9, color: muted)),
              ],
            )),
            const Icon(Icons.arrow_outward_rounded, size: 16, color: muted),
          ]),
        ),
      ),
    ),
  );
}

String _relativeDate(DateTime date) {
  final days = DateTime.now().difference(date).inDays;
  if (days == 0) return 'Today';
  if (days == 1) return 'Yesterday';
  if (days < 7) return '$days days ago';
  return '${date.month}/${date.day}/${date.year}';
}

class _EmptyProjects extends StatelessWidget {
  const _EmptyProjects({required this.onCreate});
  final VoidCallback onCreate;
  @override
  Widget build(BuildContext context) => SoftCard(padding: const EdgeInsets.symmetric(vertical: 24, horizontal: 18), color: const Color(0xFFFAF9F7), child: Column(children: [
    Container(width: 44, height: 44, decoration: BoxDecoration(color: const Color(0xFFECEBE7), borderRadius: BorderRadius.circular(14)), child: const Icon(Icons.photo_library_outlined, size: 22)),
    const SizedBox(height: 10), const Text('Your workspace is clear.', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800)),
    const SizedBox(height: 5), const Text('Start a reveal project and it will show up here.', style: TextStyle(color: muted, fontSize: 11)),
    const SizedBox(height: 13), PrimaryButton(label: 'New project', icon: Icons.add_rounded, onPressed: onCreate),
  ]));
}

class _TemplatesPage extends StatelessWidget {
  const _TemplatesPage({required this.onRecipe, required this.onImport});
  final ValueChanged<Map<String, dynamic>> onRecipe;
  final VoidCallback onImport;
  @override
  Widget build(BuildContext context) => Column(children: [
    PageHeader(onImport: onImport),
    Expanded(child: ListView(padding: const EdgeInsets.fromLTRB(20, 27, 20, 24), children: [
      const Text('Templates', style: TextStyle(fontSize: 31, letterSpacing: -1.5, fontWeight: FontWeight.w800)),
      const SizedBox(height: 7),
      const Text('A considered starting point. Every setting stays editable.', style: TextStyle(color: muted, fontSize: 12, height: 1.6)),
      const SizedBox(height: 21),
      GridView.builder(
        shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), itemCount: recipePresets.length,
        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 2, mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: .93),
        itemBuilder: (context, index) {
          final recipe = recipePresets[index];
          return InkWell(onTap: () => onRecipe(recipe), borderRadius: BorderRadius.circular(18), child: Container(
            decoration: BoxDecoration(color: Colors.white, border: Border.all(color: line), borderRadius: BorderRadius.circular(18)), clipBehavior: Clip.antiAlias,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(child: Stack(fit: StackFit.expand, children: [Image.asset('assets/images/samples/${index % 4 + 1}.jpg', fit: BoxFit.cover), Container(color: Colors.black.withValues(alpha: .13)), Positioned(left: 10, top: 10, child: Container(padding: const EdgeInsets.all(7), decoration: BoxDecoration(color: Colors.black.withValues(alpha: .32), borderRadius: BorderRadius.circular(9)), child: const Icon(Icons.play_arrow_rounded, color: Colors.white, size: 16)))])),
              Padding(padding: const EdgeInsets.fromLTRB(12, 10, 12, 11), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(recipe['name'] as String, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800)), const SizedBox(height: 4), Text('${(recipe['animation'] as String).toUpperCase()}  ·  ${recipe['ratio']}', style: const TextStyle(color: muted, fontSize: 9, letterSpacing: .5))])),
            ]),
          ));
        },
      ),
    ])),
  ]);
}

class _ProjectsPage extends StatelessWidget {
  const _ProjectsPage({required this.projects, required this.query, required this.onQuery, required this.loading, required this.onOpen, required this.onActions, required this.onImport});
  final List<MotionProject> projects;
  final String query;
  final ValueChanged<String> onQuery;
  final bool loading;
  final ValueChanged<MotionProject> onOpen;
  final ValueChanged<MotionProject> onActions;
  final VoidCallback onImport;
  @override
  Widget build(BuildContext context) {
    final filtered = projects.where((p) => p.title.toLowerCase().contains(query.toLowerCase())).toList();
    return Column(children: [
      PageHeader(onImport: onImport),
      Expanded(child: ListView(padding: const EdgeInsets.fromLTRB(20, 27, 20, 24), children: [
        const Text('Projects', style: TextStyle(fontSize: 31, letterSpacing: -1.5, fontWeight: FontWeight.w800)),
        const SizedBox(height: 7), const Text('Your motion and video work, stored on this device.', style: TextStyle(color: muted, fontSize: 12)),
        const SizedBox(height: 17),
        Container(height: 45, padding: const EdgeInsets.symmetric(horizontal: 13), decoration: BoxDecoration(color: Colors.white, border: Border.all(color: line), borderRadius: BorderRadius.circular(13)), child: Row(children: [const Icon(Icons.search_rounded, size: 18, color: muted), const SizedBox(width: 8), Expanded(child: TextField(onChanged: onQuery, decoration: const InputDecoration(border: InputBorder.none, hintText: 'Search projects', hintStyle: TextStyle(color: Color(0xFF9A999F), fontSize: 12)), style: const TextStyle(fontSize: 12)))])),
        const SizedBox(height: 15),
        if (loading) const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator(strokeWidth: 2)))
        else if (filtered.isEmpty) const Padding(padding: EdgeInsets.all(26), child: Center(child: Text('No projects found.', style: TextStyle(color: muted, fontSize: 12))))
        else ...filtered.map((project) => _ProjectListRow(project: project, onOpen: () => onOpen(project), onActions: () => onActions(project))),
      ])),
    ]);
  }
}

class _ProjectListRow extends StatelessWidget {
  const _ProjectListRow({required this.project, required this.onOpen, required this.onActions});
  final MotionProject project;
  final VoidCallback onOpen, onActions;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 8), child: Container(
    decoration: BoxDecoration(color: Colors.white, border: Border.all(color: line), borderRadius: BorderRadius.circular(15)),
    child: Row(children: [
      Expanded(child: InkWell(onTap: onOpen, borderRadius: BorderRadius.circular(15), child: Padding(padding: const EdgeInsets.all(12), child: Row(children: [
        Container(width: 47, height: 47, decoration: BoxDecoration(color: const Color(0xFFE9E8E5), borderRadius: BorderRadius.circular(10)), child: Icon(project.kind == 'video' ? Icons.movie_creation_outlined : Icons.motion_photos_on_outlined)),
        const SizedBox(width: 11), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(project.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)), const SizedBox(height: 4), Text('${project.kind == 'video' ? 'Video Studio' : project.settings.animation} · ${_relativeDate(project.updatedAt)}', style: const TextStyle(fontSize: 9, color: muted))])),
      ])))),
      IconButton(onPressed: onActions, icon: const Icon(Icons.more_horiz_rounded, size: 20, color: muted)),
      const SizedBox(width: 4),
    ]),
  ));
}

class _SettingsPage extends StatelessWidget {
  const _SettingsPage({required this.onImport});
  final VoidCallback onImport;
  @override
  Widget build(BuildContext context) => Column(children: [
    PageHeader(onImport: onImport),
    Expanded(child: ListView(padding: const EdgeInsets.fromLTRB(20, 27, 20, 24), children: [
      const Text('Settings', style: TextStyle(fontSize: 31, letterSpacing: -1.5, fontWeight: FontWeight.w800)),
      const SizedBox(height: 7), const Text('A local-first workspace for your creative work.', style: TextStyle(color: muted, fontSize: 12)),
      const SizedBox(height: 20),
      const _InfoCard(icon: Icons.storage_outlined, title: 'Local storage', body: 'Projects and imported media stay on this device. Nothing is uploaded to a Motion Kit server.'),
      const SizedBox(height: 10),
      const _InfoCard(icon: Icons.translate_rounded, title: 'Arabic-script support', body: 'Project text uses the system text stack with RTL direction support. Use a device font with Arabic glyphs for the closest match.'),
      const SizedBox(height: 10),
      const _InfoCard(icon: Icons.movie_filter_outlined, title: 'Video rendering', body: 'FFmpeg runs on-device. Export time and available codecs depend on the phone and installed native build.'),
      const SizedBox(height: 30),
      const Center(child: BrandLockup()),
      const SizedBox(height: 5), const Center(child: Text('Motion Kit · Flutter edition', style: TextStyle(color: muted, fontSize: 10))),
    ])),
  ]);
}

class _InfoCard extends StatelessWidget {
  const _InfoCard({required this.icon, required this.title, required this.body});
  final IconData icon;
  final String title, body;
  @override
  Widget build(BuildContext context) => SoftCard(padding: const EdgeInsets.all(16), radius: 17, child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Container(width: 36, height: 36, decoration: BoxDecoration(color: const Color(0xFFECEBE7), borderRadius: BorderRadius.circular(11)), child: Icon(icon, size: 18)),
    const SizedBox(width: 12), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)), const SizedBox(height: 5), Text(body, style: const TextStyle(color: muted, fontSize: 10, height: 1.55))])),
  ]));
}

class _BottomDock extends StatelessWidget {
  const _BottomDock({required this.tab, required this.onSelect, required this.onCreate});
  final int tab;
  final ValueChanged<int> onSelect;
  final VoidCallback onCreate;
  @override
  Widget build(BuildContext context) => Padding(padding: EdgeInsets.fromLTRB(15, 5, 15, MediaQuery.of(context).padding.bottom > 0 ? 8 : 13), child: Row(children: [
    Expanded(child: Container(padding: const EdgeInsets.all(5), decoration: BoxDecoration(color: const Color(0xEFFFFFFF), border: Border.all(color: const Color(0xFFDAD9D5)), borderRadius: BorderRadius.circular(23), boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: .06), blurRadius: 23, offset: const Offset(0, 8))]), child: Row(children: [
      DockButton(icon: Icons.home_outlined, label: 'Home', active: tab == 0, onTap: () => onSelect(0)),
      DockButton(icon: Icons.grid_view_rounded, label: 'Templates', active: tab == 1, onTap: () => onSelect(1)),
      DockButton(icon: Icons.folder_open_outlined, label: 'Projects', active: tab == 2, onTap: () => onSelect(2)),
      DockButton(icon: Icons.tune_rounded, label: 'Settings', active: tab == 3, onTap: () => onSelect(3)),
    ]))),
    const SizedBox(width: 10),
    SizedBox(width: 54, height: 54, child: Material(color: ink, shape: const CircleBorder(), elevation: 5, shadowColor: Colors.black26, child: InkWell(onTap: onCreate, customBorder: const CircleBorder(), child: const Icon(Icons.add_rounded, color: Colors.white, size: 25)))),
  ]));
}
