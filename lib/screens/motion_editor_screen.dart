import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:file_picker/file_picker.dart';
import 'package:image_picker/image_picker.dart';
import 'package:share_plus/share_plus.dart';
import 'package:ffmpeg_kit_flutter_new_full/ffmpeg_kit.dart';
import 'package:ffmpeg_kit_flutter_new_full/return_code.dart';
import '../models/motion_project.dart';
import '../services/motion_font_service.dart';
import '../services/project_store.dart';
import '../widgets/motion_preview.dart';

const _tools = <String, IconData>{
  'Text': Icons.text_fields_rounded,
  'Motion': Icons.waves_rounded,
  'Photos': Icons.photo_library_outlined,
  'Canvas': Icons.layers_outlined,
  'Timing': Icons.schedule_rounded,
  'Export': Icons.download_rounded,
};
const _modes = <String, String>{
  'capsule': 'Capsule', 'portal': 'Portal', 'wave': 'Wave', 'shutter': 'Shutter',
  'iris': 'Iris', 'diamond': 'Diamond', 'diagonal': 'Diagonal', 'blinds': 'Blinds',
  'cross': 'Cross', 'ripple': 'Ripple', 'orbit': 'Orbit', 'scan': 'Scan',
};

class MotionEditorScreen extends StatefulWidget {
  const MotionEditorScreen({super.key, required this.project, required this.store});
  final MotionProject project;
  final ProjectStore store;
  @override
  State<MotionEditorScreen> createState() => _MotionEditorScreenState();
}

class _MotionEditorScreenState extends State<MotionEditorScreen> {
  final _picker = ImagePicker();
  final _previewKey = GlobalKey();
  final _nameController = TextEditingController();
  final _textController = TextEditingController();
  final _hexController = TextEditingController();
  final _timer = Stopwatch();
  final List<MotionSettings> _history = [];
  final List<MotionSettings> _redo = [];
  Timer? _playTimer;
  Timer? _saveTimer;
  late MotionSettings _settings;
  late List<String> _photos;
  String? _backgroundPath;
  double _time = 0;
  bool _playing = true;
  bool _showGuides = false;
  bool _saving = false;
  bool _exporting = false;
  double _exportProgress = 0;
  String _activeTool = 'Motion';
  String _exportFormat = 'mp4';
  int _exportSize = 1080;
  int _exportFps = 30;
  String _saveLabel = 'Saved on this device';
  double get _duration => _timelineEnd(_photos.isEmpty ? 4 : _photos.length) + _settings.endHold;

  @override
  void initState() {
    super.initState();
    _settings = widget.project.settings.clone();
    _photos = List.of(widget.project.photos);
    final savedBackground = widget.project.extra['backgroundPath'];
    _backgroundPath = savedBackground is String && File(savedBackground).existsSync() ? savedBackground : null;
    _nameController.text = widget.project.title;
    _textController.text = _settings.text;
    _hexController.text = _settings.backgroundColor;
    _pushHistory();
    _restoreFont();
    _startPlayback();
  }

  @override
  void dispose() {
    _playTimer?.cancel();
    _saveTimer?.cancel();
    _nameController.dispose();
    _textController.dispose();
    _hexController.dispose();
    super.dispose();
  }

  void _pushHistory() {
    _history.add(_settings.clone());
    if (_history.length > 40) _history.removeAt(0);
    _redo.clear();
  }

  void _updateSettings(void Function(MotionSettings) update, {bool history = true}) {
    if (history) _pushHistory();
    final next = _settings.clone();
    update(next);
    setState(() => _settings = next);
    _queueSave();
  }

  void _undo() {
    if (_history.length < 2) return;
    setState(() {
      _redo.add(_settings.clone());
      _history.removeLast();
      _settings = _history.last.clone();
      _textController.text = _settings.text;
      _hexController.text = _settings.backgroundColor;
    });
    _queueSave();
  }

  void _redoAction() {
    if (_redo.isEmpty) return;
    setState(() {
      _history.add(_settings.clone());
      _settings = _redo.removeLast();
      _textController.text = _settings.text;
      _hexController.text = _settings.backgroundColor;
    });
    _queueSave();
  }

  void _startPlayback() {
    _playTimer?.cancel();
    _timer
      ..reset()
      ..start();
    var previous = DateTime.now();
    _playTimer = Timer.periodic(const Duration(milliseconds: 33), (_) {
      if (!_playing || !mounted) { previous = DateTime.now(); return; }
      final now = DateTime.now();
      final delta = now.difference(previous).inMicroseconds / 1000000;
      previous = now;
      setState(() {
        _time += delta * _settings.speed;
        if (_time >= _duration) {
          if (_settings.loop) {
            const start = .94;
            final period = math.max(.1, _duration - start).toDouble();
            _time = start + ((_time - start) % period);
          } else {
            _time = _duration;
            _playing = false;
          }
        }
      });
    });
  }

  Future<void> _restoreFont() async {
    final storedPath = widget.project.extra['fontPath'];
    if (_settings.fontFamily == 'Figtree' && storedPath == null) return;

    try {
      if (storedPath is! String || storedPath.isEmpty) {
        throw const FormatException('The saved font file is missing.');
      }
      final file = File(storedPath);
      if (!await file.exists()) throw const FormatException('The saved font file is missing.');
      if (await file.length() > MotionFontService.maxFontBytes) {
        throw const FormatException('Font files must be 20 MB or smaller.');
      }
      final bytes = await file.readAsBytes();
      MotionFontService.validate(file.path, bytes);

      final family = _settings.fontFamily == 'Figtree'
          ? 'MotionKitFont${DateTime.now().microsecondsSinceEpoch}'
          : _settings.fontFamily;
      await MotionFontService().load(family, bytes);
      if (!mounted) return;
      setState(() {
        _settings
          ..fontFamily = family
          ..fontName = file.uri.pathSegments.last;
      });
      _queueSave();
    } catch (error) {
      widget.project.extra.remove('fontPath');
      if (!mounted) return;
      setState(() {
        _settings
          ..fontFamily = 'Figtree'
          ..fontName = 'Figtree';
      });
      _queueSave();
      _message('Saved font is unavailable; using Figtree. $error');
    }
  }

  Future<void> _uploadFont() async {
    try {
      final selected = await FilePicker.pickFile(
        type: FileType.custom,
        allowedExtensions: ['ttf', 'otf'],
      );
      if (selected == null) return;
      final size = await selected.length();
      if (size != null && size > MotionFontService.maxFontBytes) {
        throw const FormatException('Font files must be 20 MB or smaller.');
      }
      final bytes = await selected.readAsBytes();
      if (bytes.isEmpty) {
        throw const FormatException('The selected font file is empty or unavailable.');
      }
      MotionFontService.validate(selected.name, bytes);
      final family = 'MotionKitFont${DateTime.now().microsecondsSinceEpoch}';
      await MotionFontService().load(family, bytes);
      final path = await widget.store.keepBytes(bytes, fileName: selected.name);
      if (!mounted) return;
      widget.project.extra['fontPath'] = path;
      _updateSettings((settings) {
        settings
          ..fontFamily = family
          ..fontName = selected.name;
      });
      _message('Font added: ${selected.name}');
    } catch (error) {
      if (mounted) _message('Could not add font: $error');
    }
  }

