import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_rating_bar/flutter_rating_bar.dart';
import 'package:shimmer/shimmer.dart';
import '../../blocs/marketplace/marketplace_cubit.dart';
import '../../blocs/marketplace/marketplace_state.dart';
import '../../l10n/app_strings.dart';
import '../../models/professional.dart';
import '../../theme/app_theme.dart';
import '../../services/feature_flags.dart';
import 'professional_profile_screen.dart';

class MarketplaceScreen extends StatefulWidget {
  const MarketplaceScreen({super.key});

  @override
  State<MarketplaceScreen> createState() => _MarketplaceScreenState();
}

class _MarketplaceScreenState extends State<MarketplaceScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;

  static const _specialColors = [
    Color(0xFF2F6FEB),
    Color(0xFFF25D50),
    Color(0xFF6200EE),
    Color(0xFF1CDAC5),
    Color(0xFF1E4FBF),
    Color(0xFF2F6FEB),
  ];
  Color _cardAccent(int index) => _specialColors[index % _specialColors.length];

  final List<Map<String, String>> _sortOptions = [
    {'key': 'rating',     'label': 'Top Rated'},
    {'key': 'experience', 'label': 'Experience'},
    {'key': 'popular',    'label': 'Popular'},
    {'key': 'price_low',  'label': 'Price: Low'},
  ];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    // Home may already have triggered a category load before this tab was built.
    if (context.read<MarketplaceCubit>().state is MarketplaceInitial) {
      context.read<MarketplaceCubit>().load();
    }
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: BlocBuilder<MarketplaceCubit, MarketplaceState>(
        builder: (context, state) {
          final isLoading = state is MarketplaceLoading || state is MarketplaceInitial;
          final loaded = state is MarketplaceLoaded ? state : null;

          // One scroll view for header + cards: a short list (e.g. 2 professionals)
          // ends right after the last card instead of leaving a big empty area.
          // (The bottom nav bar sits outside this body, so no extra clearance is needed.)
          final slivers = <Widget>[
            SliverToBoxAdapter(child: _buildHeader(loaded)),
            SliverToBoxAdapter(child: _buildSearchBar(loaded)),
            SliverToBoxAdapter(child: _buildFilters(loaded)),
            SliverToBoxAdapter(child: _buildSpecializationChips(loaded)),
            if (isLoading)
              SliverToBoxAdapter(child: _buildShimmer())
            else if (state is MarketplaceError)
              SliverToBoxAdapter(child: Column(children: [
                const SizedBox(height: 80),
                Icon(Icons.error_outline, size: 64, color: context.clr.error),
                const SizedBox(height: 16),
                Text('Could not load professionals', style: TextStyle(color: context.clr.txtPrimary, fontSize: 16, fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                Text('Pull down to retry', style: TextStyle(color: context.clr.txtMuted, fontSize: 13)),
              ]))
            else if (loaded != null && loaded.professionals.isEmpty)
              SliverToBoxAdapter(child: Column(children: [
                const SizedBox(height: 80),
                Icon(Icons.search_off_rounded, size: 64, color: context.clr.txtMuted),
                const SizedBox(height: 16),
                Text('No professionals found', style: TextStyle(color: context.clr.txtPrimary, fontSize: 16, fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                Text('Try changing your filters or check back later', style: TextStyle(color: context.clr.txtMuted, fontSize: 13)),
              ]))
            else
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 20, 16, 24),
                sliver: Builder(builder: (_) {
                  final list = _visible(loaded);
                  return SliverList.builder(
                    itemCount: list.length,
                    itemBuilder: (_, i) => _buildProfessionalCard(list[i], i),
                  );
                }),
              ),
          ];

          return RefreshIndicator(
            onRefresh: () => context.read<MarketplaceCubit>().load(),
            color: context.clr.accent,
            backgroundColor: context.clr.card,
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              slivers: slivers,
            ),
          );
        },
      ),
    );
  }

  // Instant local filtering while typing; submitting the search queries the server.
  List<Professional> _visible(MarketplaceLoaded? loaded) {
    if (loaded == null) return const [];
    final q = loaded.searchQuery.trim().toLowerCase();
    if (q.isEmpty) return loaded.professionals;
    return loaded.professionals.where((p) {
      final hay = '${p.displayName} ${p.titleText} ${p.categoryName ?? ''} ${p.specializations.join(' ')} ${p.qualificationsText} ${p.bio ?? ''}'.toLowerCase();
      return q.split(RegExp(r'\s+')).every(hay.contains);
    }).toList();
  }

  Widget _buildShimmer() {
    return Shimmer.fromColors(
      baseColor: context.clr.surface,
      highlightColor: context.clr.surfaceLight,
      child: ListView.builder(
        // lives inside the page's CustomScrollView now
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 24),
        itemCount: 5,
        itemBuilder: (_, __) => Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(20)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(width: 64, height: 64, decoration: BoxDecoration(color: context.clr.surfaceLight, shape: BoxShape.circle)),
              const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Container(height: 14, width: 140, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(4))),
                const SizedBox(height: 8),
                Container(height: 11, width: 100, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(4))),
                const SizedBox(height: 8),
                Container(height: 11, width: 160, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(4))),
              ])),
              const SizedBox(width: 8),
              Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Container(height: 22, width: 70, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(8))),
                const SizedBox(height: 8),
                Container(height: 14, width: 55, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(4))),
              ]),
            ]),
            const SizedBox(height: 12),
            Row(children: [
              Container(height: 26, width: 60, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(10))),
              const SizedBox(width: 6),
              Container(height: 26, width: 55, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(10))),
              const SizedBox(width: 6),
              Container(height: 26, width: 50, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(10))),
            ]),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: Container(height: 38, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(12)))),
              const SizedBox(width: 8),
              Expanded(child: Container(height: 38, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(12)))),
              const SizedBox(width: 8),
              Expanded(child: Container(height: 38, decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(12)))),
            ]),
          ]),
        ),
      ),
    );
  }

  Widget _buildHeader(MarketplaceLoaded? loaded) {
    final onlineCount = loaded?.professionals.where((a) => a.isOnline).length ?? 0;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, MediaQuery.paddingOf(context).top + 12, 20, 8), // below the status bar / notch
      // Centred title like every app bar; an empty slot on the left balances the filter button
      child: Row(children: [
        const SizedBox(width: 48),
        Expanded(child: Column(children: [
          Text(context.s.talkToProfessionals, textAlign: TextAlign.center, style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: context.clr.txtPrimary)),
          const SizedBox(height: 2),
          Text('$onlineCount online now', textAlign: TextAlign.center, style: TextStyle(color: context.clr.accent, fontSize: 13)),
        ])),
        IconButton(icon: Icon(Icons.tune_rounded, color: context.clr.txtPrimary), onPressed: () => _showFilterSheet(loaded)),
      ]),
    );
  }

  Widget _buildSearchBar(MarketplaceLoaded? loaded) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Container(
        decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(14), border: Border.all(color: context.clr.border)),
        child: TextField(
          style: TextStyle(color: context.clr.txtPrimary),
          decoration: InputDecoration(
            hintText: context.s.searchHint,
            hintStyle: TextStyle(color: context.clr.txtMuted),
            prefixIcon: Icon(Icons.search, color: context.clr.txtMuted),
            border: InputBorder.none,
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          ),
          textInputAction: TextInputAction.search,
          onChanged: (q) => context.read<MarketplaceCubit>().search(q),
          onSubmitted: (q) => context.read<MarketplaceCubit>().submitSearch(q),
        ),
      ),
    );
  }

  Widget _buildFilters(MarketplaceLoaded? loaded) {
    final onlineOnly = loaded?.onlineOnly ?? false;
    final selectedSort = loaded?.sortBy ?? 'rating';
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
      child: Row(children: [
        _filterChip('Online Only', onlineOnly, (_) => context.read<MarketplaceCubit>().toggleOnline()),
        const SizedBox(width: 8),
        Expanded(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: _sortOptions.map((s) {
              final isSelected = s['key'] == selectedSort;
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: GestureDetector(
                  onTap: () => context.read<MarketplaceCubit>().changeSortBy(s['key']!),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                    decoration: BoxDecoration(
                      color: isSelected ? context.clr.accent : context.clr.card,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: isSelected ? context.clr.accent : context.clr.border),
                    ),
                    child: Text(s['label']!, style: TextStyle(color: isSelected ? context.clr.onAccent : context.clr.txtSecondary, fontSize: 12, fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal)),
                  ),
                ),
              );
            }).toList()),
          ),
        ),
      ]),
    );
  }

  Widget _filterChip(String label, bool value, ValueChanged<bool> onChanged) {
    return GestureDetector(
      onTap: () => onChanged(!value),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
        decoration: BoxDecoration(
          color: value ? context.clr.accent.withValues(alpha: 0.15) : context.clr.card,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: value ? context.clr.accent : context.clr.border),
        ),
        child: Row(children: [
          if (value) Icon(Icons.check, color: context.clr.accent, size: 14),
          if (value) const SizedBox(width: 4),
          Text(label, style: TextStyle(color: value ? context.clr.accent : context.clr.txtSecondary, fontSize: 12)),
        ]),
      ),
    );
  }

  Widget _buildSpecializationChips(MarketplaceLoaded? loaded) {
    final selected = loaded?.selectedCategory;
    final cats = loaded?.categories ?? const <Category>[];
    final chips = <MapEntry<String?, String>>[
      MapEntry(null, context.s.allFields),
      ...cats.map((c) => MapEntry(c.slug, '${c.icon} ${c.name}')),
    ];
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: SizedBox(
        height: 44,
        child: ListView.builder(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          itemCount: chips.length,
          itemBuilder: (_, i) {
            final chip = chips[i];
            final isSelected = chip.key == selected;
            return Padding(
              padding: const EdgeInsets.only(right: 8),
              child: GestureDetector(
                onTap: () => context.read<MarketplaceCubit>().selectCategory(chip.key),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  decoration: BoxDecoration(
                    color: isSelected ? context.clr.accent : context.clr.surfaceLight,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(chip.value, style: TextStyle(color: isSelected ? Colors.white : context.clr.txtSecondary, fontSize: 12, fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal)),
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildProfessionalCard(Professional professional, int index) {
    final accent = _cardAccent(index);
    return GestureDetector(
      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ProfessionalProfileScreen(professional: professional))),
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: context.clr.card,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: context.clr.border),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            _buildAvatar(professional, accent),
            const SizedBox(width: 12),
            Expanded(child: _buildProfessionalInfo(professional)),
            _buildOnlineIndicator(professional, accent),
          ]),
          const SizedBox(height: 12),
          _buildSpecChips(professional),
          // Offline: when they usually come back (from their weekly timings)
          if (!professional.isOnline && professional.weeklySchedule.nextAvailableLabel() != null) ...[
            const SizedBox(height: 10),
            Row(children: [
              Icon(Icons.schedule_rounded, size: 14, color: context.clr.accentAlt),
              const SizedBox(width: 5),
              Expanded(
                child: Text(professional.weeklySchedule.nextAvailableLabel()!,
                    style: TextStyle(color: context.clr.accentAlt, fontSize: 12, fontWeight: FontWeight.w600)),
              ),
            ]),
          ],
          const SizedBox(height: 12),
          _buildConsultButtons(professional),
        ]),
      ),
    );
  }

  Widget _buildAvatar(Professional professional, Color accent) {
    return Stack(children: [
      CircleAvatar(
        radius: 32,
        backgroundColor: accent.withValues(alpha: 0.2),
        backgroundImage: professional.avatarUrl != null ? NetworkImage(professional.avatarUrl!) : null,
        child: professional.avatarUrl == null
            ? Text(professional.displayName[0], style: TextStyle(color: accent, fontSize: 22, fontWeight: FontWeight.bold))
            : null,
      ),
      if (professional.isOnline)
        Positioned(bottom: 2, right: 2, child: Container(
          width: 13, height: 13,
          decoration: BoxDecoration(color: context.clr.success, shape: BoxShape.circle, border: Border.all(color: context.clr.card, width: 2)),
        )),
    ]);
  }

  Widget _buildProfessionalInfo(Professional professional) {
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Flexible(child: Text(professional.displayName, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: context.clr.txtPrimary))),
        const SizedBox(width: 4),
        if (professional.isVerified) Icon(Icons.verified, color: context.clr.accent, size: 14),
      ]),
      const SizedBox(height: 2),
      Text('${professional.categoryIcon ?? ''} ${professional.titleText}'.trim(),
          maxLines: 1, overflow: TextOverflow.ellipsis,
          style: TextStyle(color: context.clr.txtSecondary, fontSize: 12)),
      const SizedBox(height: 4),
      Row(children: [
        RatingBarIndicator(rating: professional.rating, itemSize: 13, itemBuilder: (_, __) => Icon(Icons.star, color: context.clr.accentAlt)),
        const SizedBox(width: 4),
        Text('${professional.ratingFormatted} (${professional.reviewCount})', style: TextStyle(color: context.clr.txtMuted, fontSize: 11)),
      ]),
      const SizedBox(height: 4),
      Row(children: [
        _infoTag(Icons.work_outline, professional.experienceText),
        const SizedBox(width: 8),
        _infoTag(Icons.people_outline, '${professional.totalConsultations}+ clients'),
      ]),
    ]);
  }

  Widget _infoTag(IconData icon, String text) {
    return Row(children: [
      Icon(icon, size: 11, color: context.clr.txtMuted),
      const SizedBox(width: 3),
      Text(text, style: TextStyle(color: context.clr.txtMuted, fontSize: 11)),
    ]);
  }

  Widget _buildOnlineIndicator(Professional professional, Color accent) {
    return Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: professional.isOnline ? context.clr.success.withValues(alpha: 0.15) : context.clr.border,
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(
          professional.isOnline ? 'Available' : 'Offline',
          style: TextStyle(color: professional.isOnline ? context.clr.success : context.clr.txtMuted, fontSize: 10, fontWeight: FontWeight.w600),
        ),
      ),
      if (professional.queueCount > 0) ...[
        const SizedBox(height: 4),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(color: accent.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(8)),
          child: Text('${professional.queueCount} in queue', style: TextStyle(color: accent, fontSize: 10, fontWeight: FontWeight.w600)),
        ),
      ],
      const SizedBox(height: 6),
      Text('₹${professional.perMinuteRateChat.toInt()}/min', style: TextStyle(color: accent, fontSize: 13, fontWeight: FontWeight.bold)),
    ]);
  }

  Widget _buildSpecChips(Professional professional) {
    return Wrap(spacing: 6, runSpacing: 4, children: [
      ...professional.specializations.take(3).map((s) {
        final c = context.clr.accent;
        return Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          decoration: BoxDecoration(color: c.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(10), border: Border.all(color: c.withValues(alpha: 0.3))),
          child: Text(s, style: TextStyle(color: c, fontSize: 11)),
        );
      }),
      ...professional.languages.take(2).map((l) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(10)),
        child: Text(l, style: TextStyle(color: context.clr.txtMuted, fontSize: 11)),
      )),
    ]);
  }

  Widget _buildConsultButtons(Professional professional) {
    return Row(children: [
      Expanded(child: _consultBtn(Icons.chat_bubble_outline, 'Chat', context.clr.accent, () => _startConsultation(professional, 'chat'))),
      const SizedBox(width: 8),
      Expanded(child: _consultBtn(Icons.phone_outlined, 'Call', context.clr.voice, () => _startConsultation(professional, 'voice'))),
      if (FeatureFlags.videoEnabled) const SizedBox(width: 8),
      if (FeatureFlags.videoEnabled) Expanded(child: _consultBtn(Icons.videocam_outlined, 'Video', context.clr.video, () => _startConsultation(professional, 'video'))),
    ]);
  }

  Widget _consultBtn(IconData icon, String label, Color color, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(12)),
        child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          Icon(icon, color: context.clr.onAccent, size: 15),
          const SizedBox(width: 5),
          Text(label, style: TextStyle(color: context.clr.onAccent, fontSize: 12, fontWeight: FontWeight.w600)),
        ]),
      ),
    );
  }

  void _startConsultation(Professional professional, String type) {
    Navigator.push(context, MaterialPageRoute(builder: (_) => ProfessionalProfileScreen(professional: professional, startType: type)));
  }

  void _showFilterSheet(MarketplaceLoaded? loaded) {
    final cubit = context.read<MarketplaceCubit>();
    final selectedSort = loaded?.sortBy ?? 'rating';
    showModalBottomSheet(
      context: context,
      backgroundColor: context.clr.surface,
      isScrollControlled: true,
      useSafeArea: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (sheetCtx) => StatefulBuilder(
        builder: (_, setSheet) => SizedBox(
          width: double.infinity,
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(context.s.filterSort, style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: context.clr.txtPrimary)),
              const SizedBox(height: 20),
              Text(context.s.sortBy, style: TextStyle(color: context.clr.txtSecondary, fontSize: 13)),
              const SizedBox(height: 10),
              GridView.count(
                crossAxisCount: 2,
                crossAxisSpacing: 10,
                mainAxisSpacing: 10,
                childAspectRatio: 3.2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                children: _sortOptions.map((s) {
                  final isSel = s['key'] == selectedSort;
                  return GestureDetector(
                    onTap: () {
                      cubit.changeSortBy(s['key']!);
                      Navigator.pop(sheetCtx);
                    },
                    child: Container(
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: isSel ? context.clr.accent : context.clr.card,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: isSel ? context.clr.accent : context.clr.border),
                      ),
                      child: Text(s['label']!, style: TextStyle(color: isSel ? context.clr.onAccent : context.clr.txtSecondary, fontSize: 13, fontWeight: isSel ? FontWeight.w600 : FontWeight.normal)),
                    ),
                  );
                }).toList(),
              ),
              const SizedBox(height: 20),
            ]),
          ),
        ),
      ),
    );
  }
}
