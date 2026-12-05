import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../models/motion_project.dart';

const _sampleAssets = [
  'assets/images/samples/1.jpg',
  'assets/images/samples/2.jpg',
  'assets/images/samples/3.jpg',
  'assets/images/samples/4.jpg',
];

class MotionPreview extends StatefulWidget {
  const MotionPreview({
    super.key,
    required this.settings,
    required this.time,
    this.photoPaths = const [],
    this.backgroundPath,
    this.showGuides = false,
    this.previewMode = true,
  });

  final MotionSettings settings;
  final double time;
  final List<String> photoPaths;
  final String? backgroundPath;
  final bool showGuides;
  final bool previewMode;

  @override
  State<MotionPreview> createState() => _MotionPreviewState();
}

class _MotionPreviewState extends State<MotionPreview> {
  List<ui.Image> _photos = [];
  ui.Image? _grain;
  ui.Image? _backgroundImage;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadImages();
  }

  @override
  void didUpdateWidget(covariant MotionPreview oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.photoPaths.join('|') != widget.photoPaths.join('|') || oldWidget.backgroundPath != widget.backgroundPath) {
      _loadImages();
    }
  }

  Future<ui.Image> _decodeBytes(Uint8List bytes) async {
    final codec = await ui.instantiateImageCodec(bytes, targetWidth: 1200);
    final frame = await codec.getNextFrame();
    codec.dispose();
    return frame.image;
  }

  Future<void> _loadImages() async {
    setState(() => _loading = true);
    final paths = widget.photoPaths.isEmpty ? _sampleAssets : widget.photoPaths;
    final images = <ui.Image>[];
    for (final path in paths) {
      try {
        final bytes = path.startsWith('assets/')
            ? (await rootBundle.load(path)).buffer.asUint8List()
            : await File(path).readAsBytes();
        images.add(await _decodeBytes(bytes));
      } catch (_) {
        // A removed or inaccessible user image is skipped, not fatal to the project.
      }
    }
    ui.Image? grain;
    ui.Image? backgroundImage;
    try {
      final data = await rootBundle.load('assets/images/grain.jpg');
      grain = await _decodeBytes(data.buffer.asUint8List());
    } catch (_) {}
    if (widget.backgroundPath != null) {
      try {
        backgroundImage = await _decodeBytes(await File(widget.backgroundPath!).readAsBytes());
      } catch (_) {}
    }
    if (!mounted) {
      for (final image in images) { image.dispose(); }
      grain?.dispose();
      backgroundImage?.dispose();
      return;
    }
    for (final image in _photos) { image.dispose(); }
    _grain?.dispose();
    _backgroundImage?.dispose();
    setState(() {
      _photos = images;
      _grain = grain;
      _backgroundImage = backgroundImage;
      _loading = false;
    });
  }

  @override
  void dispose() {
    for (final image in _photos) { image.dispose(); }
    _grain?.dispose();
    _backgroundImage?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ratio = widget.settings.ratio.split(':').map(double.parse).toList();
    final aspect = ratio[0] / ratio[1];
    return Center(
      child: AspectRatio(
        aspectRatio: aspect,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(widget.previewMode ? 4 : 0),
          child: _loading
              ? const ColoredBox(color: Color(0xFF151518), child: Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 1.5, color: Colors.white54))))
              : RepaintBoundary(
                  child: CustomPaint(
                    painter: MotionCanvasPainter(
                      settings: widget.settings,
                      time: widget.time,
                      photos: _photos,
                      grain: _grain,
                      backgroundImage: _backgroundImage,
                      showGuides: widget.showGuides,
                    ),
                    child: const SizedBox.expand(),
                  ),
                ),
        ),
      ),
    );
  }
}

class MotionCompositionLayout {
  const MotionCompositionLayout({
    required this.scale,
    required this.leftOrigin,
    required this.rightOrigin,
    required this.designRect,
    required this.aperture,
  });

  final double scale;
  final Offset leftOrigin;
  final Offset rightOrigin;
  final Rect designRect;
  final Rect aperture;
}

