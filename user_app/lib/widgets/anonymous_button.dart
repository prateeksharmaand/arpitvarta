import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../providers/auth_provider.dart';
import '../theme/app_theme.dart';

/// Switches anonymous mode (the same account setting as in Profile) and says what changed.
/// During a chat or call the professional's screen is updated by the server straight away.
Future<void> setAnonymousMode(BuildContext context, bool value) async {
  final messenger = ScaffoldMessenger.of(context);
  final auth = context.read<AuthProvider>();
  try {
    await auth.updateSettings({'anonymous_mode': value});
    messenger.showSnackBar(SnackBar(content: Text(value
        ? 'Anonymous mode is on. Professionals will not see your name or photo.'
        : 'Anonymous mode is off. Professionals see your name and photo.')));
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text('Could not change anonymous mode: $e')));
  }
}

/// Toggle used inside a session. Turning it off reveals the name, so that asks first.
Future<void> toggleAnonymousInSession(BuildContext context, String professionalName) async {
  final on = context.read<AuthProvider>().user?.anonymousMode ?? false;
  if (on) {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: ctx.clr.card,
        title: Text('Show your name?', style: TextStyle(color: ctx.clr.txtPrimary)),
        content: Text('$professionalName will see your name and photo.', style: TextStyle(color: ctx.clr.txtSecondary)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Stay anonymous')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Show my name')),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
  }
  await setAnonymousMode(context, !on);
}

/// Strip under the chat's app bar: how the professional sees you, and the button to change it.
class AnonymousStrip extends StatefulWidget {
  final String professionalName;
  const AnonymousStrip({super.key, required this.professionalName});

  @override
  State<AnonymousStrip> createState() => _AnonymousStripState();
}

class _AnonymousStripState extends State<AnonymousStrip> {
  bool _saving = false;

  Future<void> _tap() async {
    setState(() => _saving = true);
    await toggleAnonymousInSession(context, widget.professionalName);
    if (mounted) setState(() => _saving = false);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    final on = context.watch<AuthProvider>().user?.anonymousMode ?? false;
    return Container(
      color: c.surface,
      padding: const EdgeInsets.fromLTRB(16, 4, 8, 4),
      child: Row(children: [
        Icon(on ? Icons.visibility_off_rounded : Icons.visibility_outlined, size: 17, color: on ? c.success : c.txtMuted),
        const SizedBox(width: 8),
        Expanded(
          child: Text(on ? 'You are anonymous in this chat' : 'Your name is visible',
              maxLines: 1, overflow: TextOverflow.ellipsis,
              style: TextStyle(color: on ? c.success : c.txtSecondary, fontSize: 12.5)),
        ),
        TextButton(
          onPressed: _saving ? null : _tap,
          style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
          child: Text(_saving ? 'Please wait…' : on ? 'Show my name' : 'Go anonymous',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
        ),
      ]),
    );
  }
}