  void _useDefaultFont() {
    widget.project.extra.remove('fontPath');
    _updateSettings((settings) {
      settings
        ..fontFamily = 'Figtree'
        ..fontName = 'Figtree';
    });
  }

  void _queueSave() {
    _saveTimer?.cancel();
    setState(() => _saveLabel = 'Unsaved changes');
    _saveTimer = Timer(const Duration(milliseconds: 650), _save);
  }

  Future<void> _save() async {
    if (!mounted) return;
    setState(() { _saving = true; _saveLabel = 'Saving…'; });
    widget.project
      ..title = _nameController.text.trim().isEmpty ? _settings.text : _nameController.text.trim()
      ..settings = _settings.clone()
      ..photos = List.of(_photos);
    if (_backgroundPath == null) {
      widget.project.extra.remove('backgroundPath');
    } else {
      widget.project.extra['backgroundPath'] = _backgroundPath;
    }
    await widget.store.save(widget.project);
    if (mounted) setState(() { _saving = false; _saveLabel = 'Saved on this device'; });
  }

  Future<void> _uploadPhotos() async {
    try {
      final selected = await _picker.pickMultiImage(imageQuality: 94, maxWidth: 2400);
      if (selected.isEmpty) return;
      final newPaths = <String>[];
      for (final item in selected) { newPaths.add(await widget.store.keepImage(File(item.path))); }
      setState(() => _photos = [..._photos, ...newPaths]);
      _queueSave();
    } catch (error) {
      if (mounted) _message('Could not import images: $error');
    }
  }

  Future<void> _uploadBackground() async {
    try {
      final selected = await _picker.pickImage(source: ImageSource.gallery, imageQuality: 94, maxWidth: 2400);
      if (selected == null) return;
      final path = await widget.store.keepImage(File(selected.path));
      if (!mounted) return;
      setState(() => _backgroundPath = path);
      _updateSettings((settings) => settings.background = 'photo');
    } catch (error) {
      if (mounted) _message('Could not import background: $error');
    }
  }

  void _removePhoto(int index) {
    if (_photos.length <= 1) { _message('Keep at least one photo in the composition.'); return; }
    setState(() => _photos.removeAt(index));
    _queueSave();
  }

  void _reorderPhotos(int oldIndex, int newIndex) {
    if (_photos.isEmpty || oldIndex < 0 || oldIndex >= _photos.length) return;
    setState(() {
      final photo = _photos.removeAt(oldIndex);
      _photos.insert(newIndex, photo);
    });
    _queueSave();
  }

