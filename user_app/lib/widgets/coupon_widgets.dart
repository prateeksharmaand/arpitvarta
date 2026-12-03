import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';

/// Coupon colour from the admin panel (#RRGGBB), or the app accent.
Color couponColor(BuildContext context, Map c) {
  final hex = c['banner_color'] as String?;
  if (hex != null && RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(hex)) return Color(int.parse('FF${hex.substring(1)}', radix: 16));
  return context.clr.accent;
}

String couponWhere(String? appliesTo) => switch (appliesTo) {
      'recharge' => 'Wallet recharge',
      'consultation' => 'Chat & call',
      'scheduled_session' => 'Advance session booking',
      _ => '',
    };

String couponBadge(Map c) {
  if (c['category'] == 'festival') return (c['festival_name'] as String?)?.isNotEmpty == true ? '🎉 ${c['festival_name']} offer' : '🎉 Festival offer';
  return switch (c['category']) {
    'scheduled_session' => '📅 Scheduled session offer',
    'new_user' => '✨ New user offer',
    'special' => '⭐ Special offer',
    _ => '🎁 Offer',
  };
}

String? couponValidity(Map c) {
  final exp = c['expires_at'] != null ? DateTime.tryParse(c['expires_at'].toString())?.toLocal() : null;
  final start = c['starts_at'] != null ? DateTime.tryParse(c['starts_at'].toString())?.toLocal() : null;
  const m = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  String d(DateTime x) => '${x.day} ${m[x.month]}';
  if (c['status'] == 'upcoming' && start != null) return 'Starts ${d(start)}';
  if (exp != null) return 'Valid till ${d(exp)}';
  return 'No expiry';
}

void copyCoupon(BuildContext context, String code) {
  Clipboard.setData(ClipboardData(text: code));
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text('Coupon code $code copied'), duration: const Duration(seconds: 2)));
}

/// Width / height of a coupon card.
const double kCouponAspect = 2.3;

String _num(num v) => v == v.roundToDouble() ? v.toInt().toString() : v.toString();

/// Big text on the seal, small text under it, and the ribbon text.
({String big, String small, String ribbon}) couponSeal(Map c) {
  final v = (c['discount_value'] as num?) ?? 0;
  final cap = c['max_discount'] as num?;
  final recharge = c['applies_to'] == 'recharge';
  switch (c['discount_type']) {
    case 'free_minutes':
      return (big: '${_num(v)} MIN', small: 'FREE', ribbon: 'Free Minutes');
    case 'percent':
      return (big: '${_num(v)}%', small: recharge ? 'EXTRA' : 'OFF', ribbon: recharge ? 'Recharge Bonus' : cap != null ? 'Up to ₹${_num(cap)}' : 'Discount');
    default:
      return (big: '₹${_num(v)}', small: recharge ? 'EXTRA' : 'OFF', ribbon: recharge ? 'Recharge Bonus' : 'Flat Discount');
  }
}

/// Text for the star pill: the kind of offer.
String couponTag(Map c) {
  if (c['category'] == 'festival') return (c['festival_name'] as String?)?.isNotEmpty == true ? '${c['festival_name']} Offer' : 'Festival Offer';
  return switch (c['category']) {
    'scheduled_session' => 'Session Offer',
    'new_user' => 'New User Offer',
    'special' => 'Special Offer',
    _ => 'Offer',
  };
}

/// Text for the clock pill.
String couponExpiry(Map c) {
  final exp = c['expires_at'] != null ? DateTime.tryParse(c['expires_at'].toString())?.toLocal() : null;
  final start = c['starts_at'] != null ? DateTime.tryParse(c['starts_at'].toString())?.toLocal() : null;
  const m = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (c['status'] == 'upcoming' && start != null) return 'Starts ${start.day} ${m[start.month]}';
  if (exp == null) return 'No Expiry';
  final days = exp.difference(DateTime.now()).inHours / 24;
  if (days < 1) return 'Expires Today';
  final n = days.ceil();
  return 'Expires in $n ${n == 1 ? 'Day' : 'Days'}';
}

