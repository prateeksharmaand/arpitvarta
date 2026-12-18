import 'package:flutter/material.dart';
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

  /// The two ways in (Practo's "In-Person / Video Consultation"): find someone near you,
  /// or consult online now — plus small tiles for bookings, live and offers.
  Widget _buildQuickActions() {
    final c = context.clr;
    final dark = Theme.of(context).brightness == Brightness.dark;
    Widget big(String title, String sub, IconData icon, List<Color> colors, Color iconColor, VoidCallback onTap) => Expanded(
          child: GestureDetector(
            onTap: onTap,
            child: Container(
              height: 150,
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                gradient: dark ? null : LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight),
                color: dark ? c.card : null,
                borderRadius: BorderRadius.circular(22),
                border: dark ? Border.all(color: c.border) : null,
              ),
              child: Stack(children: [
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(title, style: TextStyle(color: c.txtPrimary, fontSize: 19, fontWeight: FontWeight.w800, height: 1.15)),
                  const SizedBox(height: 6),
                  Text(sub, style: TextStyle(color: c.txtSecondary, fontSize: 12, height: 1.3)),
                ]),
                Positioned(
                  right: 0, bottom: 0,
                  child: Container(
                    width: 52, height: 52,
                    decoration: BoxDecoration(color: dark ? c.surface : Colors.white, shape: BoxShape.circle),
                    child: Icon(icon, color: iconColor, size: 28),
                  ),
                ),
              ]),
            ),
          ),
        );
    Widget tile(IconData icon, String label, VoidCallback onTap) => Expanded(
          child: GestureDetector(
            onTap: onTap,
            child: Container(
              height: 104,
              margin: const EdgeInsets.symmetric(horizontal: 4),
              decoration: BoxDecoration(color: c.card, borderRadius: BorderRadius.circular(20), border: Border.all(color: c.border, width: 1.2)),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                Icon(icon, size: 32, color: c.navy),
                const SizedBox(height: 8),
                Text(label, textAlign: TextAlign.center, maxLines: 2,
                    style: TextStyle(color: c.txtPrimary, fontSize: 12.5, fontWeight: FontWeight.w600, height: 1.15)),
              ]),
            ),
          ),
        );
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 18, 16, 4),
      child: Column(children: [
        Row(children: [
          big('Find\nnearby', 'Professionals close to you', Icons.near_me_rounded,
              const [Color(0xFFE3F2FC), Color(0xFFCDE8FA)], const Color(0xFF1A9BD7), () => mainTabNotifier.value = 1),
          const SizedBox(width: 12),
          big('Consult\nonline', 'Chat or call now', Icons.forum_rounded,
              const [Color(0xFFE6EEFB), Color(0xFFD5E2FA)], const Color(0xFF2F6FEB), () => mainTabNotifier.value = 2),
        ]),
        const SizedBox(height: 14),
        Row(children: [
          tile(Icons.event_available_outlined, 'Book a\nsession', () => _push(const BookSessionScreen())),
          tile(Icons.calendar_month_outlined, 'My\nbookings', () => _push(const MyBookingsScreen())),
          tile(Icons.live_tv_outlined, 'Live\nsessions', _openLive),
          tile(Icons.local_offer_outlined, 'Offers', () => _push(const CouponsScreen())),
        ]),
      ]),
    );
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

    return Scaffold(
      backgroundColor: context.clr.pageTint,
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
                // Navy header: location, wallet, alerts, search — then offers
                SliverToBoxAdapter(child: _buildHeader(user, s)),
                // White panel: the two ways in + quick tiles
                SliverToBoxAdapter(child: _panel(child: _buildQuickActions())),
                SliverToBoxAdapter(child: _couponBanner()),
                if (state is HomeLoading)
                  SliverToBoxAdapter(child: _buildShimmer())
                else if (state is HomeError)
                  SliverToBoxAdapter(child: _buildError(s))
                else if (state is HomeLoaded) ...[
                  SliverToBoxAdapter(child: _buildCategories(state, s)),
                  SliverToBoxAdapter(child: _buildOnlineProfessionals(state, s)),
                  SliverToBoxAdapter(child: _buildTopRated(state, s)),
                ] else
                  SliverToBoxAdapter(child: _buildShimmer()),
                const SliverToBoxAdapter(child: SizedBox(height: 40)),
              ],
            ),
          );
        },
      ),
    );
  }

  /// White sheet with rounded top corners that overlaps the navy header (Practo-style).
  Widget _panel({required Widget child}) => Transform.translate(
        offset: const Offset(0, -26),
        child: Container(
          padding: const EdgeInsets.only(top: 6, bottom: 14),
          decoration: BoxDecoration(
            color: context.clr.card,
            borderRadius: const BorderRadius.only(topLeft: Radius.circular(30), topRight: Radius.circular(30), bottomLeft: Radius.circular(30), bottomRight: Radius.circular(30)),
          ),
          child: child,
        ),
      );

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

  Widget _buildHeader(User? user, AppStrings s) {
    final c = context.clr;
    Widget roundIcon(IconData icon, VoidCallback onTap, {bool dot = false}) => GestureDetector(
          onTap: onTap,
          child: Stack(children: [
            Container(
              padding: const EdgeInsets.all(9),
              decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.12), shape: BoxShape.circle),
              child: Icon(icon, color: Colors.white, size: 22),
            ),
            if (dot) Positioned(top: 6, right: 7, child: Container(width: 9, height: 9, decoration: BoxDecoration(color: c.error, shape: BoxShape.circle))),
          ]),
        );
    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(colors: c.heroGradient, begin: Alignment.topLeft, end: Alignment.bottomRight),
      ),
      padding: EdgeInsets.fromLTRB(20, MediaQuery.paddingOf(context).top + 10, 20, 46),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          // Location (Practo: "📍 Bangalore ⌄")
          Expanded(
            child: ValueListenableBuilder<UserPlace?>(
              valueListenable: UserLocation.place,
              builder: (_, place, __) => GestureDetector(
                onTap: () => showLocationSheet(context),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.location_on_rounded, color: Colors.white, size: 26),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(place?.shortLabel ?? 'Set your location', maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w700)),
                  ),
                  const Icon(Icons.keyboard_arrow_down_rounded, color: Colors.white, size: 28),
                ]),
              ),
            ),
          ),
          roundIcon(Icons.account_balance_wallet_outlined, () => _push(const WalletScreen())),
          const SizedBox(width: 10),
          roundIcon(Icons.notifications_none_rounded, () => _push(const NotificationsScreen()), dot: true),
        ]),
        const SizedBox(height: 6),
        Text('${user?.greeting ?? 'Hi'}, ${(user?.name ?? '').trim().split(RegExp(r'\s+')).first}',
            maxLines: 1, overflow: TextOverflow.ellipsis,
            style: TextStyle(color: Colors.white.withValues(alpha: 0.75), fontSize: 13.5)),
        const SizedBox(height: 16),
        // Search: opens the online consult list
        GestureDetector(
          onTap: () => mainTabNotifier.value = 2,
          child: Container(
            height: 56,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18)),
            child: Row(children: [
              const Icon(Icons.search_rounded, color: Color(0xFF334155), size: 26),
              const SizedBox(width: 12),
              Expanded(child: Text('Search doctors, lawyers, CAs…', maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: Colors.grey.shade600, fontSize: 16))),
            ]),
          ),
        ),
      ]),
    );
  }

  Widget _buildOnlineProfessionals(HomeLoaded state, AppStrings s) {
    final professionals = state.onlineProfessionals;
    final isRefreshing = state.professionalsRefreshing;
    // Same card style as the booking tiles: white, rounded, thin border
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
      child: Container(
        decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(20), border: Border.all(color: context.clr.border)),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 10),
              child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                // Flexible + ellipsis so large system text can't push the buttons off-screen
                Flexible(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(state.onlineForYou ? 'Online for you' : s.onlineProfessionals, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: context.clr.txtPrimary)),
                    // Chose services at sign-up, but none of those are online right now
                    if (!state.onlineForYou && state.interestCategoryIds.isNotEmpty && professionals.isNotEmpty)
                      Text('No one from your services is online — showing all', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, color: context.clr.txtMuted)),
                  ]),
                ),
                Row(children: [
                  GestureDetector(
                    onTap: () => context.read<HomeCubit>().refreshProfessionals(),
                    child: Container(
                      padding: const EdgeInsets.all(6),
                      decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(8), border: Border.all(color: context.clr.border)),
                      child: isRefreshing
                          ? SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: context.clr.accent))
                          : Icon(Icons.refresh, color: context.clr.accent, size: 16),
                    ),
                  ),
                  const SizedBox(width: 8),
                  GestureDetector(
                    onTap: () => mainTabNotifier.value = 2,
                    child: Text(s.seeAll, style: TextStyle(color: context.clr.accent, fontSize: 14)),
                  ),
                ]),
              ]),
            ),
            if (professionals.isEmpty && !isRefreshing)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                child: Row(children: [
                  Icon(Icons.people_outline, color: context.clr.txtMuted, size: 32),
                  const SizedBox(width: 12),
                  Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(s.noProfessionalsOnline, style: TextStyle(color: context.clr.txtPrimary, fontSize: 14, fontWeight: FontWeight.w500)),
                    const SizedBox(height: 2),
                    Text('Browse all professionals by category', style: TextStyle(color: context.clr.txtMuted, fontSize: 12)),
                  ])),
                  GestureDetector(
                    onTap: () => mainTabNotifier.value = 2,
                    child: Text('Browse', style: TextStyle(color: context.clr.accent, fontSize: 13, fontWeight: FontWeight.w600)),
                  ),
                ]),
              )
            else
              SizedBox(
                height: 124,
                child: ListView.builder(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.fromLTRB(16, 0, 4, 8),
                  itemCount: professionals.length,
                  itemBuilder: (_, i) => _buildProfessionalMini(professionals[i]),
                ),
              ),
          ]),
        ),
      ),
    );
  }

  // "Dr. Ananya Mehta" -> "Dr. Ananya"; "Rahul Verma" -> "Rahul"
  String _shortName(String name) {
    final parts = name.split(' ');
    if (parts.length > 1 && (parts.first.endsWith('.') || parts.first == 'CA')) return '${parts[0]} ${parts[1]}';
    return parts.first;
  }

  Widget _buildProfessionalMini(Professional professional) {
    final initials = professional.displayName.isNotEmpty ? professional.displayName[0] : '?';
    return GestureDetector(
      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ProfessionalProfileScreen(professional: professional))),
      child: Container(
        width: 90,
        margin: const EdgeInsets.only(right: 12),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.center, children: [
          Stack(children: [
            CircleAvatar(
              radius: 30,
              backgroundImage: professional.avatarUrl != null ? NetworkImage(professional.avatarUrl!) : null,
              backgroundColor: context.clr.accent.withValues(alpha: 0.2),
              child: professional.avatarUrl == null ? Text(initials, style: TextStyle(color: context.clr.accent, fontSize: 20, fontWeight: FontWeight.bold)) : null,
            ),
            if (professional.isOnline)
              Positioned(
                  bottom: 2,
                  right: 2,
                  child: Container(
                    width: 12,
                    height: 12,
                    decoration: BoxDecoration(color: context.clr.success, shape: BoxShape.circle, border: Border.all(color: context.clr.card, width: 2)),
                  )),
          ]),
          const SizedBox(height: 6),
          Text(_shortName(professional.displayName), textAlign: TextAlign.center, style: TextStyle(color: context.clr.txtPrimary, fontSize: 12, fontWeight: FontWeight.w500), overflow: TextOverflow.ellipsis, maxLines: 1),
          Text(professional.titleText, textAlign: TextAlign.center, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: context.clr.txtMuted, fontSize: 10)),
          Text('₹${professional.perMinuteRateChat.toInt()}/min', textAlign: TextAlign.center, style: TextStyle(color: context.clr.accent, fontSize: 11, fontWeight: FontWeight.w600)),
        ]),
      ),
    );
  }

  // ── Profession categories (Practo: "Find doctors by speciality") ──
  Widget _buildCategories(HomeLoaded state, AppStrings s) {
    if (state.categories.isEmpty) return const SizedBox.shrink();
    final c = context.clr;
    final tints = [const Color(0xFFE3F2FC), const Color(0xFFF0E4FD), const Color(0xFFE5F6EE), const Color(0xFFFFF0E0)];
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 12),
        child: Text('Find professionals by category', style: TextStyle(fontSize: 21, fontWeight: FontWeight.w800, color: c.txtPrimary)),
      ),
      Container(
        margin: const EdgeInsets.symmetric(horizontal: 12),
        padding: const EdgeInsets.fromLTRB(10, 14, 10, 6),
        decoration: BoxDecoration(color: c.card, borderRadius: BorderRadius.circular(26)),
        child: Column(children: [
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 3, mainAxisSpacing: 12, crossAxisSpacing: 10, mainAxisExtent: 132),
            itemCount: state.categories.length > 9 ? 9 : state.categories.length,
            itemBuilder: (_, i) {
              final cat = state.categories[i];
              return GestureDetector(
                onTap: () => _openCategory(cat),
                child: Container(
                  decoration: BoxDecoration(
                    color: dark ? c.surface : tints[i % tints.length],
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: c.border),
                  ),
                  padding: const EdgeInsets.fromLTRB(6, 10, 6, 10),
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Container(
                      width: 60, height: 60,
                      decoration: BoxDecoration(color: dark ? c.card : Colors.white, shape: BoxShape.circle),
                      alignment: Alignment.center,
                      child: Text(cat.icon, style: const TextStyle(fontSize: 30)),
                    ),
                    const SizedBox(height: 10),
                    Text(cat.name, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: c.txtPrimary, fontSize: 13, fontWeight: FontWeight.w600, height: 1.15)),
                  ]),
                ),
              );
            },
          ),
          TextButton(
            onPressed: () { context.read<MarketplaceCubit>().selectCategory(null); mainTabNotifier.value = 2; },
            child: Text('View all categories', style: TextStyle(color: c.accent, fontWeight: FontWeight.w700)),
          ),
        ]),
      ),
    ]);
  }

  /// "How would you like to consult?" — nearby or online now
  void _openCategory(Category cat) => _push(ConsultModeScreen(category: cat, marketplace: context.read<MarketplaceCubit>()));

  // ── Top rated list ──────────────────────────────────────────
  Widget _buildTopRated(HomeLoaded state, AppStrings s) {
    if (state.topRated.isEmpty) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 24, 20, 12),
        child: Text(s.topRated, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: context.clr.txtPrimary)),
      ),
      ...state.topRated.take(5).map((p) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
        child: GestureDetector(
          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ProfessionalProfileScreen(professional: p))),
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: context.clr.border)),
            child: Row(children: [
              CircleAvatar(
                radius: 24,
                backgroundColor: context.clr.accent.withValues(alpha: 0.15),
                backgroundImage: p.avatarUrl != null ? NetworkImage(p.avatarUrl!) : null,
                child: p.avatarUrl == null ? Text(p.displayName.isNotEmpty ? p.displayName[0] : '?', style: TextStyle(color: context.clr.accent, fontWeight: FontWeight.bold)) : null,
              ),
              const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Flexible(child: Text(p.displayName, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.w600))),
                  if (p.isVerified) ...[const SizedBox(width: 4), Icon(Icons.verified, size: 14, color: context.clr.accent)],
                ]),
                const SizedBox(height: 2),
                Text('${p.categoryIcon ?? ''} ${p.titleText} · ${p.experienceText}'.trim(), maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: context.clr.txtSecondary, fontSize: 12)),
              ])),
              Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Row(children: [Icon(Icons.star_rounded, size: 14, color: context.clr.accentAlt), Text(' ${p.ratingFormatted}', style: TextStyle(color: context.clr.txtPrimary, fontSize: 12, fontWeight: FontWeight.w600))]),
                const SizedBox(height: 2),
                Text('₹${p.perMinuteRateChat.toInt()}/min', style: TextStyle(color: context.clr.accent, fontSize: 12, fontWeight: FontWeight.w700)),
              ]),
            ]),
          ),
        ),
      )),
    ]);
  }
}
