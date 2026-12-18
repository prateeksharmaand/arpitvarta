import 'package:flutter/material.dart';

import '../models/professional.dart';
import '../screens/marketplace/professional_profile_screen.dart';
import '../theme/app_theme.dart';

/// Practo-style result card: photo, name, title, experience, rating, area + distance,
/// fee, and "View profile" / "Consult online" buttons. Consultations are online;
/// the area and distance only help the user pick someone close by.
class ProListCard extends StatelessWidget {
  final Professional pro;
  const ProListCard({super.key, required this.pro});

  void _open(BuildContext context, {String? start}) => Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => ProfessionalProfileScreen(professional: pro, startType: start)),
      );

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    final online = pro.isOnline && pro.isAvailable;
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 14),
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: c.border),
        boxShadow: [BoxShadow(color: c.shadow, blurRadius: 12, offset: const Offset(0, 4))],
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: () => _open(context),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Stack(children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(16),
                  child: Container(
                    width: 76, height: 76,
                    color: c.accent.withValues(alpha: 0.12),
                    child: pro.avatarUrl != null
                        ? Image.network(pro.avatarUrl!, fit: BoxFit.cover, errorBuilder: (_, __, ___) => _initial(c))
                        : _initial(c),
                  ),
                ),
                if (online)
                  Positioned(
                    right: 4, bottom: 4,
                    child: Container(width: 14, height: 14,
                        decoration: BoxDecoration(color: c.success, shape: BoxShape.circle, border: Border.all(color: c.card, width: 2))),
                  ),
              ]),
              const SizedBox(width: 14),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Flexible(child: Text(pro.displayName, maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: c.txtPrimary, fontSize: 17, fontWeight: FontWeight.w800))),
                  if (pro.isVerified) ...[const SizedBox(width: 4), Icon(Icons.verified_rounded, size: 16, color: c.accent)],
                ]),
                const SizedBox(height: 2),
                Text(pro.titleText, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: c.txtSecondary, fontSize: 13.5)),
                const SizedBox(height: 2),
                Text('${pro.experienceYears} years experience', style: TextStyle(color: c.txtPrimary, fontSize: 13, fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                Row(children: [
                  Icon(Icons.star_rounded, size: 16, color: c.accentAlt),
                  Text(' ${pro.rating.toStringAsFixed(1)}', style: TextStyle(color: c.txtPrimary, fontSize: 12.5, fontWeight: FontWeight.w700)),
                  if (pro.reviewCount > 0)
                    Text('  (${pro.reviewCount} reviews)', style: TextStyle(color: c.txtMuted, fontSize: 12)),
                ]),
              ])),
            ]),
            if (pro.placeText != null || pro.distanceText != null) ...[
              const SizedBox(height: 12),
              Divider(height: 1, color: c.divider),
              const SizedBox(height: 10),
              Row(children: [
                Icon(Icons.place_outlined, size: 16, color: c.txtMuted),
                const SizedBox(width: 4),
                Expanded(child: Text(pro.placeText ?? '', maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: c.txtPrimary, fontSize: 13.5, fontWeight: FontWeight.w600))),
                if (pro.distanceText != null)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(color: c.accent.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
                    child: Text(pro.distanceText!, style: TextStyle(color: c.accent, fontSize: 11.5, fontWeight: FontWeight.w700)),
                  ),
              ]),
            ],
            const SizedBox(height: 8),
            Text.rich(TextSpan(children: [
              TextSpan(text: '₹${pro.perMinuteRateChat.toInt()}/min', style: TextStyle(color: c.txtPrimary, fontWeight: FontWeight.w800, fontSize: 14)),
              TextSpan(text: '  ·  ${online ? 'Online now' : 'Offline — book a session'}',
                  style: TextStyle(color: online ? c.success : c.txtMuted, fontSize: 12.5, fontWeight: FontWeight.w600)),
            ])),
            const SizedBox(height: 14),
            Row(children: [
              Expanded(
                child: SizedBox(
                  height: 46,
                  child: OutlinedButton(
                    onPressed: () => _open(context),
                    style: OutlinedButton.styleFrom(
                      side: BorderSide(color: c.txtPrimary, width: 1.3),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: Text('View profile', style: TextStyle(color: c.txtPrimary, fontWeight: FontWeight.w700, fontSize: 14.5)),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: SizedBox(
                  height: 46,
                  child: ElevatedButton(
                    onPressed: () => _open(context, start: 'chat'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: c.navy,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: Text(online ? 'Consult online' : 'Book session', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5)),
                  ),
                ),
              ),
            ]),
          ]),
        ),
      ),
    );
  }

  Widget _initial(AppColorSet c) => Center(
        child: Text(pro.displayName.isNotEmpty ? pro.displayName[0] : '?',
            style: TextStyle(color: c.accent, fontSize: 28, fontWeight: FontWeight.bold)),
      );
}
