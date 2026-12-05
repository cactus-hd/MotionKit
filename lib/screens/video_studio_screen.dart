import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';
import 'package:video_player/video_player.dart';
import 'package:ffmpeg_kit_flutter_new_full/ffmpeg_kit.dart';
import 'package:ffmpeg_kit_flutter_new_full/return_code.dart';
import '../models/motion_project.dart';
import '../services/project_store.dart';

class _VideoClip {
  _VideoClip({required this.path, required this.name, required this.isVideo, required this.duration, this.start = 0, double? end, this.speed = 1}) : end = end ?? duration;
  final String path;
  final String name;
  final bool isVideo;
  double duration;
  double start;
  double end;
  double speed;
  double get visibleDuration => math.max(.1, end - start) / speed;
  Map<String, dynamic> toJson() => {'path': path, 'name': name, 'isVideo': isVideo, 'duration': duration, 'start': start, 'end': end, 'speed': speed};
  factory _VideoClip.fromJson(Map<String, dynamic> json) => _VideoClip(
    path: json['path'] as String, name: json['name'] as String? ?? 'Clip',
    isVideo: json['isVideo'] as bool? ?? true, duration: (json['duration'] as num?)?.toDouble() ?? 4,
    start: (json['start'] as num?)?.toDouble() ?? 0, end: (json['end'] as num?)?.toDouble(), speed: (json['speed'] as num?)?.toDouble() ?? 1,
  );
}

class VideoStudioScreen extends StatefulWidget {
  const VideoStudioScreen({super.key, required this.project, required this.store});
  final MotionProject project;
  final ProjectStore store;
  @override
  State<VideoStudioScreen> createState() => _VideoStudioScreenState();
}

class _VideoStudioScreenState extends State<VideoStudioScreen> {
  final _textController = TextEditingController();
  final _scrollController = ScrollController();
  List<_VideoClip> _clips = [];
  VideoPlayerController? _videoController;
  int _selected = 0;
  String? _musicPath;
  String _filter = 'normal';
  String _ratio = '9:16';
  double _musicVolume = 1;
  double _position = 0;
  double _previewProgress = 0;
  bool _playing = false;
  bool _loading = false;
  bool _exporting = false;
  String _activePanel = 'Clip';
  String _saveLabel = 'Saved on this device';
  Timer? _saveTimer;
  Timer? _positionTimer;
  double get _totalDuration => _clips.fold<double>(0, (sum, clip) => sum + clip.visibleDuration);
  _VideoClip? get _current => _clips.isEmpty || _selected >= _clips.length ? null : _clips[_selected];

  @override
  void initState() {
    super.initState();
    _loadProject();
  }

  Future<void> _loadProject() async {
    final data = widget.project.extra;
    final raw = data['clips'];
    if (raw is List) {
      _clips = raw.whereType<Map>().map((e) => _VideoClip.fromJson(e.cast<String, dynamic>())).toList();
    }
    _musicPath = data['music'] as String?;
    _filter = data['filter'] as String? ?? 'normal';
    _ratio = data['ratio'] as String? ?? '9:16';
    _musicVolume = (data['musicVolume'] as num?)?.toDouble() ?? 1;
    _textController.text = data['overlay'] as String? ?? '';
    if (_clips.isNotEmpty) await _selectClip(0, autoplay: false);
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _saveTimer?.cancel(); _positionTimer?.cancel();
    _videoController?.dispose();
    _textController.dispose(); _scrollController.dispose();
    super.dispose();
  }

