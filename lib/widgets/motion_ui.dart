import 'dart:ui';
import 'package:flutter/material.dart';

const paper = Color(0xFFF4F3F0);
const ink = Color(0xFF171719);
const muted = Color(0xFF85858D);
const line = Color(0xFFE5E4E1);
const soft = Color(0xFFFAF9F7);

class BrandLockup extends StatelessWidget {
  const BrandLockup({super.key, this.dark = false, this.compact = false});
  final bool dark;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final color = dark ? const Color(0xFFF5F4F1) : ink;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Container(
        width: compact ? 27 : 31,
        height: compact ? 27 : 31,
        decoration: BoxDecoration(color: dark ? const Color(0xFF29292D) : const Color(0xFFE8E7E3), borderRadius: BorderRadius.circular(9)),
        padding: const EdgeInsets.all(5),
        child: Image.asset('assets/images/logo.png', color: color, fit: BoxFit.contain),
      ),
      const SizedBox(width: 9),
      Text('Motion Kit', style: TextStyle(color: color, fontSize: compact ? 14 : 16, letterSpacing: -.5, fontWeight: FontWeight.w800)),
      if (!compact) ...[
        const SizedBox(width: 6),
        Text('STUDIO', style: TextStyle(color: dark ? const Color(0xFF777780) : muted, fontSize: 9, letterSpacing: 1.1, fontWeight: FontWeight.w700)),
      ],
    ]);
  }
}

class SoftCard extends StatelessWidget {
  const SoftCard({super.key, required this.child, this.padding = const EdgeInsets.all(18), this.radius = 20, this.color = Colors.white, this.border = line});
  final Widget child;
  final EdgeInsets padding;
  final double radius;
  final Color color;
  final Color border;

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(radius),
    child: BackdropFilter(
      filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
      child: Container(
        padding: padding,
        decoration: BoxDecoration(color: color.withValues(alpha: .88), borderRadius: BorderRadius.circular(radius), border: Border.all(color: border.withValues(alpha: .9))),
        child: child,
      ),
    ),
  );
}

class SectionHeading extends StatelessWidget {
  const SectionHeading(this.title, {super.key, this.action, this.onAction, this.count});
  final String title;
  final String? action;
  final VoidCallback? onAction;
  final String? count;

  @override
  Widget build(BuildContext context) => Row(children: [
    Expanded(child: Text(title, style: const TextStyle(fontSize: 17, letterSpacing: -.45, fontWeight: FontWeight.w800))),
    if (count != null) Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4), decoration: BoxDecoration(color: const Color(0xFFE9E8E5), borderRadius: BorderRadius.circular(20)), child: Text(count!, style: const TextStyle(color: muted, fontSize: 11, fontWeight: FontWeight.w700))),
    if (action != null) TextButton(onPressed: onAction, style: TextButton.styleFrom(foregroundColor: ink, visualDensity: VisualDensity.compact), child: Row(children: [Text(action!, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)), const SizedBox(width: 5), const Icon(Icons.arrow_forward_rounded, size: 15)])),
  ]);
}

class PageHeader extends StatelessWidget {
  const PageHeader({super.key, required this.onImport, this.onOpenSettings});
  final VoidCallback onImport;
  final VoidCallback? onOpenSettings;

  @override
  Widget build(BuildContext context) => Container(
    height: 64,
    padding: const EdgeInsets.symmetric(horizontal: 20),
    decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0x14232326)))),
    child: Row(children: [
      const BrandLockup(),
      const Spacer(),
      IconButton(tooltip: 'Import project', onPressed: onImport, icon: const Icon(Icons.file_upload_outlined, size: 20)),
      if (onOpenSettings != null) IconButton(tooltip: 'Settings', onPressed: onOpenSettings, icon: const Icon(Icons.tune_rounded, size: 20)),
    ]),
  );
}

class DockButton extends StatelessWidget {
  const DockButton({super.key, required this.icon, required this.label, required this.active, required this.onTap});
  final IconData icon;
  final String label;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Expanded(child: InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(18),
    child: AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      padding: const EdgeInsets.symmetric(vertical: 9),
      decoration: BoxDecoration(color: active ? const Color(0xFFE9E8E5) : Colors.transparent, borderRadius: BorderRadius.circular(16)),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 19, color: active ? ink : const Color(0xFF88878E)),
        const SizedBox(height: 4),
        Text(label, maxLines: 1, style: TextStyle(fontSize: 9, fontWeight: active ? FontWeight.w800 : FontWeight.w600, color: active ? ink : const Color(0xFF88878E))),
      ]),
    ),
  ));
}

class PrimaryButton extends StatelessWidget {
  const PrimaryButton({super.key, required this.label, required this.onPressed, this.icon, this.fullWidth = false, this.light = false});
  final String label;
  final VoidCallback onPressed;
  final IconData? icon;
  final bool fullWidth;
  final bool light;

  @override
  Widget build(BuildContext context) {
    final child = Row(mainAxisSize: MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, children: [
      if (icon != null) ...[Icon(icon, size: 17), const SizedBox(width: 8)],
      Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
    ]);
    return SizedBox(
      width: fullWidth ? double.infinity : null,
      height: 44,
      child: FilledButton(
        onPressed: onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: light ? const Color(0xFFF2F1EE) : ink,
          foregroundColor: light ? ink : Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          padding: const EdgeInsets.symmetric(horizontal: 17),
          elevation: 0,
        ),
        child: child,
      ),
    );
  }
}

class MotionChip extends StatelessWidget {
  const MotionChip(this.label, {super.key, this.selected = false, this.onTap});
  final String label;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(50),
    child: AnimatedContainer(
      duration: const Duration(milliseconds: 160),
      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 9),
      decoration: BoxDecoration(color: selected ? ink : Colors.white, border: Border.all(color: selected ? ink : line), borderRadius: BorderRadius.circular(50)),
      child: Text(label, style: TextStyle(color: selected ? Colors.white : const Color(0xFF686870), fontSize: 11, fontWeight: FontWeight.w700)),
    ),
  );
}
