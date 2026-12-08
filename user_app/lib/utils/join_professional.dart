import 'dart:io';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../services/feature_flags.dart';
import '../theme/app_theme.dart';

/// "Become a Professional": professionals sign up in the CounselA Pro app.
/// Opens it when installed (counselapro://join), otherwise its store page.
Future<void> openProfessionalApp(BuildContext context) async {
  final messenger = ScaffoldMessenger.of(context);
  try {
    if (await launchUrl(Uri.parse('counselapro://join'), mode: LaunchMode.externalApplication)) return;
  } catch (_) {
    // Not installed
  }
  // App Store link set in Admin → Settings; until then, search the App Store for the app
  final store = Platform.isIOS
      ? (FeatureFlags.proAppIosUrl.isNotEmpty
          ? FeatureFlags.proAppIosUrl
          : 'itms-apps://search.itunes.apple.com/WebObjects/MZSearch.woa/wa/search?media=software&term=CounselA%20Pro')
      : FeatureFlags.proAppAndroidUrl;
  var opened = false;
  if (store.isNotEmpty) {
    try {
      opened = await launchUrl(Uri.parse(store), mode: LaunchMode.externalApplication);
    } catch (_) {}
  }
  if (!opened) {
    messenger.showSnackBar(const SnackBar(
      content: Text('Install the CounselA Pro app to become a professional. Need help? support@arpitvarta.com'),
    ));
  }
}

/// The card shown on the profile and sign-in screens.
class JoinProfessionalCard extends StatelessWidget {
  const JoinProfessionalCard({super.key});

  @override
  Widget build(BuildContext context) {
    final accent = context.clr.accent;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => openProfessionalApp(context),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: accent.withValues(alpha: 0.35)),
          ),
          child: Row(children: [
            Container(
              width: 44, height: 44,
              decoration: BoxDecoration(color: accent.withValues(alpha: 0.15), shape: BoxShape.circle),
              child: Icon(Icons.workspace_premium_outlined, color: accent),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Become a Professional', style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.w700, fontSize: 15)),
                const SizedBox(height: 2),
                Text('Are you an expert? Earn by consulting on CounselA Pro', style: TextStyle(color: context.clr.txtMuted, fontSize: 12)),
              ]),
            ),
            Icon(Icons.open_in_new_rounded, color: accent, size: 20),
          ]),
        ),
      ),
    );
  }
}