  Future<void> _selectClip(int index, {bool autoplay = false}) async {
    if (index < 0 || index >= _clips.length) return;
    _positionTimer?.cancel();
    await _videoController?.dispose();
    _videoController = null;
    setState(() { _selected = index; _position = 0; _playing = false; _loading = true; });
    final clip = _clips[index];
    if (clip.isVideo) {
      try {
        final controller = VideoPlayerController.file(File(clip.path));
        _videoController = controller;
        await controller.initialize();
        await controller.setLooping(true);
        await controller.setPlaybackSpeed(clip.speed.clamp(.25, 4).toDouble());
        await controller.seekTo(Duration(milliseconds: (clip.start * 1000).round()));
        if (autoplay) { await controller.play(); _playing = true; _watchPosition(); }
      } catch (_) {
        _videoController = null;
      }
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _importMedia() async {
    try {
      final result = await FilePicker.pickFiles(type: FileType.media);
      if (result.isEmpty) return;
      for (final item in result) {
        final path = await widget.store.keepFile(item.readAsByteStream(), fileName: item.name);
        final extension = item.extension?.toLowerCase() ?? '';
        final isVideo = ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi'].contains(extension);
        var duration = 4.0;
        if (isVideo) {
          VideoPlayerController? controller;
          try {
            controller = VideoPlayerController.file(File(path));
            await controller.initialize();
            duration = math.max(.1, controller.value.duration.inMilliseconds / 1000).toDouble();
          } catch (_) {} finally { await controller?.dispose(); }
        }
        _clips.add(_VideoClip(path: path, name: item.name, isVideo: isVideo, duration: duration));
      }
      if (mounted) setState(() {});
      if (_clips.isNotEmpty) await _selectClip(_selected.clamp(0, _clips.length - 1).toInt());
      _queueSave();
    } catch (error) { _message('Import failed: $error'); }
  }

  Future<void> _importMusic() async {
    final result = await FilePicker.pickFile(type: FileType.audio);
    if (result == null) return;
    final path = await widget.store.keepFile(result.readAsByteStream(), fileName: result.name);
    setState(() => _musicPath = path);
    _queueSave();
  }

  void _removeClip(int index) {
    if (index < 0 || index >= _clips.length) return;
    setState(() {
      _clips.removeAt(index);
      if (_selected >= _clips.length) _selected = math.max(0, _clips.length - 1).toInt();
    });
    if (_clips.isNotEmpty) { _selectClip(_selected); } else { _videoController?.dispose(); _videoController = null; }
    _queueSave();
  }

  void _reorder(int oldIndex, int newIndex) {
    setState(() {
      final clip = _clips.removeAt(oldIndex);
      _clips.insert(newIndex, clip);
      if (_selected == oldIndex) {
        _selected = newIndex;
      } else if (oldIndex < _selected && newIndex >= _selected) {
        _selected--;
      } else if (oldIndex > _selected && newIndex <= _selected) {
        _selected++;
      }
    });
    _queueSave();
  }

  void _splitSelected() {
    final clip = _current;
    if (clip == null || clip.visibleDuration < .8) return;
    final middle = clip.start + (clip.end - clip.start) / 2;
    final first = _VideoClip(path: clip.path, name: '${clip.name} A', isVideo: clip.isVideo, duration: clip.duration, start: clip.start, end: middle, speed: clip.speed);
    final second = _VideoClip(path: clip.path, name: '${clip.name} B', isVideo: clip.isVideo, duration: clip.duration, start: middle, end: clip.end, speed: clip.speed);
    setState(() { _clips.replaceRange(_selected, _selected + 1, [first, second]); });
    _selectClip(_selected);
    _queueSave();
  }

  void _watchPosition() {
    _positionTimer?.cancel();
    _positionTimer = Timer.periodic(const Duration(milliseconds: 80), (_) {
      final controller = _videoController;
      if (!mounted || controller == null || !controller.value.isInitialized) return;
      setState(() {
        final current = (controller.value.position.inMilliseconds / 1000 - (_current?.start ?? 0)).clamp(0, _current?.visibleDuration ?? 1).toDouble();
        _position = current.toDouble();
        _previewProgress = _totalDuration <= 0 ? 0 : current / _totalDuration;
      });
    });
  }

  Future<void> _togglePlay() async {
    final controller = _videoController;
    if (controller == null) return;
    if (_playing) { await controller.pause(); _positionTimer?.cancel(); }
    else { await controller.play(); _watchPosition(); }
    if (mounted) setState(() => _playing = !_playing);
  }

  void _queueSave() {
    _saveTimer?.cancel();
    setState(() => _saveLabel = 'Unsaved changes');
    _saveTimer = Timer(const Duration(milliseconds: 600), _save);
  }

  Future<void> _save() async {
    widget.project
      ..title = widget.project.title.isEmpty ? 'Untitled Video' : widget.project.title
      ..kind = 'video'
      ..photos = _clips.map((e) => e.path).toList()
      ..extra = {
        'clips': _clips.map((e) => e.toJson()).toList(), 'music': _musicPath,
        'filter': _filter, 'ratio': _ratio, 'musicVolume': _musicVolume,
        'overlay': _textController.text,
      };
    await widget.store.save(widget.project);
    if (mounted) setState(() => _saveLabel = 'Saved on this device');
  }

  Future<void> _exportVideo() async {
    if (_clips.isEmpty || _exporting) { if (_clips.isEmpty) _message('Add at least one clip first.'); return; }
    setState(() { _exporting = true; _previewProgress = 0; });
    try {
      final outDir = await widget.store.projectOutputDirectory(widget.project.id);
      final segments = Directory('${outDir.path}/segments');
      if (await segments.exists()) await segments.delete(recursive: true);
      await segments.create(recursive: true);
      for (var i = 0; i < _clips.length; i++) {
        final clip = _clips[i];
        final segment = '${segments.path}/segment_${i.toString().padLeft(3, '0')}.mp4';
        final size = _dimensions(_ratio);
        final vf = <String>[
          'scale=${size.$1}:${size.$2}:force_original_aspect_ratio=increase',
          'crop=${size.$1}:${size.$2}',
          'fps=30',
          'setsar=1',
          _filterExpression(_filter),
          if (_textController.text.trim().isNotEmpty) _drawTextExpression(_textController.text.trim(), size.$1),
        ].where((e) => e.isNotEmpty).join(',');
        final command = clip.isVideo
            ? '-y -ss ${clip.start.toStringAsFixed(3)} -i "${_escape(clip.path)}" -t ${(clip.end - clip.start).toStringAsFixed(3)} -vf "$vf,setpts=(PTS-STARTPTS)/${clip.speed.toStringAsFixed(2)}" -an -c:v mpeg4 -q:v 4 "$segment"'
            : '-y -loop 1 -t ${clip.visibleDuration.toStringAsFixed(3)} -i "${_escape(clip.path)}" -vf "$vf" -an -c:v mpeg4 -q:v 4 -pix_fmt yuv420p "$segment"';
        final session = await FFmpegKit.execute(command);
        if (!ReturnCode.isSuccess(await session.getReturnCode())) {
          final logs = await session.getLogs();
          throw StateError('Clip ${i + 1}: ${logs.map((l) => l.getMessage()).join('\n').split('\n').take(5).join('\n')}');
        }
        if (mounted) setState(() => _previewProgress = (i + 1) / (_clips.length + 2));
      }
      final concat = File('${segments.path}/concat.txt');
      await concat.writeAsString(_clips.asMap().entries.map((entry) {
        final segment = '${segments.path}/segment_${entry.key.toString().padLeft(3, '0')}.mp4';
        final escapedSegment = segment.replaceAll("'", "'\\''");
        return "file '$escapedSegment'";
      }).join('\n'));
      final output = '${outDir.path}/video-${DateTime.now().millisecondsSinceEpoch}.mp4';
      final size = _dimensions(_ratio);
      final musicInput = _musicPath == null ? '' : '-i "${_escape(_musicPath!)}"';
      final audioArgs = _musicPath == null ? '-an' : '-map 0:v -map 1:a -af "volume=${_musicVolume.toStringAsFixed(2)}" -c:a aac -shortest';
      final command = '-y -f concat -safe 0 -i "${_escape(concat.path)}" $musicInput -vf "scale=${size.$1}:${size.$2},fps=30,format=yuv420p" -c:v mpeg4 -q:v 3 $audioArgs -movflags +faststart "${_escape(output)}"';
      final finalSession = await FFmpegKit.execute(command);
      if (!ReturnCode.isSuccess(await finalSession.getReturnCode())) {
        final logs = await finalSession.getLogs();
        throw StateError(logs.map((l) => l.getMessage()).join('\n').split('\n').take(8).join('\n'));
      }
      if (mounted) setState(() => _previewProgress = 1);
      await SharePlus.instance.share(ShareParams(files: [XFile(output)], text: 'Made with Motion Kit Video Studio'));
      _message('Video export complete.');
    } catch (error) { _message('Export failed: $error'); }
    finally {
      if (mounted) setState(() => _exporting = false);
      try { await Directory('${(await widget.store.projectOutputDirectory(widget.project.id)).path}/segments').delete(recursive: true); } catch (_) {}
    }
  }

  String _filterExpression(String filter) => switch (filter) {
    'mono' => 'hue=s=0',
    'vivid' => 'eq=contrast=1.16:saturation=1.28',
    'warm' => 'colorbalance=rs=.08:gs=.025:bs=-.06',
    'cool' => 'colorbalance=rs=-.04:gs=.02:bs=.09',
    'fade' => 'eq=contrast=.85:brightness=.035:saturation=.72',
    'dramatic' => 'eq=contrast=1.32:saturation=1.1:gamma=.95',
    'soft' => 'gblur=sigma=.6',
    _ => '',
  };

  String _drawTextExpression(String text, int width) {
    final escaped = text.replaceAll('\\', '\\\\').replaceAll(':', '\\:').replaceAll("'", "\\'").replaceAll('%', '\\%');
    return "drawtext=text='$escaped':fontcolor=white:fontsize=${(width * .052).round()}:x=(w-text_w)/2:y=h*0.82:box=1:boxcolor=black@0.34:boxborderw=16";
  }

  (int, int) _dimensions(String ratio) => switch (ratio) {
    '1:1' => (1080, 1080), '4:5' => (1080, 1350), '16:9' => (1440, 810), _ => (1080, 1920),
  };

  String _escape(String path) => path.replaceAll('\\', '/').replaceAll('"', '\\"');

  void _message(String value) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(value), behavior: SnackBarBehavior.floating));

