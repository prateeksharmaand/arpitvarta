import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/auth_provider.dart';
import '../../theme/app_theme.dart';
import '../../widgets/auth_ui.dart';
import '../professional/professional_setup_profile_screen.dart';

/// Professionals create their own account here, then fill in their professional
/// profile, which the CounselA team verifies before they can go online.
class ProfessionalRegisterScreen extends StatefulWidget {
  const ProfessionalRegisterScreen({super.key});

  @override
  State<ProfessionalRegisterScreen> createState() => _ProfessionalRegisterScreenState();
}

class _ProfessionalRegisterScreenState extends State<ProfessionalRegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();
  bool _obscure = true;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    // Don't show an error left over from the sign-in screen
    WidgetsBinding.instance.addPostFrameCallback((_) => context.read<AuthProvider>().clearError());
  }

  @override
  void dispose() {
    for (final c in [_nameCtrl, _emailCtrl, _phoneCtrl, _passCtrl, _confirmCtrl]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy || !_formKey.currentState!.validate()) return;
    _busy = true;
    try {
      final auth = context.read<AuthProvider>();
      final ok = await auth.register(
        email: _emailCtrl.text.trim(),
        password: _passCtrl.text,
        name: _nameCtrl.text.trim(),
        phone: _phoneCtrl.text.trim().isEmpty ? null : _phoneCtrl.text.trim(),
      );
      if (!ok || !mounted) return;
      Navigator.pushAndRemoveUntil(context, MaterialPageRoute(builder: (_) => const ProfessionalSetupProfileScreen()), (_) => false);
    } finally {
      _busy = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: AuthBackground(
        tagline: const ['Help Clients,', 'Share Your Expertise'],
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(24, 12, 24, MediaQuery.viewInsetsOf(context).bottom + AuthBackground.footerSpace(context)),
          child: Consumer<AuthProvider>(
            builder: (context, auth, _) => Form(
              key: _formKey,
              child: AutofillGroup(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  const Align(alignment: Alignment.centerLeft, child: AuthBackButton()),
                  const SizedBox(height: 4),
                  const AuthHeader(
                    logo: 'assets/images/logo.png',
                    title: 'Join as',
                    accentTitle: 'Professional',
                    subtitle: 'Create your account, then tell clients about your practice',
                  ),
                  const SizedBox(height: 26),
                  if (auth.error != null) AuthErrorBox(auth.error!),
                  AuthField(
                    controller: _nameCtrl,
                    hint: 'Full Name',
                    icon: Icons.person_outline_rounded,
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.name],
                    validator: (v) => (v ?? '').trim().length >= 2 ? null : 'Please enter your name',
                  ),
                  const SizedBox(height: 14),
                  AuthField(
                    controller: _emailCtrl,
                    hint: 'Email Address',
                    icon: Icons.mail_outline_rounded,
                    keyboardType: TextInputType.emailAddress,
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.email],
                    validator: (v) => RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$').hasMatch((v ?? '').trim()) ? null : 'Enter a valid email',
                  ),
                  const SizedBox(height: 14),
                  AuthField(
                    controller: _phoneCtrl,
                    hint: 'Mobile Number (optional)',
                    icon: Icons.phone_outlined,
                    keyboardType: TextInputType.phone,
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.telephoneNumber],
                    maxLength: 15,
                  ),
                  const SizedBox(height: 14),
                  AuthField(
                    controller: _passCtrl,
                    hint: 'Password',
                    icon: Icons.lock_outline_rounded,
                    obscure: _obscure,
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.newPassword],
                    suffix: IconButton(
                      padding: const EdgeInsets.only(right: 12),
                      icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined, color: context.clr.txtSecondary),
                      onPressed: () => setState(() => _obscure = !_obscure),
                    ),
                    validator: (v) => (v?.length ?? 0) >= 6 ? null : 'Password must be at least 6 characters',
                  ),
                  const SizedBox(height: 14),
                  AuthField(
                    controller: _confirmCtrl,
                    hint: 'Confirm Password',
                    icon: Icons.lock_outline_rounded,
                    obscure: _obscure,
                    textInputAction: TextInputAction.done,
                    onSubmitted: (_) => _submit(),
                    validator: (v) => v == _passCtrl.text ? null : 'Passwords do not match',
                  ),
                  const SizedBox(height: 24),
                  AuthPrimaryButton(label: 'Create Account', busy: auth.isLoading, onPressed: _submit),
                  const SizedBox(height: 18),
                  Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Text('Already have an account? ', style: TextStyle(color: context.clr.txtSecondary, fontSize: 13.5)),
                    GestureDetector(
                      onTap: () => Navigator.pop(context),
                      child: Text('Sign In', style: TextStyle(color: context.clr.accent, fontSize: 13.5, fontWeight: FontWeight.w700)),
                    ),
                  ]),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
