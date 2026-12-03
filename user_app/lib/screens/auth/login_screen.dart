import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../l10n/app_strings.dart';
import '../../providers/auth_provider.dart';
import '../../theme/app_theme.dart';
import '../../widgets/auth_ui.dart';
import 'forgot_password_screen.dart';
import 'register_screen.dart';
import '../home/main_screen.dart';

/// Sign in: logo, "Welcome Back", email + password, Remember me (remembers the email on this
/// device), Forgot password (email code), Sign In and the Sign Up link.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  static const _kRemember = 'login_remember_me';
  static const _kEmail = 'login_remembered_email';
  final _formKey = GlobalKey<FormState>();
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  bool _obscurePassword = true;
  bool _remember = true;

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

  @override
  void dispose() {
    _emailCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _login() async {
    if (!_formKey.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    final auth = context.read<AuthProvider>();
    final success = await auth.login(_emailCtrl.text.trim(), _passCtrl.text);
    if (!success || !mounted) return;
    final p = await SharedPreferences.getInstance();
    await p.setBool(_kRemember, _remember);
    _remember ? await p.setString(_kEmail, _emailCtrl.text.trim()) : await p.remove(_kEmail);
    if (!mounted) return;
    Navigator.pushAndRemoveUntil(context, MaterialPageRoute(builder: (_) => const MainScreen()), (_) => false);
  }

  Future<void> _forgot() async {
    final email = await Navigator.push<String>(context, MaterialPageRoute(builder: (_) => ForgotPasswordScreen(initialEmail: _emailCtrl.text.trim())));
    if (email != null && mounted) setState(() { _emailCtrl.text = email; _passCtrl.clear(); });
  }

  @override
  Widget build(BuildContext context) {
    final s = context.s;
    final words = s.welcomeBack.trim().split(' ');
    return Scaffold(
      body: AuthBackground(
        tagline: const ['Talk to Trusted', 'Professionals Anytime'],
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
                    logo: 'assets/images/logo.png',
                    title: words.length > 1 ? words.sublist(0, words.length - 1).join(' ') : s.welcomeBack,
                    accentTitle: words.length > 1 ? words.last : '',
                    subtitle: s.starsWaiting,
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
                    child: Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: [
                      Text(s.dontHaveAccount, style: TextStyle(color: context.clr.txtSecondary, fontSize: 14)),
                      TextButton(
                        onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const RegisterScreen())),
                        child: Text(s.signUp),
                      ),
                    ]),
                  ),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
