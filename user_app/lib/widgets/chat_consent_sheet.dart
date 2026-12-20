import 'package:flutter/material.dart';

import '../theme/app_theme.dart';
import 'anonymous_button.dart';

// Asked on the chat screen before a new chat is requested. The statement the
// user agrees to is sent with the request and stored on the consultation.
// Keep in step with web/src/components/chat/ChatConsent.jsx.

String chatConsentText(String professionalName) =>
    'I agree to consult $professionalName by chat on CounselA. I understand that their advice is based only on '
    'what I share, does not replace an in-person consultation or emergency care, and that I will be charged as '
    'shown until I end the chat. I consent to sharing the information I give in this chat with $professionalName.';

const _points = <(IconData, String)>[
  (Icons.info_outline, "Advice is based only on what you share here and doesn't replace an in-person visit or examination."),
  (Icons.account_balance_wallet_outlined, 'Charges apply as shown, and you can end the chat at any time.'),
  (Icons.lock_outline, 'Never share passwords, OTPs or card details in the chat.'),
];

/// Returns the agreed statement, or null if the user cancelled.
Future<String?> askChatConsent(BuildContext context, String professionalName) {
  var agreed = false;
  return showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    isDismissible: false,
    enableDrag: false,
    backgroundColor: context.clr.surface,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheet) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
        child: SafeArea(
          top: false,
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Center(child: Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(color: ctx.clr.border, borderRadius: BorderRadius.circular(2)))),
              Text('Before you start', style: TextStyle(color: ctx.clr.txtPrimary, fontSize: 17, fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Text('Please read and agree to continue your chat with $professionalName.',
                  style: TextStyle(color: ctx.clr.txtSecondary, fontSize: 13, height: 1.4)),
              const SizedBox(height: 14),
              for (final (icon, text) in _points)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Icon(icon, size: 18, color: ctx.clr.accent),
                    const SizedBox(width: 10),
                    Expanded(child: Text(text, style: TextStyle(color: ctx.clr.txtPrimary, fontSize: 13, height: 1.4))),
                  ]),
                ),
              // Before the request goes out, so the professional never sees the name
              AnonymousStrip(professionalName: professionalName),
              const SizedBox(height: 4),
              InkWell(
                onTap: () => setSheet(() => agreed = !agreed),
                borderRadius: BorderRadius.circular(10),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    SizedBox(
                      width: 28, height: 24,
                      child: Checkbox(
                        value: agreed,
                        activeColor: ctx.clr.accent,
                        onChanged: (v) => setSheet(() => agreed = v ?? false),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(child: Text(chatConsentText(professionalName),
                        style: TextStyle(color: ctx.clr.txtSecondary, fontSize: 12.5, height: 1.4))),
                  ]),
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: agreed ? () => Navigator.pop(ctx, chatConsentText(professionalName)) : null,
                  child: const Text('Agree & start chat'),
                ),
              ),
              const SizedBox(height: 4),
              SizedBox(
                width: double.infinity,
                child: TextButton(
                  onPressed: () => Navigator.pop(ctx),
                  child: Text('Cancel', style: TextStyle(color: ctx.clr.txtSecondary)),
                ),
              ),
            ]),
          ),
        ),
      ),
    ),
  );
}
