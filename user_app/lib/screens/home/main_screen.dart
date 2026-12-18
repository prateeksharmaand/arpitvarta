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
import '../nearby/nearby_screen.dart';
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

  // Practo-style tabs: Home · Nearby · Consult (online) · Account. Live opens from a Home tile.
  static const _screens = [
    HomeScreen(),
    NearbyScreen(),
    MarketplaceScreen(),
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

  /// Floating bar (Practo-style): a light rounded bar floating above the page; the open
  /// tab is a filled navy circle with its icon and name, the others an outline icon and name.
  Widget _buildBottomNav() {
    final c = context.clr;
    return Container(
      color: c.bg, // page colour around the bar, so it reads as floating
      child: Padding(
        // iOS: tuck into the home-indicator area. Android: stay above the system bar.
        padding: EdgeInsets.only(
          bottom: Platform.isIOS
              ? (MediaQuery.viewPaddingOf(context).bottom - 14).clamp(8.0, 40.0)
              : MediaQuery.viewPaddingOf(context).bottom + 8,
        ),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
          child: Container(
            height: 76,
            padding: const EdgeInsets.symmetric(horizontal: 6),
            decoration: BoxDecoration(
              color: Theme.of(context).brightness == Brightness.dark ? c.surfaceLight : const Color(0xFFEEF0FA),
              borderRadius: BorderRadius.circular(40),
              border: Border.all(color: Colors.white.withValues(alpha: 0.6)),
              boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.12), blurRadius: 20, offset: const Offset(0, 8))],
            ),
            child: Row(children: [
              _navItem(icon: Icons.home_rounded, outline: Icons.home_outlined, index: 0, label: 'Home'),
              _navItem(icon: Icons.near_me_rounded, outline: Icons.near_me_outlined, index: 1, label: 'Nearby'),
              _navItem(icon: Icons.forum_rounded, outline: Icons.forum_outlined, index: 2, label: 'Consult'),
              _navItem(icon: Icons.account_circle_rounded, outline: Icons.account_circle_outlined, index: 3, label: 'Account'),
            ]),
          ),
        ),
      ),
    );
  }

  Widget _navItem({required IconData icon, required IconData outline, required int index, required String label, String? badge}) {
    final c = context.clr;
    final isSelected = index == _currentIndex;
    Widget iconWidget = Icon(isSelected ? icon : outline, color: isSelected ? Colors.white : c.txtPrimary, size: 26);
    if (badge != null && !isSelected) {
      iconWidget = badges.Badge(
        badgeContent: Text(badge, style: TextStyle(color: c.onAccent, fontSize: 8)),
        badgeStyle: badges.BadgeStyle(badgeColor: c.error),
        child: iconWidget,
      );
    }
    return Expanded(
      child: Semantics(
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
          child: Center(
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 220),
              curve: Curves.easeOut,
              width: isSelected ? 82 : 76,
              height: isSelected ? 66 : 60,
              decoration: BoxDecoration(
                color: isSelected ? c.navy : Colors.transparent,
                borderRadius: BorderRadius.circular(34),
                boxShadow: isSelected ? [BoxShadow(color: c.navy.withValues(alpha: 0.35), blurRadius: 12, offset: const Offset(0, 4))] : null,
              ),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                iconWidget,
                const SizedBox(height: 3),
                Text(label, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: isSelected ? Colors.white : c.txtPrimary, fontSize: 11.5, fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500)),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
