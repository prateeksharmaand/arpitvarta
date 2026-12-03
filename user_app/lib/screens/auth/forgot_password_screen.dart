import 'package:flutter/material.dart';
import '../../services/api_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/auth_ui.dart';

/// Forgot password: (1) email → a 6-digit code is emailed; (2) code + new password.
/// Returns the email to the sign-in screen when the password was changed.
class ForgotPasswordScreen extends StatefulWidget {
  final String initialEmail;
  final String logo;
  const ForgotPasswordScreen({super.key, this.initialEmail = '', this.logo = 'assets/images/logo.png'});

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _form = GlobalKey<FormState>();
  late final _email = TextEditingController(text: widget.initialEmail);
  final _code = TextEditingController();
  final _pass = TextEditingController();
  final _pass2 = TextEditingController();
  bool _codeSent = false;
  bool _busy = false;
  bool _obscure = true;
  String? _error;
  String? _info;

  @override
  void dispose() {
    for (final c in [_email, _code, _pass, _pass2]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _sendCode() async {
    final email = _email.text.trim();
    if (!email.contains('@')) {
      setState(() => _error = 'Enter the email you sign in with');
      return;
    }
    setState(() { _busy = true; _error = null; });
    try {
      final msg = await ApiService.forgotPassword(email);
      if (mounted) setState(() { _codeSent = true; _info = msg; });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reset() async {
    if (!_form.currentState!.validate()) return;
    setState(() { _busy = true; _error = null; });
    try {
      final msg = await ApiService.resetPassword(_email.text.trim(), _code.text.trim(), _pass.text);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      Navigator.pop(context, _email.text.trim());
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: AuthBackground(
        tagline: const ['Talk to Trusted', 'Professionals Anytime'],
        watermark: widget.logo,
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(24, 12, 24, MediaQuery.viewInsetsOf(context).bottom + AuthBackground.footerSpace(context)),
          child: Form(
            key: _form,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Align(alignment: Alignment.centerLeft, child: AuthBackButton()),
              const SizedBox(height: 8),
              AuthHeader(
                logo: widget.logo,
                title: 'Reset',
                accentTitle: 'Password',
                subtitle: _codeSent ? 'Enter the code we emailed you' : "We'll email you a code to reset it",
              ),
              const SizedBox(height: 28),
              if (_error != null) AuthErrorBox(_error!),
              if (_info != null && _codeSent && _error == null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 14),
                  child: Text(_info!, textAlign: TextAlign.center, style: TextStyle(color: context.clr.success, fontSize: 13)),
                ),
              AuthField(
                controller: _email,
                hint: 'Email Address',
                icon: Icons.mail_outline_rounded,
                keyboardType: TextInputType.emailAddress,
                autofillHints: const [AutofillHints.email],
              ),
              if (_codeSent) ...[
                const SizedBox(height: 16),
                AuthField(
                  controller: _code,
                  hint: '6-digit code',
                  icon: Icons.pin_outlined,
                  keyboardType: TextInputType.number,
                  maxLength: 6,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  validator: (v) => RegExp(r'^\d{6}$').hasMatch(v?.trim() ?? '') ? null : 'Enter the 6-digit code from the email',
                ),
                const SizedBox(height: 16),
                AuthField(
                  controller: _pass,
                  hint: 'New password',
                  icon: Icons.lock_outline_rounded,
                  obscure: _obscure,
                  autofillHints: const [AutofillHints.newPassword],
                  suffix: IconButton(
                    padding: const EdgeInsets.only(right: 12),
                    icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined, color: context.clr.txtSecondary),
                    onPressed: () => setState(() => _obscure = !_obscure),
                  ),
                  validator: (v) => (v?.length ?? 0) >= 6 ? null : 'Password must be at least 6 characters',
                ),
                const SizedBox(height: 16),
                AuthField(
                  controller: _pass2,
                  hint: 'Confirm new password',
                  icon: Icons.lock_outline_rounded,
                  obscure: _obscure,
                  validator: (v) => v == _pass.text ? null : 'Passwords do not match',
                ),
              ],
              const SizedBox(height: 26),
              AuthPrimaryButton(label: _codeSent ? 'Reset Password' : 'Send Code', busy: _busy, onPressed: _codeSent ? _reset : _sendCode),
              if (_codeSent) ...[
                const SizedBox(height: 14),
                Center(
                  child: TextButton(
                    onPressed: _busy ? null : _sendCode,
                    child: const Text("Didn't get it? Resend code"),
                  ),
                ),
              ],
            ]),
          ),
        ),
      ),
    );
  }
}
