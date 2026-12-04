import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'screens/home_shell.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Color(0xFFF4F3F0),
    statusBarIconBrightness: Brightness.dark,
    systemNavigationBarColor: Color(0xFFF4F3F0),
    systemNavigationBarIconBrightness: Brightness.dark,
  ));
  runApp(const MotionKitApp());
}

class MotionKitApp extends StatelessWidget {
  const MotionKitApp({super.key});

  @override
  Widget build(BuildContext context) {
    final base = ThemeData(
      useMaterial3: true,
      scaffoldBackgroundColor: const Color(0xFFF4F3F0),
      colorScheme: const ColorScheme.light(
        primary: Color(0xFF171719),
        onPrimary: Colors.white,
        secondary: Color(0xFF8A8990),
        surface: Colors.white,
        error: Color(0xFFB93838),
      ),
      splashFactory: InkSparkle.splashFactory,
      dividerColor: const Color(0xFFE5E4E1),
    );
    return MaterialApp(
      title: 'Motion Kit',
      debugShowCheckedModeBanner: false,
      theme: base.copyWith(
        textTheme: GoogleFonts.figtreeTextTheme(base.textTheme).apply(
          bodyColor: const Color(0xFF171719),
          displayColor: const Color(0xFF171719),
        ),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFFF4F3F0),
          foregroundColor: Color(0xFF171719),
          elevation: 0,
          centerTitle: false,
        ),
      ),
      home: const HomeShell(),
    );
  }
}
