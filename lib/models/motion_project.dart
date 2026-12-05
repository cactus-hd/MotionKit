import 'dart:convert';

const motionKinds = <String>[
  'capsule', 'portal', 'wave', 'shutter', 'iris', 'diamond',
  'diagonal', 'blinds', 'cross', 'ripple', 'orbit', 'scan',
];

const recipePresets = <Map<String, dynamic>>[
  {'id': 'editorial', 'name': 'Editorial', 'animation': 'capsule', 'ratio': '4:5', 'bg': 'grain', 'energy': 42, 'detail': 24, 'angle': 8},
  {'id': 'orbit', 'name': 'Orbit', 'animation': 'orbit', 'ratio': '1:1', 'bg': 'photo', 'energy': 66, 'detail': 72, 'angle': 18},
  {'id': 'signal', 'name': 'Signal', 'animation': 'scan', 'ratio': '16:9', 'bg': 'black', 'energy': 88, 'detail': 82, 'angle': 0},
  {'id': 'cut', 'name': 'Cut', 'animation': 'diagonal', 'ratio': '9:16', 'bg': 'white', 'energy': 78, 'detail': 56, 'angle': 28},
  {'id': 'wave', 'name': 'Wave', 'animation': 'wave', 'ratio': '4:5', 'bg': 'photo', 'energy': 36, 'detail': 48, 'angle': 0},
  {'id': 'precision', 'name': 'Precision', 'animation': 'diamond', 'ratio': '1:1', 'bg': 'grain', 'energy': 50, 'detail': 68, 'angle': 0},
];

class MotionSettings {
  MotionSettings({
    this.text = 'MOTION', this.splitAt = -1, this.weight = 900,
    this.kashida = 2, this.ratio = '1:1', this.textColor = 'auto',
    this.fontFamily = 'Figtree', this.fontName = 'Figtree',
    Map<String, String>? wordColors, this.italic = false,
    this.textEffect = 'none', this.textEffectAmount = 4,
    this.alignX = 'center', this.alignY = 'center', this.background = 'grain',
    this.backgroundColor = '#252b35', this.endHold = 3,
    this.animation = 'capsule', this.curve = 'native', this.energy = 55,
    this.detail = 45, this.angle = 18, this.speed = 1, this.loop = true,
  }) : wordColors = wordColors ?? <String, String>{};

  String text;
  int splitAt;
  int weight;
  int kashida;
  String ratio;
  String textColor;
  String fontFamily;
  String fontName;
  Map<String, String> wordColors;
  bool italic;
  String textEffect;
  double textEffectAmount;
  String alignX;
  String alignY;
  String background;
  String backgroundColor;
  double endHold;
  String animation;
  String curve;
  double energy;
  double detail;
  double angle;
  double speed;
  bool loop;

  Map<String, dynamic> toJson() => {
    'text': text, 'splitAt': splitAt, 'weight': weight, 'kashida': kashida,
    'ratio': ratio, 'textColor': textColor, 'wordColors': wordColors,
    'fontFamily': fontFamily, 'fontName': fontName,
    'italic': italic, 'textEffect': textEffect, 'textEffectAmount': textEffectAmount,
    'alignX': alignX, 'alignY': alignY, 'background': background,
    'backgroundColor': backgroundColor, 'endHold': endHold,
    'animation': animation, 'curve': curve, 'energy': energy,
    'detail': detail, 'angle': angle, 'speed': speed, 'loop': loop,
  };

  factory MotionSettings.fromJson(Map<String, dynamic> json) => MotionSettings(
    text: json['text'] as String? ?? 'MOTION',
    splitAt: json['splitAt'] as int? ?? -1,
    weight: json['weight'] as int? ?? 900,
    kashida: json['kashida'] as int? ?? 2,
    ratio: json['ratio'] as String? ?? '1:1',
    textColor: json['textColor'] as String? ?? 'auto',
    fontFamily: json['fontFamily'] as String? ?? 'Figtree',
    fontName: json['fontName'] as String? ?? 'Figtree',
    wordColors: (json['wordColors'] as Map?)?.map((k, v) => MapEntry('$k', '$v')) ?? {},
    italic: json['italic'] as bool? ?? false,
    textEffect: json['textEffect'] as String? ?? 'none',
    textEffectAmount: (json['textEffectAmount'] as num?)?.toDouble() ?? 4,
    alignX: json['alignX'] as String? ?? 'center',
    alignY: json['alignY'] as String? ?? 'center',
    background: json['background'] as String? ?? 'grain',
    backgroundColor: json['backgroundColor'] as String? ?? '#252b35',
    endHold: (json['endHold'] as num?)?.toDouble() ?? 3,
    animation: json['animation'] as String? ?? 'capsule',
    curve: json['curve'] as String? ?? 'native',
    energy: (json['energy'] as num?)?.toDouble() ?? 55,
    detail: (json['detail'] as num?)?.toDouble() ?? 45,
    angle: (json['angle'] as num?)?.toDouble() ?? 18,
    speed: (json['speed'] as num?)?.toDouble() ?? 1,
    loop: json['loop'] as bool? ?? true,
  );

  MotionSettings clone() => MotionSettings.fromJson(jsonDecode(jsonEncode(toJson())) as Map<String, dynamic>);
}

class MotionProject {
  MotionProject({
    required this.id, required this.title, required this.createdAt,
    required this.updatedAt, MotionSettings? settings, List<String>? photos,
    this.thumbnailPath, Map<String, dynamic>? extra,
  }) : settings = settings ?? MotionSettings(), photos = photos ?? <String>[], extra = extra ?? <String, dynamic>{};

  final String id;
  String title;
  final DateTime createdAt;
  DateTime updatedAt;
  MotionSettings settings;
  List<String> photos;
  String? thumbnailPath;
  Map<String, dynamic> extra;

  Map<String, dynamic> toJson() => {
    'id': id, 'title': title, 'createdAt': createdAt.toIso8601String(),
    'updatedAt': updatedAt.toIso8601String(), 'settings': settings.toJson(),
    'photos': photos, 'thumbnailPath': thumbnailPath, 'extra': extra,
  };

  factory MotionProject.fromJson(Map<String, dynamic> json) => MotionProject(
    id: json['id'] as String,
    title: json['title'] == 'Untitled Video'
        ? 'Untitled Motion'
        : json['title'] as String? ?? 'Untitled',
    createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ?? DateTime.now(),
    updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? '') ?? DateTime.now(),
    settings: MotionSettings.fromJson((json['settings'] as Map?)?.cast<String, dynamic>() ?? {}),
    photos: (json['photos'] as List?)?.cast<String>() ?? [],
    thumbnailPath: json['thumbnailPath'] as String?,
    extra: (json['extra'] as Map?)?.cast<String, dynamic>() ?? {},
  );
}

String compactId() => DateTime.now().microsecondsSinceEpoch.toRadixString(36);
