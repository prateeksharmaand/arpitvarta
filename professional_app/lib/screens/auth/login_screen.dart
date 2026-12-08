import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../l10n/app_strings.dart';
import '../../providers/auth_provider.dart';
import '../../theme/app_theme.dart';
import '../professional/professional_main_screen.dart';
import '../professional/professional_setup_profile_screen.dart';
import 'change_password_screen.dart';
import 'forgot_password_screen.dart';
import 'register_screen.dart';
import '../../widgets/auth_ui.dart';

class LoginScreen extends StatefulWidget {
  final bool isProfessionalMode;
  const LoginScreen({super.key, this.isProfessionalMode = true});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  bool _obscurePassword = true;
  bool _remember = true;
  static const _kRemember = 'login_remember_me';
  static const _kEmail = 'login_remembered_email';

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((p) {
      if (!mounted) return;
      setState(() {
        _remember = p.getBool(_kRemember) ?? true;
        if (_remember && _emailCtrl.text.isEmpty) _emailCtrl.text = p.getString(_kEmail) ?? '';
      });
    });
  }

  // This is the professional app: its sign-in always shows the professional badge logo
  String get _logo => 'assets/images/logo.png';

  Future<void> _forgot() async {
    final email = await Navigator.push<String>(context, MaterialPageRoute(builder: (_) => ForgotPasswordScreen(initialEmail: _emailCtrl.text.trim(), logo: _logo)));
    if (email != null && mounted) setState(() { _emailCtrl.text = email; _passCtrl.clear(); });
  }

  @override
  void dispose() {
    _emailCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  bool _signingIn = false; // guards against a quick double tap starting two sign-ins

  Future<void> _login() async {
    if (_signingIn) return;
    if (!_formKey.currentState!.validate()) return;
    _signingIn = true;
    try {
      await _doLogin();
    } finally {
      _signingIn = false;
    }
  }

  Future<void> _doLogin() async {
    final auth = context.read<AuthProvider>();
    final success = await auth.login(_emailCtrl.text.trim(), _passCtrl.text,
        loginAs: widget.isProfessionalMode ? 'professional' : 'user');
    if (!success || !mounted) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kRemember, _remember);
    _remember ? await prefs.setString(_kEmail, _emailCtrl.text.trim()) : await prefs.remove(_kEmail);
    if (!mounted) return;

    if (widget.isProfessionalMode) {
      // Force password change on first login
      if (auth.user?.mustChangePassword == true) {
        Navigator.pushAndRemoveUntil(
          context,
          MaterialPageRoute(builder: (_) => ChangePasswordScreen(temporaryPassword: _passCtrl.text)),
          (_) => false,
        );
        return;
      }
      if (auth.isProfessional) {
        Navigator.pushAndRemoveUntil(context, MaterialPageRoute(builder: (_) => const ProfessionalMainScreen()), (_) => false);
      } else {
        Navigator.pushAndRemoveUntil(context, MaterialPageRoute(builder: (_) => const ProfessionalSetupProfileScreen()), (_) => false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = context.s;
    final isPro = widget.isProfessionalMode;
    final words = s.welcomeBack.trim().split(' ');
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
                  Align(alignment: Alignment.centerLeft, child: Navigator.canPop(context) ? const AuthBackButton() : const SizedBox(height: 44)),
                  const SizedBox(height: 4),
                  AuthHeader(
                    logo: _logo,
                    title: isPro ? 'Professional' : (words.length > 1 ? words.sublist(0, words.length - 1).join(' ') : s.welcomeBack),
                    accentTitle: isPro ? 'Sign In' : (words.length > 1 ? words.last : ''),
                    subtitle: isPro ? 'Sign in to your professional account' : s.starsWaiting,
                  ),
                  const SizedBox(height: 30),
                  if (auth.error != null) AuthErrorBox(auth.error!),
                  AuthField(
                    controller: _emailCtrl,
                    hint: 'Email Address',
                    icon: Icons.mail_outline_rounded,
                    keyboardType: TextInputType.emailAddress,
                    textInputAction: TextInputAction.next,
                    autofillHints: const [AutofillHints.email],
                    validator: (v) => (v ?? '').contains('@') ? null : 'Enter a valid email',
                  ),
                  const SizedBox(height: 16),
                  AuthField(
                    controller: _passCtrl,
                    hint: s.password,
                    icon: Icons.lock_outline_rounded,
                    obscure: _obscurePassword,
                    textInputAction: TextInputAction.done,
                    onSubmitted: (_) => _login(),
                    autofillHints: const [AutofillHints.password],
                    suffix: IconButton(
                      padding: const EdgeInsets.only(right: 12),
                      icon: Icon(_obscurePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined, color: context.clr.txtSecondary),
                      onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                    ),
                    validator: (v) => (v?.length ?? 0) >= 6 ? null : 'Password must be at least 6 characters',
                  ),
                  const SizedBox(height: 10),
                  Row(children: [
                    SizedBox(
                      width: 28,
                      child: Checkbox(
                        value: _remember,
                        activeColor: context.clr.accent,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
                        onChanged: (v) => setState(() => _remember = v ?? true),
                      ),
                    ),
                    const SizedBox(width: 6),
                    GestureDetector(
                      onTap: () => setState(() => _remember = !_remember),
                      child: Text('Remember Me', style: TextStyle(color: context.clr.txtPrimary, fontSize: 14.5)),
                    ),
                    const Spacer(),
                    TextButton(onPressed: _forgot, child: const Text('Forgot Password?')),
                  ]),
                  const SizedBox(height: 20),
                  AuthPrimaryButton(label: s.signIn, busy: auth.isLoading, onPressed: _login),
                  const SizedBox(height: 26),
                  AuthDividerText(
                    child: Text('New to CounselA Pro?', style: TextStyle(color: context.clr.txtSecondary, fontSize: 13)),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ProfessionalRegisterScreen())),
                    icon: const Icon(Icons.person_add_alt_1_outlined, size: 20),
                    label: const Text('Join as a Professional', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: context.clr.accent,
                      side: BorderSide(color: context.clr.accent.withValues(alpha: 0.6), width: 1.3),
                      minimumSize: const Size.fromHeight(52),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Text('Need help? support@arpitvarta.com', textAlign: TextAlign.center, style: TextStyle(color: context.clr.txtMuted, fontSize: 12)),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
