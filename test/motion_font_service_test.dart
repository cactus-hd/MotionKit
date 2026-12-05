import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:motion_kit_flutter/services/motion_font_service.dart';

void main() {
  test('accepts supported TrueType and OpenType signatures', () {
    expect(() => MotionFontService.validate('custom.ttf', Uint8List.fromList([0, 1, 0, 0])), returnsNormally);
    expect(() => MotionFontService.validate('custom.otf', Uint8List.fromList('OTTO'.codeUnits)), returnsNormally);
  });

  test('rejects unsupported extensions, signatures, and oversized fonts', () {
    expect(
      () => MotionFontService.validate('custom.woff2', Uint8List.fromList('wOF2'.codeUnits)),
      throwsFormatException,
    );
    expect(
      () => MotionFontService.validate('custom.ttf', Uint8List.fromList('nope'.codeUnits)),
      throwsFormatException,
    );
    expect(
      () => MotionFontService.validate('custom.ttf', Uint8List(MotionFontService.maxFontBytes + 1)),
      throwsFormatException,
    );
  });
}