  @override
  Widget build(BuildContext context) {
    final navigator = Navigator.of(context);
    return AnnotatedRegion<SystemUiOverlayStyle>(
    value: const SystemUiOverlayStyle(statusBarColor: Color(0xFF0A0A0C), statusBarIconBrightness: Brightness.light, systemNavigationBarColor: Color(0xFF0A0A0C), systemNavigationBarIconBrightness: Brightness.light),
    child: Scaffold(backgroundColor: const Color(0xFF0A0A0C), body: SafeArea(child: Column(children: [
      _VideoTopBar(title: widget.project.title, saveLabel: _saveLabel, onBack: () async { await _save(); if (mounted) navigator.pop(); }, onSave: _save, onExport: _exportVideo),
      Expanded(child: Padding(padding: const EdgeInsets.fromLTRB(10, 10, 10, 10), child: Column(children: [
        Expanded(flex: 6, child: _VideoPreviewPanel(
          clip: _current, controller: _videoController, loading: _loading, playing: _playing,
          ratio: _ratio, filter: _filter, titleText: _textController.text, position: _position,
          onPlay: _togglePlay,
          onRatio: (v) { setState(() => _ratio = v); _queueSave(); },
        )),
        const SizedBox(height: 9),
        _VideoTimelinePanel(clips: _clips, selected: _selected, totalDuration: _totalDuration, onAdd: _importMedia, onSelect: (i) => _selectClip(i), onRemove: _removeClip, onReorder: _reorder),
        const SizedBox(height: 9),
        _VideoActionBar(active: _activePanel, onSelect: (panel) => _openPanel(panel)),
      ]))),
    ]))),
  );
  }

