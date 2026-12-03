import 'package:flutter/material.dart';
import 'package:shimmer/shimmer.dart';
import '../theme/app_theme.dart';

/// Loading skeletons used instead of spinners while a page or image loads.
///   list:   cards with an avatar and text lines (bookings, notifications, histories…)
///   detail: a header block, chips and paragraphs (profiles, wallet, bookings…)
///   chat:   message bubbles left and right
enum SkeletonKind { list, detail, chat }

/// Shimmer colours from the theme (works in light and dark mode).
Widget appShimmer(BuildContext context, Widget child) => Shimmer.fromColors(
      baseColor: context.clr.border.withValues(alpha: 0.9),
      highlightColor: context.clr.surface,
      period: const Duration(milliseconds: 1300),
      child: child,
    );

/// A shimmering rounded box (or circle) — also used as an image placeholder.
class ShimmerBox extends StatelessWidget {
  final double? width;
  final double? height;
  final double radius;
  final bool circle;
  const ShimmerBox({super.key, this.width, this.height, this.radius = 12, this.circle = false});

  @override
  Widget build(BuildContext context) => appShimmer(context, _Bone(width: width, height: height, radius: radius, circle: circle));
}

/// Page-level loading skeleton. [shrinkWrap]: size to content (inside slivers / columns)
/// instead of filling the page.
class ShimmerSkeleton extends StatelessWidget {
  final SkeletonKind kind;
  final int items;
  final bool shrinkWrap;
  final EdgeInsets padding;
  const ShimmerSkeleton({super.key, this.kind = SkeletonKind.list, this.items = 6, this.shrinkWrap = false, this.padding = const EdgeInsets.fromLTRB(16, 16, 16, 16)});

  const ShimmerSkeleton.list({super.key, this.items = 6, this.shrinkWrap = false, this.padding = const EdgeInsets.fromLTRB(16, 16, 16, 16)}) : kind = SkeletonKind.list;
  const ShimmerSkeleton.detail({super.key, this.items = 6, this.shrinkWrap = false, this.padding = const EdgeInsets.fromLTRB(16, 16, 16, 16)}) : kind = SkeletonKind.detail;
  const ShimmerSkeleton.chat({super.key, this.items = 8, this.shrinkWrap = false, this.padding = const EdgeInsets.fromLTRB(16, 16, 16, 16)}) : kind = SkeletonKind.chat;

  @override
  Widget build(BuildContext context) {
    final children = switch (kind) {
      SkeletonKind.list => [for (var i = 0; i < items; i++) _listItem(i)],
      SkeletonKind.detail => _detail(),
      SkeletonKind.chat => [for (var i = 0; i < items; i++) _bubble(i)],
    };
    final body = shrinkWrap
        ? Padding(padding: padding, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: children))
        : ListView(padding: padding, physics: const NeverScrollableScrollPhysics(), children: children);
    return Semantics(label: 'Loading', child: appShimmer(context, body));
  }

  Widget _listItem(int i) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: _Card(
          child: Row(children: [
            const _Bone(width: 46, height: 46, circle: true),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _Bone(width: i.isEven ? 150 : 120, height: 13),
                const SizedBox(height: 8),
                const _Bone(height: 11),
                const SizedBox(height: 6),
                _Bone(width: i.isEven ? 90 : 130, height: 11),
              ]),
            ),
          ]),
        ),
      );

  List<Widget> _detail() => [
        const _Bone(height: 150, radius: 18),
        const SizedBox(height: 16),
        Row(children: const [_Bone(width: 80, height: 26, radius: 13), SizedBox(width: 8), _Bone(width: 100, height: 26, radius: 13), SizedBox(width: 8), _Bone(width: 70, height: 26, radius: 13)]),
        const SizedBox(height: 18),
        for (var i = 0; i < items; i++) ...[
          _Card(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _Bone(width: i.isEven ? 140 : 180, height: 14),
              const SizedBox(height: 10),
              const _Bone(height: 11),
              const SizedBox(height: 6),
              const _Bone(height: 11),
              const SizedBox(height: 6),
              _Bone(width: i.isEven ? 200 : 160, height: 11),
            ]),
          ),
          const SizedBox(height: 12),
        ],
      ];

  Widget _bubble(int i) {
    final mine = i % 3 == 1;
    final w = [220.0, 160.0, 250.0, 120.0, 190.0][i % 5];
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Align(
        alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
        child: _Bone(width: w, height: i % 4 == 2 ? 64 : 42, radius: 16),
      ),
    );
  }
}

class _Card extends StatelessWidget {
  final Widget child;
  const _Card({required this.child});
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: Colors.white, width: 1)),
        child: child,
      );
}

/// One grey shape; the Shimmer above paints the moving highlight over it.
class _Bone extends StatelessWidget {
  final double? width;
  final double? height;
  final double radius;
  final bool circle;
  const _Bone({this.width, this.height, this.radius = 8, this.circle = false});
  @override
  Widget build(BuildContext context) => Container(
        width: width ?? double.infinity,
        height: height,
        decoration: BoxDecoration(color: Colors.white, shape: circle ? BoxShape.circle : BoxShape.rectangle, borderRadius: circle ? null : BorderRadius.circular(radius)),
      );
}
