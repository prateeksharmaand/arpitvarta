import 'package:flutter/material.dart';
import '../../models/professional.dart';
import '../../services/api_service.dart';
import '../../services/socket_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/coupon_widgets.dart';

class ConsultationStart {
  final AppliedCoupon? coupon;
  const ConsultationStart(this.coupon);

  /// What the first minute costs after the coupon (for the balance check).
  double firstMinute(double rate) {
    final b = coupon?.benefit;
    if (b == null) return rate;
    switch (b['kind']) {
      case 'free_minutes':
        return 0;
      case 'percent':
        final off = rate * ((b['percent'] as num?)?.toDouble() ?? 0) / 100;
        final cap = (b['cap'] as num?)?.toDouble();
        return rate - (cap == null ? off : (off < cap ? off : cap));
      case 'flat':
        final f = (b['flat'] as num?)?.toDouble() ?? 0;
        return rate - (f < rate ? f : rate);
    }
    return rate;
  }
}

/// Before a chat/call: a small sheet appears only when the user has a chat/call coupon;
/// otherwise the consultation starts straight away. Returns null if the user backs out.
Future<ConsultationStart?> showConsultationStartSheet(BuildContext context, Professional professional, String type) async {
  void stash(AppliedCoupon? coupon) => SocketService.pendingExtras[professional.id] = {
        if (coupon != null) 'coupon_code': coupon.code,
      };

  // Free with this professional: nothing to pay, so no coupon either.
  if (professional.isFree(type)) {
    stash(null);
    return const ConsultationStart(null);
  }

  // Any coupon usable on a chat/call? (offline: treat as none)
  var hasCoupon = false;
  try {
    final data = await ApiService.getCoupons();
    hasCoupon = (data['available'] as List? ?? []).any((c) => c['applies_to'] == 'consultation');
  } catch (_) {}
  if (!hasCoupon) {
    stash(null);
    return const ConsultationStart(null);
  }
  if (!context.mounted) return null;

  AppliedCoupon? coupon;
  final label = type == 'chat' ? 'Chat' : type == 'voice' ? 'Call' : 'Video call';
  final ok = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: context.clr.surface,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    builder: (ctx) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
      child: SafeArea(
        child: StatefulBuilder(
          builder: (ctx, setS) => SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: ctx.clr.handle, borderRadius: BorderRadius.circular(2)))),
              const SizedBox(height: 14),
              Text('$label with ${professional.displayName}', style: TextStyle(color: ctx.clr.txtPrimary, fontSize: 18, fontWeight: FontWeight.bold)),
              const SizedBox(height: 4),
              Text('You have a coupon for chats and calls. Apply it, or start without one.', style: TextStyle(color: ctx.clr.txtMuted, fontSize: 12)),
              const SizedBox(height: 16),
              Text('Coupon', style: TextStyle(color: ctx.clr.txtPrimary, fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              CouponField(couponContext: 'consultation', consultationType: type, onChanged: (c) => setS(() => coupon = c)),
              const SizedBox(height: 18),
              ElevatedButton.icon(
                icon: Icon(type == 'chat' ? Icons.chat_bubble_rounded : Icons.call_rounded),
                label: Text('Start $label'),
                onPressed: () => Navigator.pop(ctx, true),
              ),
            ]),
          ),
        ),
      ),
    ),
  );
  if (ok != true) return null;
  stash(coupon);
  return ConsultationStart(coupon);
}
