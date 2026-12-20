import '../../widgets/pro_list_card.dart';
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
  final _searchCtrl = TextEditingController();

  static const _specialColors = [
    Color(0xFF2F6FEB),
    Color(0xFFF25D50),
    Color(0xFF6200EE),
    Color(0xFF1CDAC5),
    Color(0xFF1E4FBF),
    Color(0xFF2F6FEB),
  ];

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
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.clr.pageTint,
      body: BlocConsumer<MarketplaceCubit, MarketplaceState>(
        // Filters cleared from Home: empty the search box too
        listenWhen: (prev, curr) =>
            prev is MarketplaceLoaded && prev.searchQuery.isNotEmpty && curr is MarketplaceLoaded && curr.searchQuery.isEmpty,
        listener: (_, __) => _searchCtrl.clear(),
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
                padding: const EdgeInsets.fromLTRB(0, 16, 0, 24),
                sliver: Builder(builder: (_) {
                  final list = _visible(loaded);
                  return SliverList.builder(
                    itemCount: list.length,
                    // Same Practo-style card as the Nearby list
                    itemBuilder: (_, i) => ProListCard(pro: list[i]),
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
    // Navy bar like Practo's list screens
    return Container(
      color: context.clr.navy,
      padding: EdgeInsets.fromLTRB(20, MediaQuery.paddingOf(context).top + 12, 8, 14), // below the status bar / notch
      child: Row(children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Consult online', style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800, color: Colors.white)),
          const SizedBox(height: 2),
          // No professional counts shown (by request)
          Text('Verified experts, by chat or call', style: TextStyle(color: Colors.white.withValues(alpha: 0.8), fontSize: 13)),
        ])),
        IconButton(icon: const Icon(Icons.tune_rounded, color: Colors.white), onPressed: () => _showFilterSheet(loaded)),
      ]),
    );
  }

  Widget _buildSearchBar(MarketplaceLoaded? loaded) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Container(
        decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(14), border: Border.all(color: context.clr.border)),
        child: TextField(
          controller: _searchCtrl,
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




  Widget _infoTag(IconData icon, String text) {
    return Row(children: [
      Icon(icon, size: 11, color: context.clr.txtMuted),
      const SizedBox(width: 3),
      Text(text, style: TextStyle(color: context.clr.txtMuted, fontSize: 11)),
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