/// One coupon drawn as a ticket: amount on the left stub, offer type, expiry, title,
/// description, the code with copy, validity and where it applies.
/// [onUse] (coupon picker): tapping the card uses the coupon instead of copying the code.
class CouponCard extends StatelessWidget {
  final Map coupon;
  final bool compact;
  final VoidCallback? onUse;
  const CouponCard({super.key, required this.coupon, this.compact = false, this.onUse});

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    final accent = c.accent;
    final code = coupon['code'] as String? ?? '';
    final upcoming = coupon['status'] == 'upcoming';
    final used = coupon['status'] == 'used';
    final canCopy = !upcoming && !used;
    final seal = couponSeal(coupon);
    final usesLeft = coupon['uses_left'];
    final validity = used ? 'Already used' : couponValidity(coupon) ?? '';
    final where = [couponWhere(coupon['applies_to'] as String?), if (usesLeft is num && usesLeft <= 50 && !used) '${usesLeft.toInt()} left'].join(' · ');
    final sub = (coupon['description'] as String?)?.isNotEmpty == true ? coupon['description'] as String : coupon['summary'] as String? ?? '';

    return Opacity(
      opacity: used ? 0.55 : 1,
      child: AspectRatio(
        aspectRatio: kCouponAspect,
        child: LayoutBuilder(builder: (context, box) {
          final w = box.maxWidth, h = box.maxHeight;
          final f = w / 340; // text scale: designed at 340 px wide
          TextStyle st(double size, Color col, {FontWeight wt = FontWeight.w600}) => TextStyle(fontSize: size * f, color: col, fontWeight: wt, height: 1.15);
          Widget fit(Widget child, {Alignment align = Alignment.centerLeft}) => FittedBox(fit: BoxFit.scaleDown, alignment: align, child: child);
          final stubW = w * 0.30;

          final card = ClipPath(
            clipper: _TicketClipper(notchX: stubW, radius: h * 0.08),
            child: Container(
              decoration: BoxDecoration(color: c.card, border: Border.all(color: c.border)),
              child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                // Stub: the amount
                Container(
                  width: stubW,
                  padding: EdgeInsets.symmetric(horizontal: w * 0.02, vertical: h * 0.08),
                  decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [accent, Color.lerp(accent, Colors.black, 0.25)!])),
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    fit(Text(seal.big, style: st(30, Colors.white, wt: FontWeight.w900)), align: Alignment.center),
                    fit(Text(seal.small, style: st(14, Colors.white.withValues(alpha: 0.9), wt: FontWeight.w800)), align: Alignment.center),
                    SizedBox(height: h * 0.05),
                    Container(
                      padding: EdgeInsets.symmetric(horizontal: w * 0.02, vertical: h * 0.02),
                      decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(20)),
                      child: fit(Text(seal.ribbon, style: st(9.5, Colors.white, wt: FontWeight.w700)), align: Alignment.center),
                    ),
                  ]),
                ),
                // Details
                Expanded(
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(w * 0.04, h * 0.07, w * 0.035, h * 0.06),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Flexible(child: fit(Text(couponTag(coupon), style: st(9.5, accent, wt: FontWeight.w700)))),
                        const Spacer(),
                        Icon(Icons.schedule_rounded, size: 11 * f, color: c.txtMuted),
                        SizedBox(width: 3 * f),
                        Flexible(child: fit(Text(couponExpiry(coupon), style: st(9, c.txtMuted, wt: FontWeight.w500)), align: Alignment.centerRight)),
                      ]),
                      SizedBox(height: h * 0.04),
                      fit(Text(coupon['title'] as String? ?? '', style: st(15, c.txtPrimary, wt: FontWeight.w800))),
                      if (sub.isNotEmpty) Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: st(9.5, c.txtSecondary, wt: FontWeight.w500)),
                      const Spacer(),
                      // Code box
                      Material(
                        color: accent.withValues(alpha: 0.08),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10 * f), side: BorderSide(color: accent.withValues(alpha: 0.5))),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(10 * f),
                          onTap: canCopy && onUse == null ? () => copyCoupon(context, code) : null,
                          child: Padding(
                            padding: EdgeInsets.symmetric(horizontal: 10 * f, vertical: 6 * f),
                            child: Row(children: [
                              Expanded(child: fit(Text(code, style: st(13, c.txtPrimary, wt: FontWeight.w900).copyWith(letterSpacing: 1.2)))),
                              if (onUse != null && canCopy)
                                Container(
                                  padding: EdgeInsets.symmetric(horizontal: 10 * f, vertical: 3 * f),
                                  decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(20)),
                                  child: Text('Use', style: st(10.5, Colors.white, wt: FontWeight.w800)),
                                )
                              else if (canCopy)
                                Icon(Icons.copy_rounded, size: 15 * f, color: accent),
                            ]),
                          ),
                        ),
                      ),
                      SizedBox(height: h * 0.04),
                      Row(children: [
                        Icon(Icons.calendar_month_rounded, size: 11 * f, color: c.txtMuted),
                        SizedBox(width: 3 * f),
                        Flexible(child: fit(Text(validity, style: st(8.5, c.txtSecondary)))),
                        if (where.isNotEmpty) ...[
                          SizedBox(width: 8 * f),
                          Icon(Icons.local_offer_outlined, size: 11 * f, color: c.txtMuted),
                          SizedBox(width: 3 * f),
                          Flexible(child: fit(Text(where, style: st(8.5, c.txtSecondary)))),
                        ],
                      ]),
                    ]),
                  ),
                ),
              ]),
            ),
          );
          if (onUse != null && canCopy) {
            return Stack(fit: StackFit.expand, children: [card, Positioned.fill(child: Material(color: Colors.transparent, child: InkWell(onTap: onUse)))]);
          }
          return card;
        }),
      ),
    );
  }
}