  void _message(String value) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(value), behavior: SnackBarBehavior.floating));
  }

  void _openTool(String tool) {
    setState(() => _activeTool = tool);
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      useSafeArea: true,
      builder: (sheetContext) => StatefulBuilder(builder: (context, panelSetState) => _ToolSheet(
        tool: _activeTool,
        settings: _settings,
        photoPaths: _photos,
        backgroundPath: _backgroundPath,
        onBackground: () async { await _uploadBackground(); if (mounted) panelSetState(() {}); },
        exporting: _exporting,
        exportProgress: _exportProgress,
        exportFormat: _exportFormat,
        exportSize: _exportSize,
        exportFps: _exportFps,
        onSelectTool: (tool) { setState(() => _activeTool = tool); panelSetState(() {}); },
        onSettings: (update) { _updateSettings(update); panelSetState(() {}); },
        onFont: () async { await _uploadFont(); if (mounted) panelSetState(() {}); },
        onDefaultFont: () { _useDefaultFont(); panelSetState(() {}); },
        onResetFont: () => widget.project.extra.remove('fontPath'),
        onAddPhotos: () async { await _uploadPhotos(); panelSetState(() {}); },
        onRemovePhoto: (index) { _removePhoto(index); panelSetState(() {}); },
        onReorderPhotos: (oldIndex, newIndex) { _reorderPhotos(oldIndex, newIndex); panelSetState(() {}); },
        onGuides: () { setState(() => _showGuides = !_showGuides); panelSetState(() {}); },
        showGuides: _showGuides,
        onExportOptions: (format, size, fps) { setState(() { _exportFormat = format; _exportSize = size; _exportFps = fps; }); panelSetState(() {}); },
        onExport: () async { await _export(); if (mounted) panelSetState(() {}); },
        onCompare: () { Navigator.pop(sheetContext); _showCompare(); },
      )),
    );
  }

  void _showCompare() {
    showModalBottomSheet<void>(context: context, isScrollControlled: true, backgroundColor: Colors.transparent, builder: (ctx) => Container(
      height: MediaQuery.of(ctx).size.height * .76,
      padding: const EdgeInsets.fromLTRB(18, 14, 18, 24),
      decoration: const BoxDecoration(color: Color(0xFF111114), borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Center(child: Container(width: 36, height: 4, decoration: BoxDecoration(color: const Color(0xFF44444A), borderRadius: BorderRadius.circular(8)))),
        const SizedBox(height: 17),
        const Text('Motion Compare', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800)),
        const SizedBox(height: 5), const Text('Choose the reveal with the right rhythm.', style: TextStyle(color: Color(0xFF8B8A92), fontSize: 11)),
        const SizedBox(height: 16),
        Expanded(child: GridView.count(crossAxisCount: 2, mainAxisSpacing: 11, crossAxisSpacing: 11, childAspectRatio: .87, children: ['capsule', 'portal', 'wave', 'shutter'].map((mode) => InkWell(
          onTap: () { _updateSettings((s) => s.animation = mode); Navigator.pop(ctx); },
          child: Container(padding: const EdgeInsets.all(8), decoration: BoxDecoration(color: const Color(0xFF1A1A1E), border: Border.all(color: _settings.animation == mode ? const Color(0xFFB5A9FF) : const Color(0xFF33333A)), borderRadius: BorderRadius.circular(13)), child: Column(children: [
            Expanded(child: MotionPreview(settings: _settings.clone()..animation = mode, time: 2.8, photoPaths: _photos, backgroundPath: _backgroundPath)),
            const SizedBox(height: 7), Text(_modes[mode]!, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 11)),
          ])),
        )).toList())),
      ]),
    ));
  }

  Future<Uint8List?> _captureFrame() async {
    final context = _previewKey.currentContext;
    if (context == null) return null;
    final object = context.findRenderObject();
    if (object is! RenderRepaintBoundary) return null;
    final image = await object.toImage(pixelRatio: 1.8);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    return data?.buffer.asUint8List();
  }

  Future<void> _export() async {
    if (_exporting) return;
    if (_photos.isEmpty) {
      // The preview falls back to bundled samples, so export can run without uploads.
    }
    if (_exportFormat == 'png' || _exportFormat == 'jpeg') {
      final bytes = await _captureFrame();
      if (bytes == null) { _message('Preview is not ready yet.'); return; }
      final directory = await widget.store.projectOutputDirectory(widget.project.id);
      final path = '${directory.path}/motion-kit-${DateTime.now().millisecondsSinceEpoch}.png';
      final file = File(path);
      await file.writeAsBytes(bytes, flush: true);
      if (_exportFormat == 'jpeg') {
        final out = path.replaceAll('.png', '.jpg');
        final session = await FFmpegKit.execute('-y -i "${_escape(path)}" -q:v 2 "${_escape(out)}"');
        if (ReturnCode.isSuccess(await session.getReturnCode())) {
          await file.delete();
          await SharePlus.instance.share(ShareParams(files: [XFile(out)], text: 'Motion Kit still frame'));
          _message('Still frame exported.');
          return;
        }
      }
      await SharePlus.instance.share(ShareParams(files: [XFile(path)], text: 'Motion Kit still frame'));
      _message('Still frame exported.');
      return;
    }

    setState(() { _exporting = true; _exportProgress = 0; _playing = false; });
    final oldTime = _time;
    try {
      final directory = await widget.store.projectOutputDirectory(widget.project.id);
      final frames = Directory('${directory.path}/frames');
      if (await frames.exists()) await frames.delete(recursive: true);
      await frames.create(recursive: true);
      final fps = _exportFps.clamp(12, 30);
      final seconds = _duration;
      final totalFrames = (seconds * fps).ceil();
      for (var i = 0; i < totalFrames; i++) {
        if (!mounted) return;
        setState(() { _time = i / fps; _exportProgress = .75 * (i + 1) / totalFrames; });
        await WidgetsBinding.instance.endOfFrame;
        final bytes = await _captureFrame();
        if (bytes == null) throw StateError('Could not capture render frame');
        final frame = File('${frames.path}/frame_${i.toString().padLeft(5, '0')}.png');
        await frame.writeAsBytes(bytes, flush: false);
      }
      final outputExtension = _exportFormat == 'gif' ? 'gif' : 'mp4';
      final output = '${directory.path}/motion-kit-${DateTime.now().millisecondsSinceEpoch}.$outputExtension';
      final pattern = _escape('${frames.path}/frame_%05d.png');
      final command = _exportFormat == 'gif'
          ? '-y -framerate $fps -i "$pattern" -vf "fps=$fps,scale=$_exportSize:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer" "$output"'
          : '-y -framerate $fps -i "$pattern" -vf "scale=$_exportSize:-2:flags=lanczos,format=yuv420p" -c:v mpeg4 -q:v 3 -movflags +faststart "$output"';
      final session = await FFmpegKit.execute(command);
      final code = await session.getReturnCode();
      if (!ReturnCode.isSuccess(code)) {
        final logs = await session.getLogs();
        throw StateError(logs.map((l) => l.getMessage()).join('\n').split('\n').take(7).join('\n'));
      }
      setState(() => _exportProgress = 1);
      await SharePlus.instance.share(ShareParams(files: [XFile(output)], text: 'Made with Motion Kit'));
      _message('Export complete.');
    } catch (error) {
      _message('Export failed: $error');
    } finally {
      if (mounted) setState(() { _exporting = false; _time = oldTime.clamp(0, _duration).toDouble(); });
      try {
        final temporaryFrames = Directory('${(await widget.store.projectOutputDirectory(widget.project.id)).path}/frames');
        if (await temporaryFrames.exists()) await temporaryFrames.delete(recursive: true);
      } catch (_) {
        // A failed cleanup must not mask the export result.
      }
    }
  }

  String _escape(String path) => path.replaceAll('\\', '/').replaceAll('"', '\\"');

  Future<void> _rename() async {
    final controller = TextEditingController(text: _nameController.text);
    final value = await showDialog<String>(context: context, builder: (ctx) => AlertDialog(
      title: const Text('Project name'),
      content: TextField(controller: controller, autofocus: true, maxLength: 64),
      actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(ctx, controller.text.trim()), child: const Text('Save'))],
    ));
    if (value != null && value.isNotEmpty) {
      setState(() { _nameController.text = value; widget.project.title = value; });
      _queueSave();
    }
  }

  @override
  Widget build(BuildContext context) {
    final navigator = Navigator.of(context);
    return AnnotatedRegion<SystemUiOverlayStyle>(
    value: const SystemUiOverlayStyle(statusBarColor: Color(0xFF0A0A0C), statusBarIconBrightness: Brightness.light, systemNavigationBarColor: Color(0xFF0A0A0C), systemNavigationBarIconBrightness: Brightness.light),
    child: PopScope(
      canPop: true,
      onPopInvokedWithResult: (didPop, result) {       if (didPop) _save(); },
      child: Scaffold(
        backgroundColor: const Color(0xFF0A0A0C),
        body: SafeArea(child: Column(children: [
          _EditorTopBar(
            name: _nameController.text,
            saveLabel: _saving ? 'Saving…' : _saveLabel,
            canUndo: _history.length > 1,
            canRedo: _redo.isNotEmpty,
            onBack: () async { await _save(); if (mounted) navigator.pop(); },
            onRename: _rename,
            onUndo: _undo,
            onRedo: _redoAction,
            onSave: _save,
            onExport: () => _openTool('Export'),
          ),
          Expanded(child: Padding(
            padding: const EdgeInsets.fromLTRB(10, 9, 10, 8),
            child: Column(children: [
              Expanded(flex: 6, child: _PreviewPanel(
                previewKey: _previewKey,
                settings: _settings,
                time: _time,
                photos: _photos,
                backgroundPath: _backgroundPath,
                showGuides: _showGuides,
                duration: _duration,
                playing: _playing,
                onPlay: () => setState(() => _playing = !_playing),
                onGuides: () => setState(() => _showGuides = !_showGuides),
                onSeek: (value) => setState(() { _time = value; _playing = false; }),
              )),
              const SizedBox(height: 9),
              _TimelinePanel(
                photos: _photos,
                time: _time,
                duration: _duration,
                text: _settings.text,
                animation: _settings.animation,
                onSeek: (value) => setState(() { _time = value; _playing = false; }),
                onAdd: _uploadPhotos,
                onReorder: _reorderPhotos,
              ),
              const SizedBox(height: 8),
              _ToolDock(activeTool: _activeTool, onTap: _openTool),
            ]),
          )),
        ])),
      ),
    ),
  );
  }
}

class _EditorTopBar extends StatelessWidget {
  const _EditorTopBar({required this.name, required this.saveLabel, required this.canUndo, required this.canRedo, required this.onBack, required this.onRename, required this.onUndo, required this.onRedo, required this.onSave, required this.onExport});
  final String name, saveLabel;
  final bool canUndo, canRedo;
  final VoidCallback onBack, onRename, onUndo, onRedo, onSave, onExport;
  @override
  Widget build(BuildContext context) => Container(height: 57, padding: const EdgeInsets.symmetric(horizontal: 10), decoration: const BoxDecoration(color: Color(0xFF0A0A0C), border: Border(bottom: BorderSide(color: Color(0xFF242429)))), child: Row(children: [
    IconButton(onPressed: onBack, icon: const Icon(Icons.arrow_back_rounded, color: Color(0xFFE8E7E4), size: 20)),
    Expanded(child: InkWell(onTap: onRename, child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
      Text(name.isEmpty ? 'Untitled' : name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xFFF5F4F1), fontSize: 12, fontWeight: FontWeight.w700)),
      const SizedBox(height: 2), Text(saveLabel, style: const TextStyle(color: Color(0xFF777780), fontSize: 8)),
    ]))),
    IconButton(onPressed: canUndo ? onUndo : null, visualDensity: VisualDensity.compact, icon: Icon(Icons.undo_rounded, size: 18, color: canUndo ? const Color(0xFFCAC9D0) : const Color(0xFF55545D))),
    IconButton(onPressed: canRedo ? onRedo : null, visualDensity: VisualDensity.compact, icon: Icon(Icons.redo_rounded, size: 18, color: canRedo ? const Color(0xFFCAC9D0) : const Color(0xFF55545D))),
    IconButton(onPressed: onSave, visualDensity: VisualDensity.compact, icon: const Icon(Icons.save_outlined, size: 17, color: Color(0xFFCAC9D0))),
    IconButton(onPressed: onExport, visualDensity: VisualDensity.compact, icon: const Icon(Icons.file_download_outlined, size: 18, color: Color(0xFFCAC9D0))),
  ]));
}

