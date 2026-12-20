import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Home: takes the place of "Online Professionals" when nobody is online, and
/// leads to the full list (online and offline) to book a session in advance.
class AdvanceBookingCard extends StatelessWidget {
  final VoidCallback onTap;
  const AdvanceBookingCard({super.key, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: c.border.withValues(alpha: 0.6)),
        boxShadow: [BoxShadow(color: c.shadow.withValues(alpha: 0.05), blurRadius: 14, offset: const Offset(0, 4))],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 52, height: 52,
            decoration: BoxDecoration(color: c.accent.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(16)),
            child: Icon(Icons.event_available_rounded, color: c.accent, size: 27),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Book a session in advance', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: c.txtPrimary)),
              const SizedBox(height: 4),
              Text('No one is online right now. Choose a professional and pick a time that suits you.',
                  style: TextStyle(color: c.txtSecondary, fontSize: 13.5, height: 1.35)),
            ]),
          ),
        ]),
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity, height: 48,
          child: ElevatedButton(
            onPressed: onTap,
            style: ElevatedButton.styleFrom(
              elevation: 0,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
            ),
            child: const Text('See all professionals', maxLines: 1, overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
          ),
        ),
      ]),
    );
  }
}