/// Rounded ticket with a semicircle notch at the top and bottom of the stub's edge.
class _TicketClipper extends CustomClipper<Path> {
  final double notchX;
  final double radius;
  const _TicketClipper({required this.notchX, required this.radius});
  @override
  Path getClip(Size size) {
    final r = size.height * 0.08;
    final card = Path()..addRRect(RRect.fromRectAndRadius(Offset.zero & size, Radius.circular(r * 1.4)));
    final notches = Path()
      ..addOval(Rect.fromCircle(center: Offset(notchX, 0), radius: radius))
      ..addOval(Rect.fromCircle(center: Offset(notchX, size.height), radius: radius));
    return Path.combine(PathOperation.difference, card, notches);
  }

  @override
  bool shouldReclip(_TicketClipper old) => old.notchX != notchX || old.radius != radius;
}

/// Home screen banner: active coupons in a swipeable strip, each with copy-code.
class CouponBanner extends StatefulWidget {
  final VoidCallback? onViewAll;
  const CouponBanner({super.key, this.onViewAll});

  @override
  State<CouponBanner> createState() => _CouponBannerState();
}

class _CouponBannerState extends State<CouponBanner> {
  List<dynamic> _coupons = [];
  bool _loaded = false;
  final _page = PageController(viewportFraction: 0.9);
  Timer? _auto;
  int _index = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final list = await ApiService.getHomeCoupons();
      if (!mounted) return;
      setState(() {
        _coupons = list;
        _loaded = true;
      });
      _auto?.cancel();
      if (list.length > 1) {
        _auto = Timer.periodic(const Duration(seconds: 5), (_) {
          if (!_page.hasClients || _coupons.isEmpty) return;
          _page.animateToPage((_index + 1) % _coupons.length, duration: const Duration(milliseconds: 400), curve: Curves.easeOut);
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loaded = true); // offline: show the empty banner
    }
  }

