import 'dart:convert';
import 'package:flutter/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'api_service.dart';

/// Platform switches set in the admin panel (GET /api/settings/public).
/// The last known values are cached, so the app starts with them offline;
/// they are refreshed at start-up and whenever the app returns to the foreground.
/// The server enforces every switch, so these only decide what the UI shows.
class FeatureFlags {
  FeatureFlags._();

  static const _prefsKey = 'feature_flags_v1';

  /// Video calls on or off. Off until the server says otherwise.
  static final video = ValueNotifier<bool>(false);
  static bool get videoEnabled => video.value;

  /// Store pages "Join as a Professional" opens when CounselA Pro is not installed.
  static String proAppAndroidUrl = 'https://play.google.com/store/apps/details?id=com.arpitvarta.pro';
  static String proAppIosUrl = '';

  static AppLifecycleListener? _lifecycle;

  static Future<void> init() async {
    try {
      final raw = (await SharedPreferences.getInstance()).getString(_prefsKey);
      if (raw != null) _apply(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {}
    _lifecycle ??= AppLifecycleListener(onResume: refresh);
    refresh();
  }

  static Future<void> refresh() async {
    try {
      final r = await http.get(Uri.parse('${ApiService.baseUrl}/settings/public')).timeout(const Duration(seconds: 6));
      if (r.statusCode != 200) return;
      final data = (jsonDecode(r.body) as Map<String, dynamic>)['data'] as Map<String, dynamic>? ?? const {};
      _apply(data);
      (await SharedPreferences.getInstance()).setString(_prefsKey, jsonEncode(data));
    } catch (_) {
      // Offline: keep the cached values
    }
  }

  static void _apply(Map<String, dynamic> d) {
    video.value = d['video_call_enabled'] == true;
    if (d['pro_app_android_url'] is String && (d['pro_app_android_url'] as String).isNotEmpty) proAppAndroidUrl = d['pro_app_android_url'];
    if (d['pro_app_ios_url'] is String) proAppIosUrl = d['pro_app_ios_url'];
  }
}
