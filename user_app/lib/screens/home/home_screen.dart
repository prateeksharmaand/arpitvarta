import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shimmer/shimmer.dart';
import '../../blocs/home/home_cubit.dart';
import '../../blocs/home/home_state.dart';
import '../../blocs/marketplace/marketplace_cubit.dart';
import '../../l10n/app_strings.dart';
import '../../models/professional.dart';
import '../../models/user.dart';
import '../../providers/auth_provider.dart';
import '../../theme/app_theme.dart';
import 'main_screen.dart';
import '../marketplace/professional_profile_screen.dart';
import '../notifications/notifications_screen.dart';
import '../wallet/wallet_screen.dart';
import '../profile/profile_screen.dart';
import '../../widgets/coupon_widgets.dart';
import '../offers/coupons_screen.dart';
import '../booking/book_session_screen.dart';
import '../booking/my_bookings_screen.dart';
import '../../blocs/live/live_cubit.dart';
import '../../services/user_location.dart';
import '../../widgets/location_sheet.dart';
import '../live/live_screen.dart';
import 'consult_mode_screen.dart';
import '../../widgets/home_hero_slider.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Key _bannerKey = UniqueKey();

  /// All available coupons; "View all coupons" opens the coupons screen.
  Widget _couponBanner() => CouponBanner(
        key: _bannerKey,
        onViewAll: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const CouponsScreen())),
      );

  void _push(Widget screen) => Navigator.push(context, MaterialPageRoute(builder: (_) => screen));

  void _openLive() {
    final live = context.read<LiveCubit>();
    _push(BlocProvider.value(value: live, child: const LiveScreen()));
  }

  /// Quick tiles: book, bookings, live, offers.
  Widget _buildQuickActions() {
    final c = context.clr;
    final dark = Theme.of(context).brightness == Brightness.dark;
    Widget tile(IconData icon, String label, Color color, VoidCallback onTap) => Expanded(
          child: GestureDetector(
            onTap: onTap,
            child: Container(
              height: 100,
              margin: const EdgeInsets.symmetric(horizontal: 5),
              decoration: BoxDecoration(
                color: dark ? c.card : const Color(0xFFEAF1FE),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: dark ? c.border : Colors.white, width: 1.2),
              ),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                Icon(icon, size: 32, color: color),
                const SizedBox(height: 8),
                Text(label, textAlign: TextAlign.center, maxLines: 2,
                    style: TextStyle(color: c.txtPrimary, fontSize: 12.5, fontWeight: FontWeight.w600, height: 1.15)),
              ]),
            ),
          ),
        );
    return Padding(
      padding: const EdgeInsets.fromLTRB(15, 16, 15, 0),
      child: Row(children: [
        tile(Icons.event_available_rounded, 'Book a\nsession', const Color(0xFF1F6FEB), () => _push(const BookSessionScreen())),
        tile(Icons.edit_calendar_rounded, 'My\nbookings', const Color(0xFF3B82F6), () => _push(const MyBookingsScreen())),
        tile(Icons.smart_display_rounded, 'Live\nsessions', const Color(0xFF1D4ED8), _openLive),
        tile(Icons.local_offer_rounded, 'Offers', const Color(0xFF2563EB), () => _push(const CouponsScreen())),
      ]),
    );
  }

  /// A hero slide opens its category (doctors, lawyers…) when there is one.
  void _openSlide(HeroSlide slide) {
    final st = context.read<HomeCubit>().state;
    if (st is HomeLoaded) {
      for (final cat in st.categories) {
        final hay = '${cat.slug} ${cat.name}'.toLowerCase();
        final words = hay.split(RegExp(r'[^a-z]+'));
        if (slide.keywords.any((k) => k.length <= 2 ? words.contains(k) : hay.contains(k))) {
          _openCategory(cat);
          return;
        }
      }
    }
    context.read<MarketplaceCubit>().selectCategory(null);
    mainTabNotifier.value = 2;
  }

  /// Practo asks once where you are, so "Nearby" works straight away.
  Future<void> _maybeAskLocation() async {
    if (!await UserLocation.shouldPrompt() || !mounted) return;
    await UserLocation.markPrompted();
    if (mounted) await showLocationSheet(context);
  }

  @override
  void initState() {
    super.initState();
    context.read<HomeCubit>().load();
    WidgetsBinding.instance.addPostFrameCallback((_) => _maybeAskLocation());
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<AuthProvider>().user;
    final s = context.s;

    final dark = Theme.of(context).brightness == Brightness.dark;
    final pageBg = dark ? context.clr.pageTint : const Color(0xFFF5F8FF);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
      child: Scaffold(
      backgroundColor: pageBg,
      body: BlocBuilder<HomeCubit, HomeState>(
        builder: (context, state) {
          return RefreshIndicator(
            onRefresh: () {
              setState(() => _bannerKey = UniqueKey()); // reload the coupon banner too
              return context.read<HomeCubit>().refresh();
            },
            color: context.clr.accent,
            backgroundColor: context.clr.card,
            child: CustomScrollView(
              slivers: [
                // Light header: location, alerts, wallet, greeting, hero slider, search
                SliverToBoxAdapter(child: _buildHeader(user, s, pageBg)),
                SliverToBoxAdapter(child: _buildQuickActions()),
                if (state is HomeLoading)
                  SliverToBoxAdapter(child: _buildShimmer())
                else if (state is HomeError)
                  SliverToBoxAdapter(child: _buildError(s))
                else if (state is HomeLoaded) ...[
                  SliverToBoxAdapter(child: _buildOnlineProfessionals(state, s)),
                  SliverToBoxAdapter(child: _couponBanner()),
                  SliverToBoxAdapter(child: _buildTopRated(state, s)),
                  SliverToBoxAdapter(child: _buildCategories(state, s)),
                ] else
                  SliverToBoxAdapter(child: _buildShimmer()),
                SliverToBoxAdapter(child: _buildDisclaimer()),
                const SliverToBoxAdapter(child: SizedBox(height: 120)), // clear of the floating bottom bar
              ],
            ),
          );
        },
      ),
    ),
    );
  }

  Widget _buildError(AppStrings s) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 40),
      child: Column(
        children: [
          Icon(Icons.error_outline, color: context.clr.error, size: 48),
          const SizedBox(height: 12),
          Text('Could not load data', style: TextStyle(color: context.clr.txtPrimary, fontSize: 16)),
          const SizedBox(height: 12),
          ElevatedButton(
            onPressed: () => context.read<HomeCubit>().refresh(),
            style: ElevatedButton.styleFrom(backgroundColor: context.clr.accent),
            child: const Text('Retry'),
          ),
        ],
      ),
    );
  }

  Widget _buildShimmer() {
    return Shimmer.fromColors(
      baseColor: context.clr.surface,
      highlightColor: context.clr.surfaceLight,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // AI card
            Container(height: 130, decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(20))),
            const SizedBox(height: 24),
            // Section title
            Container(height: 16, width: 160, decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(6))),
            const SizedBox(height: 14),
            // Professional avatars row
            SizedBox(
              height: 100,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: 5,
                itemBuilder: (_, __) => Padding(
                  padding: const EdgeInsets.only(right: 16),
                  child: Column(children: [
                    Container(width: 60, height: 60, decoration: BoxDecoration(color: context.clr.card, shape: BoxShape.circle)),
                    const SizedBox(height: 6),
                    Container(height: 10, width: 48, decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(4))),
                    const SizedBox(height: 4),
                    Container(height: 9, width: 36, decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(4))),
                  ]),
                ),
              ),
            ),
            const SizedBox(height: 20),
            // Score circles row
            Row(
                children: List.generate(
                    3,
                    (i) => Expanded(
                          child: Container(
                            margin: EdgeInsets.only(right: i < 2 ? 12 : 0),
                            height: 110,
                            decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(16)),
                          ),
                        ))),
            const SizedBox(height: 20),
            // CTA button
            Container(height: 52, decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(16))),
          ],
        ),
      ),
    );
  }

  Widget _buildHeader(User? user, AppStrings s, Color pageBg) {
    final c = context.clr;
    final dark = Theme.of(context).brightness == Brightness.dark;
    Widget roundIcon(IconData icon, VoidCallback onTap, {bool dot = false}) => GestureDetector(
          onTap: onTap,
          child: Stack(children: [
            Container(
              width: 46, height: 46,
              decoration: BoxDecoration(
                color: dark ? c.card : Colors.white.withValues(alpha: 0.85),
                shape: BoxShape.circle,
                boxShadow: dark ? null : [BoxShadow(color: c.shadow, blurRadius: 10, offset: const Offset(0, 3))],
              ),
              child: Icon(icon, color: c.txtPrimary, size: 23),
            ),
            if (dot) Positioned(top: 9, right: 10, child: Container(width: 9, height: 9, decoration: BoxDecoration(color: c.error, shape: BoxShape.circle))),
          ]),
        );
    final firstName = (user?.name ?? '').trim().split(RegExp(r'\s+')).first;
    final hello = firstName.isEmpty ? '' : firstName[0].toUpperCase() + firstName.substring(1);
    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: dark ? [c.surface, pageBg] : const [Color(0xFFDCE7FF), Color(0xFFEDF3FF), Color(0xFFF5F8FF)],
          begin: Alignment.topCenter, end: Alignment.bottomCenter,
        ),
      ),
      padding: EdgeInsets.only(top: MediaQuery.paddingOf(context).top + 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Row(children: [
            Expanded(
              child: ValueListenableBuilder<UserPlace?>(
                valueListenable: UserLocation.place,
                builder: (_, place, __) => GestureDetector(
                  onTap: () => showLocationSheet(context),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(Icons.location_on_rounded, color: c.accent, size: 26),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(place?.shortLabel ?? 'Set your location', maxLines: 1, overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: c.txtPrimary, fontSize: 18, fontWeight: FontWeight.w600)),
                    ),
                    Icon(Icons.keyboard_arrow_down_rounded, color: c.txtPrimary, size: 24),
                  ]),
                ),
              ),
            ),
            roundIcon(Icons.notifications_none_rounded, () => _push(const NotificationsScreen()), dot: true),
            const SizedBox(width: 10),
            roundIcon(Icons.account_balance_wallet_outlined, () => _push(const WalletScreen())),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 2, 20, 4),
          child: Text(hello.isEmpty ? (user?.greeting ?? 'Hi') : '${user?.greeting ?? 'Hi'}, $hello!',
              maxLines: 1, overflow: TextOverflow.ellipsis,
              style: TextStyle(color: c.txtSecondary, fontSize: 14)),
        ),
        HomeHeroSlider(onTap: _openSlide),
        const SizedBox(height: 14),
        // Search: opens the online consult list
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: GestureDetector(
            onTap: () => mainTabNotifier.value = 2,
            child: Container(
              height: 56,
              padding: const EdgeInsets.symmetric(horizontal: 18),
              decoration: BoxDecoration(
                color: c.card,
                borderRadius: BorderRadius.circular(28),
                border: dark ? Border.all(color: c.border) : null,
                boxShadow: dark ? null : [BoxShadow(color: const Color(0xFF1F6FEB).withValues(alpha: 0.10), blurRadius: 18, offset: const Offset(0, 6))],
              ),
              child: Row(children: [
                Icon(Icons.search_rounded, color: c.txtPrimary, size: 26),
                const SizedBox(width: 12),
                Expanded(child: Text('Search doctors, lawyers, CAs…', maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: c.txtMuted, fontSize: 16))),
              ]),
            ),
          ),
        ),
      ]),
    );
  }

  /// "Online Professionals" — only shown when someone is online right now.
  Widget _buildOnlineProfessionals(HomeLoaded state, AppStrings s) {
    final professionals = state.onlineProfessionals;
    if (professionals.isEmpty) return const SizedBox.shrink();
    final c = context.clr;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
      child: Container(
        padding: const EdgeInsets.only(top: 16, bottom: 14),
        decoration: BoxDecoration(
          color: c.card,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: c.border.withValues(alpha: 0.6)),
          boxShadow: [BoxShadow(color: c.shadow.withValues(alpha: 0.05), blurRadius: 14, offset: const Offset(0, 4))],
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(children: [
              Expanded(
                child: Text(state.onlineForYou ? 'Online for you' : s.onlineProfessionals, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: c.txtPrimary)),
              ),
              Container(width: 9, height: 9, decoration: BoxDecoration(color: c.success, shape: BoxShape.circle)),
              const SizedBox(width: 5),
              Text('${professionals.length} Available', style: TextStyle(color: c.success, fontSize: 13, fontWeight: FontWeight.w600)),
              const SizedBox(width: 12),
              GestureDetector(
                onTap: () => mainTabNotifier.value = 2,
                child: Row(children: [
                  Text(s.seeAll, style: TextStyle(color: c.accent, fontSize: 13.5, fontWeight: FontWeight.w600)),
                  Icon(Icons.arrow_forward_rounded, color: c.accent, size: 16),
                ]),
              ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: Text(
              !state.onlineForYou && state.interestCategoryIds.isNotEmpty
                  ? 'No one from your services is online — showing all'
                  : 'Connect instantly with available professionals',
              maxLines: 1, overflow: TextOverflow.ellipsis,
              style: TextStyle(color: c.txtSecondary, fontSize: 13),
            ),
          ),
          SizedBox(
            height: 218,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 14),
              itemCount: professionals.length,
              separatorBuilder: (_, __) => const SizedBox(width: 10),
              itemBuilder: (_, i) => _buildOnlineCard(professionals[i]),
            ),
          ),
        ]),
      ),
    );
  }

  void _openProfile(Professional p) =>
      Navigator.push(context, MaterialPageRoute(builder: (_) => ProfessionalProfileScreen(professional: p)));

  Widget _avatar(Professional p, double radius) => CircleAvatar(
        radius: radius,
        backgroundImage: p.avatarUrl != null ? NetworkImage(p.avatarUrl!) : null,
        backgroundColor: context.clr.accent.withValues(alpha: 0.15),
        child: p.avatarUrl == null
            ? Text(p.displayName.isNotEmpty ? p.displayName[0] : '?',
                style: TextStyle(color: context.clr.accent, fontSize: radius * 0.7, fontWeight: FontWeight.bold))
            : null,
      );

  Widget _buildOnlineCard(Professional p) {
    final c = context.clr;
    return GestureDetector(
      onTap: () => _openProfile(p),
      child: Container(
        width: 148,
        padding: const EdgeInsets.fromLTRB(10, 12, 10, 10),
        decoration: BoxDecoration(color: c.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: c.border)),
        child: Column(children: [
          Stack(clipBehavior: Clip.none, children: [
            _avatar(p, 36),
            Positioned(
              top: 2, right: 2,
              child: Container(width: 13, height: 13,
                  decoration: BoxDecoration(color: c.success, shape: BoxShape.circle, border: Border.all(color: c.card, width: 2))),
            ),
          ]),
          const SizedBox(height: 8),
          Text(_shortName(p.displayName), maxLines: 1, overflow: TextOverflow.ellipsis,
              style: TextStyle(color: c.txtPrimary, fontSize: 14.5, fontWeight: FontWeight.w700)),
          const SizedBox(height: 2),
          Text(p.titleText, maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center,
              style: TextStyle(color: c.txtSecondary, fontSize: 11.5)),
          const SizedBox(height: 5),
          Text(p.rateLabel('chat'), style: TextStyle(color: p.freeChat ? c.success : c.accent, fontSize: 14, fontWeight: FontWeight.w700)),
          const Spacer(),
          SizedBox(
            width: double.infinity, height: 36,
            child: ElevatedButton(
              onPressed: () => _openProfile(p),
              style: ElevatedButton.styleFrom(
                padding: EdgeInsets.zero,
                elevation: 0,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
              ),
              child: const Text('Connect', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
            ),
          ),
        ]),
      ),
    );
  }

  // "Dr. Ananya Mehta" -> "Dr. Ananya"; "Rahul Verma" -> "Rahul"
  String _shortName(String name) {
    final parts = name.split(' ');
    if (parts.length > 1 && (parts.first.endsWith('.') || parts.first == 'CA')) return '${parts[0]} ${parts[1]}';
    return parts.first;
  }

  // ── Category banners ──────────────────────────────────────────
  static const _banners = <({String asset, List<String> keywords, String label})>[
    (asset: 'assets/images/banners/counselors.jpg', keywords: ['mental', 'therap', 'counsel', 'psych'], label: 'Psychological counselors and therapists'),
    (asset: 'assets/images/banners/clinical_psychologists.jpg', keywords: ['psych', 'mental', 'clinical'], label: 'Clinical psychologists'),
    (asset: 'assets/images/banners/career.jpg', keywords: ['career', 'coach'], label: 'Career counselors'),
    (asset: 'assets/images/banners/relationship.jpg', keywords: ['relationship', 'mental', 'therap', 'psych'], label: 'Relationship advisors'),
  ];

  /// First category whose slug or name matches one of [keywords], in order.
  Category? _categoryFor(List<Category> cats, List<String> keywords) {
    for (final k in keywords) {
      for (final cat in cats) {
        if ('${cat.slug} ${cat.name}'.toLowerCase().contains(k)) return cat;
      }
    }
    return null;
  }

  Widget _buildCategories(HomeLoaded state, AppStrings s) {
    final c = context.clr;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 24, 20, 10),
        child: Row(children: [
          Expanded(child: Text('Explore by category', maxLines: 1, overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: c.txtPrimary))),
          GestureDetector(
            onTap: () { context.read<MarketplaceCubit>().selectCategory(null); mainTabNotifier.value = 2; },
            child: Row(children: [
              Text('View all', style: TextStyle(color: c.accent, fontSize: 13.5, fontWeight: FontWeight.w600)),
              Icon(Icons.arrow_forward_rounded, color: c.accent, size: 16),
            ]),
          ),
        ]),
      ),
      for (final b in _banners)
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
          child: Semantics(
            button: true,
            label: b.label,
            child: GestureDetector(
              onTap: () {
                final cat = _categoryFor(state.categories, b.keywords);
                if (cat != null) {
                  _openCategory(cat);
                } else {
                  context.read<MarketplaceCubit>().selectCategory(null);
                  mainTabNotifier.value = 2;
                }
              },
              child: ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: Image.asset(b.asset, width: double.infinity, fit: BoxFit.fitWidth),
              ),
            ),
          ),
        ),
    ]);
  }

  /// Data use and privacy note at the very bottom of the home page.
  Widget _buildDisclaimer() {
    final grey = context.clr.txtMuted;
    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 28, 24, 0),
      child: Text(
        'Disclaimer: CounselA connects you with independent professionals for guidance only. '
        'It does not replace emergency, medical or legal services — in an emergency, contact local emergency services. '
        'We use your information, such as your profile, location and session details, only to provide and improve our services, '
        'process payments and keep the platform safe. Your chats are private and protected, and we do not sell your personal data. '
        'Using CounselA means you agree to our Terms of Use and Privacy Policy.',
        textAlign: TextAlign.center,
        style: TextStyle(color: grey, fontSize: 11.5, height: 1.45),
      ),
    );
  }

  /// "How would you like to consult?" — nearby or online now
  void _openCategory(Category cat) => _push(ConsultModeScreen(category: cat, marketplace: context.read<MarketplaceCubit>()));

  // ── Top rated list ──────────────────────────────────────────
  Widget _buildTopRated(HomeLoaded state, AppStrings s) {
    if (state.topRated.isEmpty) return const SizedBox.shrink();
    final c = context.clr;
    final list = state.topRated.take(5).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 24, 20, 12),
        child: Row(children: [
          Expanded(child: Text('Top Rated Professionals', maxLines: 1, overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: c.txtPrimary))),
          GestureDetector(
            onTap: () { context.read<MarketplaceCubit>().selectCategory(null); mainTabNotifier.value = 2; },
            child: Row(children: [
              Text('View all', style: TextStyle(color: c.accent, fontSize: 13.5, fontWeight: FontWeight.w600)),
              Icon(Icons.arrow_forward_rounded, color: c.accent, size: 16),
            ]),
          ),
        ]),
      ),
      Container(
        margin: const EdgeInsets.symmetric(horizontal: 16),
        decoration: BoxDecoration(
          color: c.card,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: c.border.withValues(alpha: 0.6)),
          boxShadow: [BoxShadow(color: c.shadow.withValues(alpha: 0.05), blurRadius: 14, offset: const Offset(0, 4))],
        ),
        child: Column(children: [
          for (var i = 0; i < list.length; i++) ...[
            if (i > 0) Divider(height: 1, indent: 16, endIndent: 16, color: c.divider),
            InkWell(
              borderRadius: BorderRadius.circular(22),
              onTap: () => _openProfile(list[i]),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 8, 12),
                child: _topRatedRow(list[i]),
              ),
            ),
          ],
        ]),
      ),
    ]);
  }

  Widget _topRatedRow(Professional p) {
    final c = context.clr;
    return Row(children: [
      _avatar(p, 27),
      const SizedBox(width: 14),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Flexible(child: Text(p.displayName, maxLines: 1, overflow: TextOverflow.ellipsis,
              style: TextStyle(color: c.txtPrimary, fontSize: 15.5, fontWeight: FontWeight.w700))),
          if (p.isVerified) ...[const SizedBox(width: 5), Icon(Icons.verified_rounded, size: 17, color: c.accent)],
        ]),
        const SizedBox(height: 3),
        Text('${p.categoryIcon ?? ''} ${p.titleText} · ${p.experienceText}'.trim(), maxLines: 1, overflow: TextOverflow.ellipsis,
            style: TextStyle(color: c.txtSecondary, fontSize: 12.5)),
      ])),
      const SizedBox(width: 8),
      Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Row(children: [
          Icon(Icons.star_rounded, size: 17, color: c.accent),
          Text(' ${p.ratingFormatted}', style: TextStyle(color: c.txtPrimary, fontSize: 13.5, fontWeight: FontWeight.w700)),
        ]),
        const SizedBox(height: 3),
        Text(p.rateLabel('chat'), style: TextStyle(color: p.freeChat ? c.success : c.accent, fontSize: 13, fontWeight: FontWeight.w700)),
      ]),
      Icon(Icons.chevron_right_rounded, color: c.txtMuted, size: 24),
    ]);
  }
}
