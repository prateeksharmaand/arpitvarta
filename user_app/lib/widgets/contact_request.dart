import 'dart:convert';

import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Contact details are never sent as ordinary messages. The professional may
/// ask for them (`contact_request`); the client answers here (`contact_share`).

Map<String, dynamic> contactBody(String? content) {
  if (content == null) return const {};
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

/// Shown with a checkbox the client must tick before sharing. The server stores
/// this exact text with the share (consent_text), so keep it in step with the
/// web copy in web/src/components/chat/ContactRequest.jsx.
String contactConsentText(String professionalName) =>
    'I agree that I am sharing my personal and contact details with $professionalName '
    'for professional use, including communication and financial transactions outside the CounselA platform.';

class ContactShareResult {
  final String? phone;
  final String? email;
  final bool declined;
  final String? consentText;
  const ContactShareResult({this.phone, this.email, this.declined = false, this.consentText});
}

final _emailRe = RegExp(r'^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$', caseSensitive: false);
bool _validPhone(String v) {
  final t = v.trim();
  if (!RegExp(r'^\+?[\d\s\-().]{8,20}$').hasMatch(t)) return false;
  final d = t.replaceAll(RegExp(r'\D'), '');
  return d.length >= 10 && d.length <= 13;
}

/// Sheet where the client confirms what to share, pre-filled from their profile.
Future<ContactShareResult?> showShareContactSheet(
  BuildContext context, {
  required String professionalName,
  required List fields,
  String? phone,
  String? email,
}) {
  final askPhone = fields.contains('phone');
  final askEmail = fields.contains('email');
  final phoneCtrl = TextEditingController(text: phone ?? '');
  final emailCtrl = TextEditingController(text: email ?? '');
  String? error;
  var agreed = false;

  return showModalBottomSheet<ContactShareResult>(
    context: context,
    isScrollControlled: true,
    backgroundColor: context.clr.surface,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheet) {
        InputDecoration deco(String label, IconData icon) => InputDecoration(
              labelText: label,
              prefixIcon: Icon(icon, color: ctx.clr.accent),
              filled: true,
              fillColor: ctx.clr.card,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
            );
        void submit() {
          final p = phoneCtrl.text.trim();
          final e = emailCtrl.text.trim();
          if (askPhone && p.isNotEmpty && !_validPhone(p)) return setSheet(() => error = 'Enter a valid phone number');
          if (askEmail && e.isNotEmpty && !_emailRe.hasMatch(e)) return setSheet(() => error = 'Enter a valid email address');
          if ((!askPhone || p.isEmpty) && (!askEmail || e.isEmpty)) return setSheet(() => error = 'Enter the details to share');
          if (!agreed) return setSheet(() => error = 'Please tick the box to agree before sharing');
          Navigator.pop(ctx, ContactShareResult(
            phone: askPhone && p.isNotEmpty ? p : null,
            email: askEmail && e.isNotEmpty ? e : null,
            consentText: contactConsentText(professionalName),
          ));
        }

        return Padding(
          padding: EdgeInsets.fromLTRB(20, 16, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SafeArea(
            top: false,
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Center(child: Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(color: ctx.clr.border, borderRadius: BorderRadius.circular(2)))),
              Text('Share contact details', style: TextStyle(color: ctx.clr.txtPrimary, fontSize: 17, fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Text('Only $professionalName will see these. You can edit them before sharing.',
                  style: TextStyle(color: ctx.clr.txtSecondary, fontSize: 13, height: 1.4)),
              const SizedBox(height: 16),
              if (askPhone) ...[
                TextField(controller: phoneCtrl, keyboardType: TextInputType.phone,
                    style: TextStyle(color: ctx.clr.txtPrimary), decoration: deco('Phone number', Icons.phone_outlined)),
                const SizedBox(height: 12),
              ],
              if (askEmail) ...[
                TextField(controller: emailCtrl, keyboardType: TextInputType.emailAddress,
                    style: TextStyle(color: ctx.clr.txtPrimary), decoration: deco('Email address', Icons.alternate_email)),
                const SizedBox(height: 12),
              ],
              InkWell(
                onTap: () => setSheet(() { agreed = !agreed; error = null; }),
                borderRadius: BorderRadius.circular(10),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    SizedBox(
                      width: 28, height: 24,
                      child: Checkbox(
                        value: agreed,
                        activeColor: ctx.clr.accent,
                        onChanged: (v) => setSheet(() { agreed = v ?? false; error = null; }),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(child: Text(contactConsentText(professionalName),
                        style: TextStyle(color: ctx.clr.txtSecondary, fontSize: 12.5, height: 1.4))),
                  ]),
                ),
              ),
              const SizedBox(height: 10),
              if (error != null)
                Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(error!, style: TextStyle(color: ctx.clr.error, fontSize: 13))),
              SizedBox(width: double.infinity, child: ElevatedButton(onPressed: agreed ? submit : null, child: const Text('Share'))),
              const SizedBox(height: 4),
              SizedBox(
                width: double.infinity,
                child: TextButton(
                  onPressed: () => Navigator.pop(ctx, const ContactShareResult(declined: true)),
                  child: Text("Don't share", style: TextStyle(color: ctx.clr.txtSecondary)),
                ),
              ),
            ]),
          ),
        );
      },
    ),
  );
}

