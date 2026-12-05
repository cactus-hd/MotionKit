import 'dart:ui' show Size;

import 'package:flutter_test/flutter_test.dart';
import 'package:motion_kit_flutter/widgets/motion_preview.dart';

void main() {
  test('reveal stays centered in the measured split gap for every alignment', () {
    for (final alignment in ['left', 'center', 'right']) {
      final layout = calculateMotionCompositionLayout(
        canvasSize: const Size(300, 500),
        fontSize: 50,
        leftWidth: 130,
        rightWidth: 100,
        leftHeight: 55,
        rightHeight: 55,
        progress: .63,
        gapFactor: 2.4,
        revealHeight: .8,
        alignX: alignment,
        alignY: 'center',
      );
      final gapStart = layout.leftOrigin.dx + 130 * layout.scale;
      final gapEnd = layout.rightOrigin.dx;

      expect(layout.designRect.center.dx, closeTo((gapStart + gapEnd) / 2, .001));
      expect(layout.aperture.width, lessThanOrEqualTo(gapEnd - gapStart + .001));
      expect(layout.designRect.center.dy, closeTo(250, .001));
    }
  });

  test('long text scales to the canvas without changing its centered reveal gap', () {
    final layout = calculateMotionCompositionLayout(
      canvasSize: const Size(240, 400),
      fontSize: 60,
      leftWidth: 260,
      rightWidth: 230,
      leftHeight: 66,
      rightHeight: 66,
      progress: 1,
      gapFactor: 2.4,
      revealHeight: .9,
      alignX: 'center',
      alignY: 'center',
    );
    final gapStart = layout.leftOrigin.dx + 260 * layout.scale;

    expect(layout.scale, lessThan(1));
    expect(layout.designRect.center.dx, closeTo((gapStart + layout.rightOrigin.dx) / 2, .001));
    expect(layout.leftOrigin.dx, greaterThanOrEqualTo(0));
    expect(layout.rightOrigin.dx + 230 * layout.scale, lessThanOrEqualTo(240));
  });
}
