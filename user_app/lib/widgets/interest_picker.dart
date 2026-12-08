import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/professional.dart';
import '../providers/auth_provider.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';

/// Tappable chips for the professional services a user needs (profession categories).
/// Used at sign-up and from Profile → Services I need.
class InterestPicker extends StatefulWidget {
  final Set<int> selected;
  final ValueChanged<Set<int>> onChanged;
  const InterestPicker({super.key, required this.selected, required this.onChanged});

  @override
  State<InterestPicker> createState() => _InterestPickerState();
}

class _InterestPickerState extends State<InterestPicker> {
  List<Category>? _categories;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _failed = false);
    try {
      final c = await ApiService.getCategories();
      if (mounted) setState(() => _categories = c);
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cats = _categories;
    if (_failed) {
      return TextButton.icon(onPressed: _load, icon: const Icon(Icons.refresh), label: const Text('Could not load services — tap to retry'));
    }
    if (cats == null) {
      return const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)));
    }
    return Wrap(
      spacing: 8,
      runSpacing: 10,
      children: cats.map((c) {
        final on = widget.selected.contains(c.id);
        return FilterChip(
          selected: on,
          showCheckmark: false,
          label: Text('${c.icon}  ${c.name}'),
          labelStyle: TextStyle(color: on ? context.clr.onAccent : context.clr.txtPrimary, fontWeight: on ? FontWeight.w600 : FontWeight.w400),
          selectedColor: context.clr.accent,
          backgroundColor: context.clr.card,
          side: BorderSide(color: on ? context.clr.accent : context.clr.border),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          onSelected: (v) {
            final next = {...widget.selected};
            v ? next.add(c.id) : next.remove(c.id);
            widget.onChanged(next);
          },
        );
      }).toList(),
    );
  }
}

/// Bottom sheet to change the saved services; returns true when saved.
Future<bool> showInterestSheet(BuildContext context) async {
  final auth = context.read<AuthProvider>();
  var selected = {...?auth.user?.interestCategoryIds};
  var saving = false;
  final saved = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: context.clr.surface,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheet) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.8),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 20),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
              Text('Services you need', style: TextStyle(color: ctx.clr.txtPrimary, fontSize: 20, fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Text('Home shows online professionals from these first.', style: TextStyle(color: ctx.clr.txtSecondary, fontSize: 13)),
              const SizedBox(height: 18),
              InterestPicker(selected: selected, onChanged: (v) => setSheet(() => selected = v)),
              const SizedBox(height: 22),
              ElevatedButton(
                onPressed: saving
                    ? null
                    : () async {
                        setSheet(() => saving = true);
                        try {
                          await auth.updateSettings({'interest_category_ids': selected.toList()});
                          if (ctx.mounted) Navigator.pop(ctx, true);
                        } catch (e) {
                          setSheet(() => saving = false);
                          if (ctx.mounted) ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content: Text('$e')));
                        }
                      },
                child: saving
                    ? SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: ctx.clr.onAccent))
                    : const Text('Save'),
              ),
            ]),
          ),
        ),
      ),
    ),
  );
  return saved == true;
}