  void _openPanel(String name) {
    setState(() => _activePanel = name);
    showModalBottomSheet<void>(context: context, isScrollControlled: true, backgroundColor: Colors.transparent, useSafeArea: true, builder: (ctx) => StatefulBuilder(builder: (sheetContext, sheetSetState) => _VideoToolSheet(
      active: _activePanel, clip: _current, musicPath: _musicPath, filter: _filter, ratio: _ratio,
      volume: _musicVolume, overlay: _textController.text, exporting: _exporting, progress: _previewProgress,
      onSelectPanel: (v) { setState(() => _activePanel = v); sheetSetState(() {}); },
      onImport: _importMedia, onImportMusic: _importMusic,
      onUpdateClip: (update) { final clip = _current; if (clip == null) return; setState(() => update(clip)); _queueSave(); sheetSetState(() {}); },
      onSplit: () { _splitSelected(); sheetSetState(() {}); },
      onFilter: (v) { setState(() => _filter = v); _queueSave(); sheetSetState(() {}); },
      onRatio: (v) { setState(() => _ratio = v); _queueSave(); sheetSetState(() {}); },
      onVolume: (v) { setState(() => _musicVolume = v); _queueSave(); sheetSetState(() {}); },
      onOverlay: (v) { _textController.text = v; setState(() {}); _queueSave(); },
      onExport: _exportVideo,
    )));
  }
}

class _VideoTopBar extends StatelessWidget {
  const _VideoTopBar({required this.title, required this.saveLabel, required this.onBack, required this.onSave, required this.onExport});
  final String title, saveLabel;
  final VoidCallback onBack, onSave, onExport;
  @override
  Widget build(BuildContext context) => Container(height: 57, padding: const EdgeInsets.symmetric(horizontal: 9), decoration: const BoxDecoration(color: Color(0xFF0A0A0C), border: Border(bottom: BorderSide(color: Color(0xFF242429)))), child: Row(children: [
    IconButton(onPressed: onBack, icon: const Icon(Icons.arrow_back_rounded, color: Color(0xFFE8E7E4), size: 20)),
    const Expanded(child: Center(child: Text('VIDEO STUDIO', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, letterSpacing: .9, fontSize: 11)))),
    Text(saveLabel, style: const TextStyle(color: Color(0xFF777780), fontSize: 8)),
    IconButton(onPressed: onSave, icon: const Icon(Icons.save_outlined, size: 17)),
    IconButton(onPressed: onExport, icon: const Icon(Icons.file_download_outlined, size: 18)),
  ]));
}

