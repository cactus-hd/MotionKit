import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'screens/home_shell.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.white,
    statusBarIconBrightness: Brightness.dark,
    systemNavigationBarColor: Colors.white,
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
      scaffoldBackgroundColor: Colors.white,
      colorScheme: const ColorScheme.light(
        primary: Color(0xFF596CFF),
        onPrimary: Colors.white,
        secondary: Color(0xFFFF5286),
        surface: Colors.white,
        error: Color(0xFFB93838),
      ),
      splashFactory: InkSparkle.splashFactory,
      dividerColor: const Color(0xFFE5E4E1),
      textSelectionTheme: const TextSelectionThemeData(
        cursorColor: Color(0xFF596CFF),
        selectionColor: Color(0x33596CFF),
        selectionHandleColor: Color(0xFF596CFF),
      ),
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
          backgroundColor: Colors.white,
          foregroundColor: Color(0xFF171719),
          elevation: 0,
          centerTitle: false,
        ),
      ),
      home: const HomeShell(),
    );
  }
}
