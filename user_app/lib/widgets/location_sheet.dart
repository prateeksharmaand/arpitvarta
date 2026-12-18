import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../services/user_location.dart';
import '../theme/app_theme.dart';

/// "Search your location" — Enable location or Search locality (Practo-style).
/// Returns the chosen place, or null if closed.
Future<UserPlace?> showLocationSheet(BuildContext context) {
  return showModalBottomSheet<UserPlace>(
    context: context,
    isScrollControlled: true,
    backgroundColor: context.clr.surface,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    builder: (_) => const _LocationSheet(),
  );
}

class _LocationSheet extends StatefulWidget {
  const _LocationSheet();
  @override
  State<_LocationSheet> createState() => _LocationSheetState();
}

class _LocationSheetState extends State<_LocationSheet> {
  bool _locating = false;
  bool _searching = false;
  String? _error;
  List<Map<String, dynamic>>? _places;
  final _q = TextEditingController();

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  Future<void> _useDevice() async {
    setState(() { _locating = true; _error = null; });
    try {
      final p = await UserLocation.detect();
      await UserLocation.set(p);
      if (mounted) Navigator.pop(context, p);
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<void> _openSearch() async {
    setState(() { _searching = true; _error = null; });
    if (_places != null) return;
    try {
      final p = await ApiService.getLocations();
      if (mounted) setState(() => _places = p);
    } catch (_) {
      if (mounted) setState(() { _places = []; _error = 'Could not load areas. Please try again.'; });
    }
  }

  Future<void> _pick(String label, String city, double lat, double lng) async {
    final p = UserPlace(label: label, city: city, lat: lat, lng: lng);
    await UserLocation.set(p);
    if (mounted) Navigator.pop(context, p);
  }

  List<({String title, String sub, String city, double lat, double lng})> get _results {
    final term = _q.text.trim().toLowerCase();
    final out = <({String title, String sub, String city, double lat, double lng})>[];
    for (final c in _places ?? const <Map<String, dynamic>>[]) {
      final city = '${c['city']}';
      final cityHit = city.toLowerCase().contains(term);
      if (term.isEmpty || cityHit) {
        out.add((title: city, sub: 'City', city: city, lat: (c['lat'] as num).toDouble(), lng: (c['lng'] as num).toDouble()));
      }
      for (final l in (c['localities'] as List? ?? const [])) {
        final m = Map<String, dynamic>.from(l as Map);
        final name = '${m['name']}';
        if (term.isEmpty || cityHit || name.toLowerCase().contains(term)) {
          out.add((title: name, sub: city, city: city, lat: (m['lat'] as num).toDouble(), lng: (m['lng'] as num).toDouble()));
        }
      }
    }
    return out.take(40).toList();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 14, 20, MediaQuery.viewInsetsOf(context).bottom + 20),
      child: SafeArea(
        top: false,
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Center(child: Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 16),
              decoration: BoxDecoration(color: c.border, borderRadius: BorderRadius.circular(2)))),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              width: 56, height: 56,
              decoration: BoxDecoration(color: c.accent.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(18)),
              child: Icon(Icons.location_on_rounded, color: c.accent, size: 30),
            ),
            const SizedBox(width: 14),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Search your location', style: TextStyle(color: c.txtPrimary, fontSize: 19, fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              Text('We can help you find professionals near you when we know your location.',
                  style: TextStyle(color: c.txtSecondary, fontSize: 13.5, height: 1.35)),
            ])),
          ]),
          const SizedBox(height: 18),
          SizedBox(
            height: 50,
            child: ElevatedButton.icon(
              onPressed: _locating ? null : _useDevice,
              icon: _locating
                  ? SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: c.onAccent))
                  : const Icon(Icons.my_location_rounded),
              label: Text(_locating ? 'Finding you…' : 'Enable location', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            ),
          ),
          const SizedBox(height: 10),
          if (!_searching)
            SizedBox(
              height: 50,
              child: OutlinedButton(
                onPressed: _openSearch,
                style: OutlinedButton.styleFrom(side: BorderSide(color: c.accent, width: 1.4), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                child: Text('Search locality', style: TextStyle(color: c.accent, fontSize: 16, fontWeight: FontWeight.w700)),
              ),
            )
          else ...[
            TextField(
              controller: _q,
              autofocus: true,
              onChanged: (_) => setState(() {}),
              style: TextStyle(color: c.txtPrimary),
              decoration: InputDecoration(
                hintText: 'Search locality or city',
                prefixIcon: Icon(Icons.search_rounded, color: c.txtMuted),
                filled: true,
                fillColor: c.card,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c.border)),
              ),
            ),
            const SizedBox(height: 6),
            ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.38),
              child: _places == null
                  ? const Padding(padding: EdgeInsets.all(20), child: Center(child: CircularProgressIndicator()))
                  : _results.isEmpty
                      ? Padding(
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          child: Text(_q.text.isEmpty ? 'No areas yet.' : 'No professionals with an office there yet.',
                              style: TextStyle(color: c.txtMuted)),
                        )
                      : ListView.separated(
                          shrinkWrap: true,
                          itemCount: _results.length,
                          separatorBuilder: (_, __) => Divider(height: 1, color: c.divider),
                          itemBuilder: (_, i) {
                            final r = _results[i];
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: Icon(Icons.place_outlined, color: c.txtMuted),
                              title: Text(r.title, style: TextStyle(color: c.txtPrimary, fontWeight: FontWeight.w600)),
                              subtitle: Text(r.sub, style: TextStyle(color: c.txtMuted, fontSize: 12)),
                              onTap: () => _pick(r.title == r.city ? r.city : '${r.title}, ${r.city}', r.city, r.lat, r.lng),
                            );
                          },
                        ),
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 10),
            Text(_error!, style: TextStyle(color: c.error, fontSize: 13)),
          ],
        ]),
      ),
    );
  }
}