class _PreviewPanel extends StatelessWidget {
  const _PreviewPanel({required this.previewKey, required this.settings, required this.time, required this.photos, required this.backgroundPath, required this.showGuides, required this.duration, required this.playing, required this.onPlay, required this.onGuides, required this.onSeek});
  final GlobalKey previewKey;
  final MotionSettings settings;
  final double time, duration;
  final List<String> photos;
  final String? backgroundPath;
  final bool showGuides, playing;
  final VoidCallback onPlay, onGuides;
  final ValueChanged<double> onSeek;
  String _clock(double value) => '${(value ~/ 60).toString().padLeft(2, '0')}:${(value.floor() % 60).toString().padLeft(2, '0')}';
  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(color: const Color(0xFF101014), border: Border.all(color: const Color(0xFF25252B)), borderRadius: BorderRadius.circular(8)),
    child: Column(children: [
      Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 7), child: Row(children: [const Text('PREVIEW', style: TextStyle(color: Color(0xFF9A99A1), fontSize: 8, letterSpacing: 1.2, fontWeight: FontWeight.w700)), const Spacer(), Text(settings.ratio, style: const TextStyle(color: Color(0xFF777680), fontSize: 9))])),
      Expanded(child: Center(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 4), child: RepaintBoundary(key: previewKey, child: MotionPreview(settings: settings, time: time, photoPaths: photos, backgroundPath: backgroundPath, showGuides: showGuides))))),
      Padding(padding: const EdgeInsets.fromLTRB(6, 0, 6, 4), child: Row(children: [
        IconButton(onPressed: onGuides, visualDensity: VisualDensity.compact, icon: Icon(Icons.grid_3x3_rounded, size: 17, color: showGuides ? const Color(0xFFB8ADFF) : const Color(0xFFA5A4AB))),
        const Spacer(),
        Text('${_clock(time)} / ${_clock(duration)}', style: const TextStyle(color: Color(0xFFCAC9D0), fontSize: 9, fontFeatures: [ui.FontFeature.tabularFigures()])),
        const SizedBox(width: 6),
        IconButton(onPressed: onPlay, visualDensity: VisualDensity.compact, icon: Icon(playing ? Icons.pause_rounded : Icons.play_arrow_rounded, color: Colors.white, size: 23)),
        IconButton(onPressed: () => onSeek(0), visualDensity: VisualDensity.compact, icon: const Icon(Icons.restart_alt_rounded, size: 18, color: Color(0xFFA5A4AB))),
      ])),
    ]),
  );
}

class _TimelinePanel extends StatelessWidget {
  const _TimelinePanel({required this.photos, required this.time, required this.duration, required this.text, required this.animation, required this.onSeek, required this.onAdd, required this.onReorder});
  final List<String> photos;
  final double time, duration;
  final String text, animation;
  final ValueChanged<double> onSeek;
  final VoidCallback onAdd;
  final void Function(int, int) onReorder;
  @override
  Widget build(BuildContext context) => Container(
    height: 190,
    padding: const EdgeInsets.fromLTRB(10, 9, 10, 5),
    decoration: BoxDecoration(color: const Color(0xFF0B0B0E), border: Border.all(color: const Color(0xFF222228)), borderRadius: BorderRadius.circular(8)),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [const Text('TIMELINE', style: TextStyle(color: Color(0xFFEEEDEF), fontSize: 9, fontWeight: FontWeight.w800, letterSpacing: .7)), const Spacer(), Text('${duration.toStringAsFixed(1)}s', style: const TextStyle(color: Color(0xFF92919A), fontSize: 9, fontFeatures: [ui.FontFeature.tabularFigures()])), const SizedBox(width: 10), Text('${photos.isEmpty ? 4 : photos.length} PHOTOS', style: const TextStyle(color: Color(0xFF777680), fontSize: 8, letterSpacing: .7))]),
      const SizedBox(height: 8),
      Expanded(child: Row(children: [
        const SizedBox(width: 53, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(height: 5, child: Text('TEXT', style: TextStyle(color: Color(0xFF87868F), fontSize: 7, letterSpacing: .6))),
          SizedBox(height: 5), SizedBox(height: 30, child: Align(alignment: Alignment.centerLeft, child: Text('MOTION', style: TextStyle(color: Color(0xFF87868F), fontSize: 7, letterSpacing: .6)))),
          SizedBox(height: 4), SizedBox(height: 38, child: Align(alignment: Alignment.centerLeft, child: Text('PHOTOS', style: TextStyle(color: Color(0xFF87868F), fontSize: 7, letterSpacing: .6)))),
        ])),
        Expanded(child: LayoutBuilder(builder: (context, constraints) {
          final playhead = (time.clamp(0, duration).toDouble() / duration * constraints.maxWidth)
              .clamp(0, math.max(0, constraints.maxWidth - 1.5))
              .toDouble();
          return Stack(fit: StackFit.expand, children: [
            Column(children: [
              Container(height: 13, decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFF34333A)))), child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [0, 1, 2, 3, 4].map((n) => Text('${n * (duration / 4).round()}s', style: const TextStyle(color: Color(0xFF777680), fontSize: 7))).toList())),
              const SizedBox(height: 4),
              Container(height: 26, alignment: Alignment.centerLeft, padding: const EdgeInsets.symmetric(horizontal: 8), decoration: BoxDecoration(color: const Color(0xFF282C3A), border: Border.all(color: const Color(0xFF41475B)), borderRadius: BorderRadius.circular(5)), child: Text(text.isEmpty ? 'Untitled text' : text.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xFFE8E7E9), fontSize: 9, fontWeight: FontWeight.w700))),
              const SizedBox(height: 4),
              Container(height: 26, alignment: Alignment.centerLeft, padding: const EdgeInsets.symmetric(horizontal: 8), decoration: BoxDecoration(color: const Color(0xFF352A33), border: Border.all(color: const Color(0xFF59434F)), borderRadius: BorderRadius.circular(5)), child: Row(children: [const Icon(Icons.auto_awesome, size: 11, color: Color(0xFFFFA3AE)), const SizedBox(width: 6), Text(animation.toUpperCase(), style: const TextStyle(color: Color(0xFFE8E7E9), fontSize: 8, letterSpacing: .5))])),
              const SizedBox(height: 4),
              Expanded(child: ReorderableListView.builder(
                scrollDirection: Axis.horizontal,
                buildDefaultDragHandles: false,
                itemCount: photos.isEmpty ? 4 : photos.length,
                onReorderItem: onReorder,
                itemBuilder: (context, index) {
                  final path = photos.isEmpty ? 'assets/images/samples/${index % 4 + 1}.jpg' : photos[index];
                  final image = photos.isEmpty || path.startsWith('assets/')
                      ? Image.asset(path, fit: BoxFit.cover)
                      : Image.file(File(path), fit: BoxFit.cover, errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, color: Colors.white54, size: 15));
                  return ReorderableDragStartListener(key: ValueKey('${photos.isEmpty ? 'sample' : path}-$index'), index: index, child: Container(
                    width: 47, margin: const EdgeInsets.only(right: 4), clipBehavior: Clip.antiAlias, decoration: BoxDecoration(color: const Color(0xFF33323A), border: Border.all(color: index == 0 ? const Color(0xFFB7A9FF) : const Color(0xFF4B4A53), width: index == 0 ? 1.5 : 1), borderRadius: BorderRadius.circular(5)),
                    child: image,
                  ));
                },
              )),
            ]),
            Positioned(left: playhead, top: 0, bottom: 0, child: IgnorePointer(child: Container(width: 1.5, color: const Color(0xFFFF6D82)))),
          ]);
        })),
        const SizedBox(width: 5),
        SizedBox(width: 32, height: 30, child: OutlinedButton(onPressed: onAdd, style: OutlinedButton.styleFrom(padding: EdgeInsets.zero, foregroundColor: const Color(0xFFB5B2C2), side: const BorderSide(color: Color(0xFF54535D)), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6))), child: const Icon(Icons.add_rounded, size: 16))),
      ])),
      const SizedBox(height: 2),
      SliderTheme(data: SliderTheme.of(context).copyWith(trackHeight: 2, thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 5), activeTrackColor: const Color(0xFFB0A4F0), inactiveTrackColor: const Color(0xFF38373F), thumbColor: const Color(0xFFF5F4F7), overlayShape: SliderComponentShape.noOverlay), child: Slider(value: time.clamp(0, duration).toDouble(), min: 0, max: math.max(.1, duration).toDouble(), onChanged: onSeek)),
    ]),
  );
}