  /// Shown when no coupon is live, so the banner keeps its place on the home screen.
  Widget _empty(BuildContext context) => GestureDetector(
        onTap: widget.onViewAll,
        child: Container(
          margin: const EdgeInsets.symmetric(horizontal: 20),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: context.clr.card,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: context.clr.border),
          ),
          child: Row(children: [
            CircleAvatar(radius: 22, backgroundColor: context.clr.accent.withValues(alpha: 0.12), child: Icon(Icons.local_offer_rounded, color: context.clr.accent)),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('No offers right now', style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.bold, fontSize: 15)),
                const SizedBox(height: 2),
                Text('New coupons and festival offers will appear here.', style: TextStyle(color: context.clr.txtMuted, fontSize: 12)),
              ]),
            ),
            if (widget.onViewAll != null) Icon(Icons.chevron_right_rounded, color: context.clr.txtMuted),
          ]),
        ),
      );

  @override
  void dispose() {
    _auto?.cancel();
    _page.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_loaded) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // Header with the link to the full coupons screen (no bottom tab for coupons)
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Row(children: [
            Text('🎟️ Offers for you', style: TextStyle(color: context.clr.txtPrimary, fontSize: 16, fontWeight: FontWeight.bold)),
            const Spacer(),
            if (widget.onViewAll != null)
              TextButton(
                onPressed: widget.onViewAll,
                style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 8), minimumSize: const Size(0, 36)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Text('View all coupons', style: TextStyle(color: context.clr.accent, fontWeight: FontWeight.w600)),
                  Icon(Icons.chevron_right_rounded, color: context.clr.accent, size: 18),
                ]),
              ),
          ]),
        ),
        if (_coupons.isEmpty)
          _empty(context)
        else ...[
          SizedBox(
            // Card width = 90% of the screen minus padding; height follows the artwork's shape
            height: (MediaQuery.of(context).size.width * 0.9 - 12) / kCouponAspect,
            child: PageView.builder(
              controller: _page,
              itemCount: _coupons.length,
              onPageChanged: (i) => _index = i,
              itemBuilder: (_, i) => Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6),
                child: CouponCard(coupon: Map<String, dynamic>.from(_coupons[i] as Map), compact: true),
              ),
            ),
          ),
          if (_coupons.length > 1)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Center(
                child: AnimatedBuilder(
                  animation: _page,
                  builder: (_, __) {
                    final cur = _page.hasClients && _page.page != null ? _page.page!.round() : 0;
                    return Row(
                        mainAxisSize: MainAxisSize.min,
                        children: List.generate(
                            _coupons.length,
                            (i) => AnimatedContainer(
                                  duration: const Duration(milliseconds: 200),
                                  margin: const EdgeInsets.symmetric(horizontal: 3),
                                  width: i == cur ? 16 : 6,
                                  height: 6,
                                  decoration: BoxDecoration(color: i == cur ? context.clr.accent : context.clr.border, borderRadius: BorderRadius.circular(3)),
                                )));
                  },
                ),
              ),
            ),
        ],
      ]),
    );
  }
}

/// Result of applying a coupon: the code and what it gives.
class AppliedCoupon {
  final String code;
  final Map<String, dynamic> benefit;
  final Map<String, dynamic> coupon;
  const AppliedCoupon(this.code, this.benefit, this.coupon);
  String get summary => benefit['summary'] as String? ?? coupon['summary'] as String? ?? '';
}

/// "Have a coupon?" field with Apply, plus a picker of the user's coupons for this place.
/// One coupon at a time: applying another replaces it.
class CouponField extends StatefulWidget {
  final String couponContext; // recharge | consultation | scheduled_session
  final double amount;
  final String? consultationType;
  final ValueChanged<AppliedCoupon?> onChanged;
  const CouponField({super.key, required this.couponContext, required this.onChanged, this.amount = 0, this.consultationType});

  @override
  State<CouponField> createState() => _CouponFieldState();
}

class _CouponFieldState extends State<CouponField> {
  final _ctrl = TextEditingController();
  AppliedCoupon? _applied;
  String? _error;
  bool _busy = false;

