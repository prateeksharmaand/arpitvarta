import 'dart:async';

import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// One page of the home hero: a professional type with a headline and an
/// illustration. [keywords] match it to a category (slug or name).
class HeroSlide {
  final String title;
  final String highlight;
  final String subtitle;
  final IconData icon;
  final IconData badge;
  final Color color;
  final List<String> keywords;
  const HeroSlide({
    required this.title,
    required this.highlight,
    required this.subtitle,
    required this.icon,
    required this.badge,
    required this.color,
    required this.keywords,
  });
}

const heroSlides = <HeroSlide>[
  HeroSlide(
    title: 'Your Health,', highlight: 'Our Priority', subtitle: 'Find the right doctor,\nnear you',
    icon: Icons.medical_services_rounded, badge: Icons.favorite_rounded, color: Color(0xFF1F6FEB),
    keywords: ['doctor', 'medic', 'health', 'physician'],
  ),
  HeroSlide(
    title: 'Legal Help,', highlight: 'Made Simple', subtitle: 'Talk to verified lawyers\nin minutes',
    icon: Icons.gavel_rounded, badge: Icons.verified_rounded, color: Color(0xFF3B5BDB),
    keywords: ['law', 'legal', 'advocate'],
  ),
  HeroSlide(
    title: 'Your Money,', highlight: 'In Safe Hands', subtitle: 'Tax, GST and finance\nadvice from CAs',
    icon: Icons.account_balance_rounded, badge: Icons.currency_rupee_rounded, color: Color(0xFF0B7A75),
    keywords: ['chartered', 'account', 'finance', 'tax', 'ca'],
  ),
  HeroSlide(
    title: 'Your Mind,', highlight: 'Matters Most', subtitle: 'Confidential support\nfrom psychologists',
    icon: Icons.psychology_rounded, badge: Icons.spa_rounded, color: Color(0xFF7048E8),
    keywords: ['psych', 'counsel', 'mental', 'therap', 'wellness'],
  ),
  HeroSlide(
    title: 'Your Career,', highlight: 'Our Guidance', subtitle: 'Plan your next move\nwith career experts',
    icon: Icons.school_rounded, badge: Icons.trending_up_rounded, color: Color(0xFFE8590C),
    keywords: ['career', 'coach', 'education', 'mentor'],
  ),
];

/// Auto-playing 5-page slider at the top of the home screen.
class HomeHeroSlider extends StatefulWidget {
  final ValueChanged<HeroSlide> onTap;
  const HomeHeroSlider({super.key, required this.onTap});

  @override
  State<HomeHeroSlider> createState() => _HomeHeroSliderState();
}

class _HomeHeroSliderState extends State<HomeHeroSlider> {
  final _controller = PageController();
  Timer? _timer;
  int _page = 0;

  @override
  void initState() {
    super.initState();
    _restart();
  }

  void _restart() {
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 4), (_) {
      if (!mounted || !_controller.hasClients) return;
      final next = (_page + 1) % heroSlides.length;
      _controller.animateToPage(next, duration: const Duration(milliseconds: 550), curve: Curves.easeOutCubic);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    return Column(children: [
      SizedBox(
        height: 200,
        child: NotificationListener<ScrollStartNotification>(
          // The user swiped: give them a fresh 4 s before moving on
          onNotification: (n) {
            if (n.dragDetails != null) _restart();
            return false;
          },
          child: PageView.builder(
            controller: _controller,
            itemCount: heroSlides.length,
            onPageChanged: (i) => setState(() => _page = i),
            itemBuilder: (_, i) => GestureDetector(
              onTap: () => widget.onTap(heroSlides[i]),
              behavior: HitTestBehavior.opaque,
              child: _SlideView(slide: heroSlides[i]),
            ),
          ),
        ),
      ),
      const SizedBox(height: 6),
      Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        for (var i = 0; i < heroSlides.length; i++)
          AnimatedContainer(
            duration: const Duration(milliseconds: 250),
            margin: const EdgeInsets.symmetric(horizontal: 3),
            width: i == _page ? 20 : 7,
            height: 7,
            decoration: BoxDecoration(
              color: i == _page ? heroSlides[_page].color : c.txtMuted.withValues(alpha: 0.3),
              borderRadius: BorderRadius.circular(4),
            ),
          ),
      ]),
    ]);
  }
}

class _SlideView extends StatelessWidget {
  final HeroSlide slide;
  const _SlideView({required this.slide});

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: Row(children: [
        Expanded(
          flex: 11,
          child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(slide.title, style: TextStyle(color: c.txtPrimary, fontSize: 30, fontWeight: FontWeight.w900, height: 1.1, letterSpacing: -0.5)),
            ),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(slide.highlight, style: TextStyle(color: dark ? c.accent : slide.color, fontSize: 30, fontWeight: FontWeight.w900, height: 1.15, letterSpacing: -0.5)),
            ),
            const SizedBox(height: 10),
            Text(slide.subtitle, maxLines: 2, overflow: TextOverflow.ellipsis,
                style: TextStyle(color: c.txtSecondary, fontSize: 15, height: 1.3)),
          ]),
        ),
        Expanded(flex: 8, child: _Illustration(slide: slide)),
      ]),
    );
  }
}

/// Soft blob, a large icon "medallion" and a small floating badge.
class _Illustration extends StatelessWidget {
  final HeroSlide slide;
  const _Illustration({required this.slide});

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final col = slide.color;
    return LayoutBuilder(builder: (_, box) {
      final s = box.maxWidth.clamp(110.0, 170.0);
      return Center(
        child: SizedBox(
          width: s, height: s,
          child: Stack(clipBehavior: Clip.none, children: [
            // blob
            Positioned.fill(
              child: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: dark
                        ? [col.withValues(alpha: 0.35), col.withValues(alpha: 0.12)]
                        : [col.withValues(alpha: 0.16), col.withValues(alpha: 0.05)],
                    begin: Alignment.topRight, end: Alignment.bottomLeft,
                  ),
                  borderRadius: BorderRadius.only(
                    topLeft: Radius.circular(s * 0.55), topRight: Radius.circular(s * 0.35),
                    bottomLeft: Radius.circular(s * 0.35), bottomRight: Radius.circular(s * 0.6),
                  ),
                ),
              ),
            ),
            // medallion
            Center(
              child: Container(
                width: s * 0.62, height: s * 0.62,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(colors: [Color.lerp(col, Colors.white, 0.25)!, col], begin: Alignment.topLeft, end: Alignment.bottomRight),
                  boxShadow: [BoxShadow(color: col.withValues(alpha: 0.35), blurRadius: 22, offset: const Offset(0, 10))],
                ),
                child: Icon(slide.icon, color: Colors.white, size: s * 0.32),
              ),
            ),
            // badge
            Positioned(
              top: s * 0.02, right: s * 0.02,
              child: Container(
                width: s * 0.3, height: s * 0.3,
                decoration: BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                  boxShadow: [BoxShadow(color: col.withValues(alpha: 0.25), blurRadius: 12, offset: const Offset(0, 4))],
                ),
                child: Icon(slide.badge, color: col, size: s * 0.16),
              ),
            ),
            // sparkles
            Positioned(left: s * 0.06, bottom: s * 0.12, child: _dot(col, s * 0.07)),
            Positioned(right: s * 0.1, bottom: s * 0.02, child: _dot(col.withValues(alpha: 0.5), s * 0.05)),
          ]),
        ),
      );
    });
  }

  Widget _dot(Color c, double d) => Container(width: d, height: d, decoration: BoxDecoration(color: c, shape: BoxShape.circle));
}