class _ToolDock extends StatelessWidget {
  const _ToolDock({required this.activeTool, required this.onTap});
  final String activeTool;
  final ValueChanged<String> onTap;
  @override
  Widget build(BuildContext context) => Container(height: 55, padding: const EdgeInsets.symmetric(horizontal: 4), decoration: BoxDecoration(color: const Color(0xFF101014), border: Border.all(color: const Color(0xFF232329)), borderRadius: BorderRadius.circular(9)), child: Row(children: _tools.entries.map((entry) => Expanded(child: InkWell(
    onTap: () => onTap(entry.key), borderRadius: BorderRadius.circular(7), child: AnimatedContainer(duration: const Duration(milliseconds: 160), margin: const EdgeInsets.symmetric(horizontal: 2, vertical: 4), decoration: BoxDecoration(color: activeTool == entry.key ? const Color(0xFF2B2A32) : Colors.transparent, borderRadius: BorderRadius.circular(7)), child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(entry.value, size: 17, color: activeTool == entry.key ? const Color(0xFFF0EFF4) : const Color(0xFF88878F)), const SizedBox(height: 3), Text(entry.key, style: TextStyle(color: activeTool == entry.key ? Colors.white : const Color(0xFF88878F), fontSize: 8, fontWeight: activeTool == entry.key ? FontWeight.w800 : FontWeight.w500))])),
  ))).toList()));
}

class _ToolSheet extends StatefulWidget {
  const _ToolSheet({
    required this.tool, required this.settings, required this.photoPaths,
    required this.backgroundPath, required this.onBackground,
    required this.exporting, required this.exportProgress, required this.exportFormat,
    required this.exportSize, required this.exportFps, required this.onSelectTool,
    required this.onSettings, required this.onAddPhotos, required this.onRemovePhoto,
    required this.onFont, required this.onDefaultFont, required this.onResetFont,
    required this.onReorderPhotos, required this.onGuides, required this.showGuides,
    required this.onExportOptions, required this.onExport, required this.onCompare,
  });
  final String tool;
  final MotionSettings settings;
  final List<String> photoPaths;
  final String? backgroundPath;
  final VoidCallback onBackground;
  final bool exporting;
  final double exportProgress;
  final String exportFormat;
  final int exportSize, exportFps;
  final ValueChanged<String> onSelectTool;
  final void Function(void Function(MotionSettings)) onSettings;
  final VoidCallback onFont;
  final VoidCallback onDefaultFont;
  final VoidCallback onResetFont;
  final VoidCallback onAddPhotos;
  final ValueChanged<int> onRemovePhoto;
  final void Function(int, int) onReorderPhotos;
  final VoidCallback onGuides;
  final bool showGuides;
  final void Function(String, int, int) onExportOptions;
  final VoidCallback onExport;
  final VoidCallback onCompare;

  @override
  State<_ToolSheet> createState() => _ToolSheetState();
}

class _ToolSheetState extends State<_ToolSheet> {
  late final TextEditingController _textController;
  late final TextEditingController _hexController;
  bool _customTextColor = false;
  static const _swatches = [
    Color(0xFFF4F4F4), Color(0xFF171719), Color(0xFFB5A4FF), Color(0xFF78E2A6),
    Color(0xFFFFC66D), Color(0xFFFF7B87), Color(0xFF80D7E9), Color(0xFFCE9BFF),
  ];

  @override
  void initState() {
    super.initState();
    _textController = TextEditingController(text: widget.settings.text);
    _hexController = TextEditingController(text: widget.settings.backgroundColor);
    _customTextColor = widget.settings.textColor != 'auto';
  }