class _VideoPreviewPanel extends StatelessWidget {
  const _VideoPreviewPanel({required this.clip, required this.controller, required this.loading, required this.playing, required this.ratio, required this.filter, required this.titleText, required this.position, required this.onPlay, required this.onRatio});
  final _VideoClip? clip;
  final VideoPlayerController? controller;
  final bool loading, playing;
  final String ratio, filter, titleText;
  final double position;
  final VoidCallback onPlay;
  final ValueChanged<String> onRatio;
  @override
  Widget build(BuildContext context) {
    final parts = ratio.split(':').map(double.parse).toList();
    return Container(decoration: BoxDecoration(color: const Color(0xFF101014), border: Border.all(color: const Color(0xFF25252B)), borderRadius: BorderRadius.circular(8)), child: Column(children: [
      Padding(padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8), child: Row(children: [const Text('PREVIEW', style: TextStyle(color: Color(0xFF9A99A1), fontSize: 8, letterSpacing: 1.2, fontWeight: FontWeight.w700)), const Spacer(), DropdownButton<String>(value: ratio, dropdownColor: const Color(0xFF26252B), underline: const SizedBox(), isDense: true, style: const TextStyle(color: Color(0xFFB8B7C0), fontSize: 9), items: ['9:16', '4:5', '1:1', '16:9'].map((v) => DropdownMenuItem(value: v, child: Text(v))).toList(), onChanged: (v) { if (v != null) onRatio(v); })])),
      Expanded(child: Center(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 18), child: AspectRatio(aspectRatio: parts[0] / parts[1], child: ClipRRect(borderRadius: BorderRadius.circular(3), child: Stack(fit: StackFit.expand, children: [
        if (loading) const ColoredBox(color: Color(0xFF1B1B20), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
        else if (clip == null) const ColoredBox(color: Color(0xFF17171B), child: Center(child: Text('Import media to start editing', style: TextStyle(color: Color(0xFF777780), fontSize: 11))))
        else if (clip!.isVideo && controller != null && controller!.value.isInitialized) FittedBox(fit: BoxFit.cover, child: SizedBox(width: controller!.value.size.width, height: controller!.value.size.height, child: VideoPlayer(controller!)))
        else if (!clip!.isVideo) Image.file(File(clip!.path), fit: BoxFit.cover, errorBuilder: (_, _, _) => const ColoredBox(color: Color(0xFF26262C), child: Center(child: Icon(Icons.broken_image_outlined, color: Colors.white54))))
        else const ColoredBox(color: Color(0xFF17171B), child: Center(child: Text('Video preview unavailable', style: TextStyle(color: Color(0xFF88878F), fontSize: 10)))),
        if (filter != 'normal') const Positioned.fill(child: IgnorePointer(child: ColoredBox(color: Color(0x18000000)))),
        if (titleText.isNotEmpty) Positioned(left: 8, right: 8, bottom: 24, child: Text(titleText, textAlign: TextAlign.center, maxLines: 2, style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800, shadows: [Shadow(color: Colors.black87, blurRadius: 8)]))),
        if (clip != null) Positioned(right: 8, top: 8, child: Container(padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 5), decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(6)), child: Text(filter.toUpperCase(), style: const TextStyle(color: Colors.white, fontSize: 7, letterSpacing: .7)))),
      ])))))),
      Padding(padding: const EdgeInsets.fromLTRB(8, 1, 8, 5), child: Row(children: [const Icon(Icons.movie_outlined, size: 16, color: Color(0xFF9E9DA5)), const Spacer(), Text('${position.toStringAsFixed(1)}s', style: const TextStyle(color: Color(0xFFCAC9D0), fontSize: 9)), const SizedBox(width: 7), IconButton(onPressed: onPlay, visualDensity: VisualDensity.compact, icon: Icon(playing ? Icons.pause_rounded : Icons.play_arrow_rounded, color: Colors.white, size: 22))])),
    ]));
  }
}

