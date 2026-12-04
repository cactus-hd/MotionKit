// This is a basic Flutter widget test.
//
// To perform an interaction with a widget in your test, use the WidgetTester
// utility in the flutter_test package. For example, you can send tap and scroll
// gestures. You can also use WidgetTester to find child widgets in the widget
// tree, read text, and verify that the values of widget properties are correct.

import 'dart:ui' show Size;

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:motion_kit_flutter/main.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets('Motion Kit home screen starts', (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(const MotionKitApp());
    await tester.pumpAndSettle();

    expect(find.text('Motion Kit'), findsWidgets);
    expect(find.text('Your next cut.'), findsOneWidget);
    expect(find.text('New motion'), findsOneWidget);
    expect(find.text('Edit video'), findsOneWidget);
  });

  testWidgets('video edit action opens the clip timeline', (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(const MotionKitApp());
    await tester.tap(find.text('Edit video'));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    expect(find.text('VIDEO STUDIO'), findsOneWidget);
    expect(find.text('TIMELINE'), findsOneWidget);
    expect(find.text('Add video or photo clips'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('motion editor renders its preview, timeline, and tools', (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(const MotionKitApp());
    await tester.pump();
    await tester.tap(find.text('New motion').first);
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    expect(find.text('PREVIEW'), findsOneWidget);
    expect(find.text('TIMELINE'), findsOneWidget);
    expect(find.text('PHOTOS'), findsOneWidget);
    expect(find.text('Motion'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