class _CardShell extends StatelessWidget {
  final String title;
  final List<Widget> children;
  final bool mine;
  const _CardShell({required this.title, required this.children, required this.mine});

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: mine ? context.clr.accent.withValues(alpha: 0.10) : context.clr.card,
        border: Border.all(color: context.clr.accent.withValues(alpha: 0.35)),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.contact_phone_outlined, size: 18, color: context.clr.accent),
          const SizedBox(width: 8),
          Flexible(child: Text(title, style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.w600, fontSize: 14))),
        ]),
        ...children,
      ]),
    );
  }
}

/// The professional's request, with Share / Don't share while it is open.
class ContactRequestCard extends StatelessWidget {
  final Map<String, dynamic> body;
  final String professionalName;
  final bool answered;
  final bool canAnswer;
  final VoidCallback onRespond;
  const ContactRequestCard({
    super.key,
    required this.body,
    required this.professionalName,
    required this.answered,
    required this.canAnswer,
    required this.onRespond,
  });

  @override
  Widget build(BuildContext context) {
    final fields = List.from(body['fields'] as List? ?? const []);
    return _CardShell(
      mine: false,
      title: '$professionalName is asking for your ${contactFieldsLabel(fields)}',
      children: [
        const SizedBox(height: 6),
        Text('Sharing is optional. Contact details typed in messages are blocked — use this instead.',
            style: TextStyle(color: context.clr.txtSecondary, fontSize: 12, height: 1.35)),
        const SizedBox(height: 10),
        if (answered)
          Text('Answered', style: TextStyle(color: context.clr.success, fontSize: 12, fontWeight: FontWeight.w600))
        else if (canAnswer)
          SizedBox(
            height: 36,
            child: ElevatedButton.icon(
              onPressed: onRespond,
              icon: const Icon(Icons.send_outlined, size: 16),
              label: const Text('Respond'),
            ),
          )
        else
          Text('This consultation has ended', style: TextStyle(color: context.clr.txtMuted, fontSize: 12)),
      ],
    );
  }
}

/// What the client shared (or that they declined).
class ContactShareCard extends StatelessWidget {
  final Map<String, dynamic> body;
  const ContactShareCard({super.key, required this.body});

  @override
  Widget build(BuildContext context) {
    if (body['declined'] == true) {
      return const _CardShell(mine: true, title: 'You chose not to share contact details', children: []);
    }
    return _CardShell(mine: true, title: 'You shared your contact details', children: [
      if (body['phone'] != null) _row(context, Icons.phone_outlined, body['phone'] as String),
      if (body['email'] != null) _row(context, Icons.alternate_email, body['email'] as String),
    ]);
  }

  Widget _row(BuildContext context, IconData icon, String value) => Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 16, color: context.clr.txtSecondary),
          const SizedBox(width: 8),
          Flexible(child: Text(value, style: TextStyle(color: context.clr.txtPrimary, fontSize: 14))),
        ]),
      );
}
