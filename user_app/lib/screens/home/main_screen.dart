import 'dart:io';
import '../../widgets/sliding_indexed_stack.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:badges/badges.dart' as badges;
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../blocs/home/home_cubit.dart';
import '../../blocs/marketplace/marketplace_cubit.dart';
import '../../blocs/live/live_cubit.dart';
import '../../theme/app_theme.dart';
import 'home_screen.dart';
import '../marketplace/marketplace_screen.dart';
import '../live/live_screen.dart';
import '../profile/profile_screen.dart';

// Global notifier to switch tabs from anywhere
final mainTabNotifier = ValueNotifier<int>(0);

class MainScreen extends StatefulWidget {
  const MainScreen({super.key});

  @override
  State<MainScreen> createState() => _MainScreenState();
}

class _MainScreenState extends State<MainScreen> {
  int _currentIndex = 0;
  // Lazy loading: only build a screen when first visited
  final Set<int> _visited = {0};

  static const _screens = [
    HomeScreen(),
    MarketplaceScreen(),
    LiveScreen(),
    ProfileScreen(),
  ];

  @override
  void initState() {
    super.initState();
    mainTabNotifier.addListener(_onTabChange);
  }

  @override
  void dispose() {
    mainTabNotifier.removeListener(_onTabChange);
    super.dispose();
  }

  void _onTabChange() {
    final i = mainTabNotifier.value;
    setState(() {
      _visited.add(i);
      _currentIndex = i;
    });
  }

  Future<bool> _onWillPop() async {
    if (_currentIndex != 0) {
      setState(() => _currentIndex = 0);
      return false;
    }
    // Show exit confirmation
    final shouldExit = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: context.clr.card,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text('Exit App', style: TextStyle(color: context.clr.txtPrimary)),
        content: Text('Are you sure you want to exit?', style: TextStyle(color: context.clr.txtSecondary)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text('Cancel', style: TextStyle(color: context.clr.txtSecondary))),
          ElevatedButton(onPressed: () => Navigator.pop(context, true), child: const Text('Exit')),
        ],
      ),
    );
    return shouldExit ?? false;
  }

  @override
  Widget build(BuildContext context) {
    return MultiBlocProvider(
      providers: [
        BlocProvider(create: (_) => HomeCubit()),
        BlocProvider(create: (_) => MarketplaceCubit()),
        BlocProvider(create: (_) => LiveCubit()),
      ],
      child: WillPopScope(
        onWillPop: _onWillPop,
        child: Scaffold(
          // Tabs slide in / out when switching (each keeps its state, as with IndexedStack)
          body: SlidingIndexedStack(
            index: _currentIndex,
            children: List.generate(
              _screens.length,
              (i) => _visited.contains(i) ? _screens[i] : const SizedBox.shrink(),
            ),
          ),
          bottomNavigationBar: _buildBottomNav(),
        ),
      ),
    );
  }

  /// Floating pill bar: a rounded white bar with a soft shadow, floating above the page;
  /// the open tab shows a light orange pill with its name, the others just an outline icon.
  Widget _buildBottomNav() {
    return Container(
      color: context.clr.bg, // page colour around the bar, so it reads as floating
      // Sits just above the home indicator: the bottom inset minus 14 px (34 → 20 on iPhones),
      // at least 8 px on phones without one
      child: Padding(
        // iOS: tuck into the home-indicator area (inset minus 14). Android: stay fully above the
        // system bar (3-button bar or gesture handle), so nothing is hidden behind it.
        padding: EdgeInsets.only(
          bottom: Platform.isIOS
              ? (MediaQuery.viewPaddingOf(context).bottom - 14).clamp(8.0, 40.0)
              : MediaQuery.viewPaddingOf(context).bottom + 8,
        ),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
            decoration: BoxDecoration(
              color: context.clr.surface,
              borderRadius: BorderRadius.circular(30),
              boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.10), blurRadius: 18, offset: const Offset(0, 6))],
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                _navItem(icon: Icons.home_rounded, outline: Icons.home_outlined, index: 0, label: 'Home'),
                _navItem(icon: Icons.people_rounded, outline: Icons.people_outline_rounded, index: 1, label: 'Experts'),
                _navItem(icon: Icons.live_tv_rounded, outline: Icons.live_tv_outlined, index: 2, label: 'Live'),
                _navItem(icon: Icons.person_rounded, outline: Icons.person_outline_rounded, index: 3, label: 'Profile'),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _navItem({required IconData icon, required IconData outline, required int index, required String label, String? badge}) {
    final isSelected = index == _currentIndex;
    Widget iconWidget = Icon(isSelected ? icon : outline, color: isSelected ? context.clr.accent : context.clr.txtMuted, size: 22);

    if (badge != null && !isSelected) {
      iconWidget = badges.Badge(
        badgeContent: Text(badge, style: TextStyle(color: context.clr.onAccent, fontSize: 8)),
        badgeStyle: badges.BadgeStyle(badgeColor: context.clr.error),
        child: iconWidget,
      );
    }

    // Only the open tab is flexible: the closed icons keep their size and the open tab takes
    // the rest, so its name fits (and shortens with an ellipsis on very narrow phones).
    final item = Semantics(
      button: true,
      selected: isSelected,
      label: label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => setState(() {
          _visited.add(index);
          _currentIndex = index;
          mainTabNotifier.value = index;
        }),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
          padding: EdgeInsets.symmetric(horizontal: isSelected ? 14 : 10, vertical: 9),
          decoration: BoxDecoration(
            color: isSelected ? context.clr.accent.withValues(alpha: 0.14) : Colors.transparent,
            borderRadius: BorderRadius.circular(22),
          ),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            iconWidget,
            // The open tab's name slides in next to its icon
            Flexible(
              child: AnimatedSize(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOut,
                child: isSelected
                    ? Padding(
                        padding: const EdgeInsets.only(left: 6),
                        child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: context.clr.accent, fontSize: 12.5, fontWeight: FontWeight.w700)),
                      )
                    : const SizedBox.shrink(),
              ),
            ),
          ]),
        ),
      ),
    );
    return isSelected ? Flexible(child: item) : item;
  }
}