  @override
  void didUpdateWidget(covariant CouponField old) {
    super.didUpdateWidget(old);
    // The amount changed (another recharge pack / duration): re-check the applied code
    if (_applied != null && old.amount != widget.amount) _apply(_applied!.code);
  }

  Future<void> _apply([String? code]) async {
    final c = (code ?? _ctrl.text).trim();
    if (c.isEmpty) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final r = await ApiService.validateCoupon(c, widget.couponContext, amount: widget.amount, consultationType: widget.consultationType);
      final applied = AppliedCoupon(c.toUpperCase(), Map<String, dynamic>.from(r['benefit'] as Map), Map<String, dynamic>.from(r['coupon'] as Map));
      setState(() {
        _applied = applied;
        _ctrl.text = applied.code;
      });
      widget.onChanged(applied);
    } catch (e) {
      setState(() {
        _applied = null;
        _error = e.toString();
      });
      widget.onChanged(null);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _remove() {
    setState(() {
      _applied = null;
      _ctrl.clear();
      _error = null;
    });
    widget.onChanged(null);
  }

  Future<void> _pick() async {
    Map<String, dynamic> data;
    try {
      data = await ApiService.getCoupons();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      return;
    }
    final list = (data['available'] as List? ?? []).where((c) => c['applies_to'] == widget.couponContext).toList();
    if (!mounted) return;
    final picked = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.clr.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.7),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text('Your coupons for ${couponWhere(widget.couponContext).toLowerCase()}', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: ctx.clr.txtPrimary)),
            ),
            if (list.isEmpty)
              Padding(padding: const EdgeInsets.all(24), child: Text('No coupons available here right now.', style: TextStyle(color: ctx.clr.txtMuted)))
            else
              Flexible(
                child: ListView.separated(
                  shrinkWrap: true,
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                  itemCount: list.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 10),
                  itemBuilder: (_, i) => CouponCard(
                    coupon: Map<String, dynamic>.from(list[i] as Map),
                    compact: true,
                    onUse: () => Navigator.pop(ctx, list[i]['code'] as String),
                  ),
                ),
              ),
          ]),
        ),
      ),
    );
    if (picked != null) _apply(picked);
  }

  @override
  Widget build(BuildContext context) {
    if (_applied != null) {
      return Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(color: context.clr.success.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12), border: Border.all(color: context.clr.success.withValues(alpha: 0.5))),
        child: Row(children: [
          Icon(Icons.local_offer_rounded, color: context.clr.success, size: 18),
          const SizedBox(width: 8),
          Expanded(child: Text('${_applied!.code} applied · ${_applied!.summary}', style: TextStyle(color: context.clr.success, fontWeight: FontWeight.w600, fontSize: 13))),
          TextButton(onPressed: _remove, child: Text('Remove', style: TextStyle(color: context.clr.txtMuted))),
        ]),
      );
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Expanded(
          child: TextField(
            controller: _ctrl,
            textCapitalization: TextCapitalization.characters,
            style: TextStyle(color: context.clr.txtPrimary),
            decoration: InputDecoration(
              labelText: 'Coupon code (optional)',
              prefixIcon: Icon(Icons.local_offer_outlined, color: context.clr.txtMuted),
              errorText: _error,
              errorMaxLines: 3, // show the whole reason (e.g. the minimum amount), not "…"
              isDense: true,
            ),
            onSubmitted: (_) => _apply(),
          ),
        ),
        const SizedBox(width: 8),
        // The theme's buttons are full-width (minimumSize: infinity), which breaks layout inside a Row
        ElevatedButton(
            style: ElevatedButton.styleFrom(minimumSize: const Size(88, 48)),
            onPressed: _busy ? null : () => _apply(),
            child: _busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Apply')),
      ]),
      TextButton.icon(onPressed: _pick, icon: const Icon(Icons.confirmation_number_outlined, size: 16), label: const Text('See my coupons')),
    ]);
  }
}
