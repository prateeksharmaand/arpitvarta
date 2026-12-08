import 'package:flutter/material.dart';
import '../theme/app_theme.dart';

/// Shared look for the sign-in and password-reset screens (soft gradient page, large logo,
/// two-tone title, divider, rounded fields, pill button).

/// Page background: soft brand-tinted gradient with two blurred accent circles, and an
/// optional two-line tagline at the bottom. [child] sits on top (already inside a SafeArea);
/// The tagline sits below the (scrolling) content in the layout, never over it, so a tall form
/// can't run into it; it is hidden while the keyboard is open.
class AuthBackground extends StatelessWidget {
  /// Breathing room under the content, above the tagline.
  static double footerSpace(BuildContext context) => 16;
  final Widget child;
  final String watermark; // kept for API compatibility; no longer drawn
  /// Two-line tagline shown at the bottom, e.g. ['Talk to Trusted', 'Professionals Anytime'].
  final List<String> tagline;
  const AuthBackground({super.key, required this.child, this.watermark = '', this.tagline = const []});

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final accent = context.clr.accent;
    final top = dark ? context.clr.surface : Color.alphaBlend(accent.withValues(alpha: 0.05), Colors.white);
    final bottom = dark ? context.clr.bg : Color.alphaBlend(accent.withValues(alpha: 0.12), Colors.white);
    Widget blob(double size, double alpha) => Container(
          width: size,
          height: size,
          decoration: BoxDecoration(shape: BoxShape.circle, gradient: RadialGradient(colors: [accent.withValues(alpha: alpha), accent.withValues(alpha: 0)])),
        );
    return Container(
      constraints: const BoxConstraints.expand(), // fill the whole screen, however short the content
      decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [top, top, bottom])),
      child: Stack(fit: StackFit.expand, children: [
        Positioned(top: -80, right: -80, child: IgnorePointer(child: blob(260, dark ? 0.14 : 0.18))),
        Positioned(bottom: -100, left: -90, child: IgnorePointer(child: blob(300, dark ? 0.12 : 0.16))),
        SafeArea(
          child: Column(children: [
            Expanded(child: child),
            if (tagline.isNotEmpty && MediaQuery.viewInsetsOf(context).bottom == 0)
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 4, 24, 16),
                child: IgnorePointer(child: _Tagline(lines: tagline)),
              ),
          ]),
        ),
      ]),
    );
  }
}

/// Round back button in a soft white circle.
class AuthBackButton extends StatelessWidget {
  const AuthBackButton({super.key});
  @override
  Widget build(BuildContext context) => Material(
        color: context.clr.surface.withValues(alpha: 0.7),
        shape: CircleBorder(side: BorderSide(color: context.clr.border)),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: () => Navigator.maybePop(context),
          child: SizedBox(width: 44, height: 44, child: Icon(Icons.chevron_left_rounded, color: context.clr.txtPrimary, size: 28)),
        ),
      );
}

/// Logo, two-tone title ("Welcome" + accent "Back"), subtitle and the star divider.
class AuthHeader extends StatelessWidget {
  final String logo;
  final String title;
  final String accentTitle;
  final String subtitle;
  const AuthHeader({super.key, required this.logo, required this.title, required this.accentTitle, required this.subtitle});

  @override
  Widget build(BuildContext context) {
    final accent = context.clr.accent;
    Widget line(Alignment from) => Expanded(
          child: Container(height: 1.5, decoration: BoxDecoration(gradient: LinearGradient(begin: from, end: from == Alignment.centerLeft ? Alignment.centerRight : Alignment.centerLeft, colors: [accent.withValues(alpha: 0), accent]))),
        );
    return Column(children: [
      Image.asset(logo, width: 116, height: 116, fit: BoxFit.contain),
      const SizedBox(height: 18),
      Text.rich(
        TextSpan(children: [
          TextSpan(text: title, style: TextStyle(color: context.clr.txtPrimary)),
          if (accentTitle.isNotEmpty) TextSpan(text: ' $accentTitle', style: TextStyle(color: accent)),
        ]),
        textAlign: TextAlign.center,
        style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w800, height: 1.15),
      ),
      const SizedBox(height: 8),
      Text(subtitle, textAlign: TextAlign.center, style: TextStyle(color: context.clr.txtSecondary, fontSize: 15.5)),
      const SizedBox(height: 14),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 40),
        child: Row(children: [
          line(Alignment.centerLeft),
          Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: Icon(Icons.circle, color: accent, size: 8)),
          line(Alignment.centerRight),
        ]),
      ),
    ]);
  }
}

