import 'package:flutter_test/flutter_test.dart';
import 'package:motion_kit_flutter/models/motion_project.dart';

void main() {
  test('project settings survive JSON round-trip', () {
    final original = MotionProject(
      id: 'sample-1',
      title: 'Round trip',
      createdAt: DateTime.utc(2026, 1, 1),
      updatedAt: DateTime.utc(2026, 1, 2),
      settings: MotionSettings(
        text: 'MOTION KIT',
        animation: 'ripple',
        ratio: '9:16',
        curve: 'spring',
        energy: 73,
        fontFamily: 'MotionKitFont123',
        fontName: 'Editorial.otf',
      ),
      photos: ['/local/photo.jpg'],
    );

    final restored = MotionProject.fromJson(original.toJson());
    expect(restored.id, original.id);
    expect(restored.settings.text, 'MOTION KIT');
    expect(restored.settings.animation, 'ripple');
    expect(restored.settings.ratio, '9:16');
    expect(restored.settings.curve, 'spring');
    expect(restored.settings.energy, 73);
    expect(restored.settings.fontFamily, 'MotionKitFont123');
    expect(restored.settings.fontName, 'Editorial.otf');
    expect(restored.photos, ['/local/photo.jpg']);
  });

  test('legacy video projects load as motion projects without video metadata', () {
    final legacy = MotionProject.fromJson({
      'id': 'legacy',
      'title': 'Old project',
      'kind': 'video',
      'settings': {'animation': 'wave'},
    });

    expect(legacy.settings.animation, 'wave');
    expect(legacy.title, 'Old project');
    expect(legacy.toJson().containsKey('kind'), isFalse);

    final oldDefaultVideo = MotionProject.fromJson({
      'id': 'old-default',
      'title': 'Untitled Video',
      'kind': 'video',
    });
    expect(oldDefaultVideo.title, 'Untitled Motion');
  });

  test('all 12 animation modes are registered', () {
    expect(motionKinds, hasLength(12));
    expect(motionKinds, containsAll([
      'capsule', 'portal', 'wave', 'shutter', 'iris', 'diamond',
      'diagonal', 'blinds', 'cross', 'ripple', 'orbit', 'scan',
    ]));
  });
}