  @override
  void dispose() {
    _textController.dispose();
    _hexController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      height: MediaQuery.of(context).size.height * .78,
      padding: EdgeInsets.fromLTRB(17, 12, 17, MediaQuery.of(context).viewInsets.bottom + 18),
      decoration: const BoxDecoration(color: Color(0xFF141418), borderRadius: BorderRadius.vertical(top: Radius.circular(24)), border: Border(top: BorderSide(color: Color(0xFF313038)))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Center(child: Container(width: 36, height: 4, decoration: BoxDecoration(color: const Color(0xFF4B4A52), borderRadius: BorderRadius.circular(8)))),
        const SizedBox(height: 14),
        Row(children: [
          Expanded(child: Text(widget.tool == 'Export' ? 'Export Studio' : widget.tool, style: const TextStyle(color: Color(0xFFF3F2F5), fontSize: 18, fontWeight: FontWeight.w800))),
          Text(widget.tool.toUpperCase(), style: const TextStyle(color: Color(0xFF777680), fontSize: 8, letterSpacing: 1.2)),
          const SizedBox(width: 8),
          IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.close_rounded, size: 19, color: Color(0xFFB5B4BC))),
        ]),
        SizedBox(height: 40, child: ListView(scrollDirection: Axis.horizontal, children: _tools.keys.map((tool) => Padding(padding: const EdgeInsets.only(right: 7), child: _DarkTab(label: tool, selected: tool == widget.tool, onTap: () => widget.onSelectTool(tool)))).toList())),
        const SizedBox(height: 7),
        Expanded(child: SingleChildScrollView(padding: const EdgeInsets.only(bottom: 20), child: _buildContent())),
        Container(height: 1, color: const Color(0xFF2B2A31)),
        const SizedBox(height: 10),
        Row(children: [
          TextButton.icon(onPressed: () {
            widget.onSettings((s) {
              final fresh = MotionSettings();
              s.text = fresh.text; s.splitAt = fresh.splitAt; s.weight = fresh.weight; s.kashida = fresh.kashida;
              s.ratio = fresh.ratio; s.textColor = fresh.textColor; s.wordColors = {}; s.italic = false;
              s.textEffect = fresh.textEffect; s.textEffectAmount = fresh.textEffectAmount; s.alignX = fresh.alignX;
              s.alignY = fresh.alignY; s.background = fresh.background; s.backgroundColor = fresh.backgroundColor;
              s.endHold = fresh.endHold; s.animation = fresh.animation; s.curve = fresh.curve;
              s.energy = fresh.energy; s.detail = fresh.detail; s.angle = fresh.angle; s.speed = fresh.speed; s.loop = fresh.loop;
              s.fontFamily = fresh.fontFamily; s.fontName = fresh.fontName;
            });
            widget.onResetFont();
            _textController.text = 'MOTION'; _hexController.text = '#252b35';
            setState(() { _customTextColor = false; });
          }, icon: const Icon(Icons.restart_alt_rounded, size: 15), label: const Text('Reset', style: TextStyle(fontSize: 11)), style: TextButton.styleFrom(foregroundColor: const Color(0xFFB6B5BC))),
          const Spacer(),
          SizedBox(height: 40, child: FilledButton.icon(onPressed: () => Navigator.pop(context), style: FilledButton.styleFrom(backgroundColor: const Color(0xFFF1F0ED), foregroundColor: const Color(0xFF141418), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))), icon: const Icon(Icons.check_rounded, size: 16), label: const Text('Done', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800)))),
        ]),
      ]),
    );
  }

  Widget _buildContent() => switch (widget.tool) {
    'Text' => _textPanel(),
    'Motion' => _motionPanel(),
    'Photos' => _photosPanel(),
    'Canvas' => _canvasPanel(),
    'Timing' => _timingPanel(),
    'Export' => _exportPanel(),
    _ => const SizedBox.shrink(),
  };

  Widget _textPanel() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    _DarkField(label: 'TEXT', child: TextField(
      controller: _textController, maxLength: 48, style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w700),
      cursorColor: Colors.white, decoration: _inputDecoration('Type a word or phrase'),
      onChanged: (value) => widget.onSettings((s) { s.text = value; s.splitAt = -1; }),
    )),
    _DarkField(label: 'TYPEFACE', child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(widget.settings.fontName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
          const SizedBox(height: 3),
          Text(widget.settings.fontFamily == 'Figtree' ? 'Built in' : 'Saved with this project', style: const TextStyle(color: Color(0xFF898891), fontSize: 9)),
        ])),
        OutlinedButton.icon(
          onPressed: widget.onFont,
          style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Color(0xFF45444D)), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9))),
          icon: const Icon(Icons.upload_file_rounded, size: 14),
          label: Text(widget.settings.fontFamily == 'Figtree' ? 'Import font' : 'Replace', style: const TextStyle(fontSize: 9)),
        ),
      ]),
      if (widget.settings.fontFamily != 'Figtree')
        TextButton.icon(
          onPressed: widget.onDefaultFont,
          style: TextButton.styleFrom(foregroundColor: const Color(0xFFBDBCC4), visualDensity: VisualDensity.compact),
          icon: const Icon(Icons.restart_alt_rounded, size: 14),
          label: const Text('Use built-in Figtree', style: TextStyle(fontSize: 9)),
        ),
      const SizedBox(height: 2),
      const _DarkInfo(text: 'Import a .ttf or .otf file (up to 20 MB). The font is stored with this project and included in its backup.'),
    ])),
    _DarkField(label: 'FONT WEIGHT', child: Row(children: [Expanded(child: Slider(value: widget.settings.weight.toDouble(), min: 300, max: 900, divisions: 6, onChanged: (v) => widget.onSettings((s) => s.weight = (v / 100).round() * 100))), Text('${widget.settings.weight}', style: const TextStyle(color: Colors.white, fontSize: 10, fontFeatures: [ui.FontFeature.tabularFigures()]))])),
    _DarkField(label: 'TEXT STYLE', child: Row(children: [Expanded(child: _DarkSwitch(label: 'Italic', value: widget.settings.italic, onChanged: (v) => widget.onSettings((s) => s.italic = v))), Expanded(child: _DarkSwitch(label: 'Auto contrast', value: !_customTextColor, onChanged: (v) { setState(() => _customTextColor = !v); widget.onSettings((s) => s.textColor = v ? 'auto' : '#f4f4f4'); }))])),
    if (_customTextColor) _DarkField(label: 'TEXT COLOR', child: Wrap(spacing: 9, runSpacing: 9, children: _swatches.map((color) => _ColorDot(color: color, selected: _hex(widget.settings.textColor) == _colorHex(color), onTap: () => widget.onSettings((s) => s.textColor = _colorHex(color))).build(context)).toList())),
    _DarkField(label: 'TEXT EFFECT', child: Wrap(spacing: 7, children: ['none', 'blur', 'glow', 'shadow', 'outline'].map((effect) => _DarkTab(label: effect, selected: widget.settings.textEffect == effect, onTap: () => widget.onSettings((s) => s.textEffect = effect))).toList())),
    if (widget.settings.textEffect != 'none') _DarkField(label: 'EFFECT AMOUNT', child: Slider(value: widget.settings.textEffectAmount, min: 1, max: 12, onChanged: (v) => widget.onSettings((s) => s.textEffectAmount = v))),
    _DarkField(label: 'ALIGNMENT', child: Row(children: ['left', 'center', 'right'].map((align) => Expanded(child: Padding(padding: const EdgeInsets.only(right: 6), child: _DarkTab(label: align, selected: widget.settings.alignX == align, onTap: () => widget.onSettings((s) => s.alignX = align))))).toList())),
    _DarkField(label: 'VERTICAL POSITION', child: Wrap(spacing: 7, children: ['top', 'center', 'bottom'].map((align) => _DarkTab(label: align, selected: widget.settings.alignY == align, onTap: () => widget.onSettings((s) => s.alignY = align))).toList())),
    _DarkField(label: 'SPLIT POSITION', child: Row(children: [const Text('Auto', style: TextStyle(color: Color(0xFFBDBCC4), fontSize: 10)), Expanded(child: Slider(value: (widget.settings.splitAt <= 0 ? (_textController.text.length / 2).ceil() : widget.settings.splitAt).toDouble().clamp(1, math.max(1, _textController.text.length - 1).toDouble()).toDouble(), min: 1, max: math.max(2, _textController.text.length - 1).toDouble(), onChanged: (v) => widget.onSettings((s) => s.splitAt = v.round())))])),
  ]);

  Widget _motionPanel() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    _DarkField(label: 'REVEAL MODE', child: GridView.count(shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), crossAxisCount: 3, mainAxisSpacing: 7, crossAxisSpacing: 7, childAspectRatio: 1.7, children: _modes.entries.map((entry) => _DarkTab(label: entry.value, selected: widget.settings.animation == entry.key, onTap: () => widget.onSettings((s) => s.animation = entry.key))).toList())),
    _DarkField(label: 'MOTION CURVE', child: Wrap(spacing: 7, runSpacing: 7, children: ['native', 'smooth', 'easeOut', 'easeInOut', 'snap', 'spring'].map((curve) => _DarkTab(label: curve, selected: widget.settings.curve == curve, onTap: () => widget.onSettings((s) => s.curve = curve))).toList())),
    _DarkField(label: 'ENERGY · ${widget.settings.energy.round()}', child: Slider(value: widget.settings.energy, min: 0, max: 100, onChanged: (v) => widget.onSettings((s) => s.energy = v))),
    _DarkField(label: 'DETAIL · ${widget.settings.detail.round()}', child: Slider(value: widget.settings.detail, min: 0, max: 100, onChanged: (v) => widget.onSettings((s) => s.detail = v))),
    _DarkField(label: 'ANGLE · ${widget.settings.angle.round()}°', child: Slider(value: widget.settings.angle, min: -90, max: 90, onChanged: (v) => widget.onSettings((s) => s.angle = v))),
    const SizedBox(height: 7),
    OutlinedButton.icon(onPressed: widget.onCompare, style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Color(0xFF45444D)), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))), icon: const Icon(Icons.grid_view_rounded, size: 16), label: const Text('Compare four styles', style: TextStyle(fontSize: 11))),
  ]);

  Widget _photosPanel() {
    final paths = widget.photoPaths.isEmpty ? const ['assets/images/samples/1.jpg', 'assets/images/samples/2.jpg', 'assets/images/samples/3.jpg', 'assets/images/samples/4.jpg'] : widget.photoPaths;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [Expanded(child: Text('${paths.length} images in sequence', style: const TextStyle(color: Color(0xFFBDBCC4), fontSize: 11))), OutlinedButton.icon(onPressed: widget.onAddPhotos, style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Color(0xFF45444D)), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))), icon: const Icon(Icons.add_photo_alternate_outlined, size: 15), label: const Text('Add photos', style: TextStyle(fontSize: 10)))]),
      const SizedBox(height: 9),
      ...List.generate(paths.length, (index) => Container(margin: const EdgeInsets.only(bottom: 7), padding: const EdgeInsets.all(8), decoration: BoxDecoration(color: const Color(0xFF1D1D22), border: Border.all(color: const Color(0xFF303038)), borderRadius: BorderRadius.circular(10)), child: Row(children: [
        Container(width: 43, height: 43, decoration: BoxDecoration(color: const Color(0xFF33323A), borderRadius: BorderRadius.circular(7)), child: ClipRRect(borderRadius: BorderRadius.circular(7), child: paths[index].startsWith('assets/') ? Image.asset(paths[index], fit: BoxFit.cover) : Image.file(File(paths[index]), fit: BoxFit.cover, errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, color: Colors.white54, size: 16)))),
        const SizedBox(width: 10), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('Image ${index + 1}', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)), const SizedBox(height: 3), Text(paths[index].split('/').last, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xFF8D8C94), fontSize: 8))])),
        if (widget.photoPaths.isNotEmpty) IconButton(onPressed: () => widget.onRemovePhoto(index), visualDensity: VisualDensity.compact, icon: const Icon(Icons.close_rounded, color: Color(0xFFACABB3), size: 16)),
      ]))),
      const SizedBox(height: 7),
      const Text('Drag thumbnails in the timeline to change their order.', style: TextStyle(color: Color(0xFF82818A), fontSize: 9)),
    ]);
  }

  Widget _canvasPanel() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    _DarkField(label: 'CANVAS RATIO', child: Wrap(spacing: 7, runSpacing: 7, children: ['1:1', '4:5', '9:16', '16:9'].map((ratio) => _DarkTab(label: ratio, selected: widget.settings.ratio == ratio, onTap: () => widget.onSettings((s) => s.ratio = ratio))).toList())),
    _DarkField(label: 'BACKGROUND', child: Wrap(spacing: 7, runSpacing: 7, children: [
      ['grain', 'Grain'], ['photo', 'Photo tones'], ['white', 'White'], ['black', 'Black'], ['color', 'Custom color'],
    ].map((item) => _DarkTab(label: item[1], selected: widget.settings.background == item[0], onTap: () => widget.onSettings((s) => s.background = item[0])).build(context)).toList())),
    _DarkField(label: 'BACKGROUND IMAGE', child: Row(children: [
      Expanded(child: Text(widget.backgroundPath?.split('/').last ?? 'No custom image selected', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xFFBDBCC4), fontSize: 10))),
      OutlinedButton.icon(onPressed: widget.onBackground, icon: const Icon(Icons.image_outlined, size: 14), label: const Text('Choose', style: TextStyle(fontSize: 9)), style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Color(0xFF45444D)))),
    ])),
    if (widget.settings.background == 'color') _DarkField(label: 'CUSTOM HEX', child: Row(children: [Expanded(child: TextField(controller: _hexController, style: const TextStyle(color: Colors.white, fontSize: 12), decoration: _inputDecoration('#252B35'))), const SizedBox(width: 8), FilledButton(onPressed: () { final value = _hexController.text.trim(); if (RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(value)) widget.onSettings((s) => s.backgroundColor = value.toLowerCase()); }, style: FilledButton.styleFrom(backgroundColor: const Color(0xFF33323B)), child: const Text('Apply', style: TextStyle(fontSize: 10)))])),
    _DarkField(label: 'PREVIEW OVERLAYS', child: _DarkSwitch(label: 'Safe-area / thirds guides', value: widget.showGuides, onChanged: (_) => widget.onGuides())),
  ]);

  Widget _timingPanel() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    _DarkField(label: 'FINAL REVEAL HOLD · ${widget.settings.endHold.toStringAsFixed(1)}s', child: Slider(value: widget.settings.endHold, min: 0, max: 60, divisions: 120, onChanged: (v) => widget.onSettings((s) => s.endHold = v))),
    _DarkField(label: 'PLAYBACK RATE · ${widget.settings.speed.toStringAsFixed(2)}×', child: Slider(value: widget.settings.speed, min: .5, max: 2, divisions: 15, onChanged: (v) => widget.onSettings((s) => s.speed = v))),
    _DarkField(label: 'PLAYBACK', child: _DarkSwitch(label: 'Loop preview', value: widget.settings.loop, onChanged: (v) => widget.onSettings((s) => s.loop = v))),
    const SizedBox(height: 6),
    const _DarkInfo(text: 'The preview and exported animation use the same timeline duration. Zoom and snapping are timeline-only controls.'),
  ]);

  Widget _exportPanel() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    _DarkField(label: 'QUICK EXPORT PROFILES', child: Wrap(spacing: 7, runSpacing: 7, children: [
      _DarkTab(label: 'Reels / TikTok', selected: widget.settings.ratio == '9:16' && widget.exportSize == 1080, onTap: () => widget.onExportOptions(widget.exportFormat, 1080, 30)),
      _DarkTab(label: 'Portrait feed', selected: widget.settings.ratio == '4:5' && widget.exportSize == 1080, onTap: () { widget.onSettings((s) => s.ratio = '4:5'); widget.onExportOptions(widget.exportFormat, 1080, 30); }),
      _DarkTab(label: 'Square post', selected: widget.settings.ratio == '1:1' && widget.exportSize == 1080, onTap: () { widget.onSettings((s) => s.ratio = '1:1'); widget.onExportOptions(widget.exportFormat, 1080, 30); }),
      _DarkTab(label: 'Landscape', selected: widget.settings.ratio == '16:9' && widget.exportSize == 1440, onTap: () { widget.onSettings((s) => s.ratio = '16:9'); widget.onExportOptions(widget.exportFormat, 1440, 30); }),
    ])),
    _DarkField(label: 'FORMAT', child: Wrap(spacing: 7, children: ['mp4', 'gif', 'png', 'jpeg'].map((format) => _DarkTab(label: format.toUpperCase(), selected: widget.exportFormat == format, onTap: () => widget.onExportOptions(format, widget.exportSize, widget.exportFps))).toList())),
    if (widget.exportFormat == 'mp4' || widget.exportFormat == 'gif') ...[
      _DarkField(label: 'RESOLUTION', child: Wrap(spacing: 7, children: [480, 720, 1080, 1440].map((size) => _DarkTab(label: '${size}p', selected: widget.exportSize == size, onTap: () => widget.onExportOptions(widget.exportFormat, size, widget.exportFps))).toList())),
      _DarkField(label: 'FRAME RATE', child: Wrap(spacing: 7, children: [12, 24, 30].map((fps) => _DarkTab(label: '$fps FPS', selected: widget.exportFps == fps, onTap: () => widget.onExportOptions(widget.exportFormat, widget.exportSize, fps))).toList())),
    ],
    Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: const Color(0xFF1B1B20), borderRadius: BorderRadius.circular(10), border: Border.all(color: const Color(0xFF303038))), child: Row(children: [const Icon(Icons.aspect_ratio_rounded, size: 15, color: Color(0xFFB5ACDE)), const SizedBox(width: 8), Expanded(child: Text('${widget.settings.ratio}  ·  ${widget.exportSize} px  ·  ${widget.exportFps} FPS  ·  ${_durationLabel(widget.settings, widget.photoPaths.length)}', style: const TextStyle(color: Color(0xFFC7C6CD), fontSize: 9)))])),
    const SizedBox(height: 13),
    if (widget.exporting) ...[
      Row(children: [const Text('Rendering locally', style: TextStyle(color: Color(0xFFCAC9D0), fontSize: 10)), const Spacer(), Text('${(widget.exportProgress * 100).round()}%', style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w800))]),
      const SizedBox(height: 8), LinearProgressIndicator(value: widget.exportProgress == 0 ? null : widget.exportProgress, color: const Color(0xFFB8AFFF), backgroundColor: const Color(0xFF34333B)),
    ] else SizedBox(width: double.infinity, height: 45, child: FilledButton.icon(onPressed: widget.onExport, style: FilledButton.styleFrom(backgroundColor: const Color(0xFFF1F0ED), foregroundColor: const Color(0xFF141418), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))), icon: const Icon(Icons.download_rounded, size: 17), label: const Text('Create export', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800)))),
    const SizedBox(height: 8),
    const _DarkInfo(text: 'Rendering runs on this device. Large canvases and long animations use more memory and time. MP4 output uses the available non-GPL FFmpeg encoders.'),
  ]);

  InputDecoration _inputDecoration(String hint) => InputDecoration(
    hintText: hint, hintStyle: const TextStyle(color: Color(0xFF777680), fontSize: 12),
    filled: true, fillColor: const Color(0xFF1E1E23), contentPadding: const EdgeInsets.symmetric(horizontal: 11, vertical: 11),
    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(9), borderSide: const BorderSide(color: Color(0xFF37363F))),
    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(9), borderSide: const BorderSide(color: Color(0xFF9B91D0))),
  );

  String _hex(String value) => value.toLowerCase();
  String _colorHex(Color color) {
    String channel(double value) => (value * 255).round().toRadixString(16).padLeft(2, '0');
    return '#${channel(color.r)}${channel(color.g)}${channel(color.b)}';
  }
  String _durationLabel(MotionSettings s, int photoCount) => '${(_timelineEnd(photoCount == 0 ? 4 : photoCount) + s.endHold).toStringAsFixed(1)}s';
}

