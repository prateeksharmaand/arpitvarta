import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../theme/app_theme.dart';

/// Contact details are never sent as ordinary messages. The professional asks
/// for them (`contact_request`) and the client answers through a card
/// (`contact_share`). These helpers render both sides for the professional.

Map<String, dynamic> contactBody(Object? content) {
  if (content is Map) return Map<String, dynamic>.from(content);
  if (content is! String) return const {};
  try {
    final v = jsonDecode(content);
    return v is Map ? Map<String, dynamic>.from(v) : const {};
  } catch (_) {
    return const {};
  }
}

String contactFieldsLabel(List fields) => fields.length >= 2
    ? 'phone number & email'
    : fields.contains('phone') ? 'phone number' : 'email';

/// Sheet where the professional picks what to ask for. Returns null when cancelled.
Future<List<String>?> pickContactFields(BuildContext context) {
  var phone = true;
  var email = true;
  return showModalBottomSheet<List<String>>(
    context: context,
    backgroundColor: context.clr.surface,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    builder: (ctx) => SafeArea(
      child: StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Center(child: Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 16),
                decoration: BoxDecoration(color: ctx.clr.border, borderRadius: BorderRadius.circular(2)))),
            Text('Request contact details', style: TextStyle(color: ctx.clr.txtPrimary, fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 6),
            Text('The client chooses whether to share. Contact details typed in ordinary messages are still blocked.',
                style: TextStyle(color: ctx.clr.txtSecondary, fontSize: 13, height: 1.4)),
            const SizedBox(height: 12),
            CheckboxListTile(
              value: phone,
              onChanged: (v) => setSheet(() => phone = v ?? false),
              contentPadding: EdgeInsets.zero,
              activeColor: ctx.clr.accent,
              secondary: Icon(Icons.phone_outlined, color: ctx.clr.accent),
              title: Text('Phone number', style: TextStyle(color: ctx.clr.txtPrimary)),
            ),
            CheckboxListTile(
              value: email,
              onChanged: (v) => setSheet(() => email = v ?? false),
              contentPadding: EdgeInsets.zero,
              activeColor: ctx.clr.accent,
              secondary: Icon(Icons.alternate_email, color: ctx.clr.accent),
              title: Text('Email address', style: TextStyle(color: ctx.clr.txtPrimary)),
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: (phone || email)
                    ? () => Navigator.pop(ctx, [if (phone) 'phone', if (email) 'email'])
                    : null,
                child: const Text('Send request'),
              ),
            ),
          ]),
        ),
      ),
    ),
  );
}

class _CardShell extends StatelessWidget {
  final IconData icon;
  final String title;
  final List<Widget> children;
  final bool mine;
  const _CardShell({required this.icon, required this.title, required this.children, required this.mine});

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.75),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: mine ? context.clr.accent.withValues(alpha: 0.10) : context.clr.card,
        border: Border.all(color: context.clr.accent.withValues(alpha: 0.35)),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 18, color: context.clr.accent),
          const SizedBox(width: 8),
          Flexible(child: Text(title, style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.w600, fontSize: 14))),
        ]),
        ...children,
      ]),
    );
  }
}

/// The professional's own request, with whether the client has answered.
class ContactRequestCard extends StatelessWidget {
  final Map<String, dynamic> body;
  final bool answered;
  const ContactRequestCard({super.key, required this.body, required this.answered});

  @override
  Widget build(BuildContext context) {
    final fields = List.from(body['fields'] as List? ?? const []);
    return _CardShell(
      mine: true,
      icon: Icons.contact_phone_outlined,
      title: 'You asked for their ${contactFieldsLabel(fields)}',
      children: [
        const SizedBox(height: 6),
        Text(answered ? 'Answered' : 'Waiting for the client…',
            style: TextStyle(color: answered ? context.clr.success : context.clr.txtMuted, fontSize: 12)),
      ],
    );
  }
}

/// The client's answer: their details (tap to call, email or copy) or a decline.
class ContactShareCard extends StatelessWidget {
  final Map<String, dynamic> body;
  const ContactShareCard({super.key, required this.body});

  @override
  Widget build(BuildContext context) {
    if (body['declined'] == true) {
      return _CardShell(
        mine: false,
        icon: Icons.contact_phone_outlined,
        title: 'Client chose not to share contact details',
        children: const [],
      );
    }
    final phone = body['phone'] as String?;
    final email = body['email'] as String?;
    return _CardShell(
      mine: false,
      icon: Icons.contact_phone_outlined,
      title: 'Contact details shared',
      children: [
        if (phone != null) _row(context, Icons.phone_outlined, phone, Uri(scheme: 'tel', path: phone)),
        if (email != null) _row(context, Icons.alternate_email, email, Uri(scheme: 'mailto', path: email)),
      ],
    );
  }

  Widget _row(BuildContext context, IconData icon, String value, Uri uri) {
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 16, color: context.clr.txtSecondary),
        const SizedBox(width: 8),
        Flexible(
          child: GestureDetector(
            onTap: () => launchUrl(uri),
            child: Text(value, style: TextStyle(color: context.clr.accent, fontSize: 14, decoration: TextDecoration.underline)),
          ),
        ),
        const SizedBox(width: 4),
        InkWell(
          onTap: () {
            Clipboard.setData(ClipboardData(text: value));
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Copied')));
          },
          child: Padding(padding: const EdgeInsets.all(4), child: Icon(Icons.copy, size: 15, color: context.clr.txtMuted)),
        ),
      ]),
    );
  }
}
