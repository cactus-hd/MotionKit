// This is a basic Flutter widget test.
//
// To perform an interaction with a widget in your test, use the WidgetTester
// utility in the flutter_test package. For example, you can send tap and scroll
// gestures. You can also use WidgetTester to find child widgets in the widget
// tree, read text, and verify that the values of widget properties are correct.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:motion_kit_flutter/main.dart';
import 'package:motion_kit_flutter/services/project_store.dart';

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
    expect(find.text('Make type move.'), findsOneWidget);
    expect(find.text('Create motion'), findsOneWidget);
    expect(find.text('Browse styles'), findsOneWidget);
    expect(find.text('Settings'), findsNothing);
    expect(find.text('Edit video'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('selecting a template opens a project with its recipe', (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(const MotionKitApp());
    await tester.tap(find.text('Templates').first);
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('template-editorial')), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('template-editorial')));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    final projects = await ProjectStore().loadAll();
    expect(projects, hasLength(1));
    expect(projects.single.title, 'Editorial');
    expect(projects.single.settings.ratio, '4:5');
    expect(projects.single.settings.animation, 'capsule');
    expect(tester.takeException(), isNull);
  });

  testWidgets('motion editor renders its preview, timeline, and tools', (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(const MotionKitApp());
    await tester.pump();
    await tester.tap(find.text('Create motion').first);
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    expect(find.text('PREVIEW'), findsOneWidget);
    expect(find.text('TIMELINE'), findsOneWidget);
    expect(find.text('PHOTOS'), findsOneWidget);
    expect(find.text('Motion'), findsOneWidget);
    await tester.tap(find.text('Text').first);
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('TYPEFACE'), findsOneWidget);
    expect(find.text('Import font'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