MotionCompositionLayout calculateMotionCompositionLayout({
  required Size canvasSize,
  required double fontSize,
  required double leftWidth,
  required double rightWidth,
  required double leftHeight,
  required double rightHeight,
  required double progress,
  required double gapFactor,
  required double revealHeight,
  required String alignX,
  required String alignY,
}) {
  final p = progress.clamp(0.0, 1.0).toDouble();
  final gap = fontSize * (.1 + (gapFactor - .1) * p);
  final rowWidth = leftWidth + rightWidth + gap;
  final scale = math.min(1.0, canvasSize.width * .91 / rowWidth);
  final scaledWidth = rowWidth * scale;
  final startX = switch (alignX) {
    'left' => canvasSize.width * .05,
    'right' => canvasSize.width * .95 - scaledWidth,
    _ => (canvasSize.width - scaledWidth) / 2,
  };
  final centerY = switch (alignY) {
    'top' => canvasSize.height * .26,
    'bottom' => canvasSize.height * .72,
    _ => canvasSize.height * .5,
  };
  final gapCenter = startX + (leftWidth + gap / 2) * scale;
  final designRect = Rect.fromCenter(
    center: Offset(gapCenter, centerY),
    width: fontSize * gapFactor * scale,
    height: fontSize * .9 * scale,
  );
  final aperture = Rect.fromCenter(
    center: designRect.center,
    width: math.max(1.0, fontSize * (.08 + (gapFactor - .08) * p) * scale).toDouble(),
    height: fontSize * revealHeight * scale,
  );

  return MotionCompositionLayout(
    scale: scale,
    leftOrigin: Offset(startX, centerY - leftHeight * scale / 2),
    rightOrigin: Offset(startX + (leftWidth + gap) * scale, centerY - rightHeight * scale / 2),
    designRect: designRect,
    aperture: aperture,
  );
}

class MotionCanvasPainter extends CustomPainter {
  MotionCanvasPainter({
    required this.settings,
    required this.time,
    required this.photos,
    required this.grain,
    required this.backgroundImage,
    required this.showGuides,
  });

  final MotionSettings settings;
  final double time;
  final List<ui.Image> photos;
  final ui.Image? grain;
  final ui.Image? backgroundImage;
  final bool showGuides;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    if (w <= 0 || h <= 0) return;
    final state = _resolveState(time, photos.isEmpty ? 1 : photos.length);
    _paintBackground(canvas, size, state.photoIndex);

    final raw = ((state.width - .1) / 2.3).clamp(0.0, 1.0).toDouble();
    final p = _curve(raw, settings.animation, settings.curve).clamp(0.0, 1.0).toDouble();
    final image = photos.isEmpty ? null : photos[state.photoIndex.clamp(0, photos.length - 1).toInt()];

    final chars = settings.text.trim().isEmpty ? 'MOTION' : settings.text.trim();
    final runes = chars.runes.toList();
    final rtl = RegExp(r'[\u0590-\u08FF]').hasMatch(chars);
    final splitAt = _splitAt(runes, settings.splitAt);
    final first = String.fromCharCodes(runes.take(splitAt)).trimRight();
    final second = String.fromCharCodes(runes.skip(splitAt)).trimLeft();

    final fs = math.min(w * .15, h * .24).clamp(18.0, 180.0).toDouble();
    final font = TextStyle(
      fontFamily: settings.fontFamily, fontSize: fs, fontWeight: settings.weight <= 300 ? FontWeight.w300 : settings.weight <= 400 ? FontWeight.w400 : settings.weight <= 500 ? FontWeight.w500 : settings.weight <= 600 ? FontWeight.w600 : settings.weight <= 700 ? FontWeight.w700 : FontWeight.w900,
      fontStyle: settings.italic ? FontStyle.italic : FontStyle.normal,
      color: _textColor(), height: 1,
      shadows: settings.textEffect == 'shadow' || settings.textEffect == 'glow'
          ? [Shadow(color: settings.textEffect == 'glow' ? _textColor().withValues(alpha: .6) : Colors.black.withValues(alpha: .6), blurRadius: fs * settings.textEffectAmount / 12, offset: const Offset(0, 2))]
          : const [],
    );
    final leftPainter = TextPainter(text: TextSpan(text: rtl ? second : first, style: font), textDirection: rtl ? TextDirection.rtl : TextDirection.ltr, maxLines: 1)..layout();
    final rightPainter = TextPainter(text: TextSpan(text: rtl ? first : second, style: font), textDirection: rtl ? TextDirection.rtl : TextDirection.ltr, maxLines: 1)..layout();
    final modeGap = settings.animation == 'portal' ? 1.08 : 2.4;
    final layout = calculateMotionCompositionLayout(
      canvasSize: size,
      fontSize: fs,
      leftWidth: leftPainter.width,
      rightWidth: rightPainter.width,
      leftHeight: leftPainter.height,
      rightHeight: rightPainter.height,
      progress: p,
      gapFactor: modeGap,
      revealHeight: state.height,
      alignX: settings.alignX,
      alignY: settings.alignY,
    );
    final leftOrigin = layout.leftOrigin;
    final rightOrigin = layout.rightOrigin;
    final designRect = layout.designRect;
    final aperture = layout.aperture;
    _paintReveal(canvas, size, aperture, designRect, image, p, state.phase, fs, settings);

