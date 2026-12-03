import 'package:flutter/material.dart';

/// Like [IndexedStack] (every tab keeps its state), but switching tabs slides the pages:
/// the new tab comes in from the side you are moving towards and the old one slides out the
/// other way, with a light fade. Tabs that are not on screen are offstage and their animations
/// paused; only the visible tab takes taps.
class SlidingIndexedStack extends StatefulWidget {
  final int index;
  final List<Widget> children;
  final Duration duration;

  const SlidingIndexedStack({super.key, required this.index, required this.children, this.duration = const Duration(milliseconds: 300)});

  @override
  State<SlidingIndexedStack> createState() => _SlidingIndexedStackState();
}

class _SlidingIndexedStackState extends State<SlidingIndexedStack> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl = AnimationController(vsync: this, duration: widget.duration, value: 1);
  late final Animation<double> _t = CurvedAnimation(parent: _ctrl, curve: Curves.easeOutCubic);
  int? _previous;
  double _direction = 1; // 1: moving right (new tab enters from the right), -1: moving left
  bool _waiting = false; // the one frame before the slide starts

  @override
  void didUpdateWidget(covariant SlidingIndexedStack old) {
    super.didUpdateWidget(old);
    if (old.index != widget.index) {
      _previous = old.index;
      _direction = widget.index > old.index ? 1 : -1;
      // Hold the new page just off screen for one frame, then slide: a tab opened for the first
      // time builds in that frame, so the slide isn't eaten by the (slower) first build.
      _ctrl.value = 0;
      _waiting = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        _waiting = false;
        _ctrl.forward(from: 0).whenComplete(() {
          if (mounted) setState(() => _previous = null);
        });
      });
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _t,
      builder: (context, _) {
        final t = _t.value;
        final animating = _previous != null && (_ctrl.isAnimating || _waiting);
        // Clip so a page sliding in or out never draws outside the content area
        return ClipRect(child: Stack(fit: StackFit.expand, children: [
          for (var i = 0; i < widget.children.length; i++)
            // The same wrapper for every child keeps each tab's state when it shows or hides
            _page(
              i,
              visible: i == widget.index || (animating && i == _previous),
              // Fraction of the width the page is moved by
              dx: i == widget.index ? (animating ? _direction * (1 - t) : 0) : (animating && i == _previous ? -_direction * t * 0.35 : 0),
              opacity: i == widget.index ? (animating ? 0.4 + 0.6 * t : 1) : (animating && i == _previous ? 1 - t : 1),
              interactive: i == widget.index && !animating,
            ),
        ]));
      },
    );
  }

  Widget _page(int i, {required bool visible, required double dx, required double opacity, required bool interactive}) {
    return Offstage(
      offstage: !visible,
      child: TickerMode(
        enabled: visible,
        child: IgnorePointer(
          ignoring: !interactive,
          child: FractionalTranslation(
            translation: Offset(dx, 0),
            child: Opacity(opacity: opacity.clamp(0.0, 1.0), child: KeyedSubtree(key: ValueKey(i), child: widget.children[i])),
          ),
        ),
      ),
    );
  }
}
