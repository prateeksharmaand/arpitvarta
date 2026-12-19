import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../services/api_service.dart';
import '../../theme/app_theme.dart';

/// Where the professional's office is, so clients can find them under "Nearby"
/// in the user app and website. Clients see the address and their distance
/// from it — never the exact map position. Consultations stay online.
class OfficeLocationScreen extends StatefulWidget {
  const OfficeLocationScreen({super.key});

  @override
  State<OfficeLocationScreen> createState() => _OfficeLocationScreenState();
}

class _OfficeLocationScreenState extends State<OfficeLocationScreen> {
  final _address = TextEditingController();
  final _locality = TextEditingController();
  final _city = TextEditingController();
  double? _lat, _lng;
  bool _loading = true, _locating = false, _saving = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _address.dispose();
    _locality.dispose();
    _city.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final p = await ApiService.getMyProfessionalProfile();
      _address.text = (p['office_address'] ?? '') as String;
      _locality.text = (p['locality'] ?? '') as String;
      _city.text = (p['city'] ?? '') as String;
      _lat = (p['latitude'] as num?)?.toDouble();
      _lng = (p['longitude'] as num?)?.toDouble();
    } catch (e) {
      _snack('$e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _snack(String m, {bool ok = false}) => ScaffoldMessenger.of(context)
      .showSnackBar(SnackBar(content: Text(m), backgroundColor: ok ? context.clr.success : null));

  /// Uses this phone's GPS — ask the professional to do it at the office.
  Future<void> _useCurrentLocation() async {
    setState(() => _locating = true);
    try {
      if (!await Geolocator.isLocationServiceEnabled()) {
        _snack('Turn on location on your phone, then try again.');
        return;
      }
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        _snack('Location permission is needed to set your office on the map.');
        if (perm == LocationPermission.deniedForever) await Geolocator.openAppSettings();
        return;
      }
      final pos = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)));
      if (mounted) setState(() { _lat = pos.latitude; _lng = pos.longitude; });
    } catch (e) {
      _snack('Could not get your location. Please try again.');
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<void> _save() async {
    if (_lat == null || _lng == null) return _snack('Set the map position first — tap "Use my current location" at your office.');
    if (_locality.text.trim().isEmpty || _city.text.trim().isEmpty) return _snack('Enter your area and city.');
    setState(() => _saving = true);
    try {
      await ApiService.updateMyProfessionalProfile({
        'office_address': _address.text.trim(),
        'locality': _locality.text.trim(),
        'city': _city.text.trim(),
        'latitude': _lat,
        'longitude': _lng,
      });
      if (mounted) _snack('Office location saved. Clients nearby can now find you.', ok: true);
    } catch (e) {
      _snack('$e');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _remove() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Remove office location?'),
        content: const Text('You will no longer appear under "Nearby". Online consultations are not affected.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Remove')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _saving = true);
    try {
      await ApiService.updateMyProfessionalProfile({'latitude': null, 'longitude': null, 'office_address': ''});
      if (mounted) setState(() { _lat = null; _lng = null; _address.clear(); });
      if (mounted) _snack('Office location removed.', ok: true);
    } catch (e) {
      _snack('$e');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  InputDecoration _deco(String label, IconData icon, {String? hint}) => InputDecoration(
        labelText: label,
        hintText: hint,
        prefixIcon: Icon(icon, color: context.clr.accent),
        filled: true,
        fillColor: context.clr.card,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
      );

  @override
  Widget build(BuildContext context) {
    final hasPin = _lat != null && _lng != null;
    return Scaffold(
      appBar: AppBar(title: const Text('Office location')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(color: context.clr.accent.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(14)),
                child: Text(
                  'Clients near you find you under "Nearby" in the CounselA app and website. They see your address and how far '
                  'they are from it, not your exact map position. Consultations stay online.',
                  style: TextStyle(color: context.clr.txtSecondary, fontSize: 12.5, height: 1.4),
                ),
              ),
              const SizedBox(height: 16),
              TextField(controller: _address, maxLines: 2, style: TextStyle(color: context.clr.txtPrimary),
                  decoration: _deco('Office address', Icons.business_outlined, hint: 'Building, street')),
              const SizedBox(height: 12),
              TextField(controller: _locality, style: TextStyle(color: context.clr.txtPrimary),
                  decoration: _deco('Area / locality', Icons.place_outlined, hint: 'e.g. Koramangala')),
              const SizedBox(height: 12),
              TextField(controller: _city, style: TextStyle(color: context.clr.txtPrimary),
                  decoration: _deco('City', Icons.location_city_outlined, hint: 'e.g. Bangalore')),
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: context.clr.border)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Icon(hasPin ? Icons.check_circle_rounded : Icons.location_off_outlined,
                        color: hasPin ? context.clr.success : context.clr.txtMuted, size: 20),
                    const SizedBox(width: 8),
                    Expanded(child: Text(hasPin ? 'Map position set' : 'Map position not set',
                        style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.w600))),
                    if (hasPin)
                      TextButton(
                        onPressed: () => launchUrl(Uri.parse('https://www.google.com/maps/search/?api=1&query=$_lat,$_lng'),
                            mode: LaunchMode.externalApplication),
                        child: const Text('Check on map'),
                      ),
                  ]),
                  const SizedBox(height: 6),
                  Text('Stand at your office and tap the button below. Distances are measured from this point.',
                      style: TextStyle(color: context.clr.txtSecondary, fontSize: 12)),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _locating ? null : _useCurrentLocation,
                      icon: _locating
                          ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                          : const Icon(Icons.my_location_rounded),
                      label: Text(_locating ? 'Finding you…' : 'Use my current location'),
                    ),
                  ),
                ]),
              ),
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(onPressed: _saving ? null : _save, child: Text(_saving ? 'Saving…' : 'Save office location')),
              ),
              if (hasPin)
                TextButton(
                  onPressed: _saving ? null : _remove,
                  child: Text('Remove office location', style: TextStyle(color: context.clr.error)),
                ),
            ]),
    );
  }
}