    canvas.save();
    canvas.translate(leftOrigin.dx, leftOrigin.dy);
    canvas.scale(layout.scale);
    leftPainter.paint(canvas, Offset.zero);
    canvas.restore();
    canvas.save();
    canvas.translate(rightOrigin.dx, rightOrigin.dy);
    canvas.scale(layout.scale);
    rightPainter.paint(canvas, Offset.zero);
    canvas.restore();

    if (showGuides) _paintGuides(canvas, size);
  }

  int _splitAt(List<int> runes, int requested) {
    if (requested > 0 && requested < runes.length) return requested;
    final midpoint = runes.length / 2;
    final separators = [
      for (var i = 1; i < runes.length - 1; i++)
        if (String.fromCharCode(runes[i]).trim().isEmpty) i,
    ];
    if (separators.isEmpty) return (runes.length / 2).ceil();
    separators.sort((a, b) => (a - midpoint).abs().compareTo((b - midpoint).abs()));
    return separators.first;
  }

  void _paintBackground(Canvas canvas, Size size, int photoIndex) {
    final rect = Offset.zero & size;
    final bg = settings.background;
    if (bg == 'black') {
      canvas.drawColor(const Color(0xFF0F0F10), BlendMode.src);
    } else if (bg == 'white') {
      canvas.drawColor(Colors.white, BlendMode.src);
    } else if (bg == 'color') {
      canvas.drawColor(_parseColor(settings.backgroundColor), BlendMode.src);
    } else if (bg == 'photo' && backgroundImage != null) {
      _drawCover(canvas, backgroundImage!, rect, Paint()..filterQuality = FilterQuality.high);
      canvas.drawRect(rect, Paint()..color = const Color(0x14000000));
    } else if (bg == 'photo' && photos.isNotEmpty) {
      final colors = _sampleColors[photoIndex % _sampleColors.length];
      final shader = ui.Gradient.radial(Offset(size.width * .5, size.height * .45), size.longestSide * .7, colors);
      canvas.drawRect(rect, Paint()..shader = shader);
      canvas.drawRect(rect, Paint()..shader = ui.Gradient.linear(Offset.zero, Offset(size.width, size.height), [colors.last.withValues(alpha: .2), colors.first.withValues(alpha: .45)]));
      if (grain != null) canvas.drawRect(rect, Paint()..shader = ImageShader(grain!, TileMode.repeated, TileMode.repeated, Float64List.fromList([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]))..color = const Color(0x22FFFFFF));
    } else {
      canvas.drawColor(const Color(0xFFF3F3F3), BlendMode.src);
      if (grain != null) canvas.drawRect(rect, Paint()..shader = ImageShader(grain!, TileMode.repeated, TileMode.repeated, Float64List.fromList([.2, 0, 0, 0, 0, .2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]))..color = const Color(0x22FFFFFF));
    }
  }

  void _paintReveal(
    Canvas canvas,
    Size size,
    Rect liveRect,
    Rect designRect,
    ui.Image? image,
    double p,
    double phase,
    double fs,
    MotionSettings s,
  ) {
    if (image == null || liveRect.width < 1 || liveRect.height < 1) return;

    final x = designRect.left;
    final y = designRect.top;
    final w = designRect.width;
    final h = designRect.height;
    final center = designRect.center;
    final mode = s.animation;
    final detail = s.detail;
    final imagePaint = Paint()..filterQuality = FilterQuality.high;

    Path modePath() {
      switch (mode) {
        case 'portal':
          final diameter = w * (.05 + .95 * p);
          return Path()..addOval(Rect.fromCircle(center: center, radius: math.max(.5, diameter / 2).toDouble()));
        case 'ripple':
          final radius = math.min(w * .5, math.sqrt(w * w + h * h) * .54 * p);
          return Path()..addOval(Rect.fromCircle(center: center, radius: math.max(.5, radius).toDouble()));
        case 'wave':
          final waveHeight = fs * (.045 + .83 * p);
          final amplitude = math.min(fs * .055, waveHeight * .12).toDouble() * (.55 + s.energy / 100);
          final path = Path();
          const steps = 36;
          for (var i = 0; i <= steps; i++) {
            final u = i / steps;
            final envelope = math.sin(math.pi * u);
            final yy = center.dy - waveHeight / 2 + math.sin(u * math.pi * 2.1 + phase * 1.2) * amplitude * envelope;
            if (i == 0) {
              path.moveTo(x + u * w, yy);
            } else {
              path.lineTo(x + u * w, yy);
            }
          }
          for (var i = steps; i >= 0; i--) {
            final u = i / steps;
            final envelope = math.sin(math.pi * u);
            final yy = center.dy + waveHeight / 2 + math.sin(u * math.pi * 2.1 + phase * 1.2 + math.pi) * amplitude * envelope;
            path.lineTo(x + u * w, yy);
          }
          return path..close();
        case 'diamond':
          final rx = w * (.01 + .5 * p);
          final ry = h * (.015 + .49 * p);
          final angle = s.angle * math.pi / 180 + math.sin(phase * 2.1) * .035;
          final points = [Offset(0, -ry), Offset(rx, 0), Offset(0, ry), Offset(-rx, 0)];
          final path = Path();
          for (var i = 0; i < points.length; i++) {
            final point = points[i];
            final rotated = Offset(
              point.dx * math.cos(angle) - point.dy * math.sin(angle),
              point.dx * math.sin(angle) + point.dy * math.cos(angle),
            ) + center;
            if (i == 0) {
              path.moveTo(rotated.dx, rotated.dy);
            } else {
              path.lineTo(rotated.dx, rotated.dy);
            }
          }
          return path..close();
        case 'iris':
        case 'orbit':
          return Path()..addOval(Rect.fromCenter(
            center: center,
            width: math.max(1.0, w * (.02 + .98 * p)).toDouble(),
            height: math.max(1.0, h * (.02 + .98 * p)).toDouble(),
          ));
        case 'diagonal':
          final safeAngle = s.angle.clamp(-60.0, 60.0).toDouble();
          final maxSlant = w * math.min(p, 1 - p);
          final slant = (math.tan(safeAngle * math.pi / 180) * h).clamp(-maxSlant, maxSlant).toDouble();
          final front = x + w * p;
          return Path()
            ..moveTo(x, y)
            ..lineTo(front + slant, y)
            ..lineTo(front - slant, y + h)
            ..lineTo(x, y + h)
            ..close();
        case 'scan':
          return Path()..addRect(Rect.fromLTWH(x, y, w * p, h));
        case 'cross':
          final barW = w * (.02 + .48 * p);
          final barH = h * (.035 + .465 * p);
          final cross = Path()
            ..addRect(Rect.fromCenter(center: center, width: barW * 2, height: barH * .66))
            ..addRect(Rect.fromCenter(center: center, width: barW * .66, height: barH * 2));
          return cross;
        case 'capsule':
          return Path()..addRRect(RRect.fromRectAndRadius(
            liveRect,
            Radius.circular(math.min(liveRect.width, liveRect.height) / 2),
          ));
        case 'shutter':
        case 'blinds':
        default:
          return Path()..addRRect(RRect.fromRectAndRadius(
            designRect,
            Radius.circular(math.min(w, h) / 2),
          ));
      }
    }

    final clip = modePath();
    canvas.save();
    if (mode == 'shutter') {
      canvas.clipRRect(RRect.fromRectAndRadius(
        designRect,
        Radius.circular(math.min(fs * .15, h * .2)),
      ));
      _drawCover(canvas, image, designRect, imagePaint);
      final cover = w * .5 * (1 - p);
      if (cover > .4) {
        final panel = Paint()..color = const Color(0xFF222225);
        canvas.drawRect(Rect.fromLTWH(x, y, cover, h), panel);
        canvas.drawRect(Rect.fromLTWH(x + w - cover, y, cover, h), panel);
      }
    } else if (mode == 'blinds') {
      canvas.clipRRect(RRect.fromRectAndRadius(
        designRect,
        Radius.circular(math.min(fs * .12, h * .15)),
      ));
      _drawCover(canvas, image, designRect, imagePaint);
      if (p < 1) {
        final stride = w / 8;
        final travel = p * (w + stride);
        for (var i = 0; i < 8; i++) {
          final direction = i.isOdd ? -1.0 : 1.0;
          final left = x + i * stride + direction * travel;
          canvas.drawRect(
            Rect.fromLTWH(left, y, stride + 1, h),
            Paint()..color = i.isOdd ? const Color(0xFF252529) : const Color(0xFF1F2023),
          );
        }
      }
    } else {
      canvas.clipPath(clip);
      _drawCover(canvas, image, designRect, imagePaint);
    }
    canvas.restore();

    if (detail > 6 && p > .035 && p < .99) {
      final stroke = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = math.max(1.0, fs * .014).toDouble()
        ..color = const Color(0x55202022);
      if (mode == 'portal' || mode == 'ripple' || mode == 'orbit' || mode == 'iris' || mode == 'diamond' || mode == 'wave' || mode == 'diagonal' || mode == 'cross') {
        canvas.drawPath(clip, stroke);
      } else if (mode == 'scan') {
        final front = x + w * p;
        canvas.drawLine(
          Offset(front, y + h * .08),
          Offset(front, y + h * .92),
          Paint()..color = const Color(0x66888888)..strokeWidth = math.max(1.0, fs * .012).toDouble(),
        );
      } else {
        canvas.drawRRect(RRect.fromRectAndRadius(
          liveRect,
          Radius.circular(math.min(liveRect.width, liveRect.height) / 2),
        ), stroke);
      }
    }
  }

  void _drawCover(Canvas canvas, ui.Image image, Rect dst, Paint paint) {
    final imageRatio = image.width / image.height;
    final boxRatio = dst.width / dst.height;
    Rect src;
    if (imageRatio > boxRatio) {
      final width = image.height * boxRatio;
      src = Rect.fromLTWH((image.width - width) / 2, 0, width, image.height.toDouble());
    } else {
      final height = image.width / boxRatio;
      src = Rect.fromLTWH(0, (image.height - height) / 2, image.width.toDouble(), height);
    }
    canvas.drawImageRect(image, src, dst, paint);
  }

  void _paintGuides(Canvas canvas, Size size) {
    final paint = Paint()..color = const Color(0x66FFFFFF)..strokeWidth = 1;
    canvas.drawRect(Rect.fromLTWH(size.width * .1, size.height * .1, size.width * .8, size.height * .8), paint..style = PaintingStyle.stroke);
    canvas.drawLine(Offset(size.width / 3, 0), Offset(size.width / 3, size.height), paint..style = PaintingStyle.stroke);
    canvas.drawLine(Offset(size.width * 2 / 3, 0), Offset(size.width * 2 / 3, size.height), paint);
    canvas.drawLine(Offset(0, size.height / 3), Offset(size.width, size.height / 3), paint);
    canvas.drawLine(Offset(0, size.height * 2 / 3), Offset(size.width, size.height * 2 / 3), paint);
  }

  Color _textColor() {
    if (settings.textColor != 'auto') return _parseColor(settings.textColor);
    return settings.background == 'black' || (settings.background == 'color' && _isDark(_parseColor(settings.backgroundColor)))
        ? const Color(0xFFF4F4F4)
        : const Color(0xFF161616);
  }

  bool _isDark(Color color) => color.r * .2126 + color.g * .7152 + color.b * .0722 < .48;

  Color _parseColor(String value) {
    var text = value.replaceAll('#', '').trim();
    if (text.length == 3) text = text.split('').map((e) => '$e$e').join();
    if (text.length != 6) return const Color(0xFF252B35);
    return Color(int.parse('FF$text', radix: 16));
  }

  @override
  bool shouldRepaint(covariant MotionCanvasPainter oldDelegate) =>
      oldDelegate.settings != settings || oldDelegate.time != time ||
      oldDelegate.photos != photos || oldDelegate.backgroundImage != backgroundImage || oldDelegate.showGuides != showGuides;
}

