import 'package:flutter/material.dart';

import '../../models/professional.dart';
import '../../services/api_service.dart';
import '../../services/user_location.dart';
import '../../theme/app_theme.dart';
import '../../widgets/location_sheet.dart';
import '../../widgets/pro_list_card.dart';

/// Category to open the Nearby tab with (set from Home / the consult chooser).
final nearbyCategoryNotifier = ValueNotifier<String?>(null);

/// Practo-style "find near you": professionals whose office is close to the user,
/// closest first. Consultations stay online (chat / call).
class NearbyScreen extends StatefulWidget {
  const NearbyScreen({super.key});
  @override
  State<NearbyScreen> createState() => _NearbyScreenState();
}

class _NearbyScreenState extends State<NearbyScreen> {
  static const _radii = [5, 10, 25, 50];
  int _radius = 25;
  List<Category> _categories = [];
  List<Professional>? _list;
  String? _error;
  int _req = 0;

  String? get _category => nearbyCategoryNotifier.value;

  @override
  void initState() {
    super.initState();
    UserLocation.place.addListener(_load);
    nearbyCategoryNotifier.addListener(_load);
    ApiService.getCategories().then((c) { if (mounted) setState(() => _categories = c); }).catchError((_) {});
    _load();
  }

  @override
  void dispose() {
    UserLocation.place.removeListener(_load);
    nearbyCategoryNotifier.removeListener(_load);
    super.dispose();
  }

  Future<void> _load() async {
    final place = UserLocation.place.value;
    if (place == null) {
      if (mounted) setState(() { _list = null; _error = null; });
      return;
    }
    final req = ++_req;
    setState(() { _list = null; _error = null; });
    try {
      final list = await ApiService.getProfessionals(
        lat: place.lat, lng: place.lng, nearbyOnly: true, radiusKm: _radius, sort: 'distance', category: _category, limit: 50,
      );
      if (mounted && req == _req) setState(() => _list = list);
    } catch (_) {
      if (mounted && req == _req) setState(() { _list = []; _error = 'Could not load professionals. Pull to try again.'; });
    }
  }

  Future<void> _changeLocation() async => showLocationSheet(context);

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    return ValueListenableBuilder<UserPlace?>(
      valueListenable: UserLocation.place,
      builder: (context, place, _) => Scaffold(
        backgroundColor: c.pageTint,
        appBar: AppBar(
          backgroundColor: c.navy,
          foregroundColor: Colors.white,
          automaticallyImplyLeading: false,
          title: const Text('Find nearby', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
          actions: [
            TextButton.icon(
              onPressed: _changeLocation,
              icon: const Icon(Icons.location_on_rounded, color: Colors.white, size: 18),
              label: Row(mainAxisSize: MainAxisSize.min, children: [
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 130),
                  child: Text(place?.shortLabel ?? 'Set location', maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
                ),
                const Icon(Icons.keyboard_arrow_down_rounded, color: Colors.white),
              ]),
            ),
            const SizedBox(width: 6),
          ],
        ),
        body: RefreshIndicator(
          onRefresh: _load,
          child: CustomScrollView(slivers: [
            SliverToBoxAdapter(child: _info(c)),
            SliverToBoxAdapter(child: _chips(c)),
            if (place == null)
              SliverFillRemaining(hasScrollBody: false, child: _noLocation(c))
            else if (_list == null)
              const SliverFillRemaining(hasScrollBody: false, child: Center(child: CircularProgressIndicator()))
            else if (_list!.isEmpty)
              SliverFillRemaining(hasScrollBody: false, child: _empty(c))
            else
              SliverList.builder(itemCount: _list!.length, itemBuilder: (_, i) => ProListCard(pro: _list![i])),
            const SliverToBoxAdapter(child: SizedBox(height: 110)),
          ]),
        ),
      ),
    );
  }

  Widget _info(AppColorSet c) => Container(
        margin: const EdgeInsets.fromLTRB(16, 14, 16, 4),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(color: c.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: c.border)),
        child: Row(children: [
          Icon(Icons.help_outline_rounded, color: c.accentAlt),
          const SizedBox(width: 10),
          Expanded(child: Text('Find professionals close to you and consult them online by chat or call.',
              style: TextStyle(color: c.txtPrimary, fontSize: 13, fontWeight: FontWeight.w600))),
        ]),
      );

  Widget _chip(AppColorSet c, String label, bool on, VoidCallback onTap) => Padding(
        padding: const EdgeInsets.only(right: 8),
        child: GestureDetector(
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
            decoration: BoxDecoration(
              color: on ? c.navy : c.card,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: on ? c.navy : c.border, width: 1.2),
            ),
            child: Text(label, style: TextStyle(color: on ? Colors.white : c.txtPrimary, fontWeight: FontWeight.w600, fontSize: 13)),
          ),
        ),
      );

  Widget _chips(AppColorSet c) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(
          height: 52,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 10, 8, 0), children: [
            for (final r in _radii) _chip(c, 'Within $r km', _radius == r, () { setState(() => _radius = r); _load(); }),
          ]),
        ),
        SizedBox(
          height: 50,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 8, 8, 0), children: [
            _chip(c, 'All', _category == null, () => nearbyCategoryNotifier.value = null),
            for (final cat in _categories)
              _chip(c, '${cat.icon} ${cat.name}', _category == cat.slug, () => nearbyCategoryNotifier.value = cat.slug),
          ]),
        ),
        const SizedBox(height: 10),
      ]);

  Widget _noLocation(AppColorSet c) => Padding(
        padding: const EdgeInsets.all(32),
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          Icon(Icons.location_searching_rounded, size: 56, color: c.accent),
          const SizedBox(height: 14),
          Text('Tell us where you are', style: TextStyle(color: c.txtPrimary, fontSize: 18, fontWeight: FontWeight.w800)),
          const SizedBox(height: 6),
          Text('Allow location or pick your area to see professionals near you.', textAlign: TextAlign.center,
              style: TextStyle(color: c.txtSecondary)),
          const SizedBox(height: 18),
          ElevatedButton.icon(onPressed: _changeLocation, icon: const Icon(Icons.my_location_rounded), label: const Text('Choose location')),
        ]),
      );

  Widget _empty(AppColorSet c) => Padding(
        padding: const EdgeInsets.all(32),
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          Icon(Icons.map_outlined, size: 52, color: c.txtMuted),
          const SizedBox(height: 12),
          Text(_error ?? 'No professionals within $_radius km yet', textAlign: TextAlign.center,
              style: TextStyle(color: c.txtPrimary, fontSize: 16, fontWeight: FontWeight.w700)),
          if (_error == null) ...[
            const SizedBox(height: 6),
            Text('Try a wider distance or another area. You can still consult anyone online.', textAlign: TextAlign.center,
                style: TextStyle(color: c.txtSecondary)),
            if (_radius < 50) ...[
              const SizedBox(height: 14),
              OutlinedButton(onPressed: () { setState(() => _radius = 50); _load(); }, child: const Text('Search within 50 km')),
            ],
          ],
        ]),
      );
}
