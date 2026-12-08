import 'dart:math';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../providers/auth_provider.dart';
import '../services/onboarding_content.dart';
import '../theme/app_theme.dart';
import 'auth/login_screen.dart';
import 'auth/change_password_screen.dart';
import 'onboarding/onboarding_screen.dart';
import 'professional/professional_main_screen.dart';
import 'professional/professional_setup_profile_screen.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with TickerProviderStateMixin {
  late final AnimationController _rotController;
  late final AnimationController _entryController;
  late final AnimationController _pulseController;

  late final Animation<double> _logoOpacity;
  late final Animation<double> _logoScale;
  late final Animation<double> _textFade;
  late final Animation<Offset> _textSlide;
  late final Animation<double> _taglineFade;
  late final Animation<double> _dotsFade;

  @override
  void initState() {
    super.initState();

    _rotController = AnimationController(vsync: this, duration: const Duration(seconds: 22))..repeat();

    _pulseController = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200))..repeat();

    _entryController = AnimationController(vsync: this, duration: const Duration(milliseconds: 2400));

    _logoOpacity = Tween<double>(begin: 0, end: 1).animate(
        CurvedAnimation(parent: _entryController, curve: const Interval(0.08, 0.45, curve: Curves.easeOut)));

    _logoScale = Tween<double>(begin: 0.45, end: 1.0).animate(
        CurvedAnimation(parent: _entryController, curve: const Interval(0.08, 0.55, curve: Curves.elasticOut)));

    _textFade = Tween<double>(begin: 0, end: 1).animate(
        CurvedAnimation(parent: _entryController, curve: const Interval(0.48, 0.72, curve: Curves.easeOut)));

    _textSlide = Tween<Offset>(begin: const Offset(0, 0.5), end: Offset.zero).animate(
        CurvedAnimation(parent: _entryController, curve: const Interval(0.48, 0.72, curve: Curves.easeOut)));

    _taglineFade = Tween<double>(begin: 0, end: 1).animate(
        CurvedAnimation(parent: _entryController, curve: const Interval(0.66, 0.86, curve: Curves.easeOut)));

    _dotsFade = Tween<double>(begin: 0, end: 1).animate(
        CurvedAnimation(parent: _entryController, curve: const Interval(0.80, 1.0, curve: Curves.easeOut)));

    _entryController.forward();
    _checkAuth();
  }

  Future<void> _checkAuth() async {
    // Start auth lookup in parallel with the animation
    final prefs = await SharedPreferences.getInstance();
    final onboardingDone = prefs.getBool('onboarding_done') ?? false;

    Widget? dest;
    if (!onboardingDone) {
      // Slides come from Admin → App Onboarding; loaded while the splash plays
      dest = OnboardingScreen(slides: await OnboardingContent.load(timeout: const Duration(seconds: 3)));
    } else {
      if (!mounted) return;
      final auth = context.read<AuthProvider>();
      final isLoggedIn = await auth.tryAutoLogin();
      if (!mounted) return;
      dest = !isLoggedIn
          ? const LoginScreen(isProfessionalMode: true)
          // Closed the app before setting a new password? That step is still mandatory.
          : auth.user?.mustChangePassword == true
              ? const ChangePasswordScreen()
              // Signed up but closed the app before submitting the professional profile
              : (auth.isProfessional ? const ProfessionalMainScreen() : const ProfessionalSetupProfileScreen());
    }

    // Always show splash for at least 3s total
    final elapsed = _entryController.lastElapsedDuration?.inMilliseconds ?? 0;
    final remaining = 3000 - elapsed;
    if (remaining > 0) await Future.delayed(Duration(milliseconds: remaining));

    if (!mounted) return;
    Navigator.pushReplacement(context, _fadeRoute(dest));
  }

  PageRoute _fadeRoute(Widget page) => PageRouteBuilder(
        pageBuilder: (_, __, ___) => page,
        transitionDuration: const Duration(milliseconds: 700),
        transitionsBuilder: (_, anim, __, child) =>
            FadeTransition(opacity: anim, child: child),
      );

  @override
  void dispose() {
    _rotController.dispose();
    _entryController.dispose();
    _pulseController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final accent = context.clr.accent;
    final accentAlt = context.clr.accentAlt;
    final bgColor = context.clr.bg;
    final txtPrimary = context.clr.txtPrimary;

    return Scaffold(
      backgroundColor: bgColor,
      body: AnimatedBuilder(
        animation: Listenable.merge([_entryController, _rotController, _pulseController]),
        builder: (_, __) => Stack(
          children: [
            // Deep radial glow that brightens as the logo appears
            Container(
              decoration: BoxDecoration(
                gradient: RadialGradient(
                  center: Alignment.center,
                  radius: 0.9,
                  colors: [
                    accent.withValues(alpha: 0.10 * _logoOpacity.value),
                    bgColor,
                  ],
                ),
              ),
            ),


            // Central content
            Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Logo
                  Opacity(
                    opacity: _logoOpacity.value,
                    child: Transform.scale(
                      scale: _logoScale.value,
                      child: Image.asset(
                        // Professional brand badge (same as the store listing logo), transparent.
                        // logo.png keeps its solid background for the app icon.
                        'assets/images/logo.png',
                        width: 150,
                        height: 150,
                        fit: BoxFit.contain,
                      ),
                    ),
                  ),

                  const SizedBox(height: 36),

                  // App name
                  FadeTransition(
                    opacity: _textFade,
                    child: SlideTransition(
                      position: _textSlide,
                      child: Text(
                        'CounselA Pro',
                        style: TextStyle(
                                          fontSize: 30,
                          fontWeight: FontWeight.bold,
                          color: txtPrimary,
                          letterSpacing: 1.5,
                        ),
                      ),
                    ),
                  ),

                  const SizedBox(height: 10),

                  // Tagline
                  Opacity(
                    opacity: _taglineFade.value,
                    child: Text(
                      'FOR PROFESSIONALS',
                      style: TextStyle(
                        color: accentAlt,
                        fontSize: 11,
                        letterSpacing: 4,
                        fontWeight: FontWeight.w400,
                      ),
                    ),
                  ),

                  const SizedBox(height: 56),

                  // Pulsing dots loader
                  Opacity(
                    opacity: _dotsFade.value,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: List.generate(3, (i) {
                        final t = (_pulseController.value + i / 3) % 1.0;
                        final opacity = (sin(t * 2 * pi) * 0.45 + 0.55);
                        return Container(
                          margin: const EdgeInsets.symmetric(horizontal: 4),
                          width: 5,
                          height: 5,
                          decoration: BoxDecoration(
                            color: accent.withValues(alpha: opacity),
                            shape: BoxShape.circle,
                          ),
                        );
                      }),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