const _sampleColors = [
  [Color(0xFFEDD7C8), Color(0xFFB1C6C9), Color(0xFFB8A6C9)],
  [Color(0xFF263D4B), Color(0xFFB67757), Color(0xFF5D7C7F)],
  [Color(0xFFE4B8A3), Color(0xFF778E9E), Color(0xFFDFD0B8)],
  [Color(0xFF2B3238), Color(0xFF957A65), Color(0xFF667F80)],
];

class _RevealState {
  const _RevealState(this.photoIndex, this.width, this.height, this.phase);
  final int photoIndex;
  final double width;
  final double height;
  final double phase;
}

const double _intro = .42;
const double _gap = .06;
const double _pop = .46;
const double _pre = _intro + _gap + _pop;
const List<List<double>> _cycle = [
  [.78, .9, 2.4, 1],
  [2.05, 2.4, 2.4, 0],
  [.52, 2.4, .9, -1],
  [.06, .9, .9, 0],
  [.36, .9, .1, -2],
  [.08, .1, .1, 0],
  [.46, .1, .9, 1],
  [.04, .9, .9, 0],
];
final double _cycleLength = _cycle.fold<double>(0.0, (sum, item) => sum + item[0]);

_RevealState _resolveState(double time, int count) {
  final safeCount = math.max(1, count).toInt();
  final duration = _pre + (safeCount - 1) * _cycleLength + .78 + 2.05;
  final t = math.max(0.0, time).toDouble();
  if (t >= duration) return _RevealState(safeCount - 1, 2.4, .9, 2.83);
  if (t < _intro) {
    return _RevealState(0, .1, .9 * _settle(t / _intro), t);
  }
  if (t < _intro + _gap) return _RevealState(0, .1, .9, t - _intro);
  if (t < _pre) {
    final local = ((t - _intro - _gap) / _pop).clamp(0.0, 1.0).toDouble();
    return _RevealState(0, .1 + .8 * _spring(local), .9, t - _intro - _gap);
  }

  final elapsed = t - _pre;
  final cycleIndex = (elapsed / _cycleLength).floor();
  final within = elapsed - cycleIndex * _cycleLength;
  var cursor = 0.0;
  var width = .9;
  var phase = within;
  for (final step in _cycle) {
    final stepDuration = step[0];
    if (within < cursor + stepDuration) {
      final local = ((within - cursor) / stepDuration).clamp(0.0, 1.0).toDouble();
      final direction = step[3].toInt();
      final eased = direction == 1
          ? _spring(local)
          : direction == -1 || direction == -2
              ? _settle(local)
              : local;
      width = step[1] + (step[2] - step[1]) * eased;
      break;
    }
    cursor += stepDuration;
  }
  final photoIndex = (within >= 3.77 ? cycleIndex + 1 : cycleIndex)
      .clamp(0, safeCount - 1)
      .toInt();
  phase = within >= 3.77 ? within - 3.77 : within;
  return _RevealState(photoIndex, width, .9, phase);
}