/// Rounded field with a leading icon, as in the design (placeholder text, no floating label).
class AuthField extends StatelessWidget {
  final TextEditingController controller;
  final String hint;
  final IconData icon;
  final bool obscure;
  final Widget? suffix;
  final TextInputType? keyboardType;
  final String? Function(String?)? validator;
  final Iterable<String>? autofillHints;
  final TextInputAction? textInputAction;
  final ValueChanged<String>? onSubmitted;
  final int? maxLength;
  const AuthField({
    super.key,
    required this.controller,
    required this.hint,
    required this.icon,
    this.obscure = false,
    this.suffix,
    this.keyboardType,
    this.validator,
    this.autofillHints,
    this.textInputAction,
    this.onSubmitted,
    this.maxLength,
  });

  @override
  Widget build(BuildContext context) {
    OutlineInputBorder border(Color c, [double w = 1.2]) => OutlineInputBorder(borderRadius: BorderRadius.circular(18), borderSide: BorderSide(color: c, width: w));
    return TextFormField(
      controller: controller,
      obscureText: obscure,
      keyboardType: keyboardType,
      validator: validator,
      autofillHints: autofillHints,
      textInputAction: textInputAction,
      onFieldSubmitted: onSubmitted,
      maxLength: maxLength,
      style: TextStyle(color: context.clr.txtPrimary, fontSize: 16),
      decoration: InputDecoration(
        hintText: hint,
        counterText: '',
        hintStyle: TextStyle(color: context.clr.txtMuted, fontSize: 16),
        filled: true,
        fillColor: context.clr.surface.withValues(alpha: 0.65),
        contentPadding: const EdgeInsets.symmetric(vertical: 20, horizontal: 18),
        prefixIcon: Padding(padding: const EdgeInsets.only(left: 18, right: 12), child: Icon(icon, color: context.clr.txtSecondary, size: 24)),
        prefixIconConstraints: const BoxConstraints(minWidth: 54),
        suffixIcon: suffix,
        enabledBorder: border(context.clr.border),
        focusedBorder: border(context.clr.accent, 1.6),
        errorBorder: border(context.clr.error),
        focusedErrorBorder: border(context.clr.error, 1.6),
      ),
    );
  }
}

/// The app's standard primary button (theme ElevatedButton: solid brand colour, 52 px, 12 px corners),
/// with the same small spinner the other buttons show while busy.
class AuthPrimaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool busy;
  const AuthPrimaryButton({super.key, required this.label, required this.onPressed, this.busy = false});

  @override
  Widget build(BuildContext context) => SizedBox(
        width: double.infinity,
        child: ElevatedButton(
          onPressed: busy ? null : onPressed,
          child: busy ? SizedBox(height: 20, width: 20, child: CircularProgressIndicator(color: context.clr.onAccent, strokeWidth: 2)) : Text(label),
        ),
      );
}

/// A line of text between two thin rules, e.g. "Don't have an account? Sign Up".
class AuthDividerText extends StatelessWidget {
  final Widget child;
  const AuthDividerText({super.key, required this.child});
  @override
  Widget build(BuildContext context) => Row(children: [
        Expanded(child: Divider(color: context.clr.border, thickness: 1)),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: child),
        Expanded(child: Divider(color: context.clr.border, thickness: 1)),
      ]);
}

/// Red message box for sign-in / reset errors.
class AuthErrorBox extends StatelessWidget {
  final String message;
  const AuthErrorBox(this.message, {super.key});
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 16),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: context.clr.error.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: context.clr.error.withValues(alpha: 0.3)),
        ),
        child: Row(children: [
          Icon(Icons.error_outline, color: context.clr.error, size: 18),
          const SizedBox(width: 8),
          Expanded(child: Text(message, style: TextStyle(color: context.clr.error, fontSize: 13))),
        ]),
      );
}

/// The footer's handwritten-style line (right side, over the haze) with an orange brush stroke.
class _Tagline extends StatelessWidget {
  final List<String> lines;
  const _Tagline({required this.lines});
  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, children: [
        for (final l in lines)
          Text(l, textAlign: TextAlign.center, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, height: 1.3, color: context.clr.txtSecondary)),
        const SizedBox(height: 8),
        Container(width: 48, height: 3, decoration: BoxDecoration(borderRadius: BorderRadius.circular(4), color: context.clr.accent.withValues(alpha: 0.6))),
      ]);
}
