import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../blocs/marketplace/marketplace_cubit.dart';
import '../../models/professional.dart';
import '../../services/user_location.dart';
import '../../theme/app_theme.dart';
import '../nearby/nearby_screen.dart';
import 'main_screen.dart';

/// "How would you like to consult your Lawyer?" — find one near you, or consult
/// online now. Both end in an online consultation; "nearby" only picks who.
class ConsultModeScreen extends StatelessWidget {
  final Category category;
  final MarketplaceCubit marketplace;
  const ConsultModeScreen({super.key, required this.category, required this.marketplace});

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    final place = UserLocation.place.value;
    return Scaffold(
      backgroundColor: c.pageTint,
      appBar: AppBar(backgroundColor: c.pageTint, elevation: 0, foregroundColor: c.txtPrimary),
      body: ListView(padding: const EdgeInsets.fromLTRB(24, 4, 24, 32), children: [
        Text('How would you like to consult your ${_singular(category.name)}?',
            style: TextStyle(color: c.txtPrimary, fontSize: 28, fontWeight: FontWeight.w800, height: 1.25)),
        const SizedBox(height: 28),
        _Option(
          color: const Color(0xFFE3F2FC),
          iconColor: const Color(0xFF1A9BD7),
          icon: Icons.near_me_rounded,
          title: 'Find one near you',
          text: place != null
              ? 'See ${category.name.toLowerCase()} close to ${place.shortLabel}, then consult online'
              : 'See ${category.name.toLowerCase()} close to you, then consult online',
          onTap: () {
            nearbyCategoryNotifier.value = category.slug;
            mainTabNotifier.value = 1;
            Navigator.pop(context);
          },
        ),
        const SizedBox(height: 18),
        _Option(
          color: const Color(0xFFF0E4FD),
          iconColor: const Color(0xFF8B47E6),
          icon: Icons.chat_rounded,
          title: 'Consult online now',
          text: 'Chat or call a verified ${_singular(category.name).toLowerCase()} right away',
          onTap: () {
            marketplace.selectCategory(category.slug);
            mainTabNotifier.value = 2;
            Navigator.pop(context);
          },
        ),
      ]),
    );
  }

  // "Lawyers" -> "Lawyer", "Doctors" -> "Doctor"; leaves other names alone
  static String _singular(String n) => n.endsWith('s') && !n.endsWith('ss') ? n.substring(0, n.length - 1) : n;
}

class _Option extends StatelessWidget {
  final Color color, iconColor;
  final IconData icon;
  final String title, text;
  final VoidCallback onTap;
  const _Option({required this.color, required this.iconColor, required this.icon, required this.title, required this.text, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final c = context.clr;
    return Material(
      color: dark ? c.card : color,
      borderRadius: BorderRadius.circular(26),
      child: InkWell(
        borderRadius: BorderRadius.circular(26),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(26, 26, 26, 30),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              width: 72, height: 72,
              decoration: BoxDecoration(color: dark ? c.surface : Colors.white, shape: BoxShape.circle),
              child: Icon(icon, color: iconColor, size: 34),
            ),
            const SizedBox(height: 26),
            Text(title, style: TextStyle(color: c.txtPrimary, fontSize: 22, fontWeight: FontWeight.w800)),
            const SizedBox(height: 6),
            Text(text, style: TextStyle(color: c.txtSecondary, fontSize: 14.5, height: 1.35)),
          ]),
        ),
      ),
    );
  }
}