class _VideoTimelinePanel extends StatelessWidget {
  const _VideoTimelinePanel({required this.clips, required this.selected, required this.totalDuration, required this.onAdd, required this.onSelect, required this.onRemove, required this.onReorder});
  final List<_VideoClip> clips;
  final int selected;
  final double totalDuration;
  final VoidCallback onAdd;
  final ValueChanged<int> onSelect;
  final ValueChanged<int> onRemove;
  final void Function(int, int) onReorder;
  @override
  Widget build(BuildContext context) => Container(height: 160, padding: const EdgeInsets.fromLTRB(10, 9, 10, 8), decoration: BoxDecoration(color: const Color(0xFF0B0B0E), border: Border.all(color: const Color(0xFF222228)), borderRadius: BorderRadius.circular(8)), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Row(children: [const Text('TIMELINE', style: TextStyle(color: Color(0xFFEEEDEF), fontSize: 9, fontWeight: FontWeight.w800, letterSpacing: .7)), const Spacer(), Text('${clips.length} CLIPS  ·  ${totalDuration.toStringAsFixed(1)}s', style: const TextStyle(color: Color(0xFF8C8B93), fontSize: 8))]),
    const SizedBox(height: 8),
    Expanded(child: Row(children: [
      const SizedBox(width: 48, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(height: 9, child: Text('VIDEO', style: TextStyle(color: Color(0xFF87868F), fontSize: 7, letterSpacing: .5))),
        SizedBox(height: 35), SizedBox(height: 24, child: Text('AUDIO', style: TextStyle(color: Color(0xFF87868F), fontSize: 7, letterSpacing: .5))),
      ])),
      Expanded(child: Column(children: [
        SizedBox(height: 42, child: clips.isEmpty ? const Center(child: Text('Add video or photo clips', style: TextStyle(color: Color(0xFF777680), fontSize: 10))) : ReorderableListView.builder(
          scrollDirection: Axis.horizontal, buildDefaultDragHandles: false, itemCount: clips.length, onReorderItem: onReorder,
          itemBuilder: (context, index) { final clip = clips[index]; return ReorderableDragStartListener(key: ValueKey('${clip.path}-$index'), index: index, child: InkWell(onTap: () => onSelect(index), child: Container(width: (clip.visibleDuration * 23).clamp(70, 165), margin: const EdgeInsets.only(right: 5), decoration: BoxDecoration(color: index == selected ? const Color(0xFF393543) : const Color(0xFF29292F), border: Border.all(color: index == selected ? const Color(0xFFB0A4F0) : const Color(0xFF44434B), width: index == selected ? 1.5 : 1), borderRadius: BorderRadius.circular(6)), child: Stack(children: [Center(child: Icon(clip.isVideo ? Icons.videocam_outlined : Icons.image_outlined, color: Colors.white70, size: 17)), Positioned(left: 5, bottom: 4, right: 5, child: Text(clip.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 7))), Positioned(right: 3, top: 3, child: Text('${clip.visibleDuration.toStringAsFixed(1)}s', style: const TextStyle(color: Color(0xFFD0CFD5), fontSize: 7)))])))); },
        )),
        const SizedBox(height: 6),
        Container(height: 24, decoration: BoxDecoration(color: const Color(0xFF25252A), border: Border.all(color: const Color(0xFF3A3941)), borderRadius: BorderRadius.circular(5)), child: Row(children: [const SizedBox(width: 7), Icon(Icons.music_note_rounded, size: 11, color: Colors.white.withValues(alpha: .7)), const SizedBox(width: 5), Text('Music track', style: TextStyle(color: Colors.white.withValues(alpha: .7), fontSize: 8)), const Spacer(), if (clips.isNotEmpty) Text('${totalDuration.toStringAsFixed(1)}s', style: const TextStyle(color: Color(0xFF96959E), fontSize: 8)), const SizedBox(width: 7)])),
      ])),
      const SizedBox(width: 5),
      SizedBox(width: 32, height: 30, child: OutlinedButton(onPressed: onAdd, style: OutlinedButton.styleFrom(padding: EdgeInsets.zero, foregroundColor: const Color(0xFFB5B2C2), side: const BorderSide(color: Color(0xFF54535D)), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6))), child: const Icon(Icons.add_rounded, size: 16))),
    ])),
  ]));
}

class _VideoActionBar extends StatelessWidget {
  const _VideoActionBar({required this.active, required this.onSelect});
  final String active;
  final ValueChanged<String> onSelect;
  @override
  Widget build(BuildContext context) {
    const options = {
      'Clip': Icons.content_cut_rounded,
      'Audio': Icons.music_note_rounded,
      'Text': Icons.title_rounded,
      'Filters': Icons.tune_rounded,
      'Export': Icons.download_rounded,
    };
    return Container(
      height: 55,
      padding: const EdgeInsets.symmetric(horizontal: 4),
      decoration: BoxDecoration(
        color: const Color(0xFF101014),
        border: Border.all(color: const Color(0xFF232329)),
        borderRadius: BorderRadius.circular(9),
      ),
      child: Row(
        children: options.entries.map((entry) => Expanded(
          child: InkWell(
            onTap: () => onSelect(entry.key),
            borderRadius: BorderRadius.circular(7),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 150),
              margin: const EdgeInsets.symmetric(horizontal: 2, vertical: 4),
              decoration: BoxDecoration(
                color: active == entry.key ? const Color(0xFF2B2A32) : Colors.transparent,
                borderRadius: BorderRadius.circular(7),
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(entry.value, color: active == entry.key ? Colors.white : const Color(0xFF88878F), size: 17),
                  const SizedBox(height: 3),
                  Text(entry.key, style: TextStyle(
                    color: active == entry.key ? Colors.white : const Color(0xFF88878F),
                    fontSize: 8,
                    fontWeight: FontWeight.w700,
                  )),
                ],
              ),
            ),
          ),
        )).toList(),
      ),
    );
  }
}