class _DarkTab extends StatelessWidget {
  const _DarkTab({required this.label, required this.selected, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => InkWell(onTap: onTap, borderRadius: BorderRadius.circular(8), child: AnimatedContainer(duration: const Duration(milliseconds: 150), padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 9), decoration: BoxDecoration(color: selected ? const Color(0xFF373540) : const Color(0xFF202025), border: Border.all(color: selected ? const Color(0xFF8F86C0) : const Color(0xFF37363E)), borderRadius: BorderRadius.circular(8)), child: Text(label, style: TextStyle(color: selected ? Colors.white : const Color(0xFFB2B1B9), fontSize: 9, fontWeight: FontWeight.w700))));
}

class _DarkField extends StatelessWidget {
  const _DarkField({required this.label, required this.child});
  final String label;
  final Widget child;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(label, style: const TextStyle(color: Color(0xFF96959E), fontSize: 8, letterSpacing: 1, fontWeight: FontWeight.w800)), const SizedBox(height: 8), child]));
}

class _DarkSwitch extends StatelessWidget {
  const _DarkSwitch({required this.label, required this.value, required this.onChanged});
  final String label;
  final bool value;
  final ValueChanged<bool> onChanged;
  @override
  Widget build(BuildContext context) => Row(children: [Expanded(child: Text(label, style: const TextStyle(color: Color(0xFFCBCAD0), fontSize: 10))), Switch.adaptive(value: value, onChanged: onChanged, activeThumbColor: const Color(0xFFB5A9FF), inactiveTrackColor: const Color(0xFF44434B))]);
}

class _ColorDot extends StatelessWidget {
  const _ColorDot({required this.color, required this.selected, required this.onTap});
  final Color color;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => InkWell(onTap: onTap, borderRadius: BorderRadius.circular(99), child: Container(width: 28, height: 28, decoration: BoxDecoration(color: color, shape: BoxShape.circle, border: Border.all(color: selected ? const Color(0xFFB8AFFF) : const Color(0xFF57565E), width: selected ? 2.5 : 1))));
}

class _DarkInfo extends StatelessWidget {
  const _DarkInfo({required this.text});
  final String text;
  @override
  Widget build(BuildContext context) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Icon(Icons.info_outline_rounded, size: 13, color: Color(0xFF9896A0)), const SizedBox(width: 7), Expanded(child: Text(text, style: const TextStyle(color: Color(0xFF898891), fontSize: 9, height: 1.5)))]);
}

double _timelineEnd(int photoCount) {
  final count = math.max(1, photoCount).toInt();
  const cycle = .78 + 2.05 + .52 + .06 + .36 + .08 + .46 + .04;
  return .94 + (count - 1) * cycle + .78 + 2.05;
}
