import 'dart:convert';
import 'dart:io';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/motion_project.dart';

class ProjectStore {
  static const _storageKey = 'motion_kit_projects_v1';

  Future<List<MotionProject>> loadAll() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_storageKey);
    if (raw == null || raw.isEmpty) return [];
    try {
      final decoded = jsonDecode(raw) as List;
      final projects = decoded
          .whereType<Map>()
          .map((e) => MotionProject.fromJson(e.cast<String, dynamic>()))
          .toList();
      projects.sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
      return projects;
    } catch (_) {
      return [];
    }
  }

  Future<void> save(MotionProject project) async {
    final all = await loadAll();
    final index = all.indexWhere((item) => item.id == project.id);
    project.updatedAt = DateTime.now();
    if (index < 0) {
      all.insert(0, project);
    } else {
      all[index] = project;
      all.insert(0, all.removeAt(index));
    }
    await _write(all);
  }

  Future<void> delete(String id) async {
    final all = await loadAll();
    all.removeWhere((project) => project.id == id);
    await _write(all);

    // Media can be shared by a duplicated project, so only remove unreferenced files.
    final referenced = <String>{};
    for (final project in all) {
      referenced.addAll(project.photos);
      if (project.thumbnailPath != null) referenced.add(project.thumbnailPath!);
      final clips = project.extra['clips'];
      if (clips is List) {
        for (final item in clips.whereType<Map>()) {
          final path = item['path'];
          if (path is String) referenced.add(path);
        }
      }
      final music = project.extra['music'];
      if (music is String && music.isNotEmpty) referenced.add(music);
      for (final key in ['backgroundPath', 'fontPath']) {
        final path = project.extra[key];
        if (path is String && path.isNotEmpty) referenced.add(path);
      }
    }
    // Do not walk or delete arbitrary user paths; only files in our managed media directory.
    final root = await getApplicationSupportDirectory();
    final mediaDir = Directory('${root.path}/motion_kit/media');
    if (await mediaDir.exists()) {
      await for (final entity in mediaDir.list()) {
        if (entity is File && !referenced.contains(entity.path)) {
          try { await entity.delete(); } catch (_) {}
        }
      }
    }
  }

  Future<MotionProject?> get(String id) async {
    for (final project in await loadAll()) {
      if (project.id == id) return project;
    }
    return null;
  }

  Future<String> keepImage(File source) async {
    final root = await getApplicationSupportDirectory();
    final folder = Directory('${root.path}/motion_kit/media');
    if (!await folder.exists()) await folder.create(recursive: true);
    final extension = source.path.contains('.') ? source.path.split('.').last : 'jpg';
    final target = File('${folder.path}/${DateTime.now().microsecondsSinceEpoch}.$extension');
    await source.copy(target.path);
    return target.path;
  }

  Future<String> keepBytes(List<int> bytes, {required String fileName}) async {
    final root = await getApplicationSupportDirectory();
    final folder = Directory('${root.path}/motion_kit/media');
    if (!await folder.exists()) await folder.create(recursive: true);
    final extension = fileName.contains('.') ? fileName.split('.').last.toLowerCase() : 'bin';
    final target = File('${folder.path}/${DateTime.now().microsecondsSinceEpoch}.$extension');
    await target.writeAsBytes(bytes, flush: true);
    return target.path;
  }

  Future<String> keepFile(Stream<List<int>> bytes, {required String fileName}) async {
    final root = await getApplicationSupportDirectory();
    final folder = Directory('${root.path}/motion_kit/media');
    if (!await folder.exists()) await folder.create(recursive: true);
    final extension = fileName.contains('.') ? fileName.split('.').last.toLowerCase() : 'bin';
    final target = File('${folder.path}/${DateTime.now().microsecondsSinceEpoch}.$extension');
    final sink = target.openWrite();
    try {
      await sink.addStream(bytes);
      await sink.flush();
    } catch (_) {
      await sink.close();
      if (await target.exists()) await target.delete();
      rethrow;
    }
    await sink.close();
    return target.path;
  }

  Future<Directory> projectOutputDirectory(String projectId) async {
    final root = await getApplicationDocumentsDirectory();
    final folder = Directory('${root.path}/MotionKit/exports/$projectId');
    if (!await folder.exists()) await folder.create(recursive: true);
    return folder;
  }

  Future<void> _write(List<MotionProject> projects) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_storageKey, jsonEncode(projects.map((p) => p.toJson()).toList()));
  }
}