class _VideoToolSheet extends StatelessWidget {
  const _VideoToolSheet({required this.active, required this.clip, required this.musicPath, required this.filter, required this.ratio, required this.volume, required this.overlay, required this.exporting, required this.progress, required this.onSelectPanel, required this.onImport, required this.onImportMusic, required this.onUpdateClip, required this.onSplit, required this.onFilter, required this.onRatio, required this.onVolume, required this.onOverlay, required this.onExport});
  final String active;
  final _VideoClip? clip;
  final String? musicPath;
  final String filter, ratio, overlay;
  final double volume, progress;
  final bool exporting;
  final ValueChanged<String> onSelectPanel;
  final VoidCallback onImport, onImportMusic, onSplit, onExport;
  final void Function(void Function(_VideoClip)) onUpdateClip;
  final ValueChanged<String> onFilter, onRatio, onOverlay;
  final ValueChanged<double> onVolume;

  @override
  Widget build(BuildContext context) => Container(height: MediaQuery.of(context).size.height * .75, padding: const EdgeInsets.fromLTRB(17, 12, 17, 20), decoration: const BoxDecoration(color: Color(0xFF141418), borderRadius: BorderRadius.vertical(top: Radius.circular(24))), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Center(child: Container(width: 36, height: 4, decoration: BoxDecoration(color: const Color(0xFF4B4A52), borderRadius: BorderRadius.circular(8)))),
    const SizedBox(height: 15),
    Row(children: [Expanded(child: Text(active, style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800))), IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.close_rounded, color: Color(0xFFB5B4BC)))]),
    SizedBox(height: 38, child: ListView(scrollDirection: Axis.horizontal, children: ['Clip', 'Audio', 'Text', 'Filters', 'Export'].map((v) => Padding(padding: const EdgeInsets.only(right: 7), child: _VTab(label: v, selected: active == v, onTap: () => onSelectPanel(v)))).toList())),
    const SizedBox(height: 7),
    Expanded(child: SingleChildScrollView(child: switch (active) {
      'Clip' => _clipPanel(), 'Audio' => _audioPanel(), 'Text' => _textPanel(), 'Filters' => _filtersPanel(), _ => _exportPanel(),
    })),
    const SizedBox(height: 10),
    SizedBox(height: 40, width: double.infinity, child: FilledButton(onPressed: () => Navigator.pop(context), style: FilledButton.styleFrom(backgroundColor: const Color(0xFFF1F0ED), foregroundColor: const Color(0xFF141418), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))), child: const Text('Done', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 11)))),
  ]));

  Widget _clipPanel() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    _VField(label: 'SELECTED CLIP', child: Row(children: [Expanded(child: Text(clip?.name ?? 'No clip selected', style: const TextStyle(color: Color(0xFFD8D7DC), fontSize: 11))), OutlinedButton.icon(onPressed: onImport, icon: const Icon(Icons.add, size: 14), label: const Text('Import', style: TextStyle(fontSize: 9)), style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Color(0xFF45444D))))])),
    if (clip != null) ...[
      _VField(label: 'TRIM IN · ${clip!.start.toStringAsFixed(2)}s', child: Slider(value: clip!.start.clamp(0, math.max(0, clip!.end - .2)).toDouble(), min: 0, max: clip!.duration, onChanged: (v) => onUpdateClip((c) { c.start = math.min(v, c.end - .1); }))),
      _VField(label: 'TRIM OUT · ${clip!.end.toStringAsFixed(2)}s', child: Slider(value: clip!.end.clamp(.1, clip!.duration).toDouble(), min: .1, max: clip!.duration, onChanged: (v) => onUpdateClip((c) { c.end = math.max(v, c.start + .1); }))),
      _VField(label: 'SPEED · ${clip!.speed.toStringAsFixed(2)}×', child: Wrap(spacing: 7, children: [.25, .5, .75, 1.0, 1.5, 2.0, 3.0, 4.0].map((v) => _VTab(label: '$v×', selected: clip!.speed == v, onTap: () => onUpdateClip((c) => c.speed = v))).toList())),
      OutlinedButton.icon(onPressed: onSplit, icon: const Icon(Icons.content_cut_rounded, size: 15), label: const Text('Split at midpoint', style: TextStyle(fontSize: 10)), style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Color(0xFF45444D)))),
    ],
  ]);

  Widget _audioPanel() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    _VField(label: 'SOUNDTRACK / VOICE-OVER', child: Row(children: [Expanded(child: Text(musicPath?.split('/').last ?? 'No audio track', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xFFD8D7DC), fontSize: 10))), OutlinedButton.icon(onPressed: onImportMusic, icon: const Icon(Icons.audio_file_outlined, size: 15), label: const Text('Choose audio', style: TextStyle(fontSize: 9)), style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Color(0xFF45444D))))])),
    _VField(label: 'VOLUME · ${(volume * 100).round()}%', child: Slider(value: volume, min: 0, max: 2, onChanged: onVolume)),
    if (musicPath != null) TextButton.icon(onPressed: () => onVolume(0), icon: const Icon(Icons.volume_off_rounded, size: 14), label: const Text('Mute soundtrack', style: TextStyle(fontSize: 10)), style: TextButton.styleFrom(foregroundColor: const Color(0xFFB5B4BC))),
  ]);

  Widget _textPanel() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    _VField(label: 'TEXT OVERLAY', child: TextFormField(initialValue: overlay, style: const TextStyle(color: Colors.white, fontSize: 12), decoration: _vDecoration('Add a title or caption'), onChanged: onOverlay)),
    const _VInfo('The title is composited on each clip during export. Keep it short for phone screens.'),
  ]);

  Widget _filtersPanel() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    _VField(label: 'FILTER PRESET', child: Wrap(spacing: 7, runSpacing: 7, children: ['normal', 'mono', 'vivid', 'warm', 'cool', 'fade', 'dramatic', 'soft'].map((v) => _VTab(label: v, selected: filter == v, onTap: () => onFilter(v))).toList())),
  ]);

  Widget _exportPanel() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    _VField(label: 'ASPECT RATIO', child: Wrap(spacing: 7, children: ['9:16', '4:5', '1:1', '16:9'].map((v) => _VTab(label: v, selected: ratio == v, onTap: () => onRatio(v))).toList())),
    if (exporting) ...[Text('Rendering ${(progress * 100).round()}%', style: const TextStyle(color: Colors.white, fontSize: 10)), const SizedBox(height: 7), LinearProgressIndicator(value: progress, color: const Color(0xFFB5A9FF), backgroundColor: const Color(0xFF393840))]
    else SizedBox(width: double.infinity, height: 44, child: FilledButton.icon(onPressed: onExport, icon: const Icon(Icons.download_rounded, size: 16), label: const Text('Render MP4', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800)), style: FilledButton.styleFrom(backgroundColor: const Color(0xFFF1F0ED), foregroundColor: const Color(0xFF141418), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))))),
    const SizedBox(height: 8),
    const _VInfo('Segments are processed locally with FFmpeg and joined into one MP4. Export resolution and speed depend on the device.'),
  ]);

  InputDecoration _vDecoration(String hint) => InputDecoration(hintText: hint, hintStyle: const TextStyle(color: Color(0xFF777680), fontSize: 11), filled: true, fillColor: const Color(0xFF1E1E23), border: OutlineInputBorder(borderRadius: BorderRadius.circular(9), borderSide: const BorderSide(color: Color(0xFF37363F))), enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(9), borderSide: const BorderSide(color: Color(0xFF37363F))));
}

class _VField extends StatelessWidget {
  const _VField({required this.label, required this.child});
  final String label;
  final Widget child;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(label, style: const TextStyle(color: Color(0xFF96959E), fontSize: 8, letterSpacing: 1, fontWeight: FontWeight.w800)), const SizedBox(height: 8), child]));
}

class _VTab extends StatelessWidget {
  const _VTab({required this.label, required this.selected, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => InkWell(onTap: onTap, borderRadius: BorderRadius.circular(8), child: Container(padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 9), decoration: BoxDecoration(color: selected ? const Color(0xFF373540) : const Color(0xFF202025), border: Border.all(color: selected ? const Color(0xFF8F86C0) : const Color(0xFF37363E)), borderRadius: BorderRadius.circular(8)), child: Text(label, style: TextStyle(color: selected ? Colors.white : const Color(0xFFB2B1B9), fontSize: 9, fontWeight: FontWeight.w700))));
}

class _VInfo extends StatelessWidget {
  const _VInfo(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Icon(Icons.info_outline_rounded, size: 13, color: Color(0xFF9896A0)), const SizedBox(width: 7), Expanded(child: Text(text, style: const TextStyle(color: Color(0xFF898891), fontSize: 9, height: 1.5)))]);
}
