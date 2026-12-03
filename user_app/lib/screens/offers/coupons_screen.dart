import 'package:flutter/material.dart';
import '../../services/api_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/coupon_widgets.dart';
import '../../widgets/app_shimmer.dart';

/// "Get Coupons" tab: coupons the user can use now, upcoming offers, and ones already used.
/// Each coupon can be used once; copy the code and enter it at recharge, chat/call,
/// or advance booking.
class CouponsScreen extends StatefulWidget {
  const CouponsScreen({super.key});

  @override
  State<CouponsScreen> createState() => _CouponsScreenState();
}

class _CouponsScreenState extends State<CouponsScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  String _filter = 'all';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await ApiService.getCoupons();
      if (mounted) setState(() { _data = d; _error = null; });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  List _section(String k) {
    final list = (_data?[k] as List?) ?? const [];
    return _filter == 'all' ? list : list.where((c) => c['applies_to'] == _filter).toList();
  }

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Get Coupons'),
          automaticallyImplyLeading: Navigator.canPop(context),
          bottom: const TabBar(tabs: [Tab(text: 'Available'), Tab(text: 'Upcoming'), Tab(text: 'Used')]),
        ),
        body: Column(children: [
          SizedBox(
            height: 48,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), children: [
              for (final f in const [['all', 'All'], ['recharge', 'Recharge'], ['consultation', 'Chat & call'], ['scheduled_session', 'Advance booking']])
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(label: Text(f[1]), selected: _filter == f[0], onSelected: (_) => setState(() => _filter = f[0])),
                ),
            ]),
          ),
          Expanded(
            child: _data == null
                ? (_error != null
                    ? Center(child: TextButton(onPressed: _load, child: Text('$_error\nTap to retry', textAlign: TextAlign.center)))
                    : const ShimmerSkeleton.list())
                : TabBarView(children: [
                    _list(_section('available'), 'No coupons right now. Check back soon for festival offers!'),
                    _list(_section('upcoming'), 'No upcoming offers yet.'),
                    _list(_section('used'), 'You have not used any coupons yet.'),
                  ]),
          ),
        ]),
      ),
    );
  }

  Widget _list(List items, String empty) => RefreshIndicator(
        onRefresh: _load,
        child: items.isEmpty
            ? ListView(children: [
                const SizedBox(height: 80),
                Icon(Icons.confirmation_number_outlined, size: 56, color: context.clr.txtMuted),
                const SizedBox(height: 12),
                Center(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 32), child: Text(empty, textAlign: TextAlign.center, style: TextStyle(color: context.clr.txtMuted)))),
              ])
            : ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 100),
                itemCount: items.length + 1,
                separatorBuilder: (_, __) => const SizedBox(height: 12),
                itemBuilder: (_, i) => i == items.length
                    ? Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text('Tap a code to copy it. Each coupon can be used once — one per recharge, per chat/call and per booking.',
                            textAlign: TextAlign.center, style: TextStyle(color: context.clr.txtMuted, fontSize: 11)),
                      )
                    : CouponCard(coupon: Map<String, dynamic>.from(items[i] as Map)),
              ),
      );
}
