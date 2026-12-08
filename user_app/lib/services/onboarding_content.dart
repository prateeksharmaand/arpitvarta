import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'api_service.dart';

/// One welcome slide shown before sign-in. Managed in Admin → App Onboarding.
class OnboardingSlide {
  final String icon;
  final String? imageUrl;
  final String title;
  final String subtitle;
  final List<String> pills;
  final List<String> symbols;

  const OnboardingSlide({
    required this.icon,
    this.imageUrl,
    required this.title,
    required this.subtitle,
    this.pills = const [],
    this.symbols = const [],
  });

  factory OnboardingSlide.fromJson(Map<String, dynamic> j) {
    List<String> list(dynamic v) => (v as List? ?? const []).map((e) => '$e').where((e) => e.trim().isNotEmpty).toList();
    final symbols = list(j['symbols']);
    return OnboardingSlide(
      icon: (j['icon'] as String?)?.trim().isNotEmpty == true ? j['icon'] as String : '💼',
      imageUrl: ApiService.mediaUrl(j['image_url']),
      title: '${j['title'] ?? ''}',
      subtitle: '${j['subtitle'] ?? ''}',
      pills: list(j['pills']),
      symbols: symbols.isEmpty ? OnboardingContent.defaultSymbols : symbols,
    );
  }

  Map<String, dynamic> toJson() => {
        'icon': icon, 'image_url': imageUrl, 'title': title, 'subtitle': subtitle, 'pills': pills, 'symbols': symbols,
      };
}

/// Loads the slides from the server (GET /api/onboarding?app=user), keeps the
/// last set for offline starts, and falls back to the built-in slides.
class OnboardingContent {
  OnboardingContent._();

  static const _app = 'user';
  static const _prefsKey = 'onboarding_slides_v1';

  static const defaultSymbols = ['💬', '📞', '🎥', '✅', '⏱️', '🔒', '⭐', '💳', '📄', '🗂️', '🤝', '✦'];

  static const builtIn = <OnboardingSlide>[
  OnboardingSlide(
    icon: '💼',
    title: 'Every Expert,\nOne Tap Away',
    subtitle: 'Doctors, lawyers, chartered accountants, therapists, coaches, tutors and more — all verified, all in one app.',
    symbols: ['🩺', '⚖️', '📊', '💰', '🧠', '🎯', '📚', '🏋️', '💻', '📈', '🏠', '🐾'],
    pills: ['Doctors', 'Lawyers', 'CAs & more'],
  ),
  OnboardingSlide(
    icon: '🌟',
    title: 'Talk to Expert\nProfessionals',
    subtitle: 'Connect instantly with verified professionals via chat or call. Pay per minute — no appointments, no travel.',
    symbols: ['💬', '📞', '🎥', '✅', '⏱️', '🔒', '⭐', '💳', '📄', '🗂️', '🤝', '✦'],
    pills: ['Chat', 'Voice calls', 'Pay per minute'],
  ),
  OnboardingSlide(
    icon: '💫',
    title: 'Not Sure Whom\nto Ask?',
    subtitle: 'Browse by profession, compare qualifications, ratings and rates, then pick the expert who fits.',
    symbols: ['🧑‍⚕️', '✨', '💡', '🔍', '🧭', '📝', '❓', '✅', '🎯', '💬', '⚡', '✦'],
    pills: ['Verified Experts', 'Live Q&A', 'Community'],
  ),
  ];

  /// The freshest slides available within [timeout]; never throws.
  static Future<List<OnboardingSlide>> load({Duration timeout = const Duration(seconds: 4)}) async {
    final prefs = await SharedPreferences.getInstance();
    try {
      final r = await http.get(Uri.parse('${ApiService.baseUrl}/onboarding?app=$_app')).timeout(timeout);
      if (r.statusCode == 200) {
        final data = (jsonDecode(r.body) as Map<String, dynamic>)['data'] as List? ?? const [];
        final slides = data.map((e) => OnboardingSlide.fromJson(Map<String, dynamic>.from(e as Map))).where((s) => s.title.isNotEmpty).toList();
        if (slides.isNotEmpty) {
          await prefs.setString(_prefsKey, jsonEncode(slides.map((s) => s.toJson()).toList()));
          return slides;
        }
        await prefs.remove(_prefsKey); // admin hid every slide: use the built-in ones
        return builtIn;
      }
    } catch (_) {
      // Offline or slow: use what we had last time
    }
    try {
      final raw = prefs.getString(_prefsKey);
      if (raw != null) {
        final cached = (jsonDecode(raw) as List).map((e) => OnboardingSlide.fromJson(Map<String, dynamic>.from(e as Map))).toList();
        if (cached.isNotEmpty) return cached;
      }
    } catch (_) {}
    return builtIn;
  }
}