double _easeOut(double value) => 1 - math.pow(1 - value.clamp(0.0, 1.0), 4).toDouble();
double _settle(double value) => value >= 1 ? 1 : 1 - math.exp(-8 * value) * (1 + 8 * value);
double _spring(double value) => value >= 1 ? 1 : 1 - math.exp(-.74 * 7.2 * value) * (math.cos(7.2 * math.sqrt(1 - .74 * .74) * value) + (.74 * 7.2 / (7.2 * math.sqrt(1 - .74 * .74))) * math.sin(7.2 * math.sqrt(1 - .74 * .74) * value));

double _curve(double p, String animation, String curve) {
  final t = p.clamp(0.0, 1.0).toDouble();
  if (curve == 'smooth' || animation == 'orbit' && curve == 'native') return t * t * (3 - 2 * t);
  if (curve == 'easeOut') return _easeOut(t);
  if (curve == 'easeInOut') return t < .5 ? 4 * t * t * t : 1 - math.pow(-2 * t + 2, 3).toDouble() / 2;
  if (curve == 'snap') return t < .78 ? math.pow(t / .78, 2).toDouble() * .94 : .94 + .06 * _easeOut((t - .78) / .22);
  if (curve == 'spring') return 1 - math.exp(-7 * t) * math.cos(9.65 * t);
  switch (animation) {
    case 'wave': case 'cross': return (1 - math.cos(math.pi * t)) / 2;
    case 'shutter': return 1 - math.pow(1 - t, 4).toDouble();
    case 'blinds': return 1 - math.pow(1 - t, 3).toDouble();
    case 'portal': return (1 + 2.28 * math.pow(t - 1, 3) + 1.28 * math.pow(t - 1, 2)).toDouble().clamp(0.0, 1.0).toDouble();
    case 'iris': return 1 - math.pow(1 - t, 3).toDouble();
    case 'diamond': return t < 1 ? 1 - math.pow(1 - t, 2.7).toDouble() : 1;
    case 'ripple': return 1 - math.pow(1 - t, 2.4).toDouble();
    case 'orbit': return t * t * (3 - 2 * t);
    case 'scan': return 1 - math.pow(1 - t, 3.2).toDouble();
    default: return t;
  }
}
