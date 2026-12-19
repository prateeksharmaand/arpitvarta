import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Where the user is, for "Nearby" (Practo-style): this phone's position
/// ("Current location") or a city / area picked from the list. Saved on the device.
class UserPlace {
  final String label; // "Current location", "Koramangala, Bangalore", "Bangalore"
  final String? city;
  final double lat;
  final double lng;
  final bool fromDevice;
  const UserPlace({required this.label, this.city, required this.lat, required this.lng, this.fromDevice = false});

  /// Short name for the header: "Koramangala" / "Bangalore" / "Current location"
  String get shortLabel => label.split(',').first.trim();

  Map<String, dynamic> toJson() => {'label': label, 'city': city, 'lat': lat, 'lng': lng, 'device': fromDevice};
  static UserPlace? fromJson(Map<String, dynamic>? j) {
    final lat = (j?['lat'] as num?)?.toDouble();
    final lng = (j?['lng'] as num?)?.toDouble();
    if (j == null || lat == null || lng == null) return null;
    return UserPlace(label: '${j['label'] ?? 'Your location'}', city: j['city'] as String?, lat: lat, lng: lng, fromDevice: j['device'] == true);
  }
}

class UserLocation {
  UserLocation._();
  static const _key = 'counsela_location';
  static const _askedKey = 'counsela_location_asked';

  /// Current choice; null until the user sets one.
  static final ValueNotifier<UserPlace?> place = ValueNotifier<UserPlace?>(null);

  static Future<void> load() async {
    try {
      final p = await SharedPreferences.getInstance();
      final raw = p.getString(_key);
      place.value = raw == null ? null : UserPlace.fromJson(Map<String, dynamic>.from(jsonDecode(raw) as Map));
    } catch (_) {}
  }

  static Future<void> set(UserPlace? v) async {
    place.value = v;
    final p = await SharedPreferences.getInstance();
    if (v == null) {
      await p.remove(_key);
    } else {
      await p.setString(_key, jsonEncode(v.toJson()));
    }
  }

  /// The home screen asks once (like Practo's "Search your location" prompt).
  static Future<bool> shouldPrompt() async {
    if (place.value != null) return false;
    final p = await SharedPreferences.getInstance();
    return !(p.getBool(_askedKey) ?? false);
  }

  static Future<void> markPrompted() async => (await SharedPreferences.getInstance()).setBool(_askedKey, true);

  /// Reads this phone's position. Throws a user-facing message on failure.
  static Future<UserPlace> detect() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw 'Turn on location on your phone, or search for your area.';
    }
    var perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
    if (perm == LocationPermission.deniedForever) {
      throw 'Location permission is off for CounselA. Allow it in Settings, or search for your area.';
    }
    if (perm == LocationPermission.denied) throw 'Location permission was not given. You can search for your area instead.';
    // Never wait forever: a phone (or simulator) with no fix would leave the
    // sheet on "Finding you…". Fall back to the last known position.
    Position? pos;
    try {
      pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.medium, timeLimit: Duration(seconds: 12)),
      );
    } catch (_) {
      pos = await Geolocator.getLastKnownPosition().catchError((_) => null);
    }
    if (pos == null) throw 'Could not find your location right now. Please search for your area instead.';
    return UserPlace(label: 'Current location', lat: pos.latitude, lng: pos.longitude, fromDevice: true);
  }
}
