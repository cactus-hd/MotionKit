import 'package:flutter/services.dart';

class MotionFontService {
  static const maxFontBytes = 20 * 1024 * 1024;
  static final _loadedFamilies = <String>{};

  static void validate(String fileName, Uint8List bytes) {
    final extension = fileName.split('.').last.toLowerCase();
    if (extension != 'ttf' && extension != 'otf') {
      throw const FormatException('Choose a TrueType (.ttf) or OpenType (.otf) font.');
    }
    if (bytes.length > maxFontBytes) {
      throw const FormatException('Font files must be 20 MB or smaller.');
    }
    if (bytes.length < 4) {
      throw const FormatException('The selected file is not a valid font.');
    }

    final signature = String.fromCharCodes(bytes.take(4));
    final isTrueType = bytes[0] == 0 && bytes[1] == 1 && bytes[2] == 0 && bytes[3] == 0;
    if (!isTrueType && signature != 'OTTO' && signature != 'true') {
      throw const FormatException('The selected file is not a supported TrueType or OpenType font.');
    }
  }

  Future<void> load(String family, Uint8List bytes) async {
    if (_loadedFamilies.contains(family)) return;
    final loader = FontLoader(family)
      ..addFont(Future<ByteData>.value(ByteData.sublistView(bytes)));
    await loader.load();
    _loadedFamilies.add(family);
  }
}
