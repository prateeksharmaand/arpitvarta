import 'dart:io';
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../cubits/main_screen_cubit.dart';
import '../../providers/auth_provider.dart';
import '../../services/chat_crypto.dart';
import '../../services/socket_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/sliding_indexed_stack.dart';
import 'professional_dashboard_screen.dart';
import 'professional_live_screen.dart';
import 'professional_community_screen.dart';
import 'professional_chat_history_screen.dart';
import 'professional_pending_screen.dart';
import 'professional_consultations_screen.dart';
import 'professional_chat_screen.dart';
import '../../widgets/chat_pin_sheet.dart';
import '../../services/sound_service.dart';
import '../../utils/call_permissions.dart';
import 'professional_call_screen.dart';

class ProfessionalMainScreen extends StatefulWidget {
  const ProfessionalMainScreen({super.key});

  @override
  State<ProfessionalMainScreen> createState() => _ProfessionalMainScreenState();
}

class _ProfessionalMainScreenState extends State<ProfessionalMainScreen> with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  // App-wide listeners for incoming requests; persistent so a chat or call
  // screen closing (which removes its own listeners) never drops them.
  late Function(dynamic) _hRequest, _hStarted, _hEnded, _hRejected, _hIdentity;

  late final AnimationController _overlayCtrl;
  late final Animation<double> _overlayScale;
  late final Animation<double> _overlayFade;
  Timer? _heartbeatTimer;
  final _consultationsKey = ProfessionalConsultationsKey();
  late final MainScreenCubit _cubit;

  late final List<Widget> _screens;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _cubit = MainScreenCubit();
    _screens = [
      const ProfessionalDashboardScreen(),
      ProfessionalConsultationsScreen(key: _consultationsKey),
      const ProfessionalChatHistoryScreen(),
      const ProfessionalLiveScreen(),
      const ProfessionalCommunityScreen(),
    ];
    _overlayCtrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 350));
    SoundService.instance.load();
    // Set up / unlock encrypted chat once at start, so accepting a chat later is instant
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) ensureChatUnlocked(context);
    });
    _overlayScale = CurvedAnimation(parent: _overlayCtrl, curve: Curves.elasticOut);
    _overlayFade = CurvedAnimation(parent: _overlayCtrl, curve: Curves.easeOut);
    _setupSocket();
  }

  @override

  /// Back in the app (after sleep / background): reconnect at once and
  /// re-announce presence so users see this professional online again.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      final socket = SocketService.instance;
      if (socket.isConnected) {
        socket.emit('set_role', {'role': 'professional'});
      } else {
        socket.ensureConnected();
      }
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _heartbeatTimer?.cancel();
    _overlayCtrl.dispose();
    SocketService.instance.offHandler('new_consultation_request', _hRequest);
    SocketService.instance.offHandler('consultation_started', _hStarted);
    SocketService.instance.offHandler('consultation_ended', _hEnded);
    SocketService.instance.offHandler('consultation_rejected', _hRejected);
    SocketService.instance.offHandler('client_identity', _hIdentity);
    SoundService.instance.stopRinging();
    _cubit.close();
    super.dispose();
  }

  void _setupSocket() {
    final socket = SocketService.instance;
    socket.connect(role: 'professional');
    socket.on(
        'new_consultation_request',
        _hRequest = (data) {
          if (!mounted) return;
          final req = Map<String, dynamic>.from(data as Map);
          final id = req['consultation_id']?.toString();
          // The server re-sends waiting requests whenever the app comes back to the foreground
          // (e.g. after the camera / microphone permission prompt during Accept). The same request
          // again must not restart the ringtone or the popup animation.
          final sameAsShown = id != null && _cubit.state.incomingRequest?['consultation_id']?.toString() == id;
          if (sameAsShown || (id != null && _acceptingId == id)) {
            if (sameAsShown) _cubit.setIncomingRequest({..._cubit.state.incomingRequest!, ...req});
            return;
          }
          _cubit.setIncomingRequest(req);
          _overlayCtrl.forward(from: 0);
          _playRingtone(req['type']?.toString() ?? 'chat');
        });

    socket.on(
        'consultation_started',
        _hStarted = (data) {
          if (!mounted) return;
          _consultationsKey.refresh();
        });
    socket.on(
        'consultation_ended',
        _hEnded = (data) {
          if (!mounted) return;
          // The request that is ringing right now was cancelled by the user
          if (_dismissIfRinging(data, 'cancelled the request')) return;
          _cubit.setIndex(1);
          _consultationsKey.refresh();
        });
    socket.on(
        'consultation_rejected',
        _hRejected = (data) {
          if (!mounted) return;
          _dismissIfRinging(data, 'is no longer waiting');
        });

    // The client switched anonymous mode while waiting or on a call: show the new name
    socket.on(
        'client_identity',
        _hIdentity = (data) {
          if (!mounted || data is! Map) return;
          final id = data['consultation_id']?.toString();
          Map<String, dynamic>? renamed(Map<String, dynamic>? r) => r != null && r['consultation_id']?.toString() == id
              ? {...r, 'user': {...?(r['user'] as Map?), 'name': data['name']}}
              : null;
          final ringing = renamed(_cubit.state.incomingRequest);
          if (ringing != null) _cubit.setIncomingRequest(ringing);
          final call = renamed(_cubit.state.activeCall);
          if (call != null) _cubit.setActiveCall(call);
          _consultationsKey.refresh();
        });

    for (final e in {'new_consultation_request': _hRequest, 'consultation_started': _hStarted, 'consultation_ended': _hEnded, 'consultation_rejected': _hRejected, 'client_identity': _hIdentity}.entries) {
      socket.markPersistent(e.key, e.value);
    }

    _heartbeatTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      final socket = SocketService.instance;
      if (socket.isConnected) {
        socket.emit('set_role', {'role': 'professional'});
      } else {
        socket.ensureConnected(); // the connection died — bring it back
      }
    });
  }

  /// Stop ringing and close the incoming-request popup if [data] is about the
  /// request currently shown. Returns true when it was.
  bool _dismissIfRinging(dynamic data, String what) {
    final req = _cubit.state.incomingRequest;
    final id = data is Map ? data['consultation_id']?.toString() : null;
    if (req == null || id == null || req['consultation_id']?.toString() != id) return false;
    _stopRingtone();
    _cubit.clearIncomingRequest();
    _consultationsKey.refresh();
    final name = req['user']?['name']?.toString() ?? 'The user';
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$name $what')));
    return true;
  }

  // Ringtone + vibration chosen in Settings → Sounds & vibration
  Future<void> _playRingtone([String type = 'chat']) => SoundService.instance.startRinging(type);

  Future<void> _stopRingtone() => SoundService.instance.stopRinging();

  bool _accepting = false;

  bool _stillRinging(Map<String, dynamic> req) => _cubit.state.incomingRequest?['consultation_id']?.toString() == req['consultation_id']?.toString();

  /// Sends the accept and waits for the server: 'consultation_started' (go to the session),
  /// 'consultation_unavailable' (the user left / professional busy), or nothing within 12 s.
  Future<({bool ok, String? message})> _confirmAccept(String id) async {
    final done = Completer<({bool ok, String? message})>();
    void onStarted(dynamic d) {
      if (d is Map && d['consultation_id']?.toString() == id && !done.isCompleted) done.complete((ok: true, message: null));
    }

    void onGone(dynamic d) {
      if (d is Map && d['consultation_id']?.toString() == id && !done.isCompleted) done.complete((ok: false, message: d['message']?.toString()));
    }

    final socket = SocketService.instance;
    socket.on('consultation_started', onStarted);
    socket.on('consultation_unavailable', onGone);
    socket.ensureConnected();
    socket.acceptConsultation(id);
    try {
      // No answer (old server / lost event): open the session anyway, as before
      return await done.future.timeout(const Duration(seconds: 12), onTimeout: () => (ok: true, message: null));
    } finally {
      socket.offHandler('consultation_started', onStarted);
      socket.offHandler('consultation_unavailable', onGone);
    }
  }

  String? _acceptingId; // the request being accepted right now (its re-sends are ignored)

  Future<void> _acceptRequest(Map<String, dynamic> req) async {
    if (_accepting) return; // ignore double taps
    setState(() {
      _accepting = true;
      _acceptingId = req['consultation_id']?.toString();
    });
    try {
      await _doAccept(req);
    } finally {
      _stopRingtone(); // whatever happened, nothing should still ring for this request
      if (mounted) {
        setState(() {
          _accepting = false;
          _acceptingId = null;
        });
      }
    }
  }

  Future<void> _doAccept(Map<String, dynamic> req) async {
    _stopRingtone();
    final type = req['type'] ?? 'chat';
    final id = req['consultation_id'].toString();
    // Chats are end-to-end encrypted: unlock the chat key before accepting, so the user
    // isn't billed while the professional enters their PIN. Already unlocked → no server call.
    if (type == 'chat' && !ChatCrypto.instance.isReady && !await ensureChatUnlocked(context)) {
      if (mounted && _stillRinging(req)) _playRingtone('chat');
      return;
    }
    if (!mounted) return;
    // Calls need the microphone (and camera for video) before accepting,
    // otherwise the user is billed for a call that can't be heard or seen.
    if (type != 'chat' && !await ensureCallPermissions(context, video: type == 'video')) {
      if (mounted && _stillRinging(req)) _playRingtone(type.toString());
      return;
    }
    if (!mounted) return;
    // The user may have left while the PIN / permission prompt was open
    if (!_stillRinging(req)) {
      final name = req['user']?['name']?.toString() ?? 'The user';
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$name is no longer waiting')));
      return;
    }
    final result = await _confirmAccept(id);
    _stopRingtone();
    if (!mounted) return;
    if (_stillRinging(req)) req = _cubit.state.incomingRequest!; // the name may have changed meanwhile
    _cubit.clearIncomingRequest();
    if (!result.ok) {
      _consultationsKey.refresh();
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(result.message ?? 'This request is no longer available')));
      return;
    }

    if (type == 'chat') {
      Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => ProfessionalChatScreen(
              consultationId: req['consultation_id'],
              userName: req['user']?['name'] ?? 'User',
              userId: req['user']?['id']?.toString(),
            ),
          )).then((_) => _consultationsKey.refresh());
    } else {
      _cubit.setActiveCall(req);
    }
  }

  void _declineRequest(Map<String, dynamic> req) {
    _stopRingtone();
    SocketService.instance.rejectConsultation(req['consultation_id']);
    _cubit.clearIncomingRequest();
  }

  Future<bool> _onWillPop(int currentIndex) async {
    if (currentIndex != 0) {
      _cubit.setIndex(0);
      return false;
    }
    final shouldExit = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: context.clr.card,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text('Exit App', style: TextStyle(color: context.clr.txtPrimary)),
        content: Text('Are you sure you want to exit?', style: TextStyle(color: context.clr.txtSecondary)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text('Cancel', style: TextStyle(color: context.clr.txtSecondary))),
          ElevatedButton(onPressed: () => Navigator.pop(context, true), child: const Text('Exit')),
        ],
      ),
    );
    return shouldExit ?? false;
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final profile = auth.professionalProfile;

    if (profile != null && !profile.isApproved) {
      return const ProfessionalPendingScreen();
    }

    return BlocProvider.value(
      value: _cubit,
      child: BlocBuilder<MainScreenCubit, MainScreenState>(
        builder: (context, state) {
          return PopScope(
            canPop: false,
            onPopInvokedWithResult: (didPop, _) async {
              if (didPop) return;
              final canExit = await _onWillPop(state.currentIndex);
              if (canExit && context.mounted) Navigator.of(context).pop();
            },
            child: Stack(
              children: [
                Scaffold(
                  // Tabs slide in / out when switching (each keeps its state)
                  body: SlidingIndexedStack(index: state.currentIndex, children: _screens),
                  bottomNavigationBar: _buildBottomNav(context, state),
                ),
                if (state.incomingRequest != null) _buildIncomingRequestOverlay(context, state.incomingRequest!),
                if (state.activeCall != null)
                  ProfessionalCallScreen(
                    consultationId: state.activeCall!['consultation_id'],
                    userName: state.activeCall!['user']?['name'] ?? 'User',
                    type: state.activeCall!['type'] ?? 'voice',
                    onEnd: () => _cubit.clearActiveCall(),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }

  /// Floating pill bar (same design as the user app): a rounded white bar with a soft shadow,
  /// floating above the page; the open tab shows a light orange pill with its name.
  Widget _buildBottomNav(BuildContext context, MainScreenState state) {
    return Container(
      color: context.clr.bg, // page colour around the bar, so it reads as floating
      // Sits just above the home indicator: the bottom inset minus 14 px (34 → 20 on iPhones),
      // at least 8 px on phones without one
      child: Padding(
        // iOS: tuck into the home-indicator area (inset minus 14). Android: stay fully above the
        // system bar (3-button bar or gesture handle), so nothing is hidden behind it.
        padding: EdgeInsets.only(
          bottom: Platform.isIOS
              ? (MediaQuery.viewPaddingOf(context).bottom - 14).clamp(8.0, 40.0)
              : MediaQuery.viewPaddingOf(context).bottom + 8,
        ),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
            decoration: BoxDecoration(
              color: context.clr.surface,
              borderRadius: BorderRadius.circular(30),
              boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.10), blurRadius: 18, offset: const Offset(0, 6))],
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                _navItem(context, state, icon: Icons.dashboard_rounded, outline: Icons.dashboard_outlined, index: 0, label: 'Dashboard'),
                _navItem(context, state, icon: Icons.history_rounded, outline: Icons.history_rounded, index: 1, label: 'Sessions'),
                _navItem(context, state, icon: Icons.chat_bubble_rounded, outline: Icons.chat_bubble_outline_rounded, index: 2, label: 'Chats'),
                _navItem(context, state, icon: Icons.live_tv_rounded, outline: Icons.live_tv_outlined, index: 3, label: 'Live'),
                _navItem(context, state, icon: Icons.people_rounded, outline: Icons.people_outline_rounded, index: 4, label: 'Community'),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _navItem(BuildContext context, MainScreenState state, {required IconData icon, required IconData outline, required int index, required String label}) {
    final isSelected = index == state.currentIndex;
    // Red dot while a request is ringing
    final showBadge = state.incomingRequest != null && (index == 0 || index == 1);

    final item = Semantics(
      button: true,
      selected: isSelected,
      label: label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () {
          HapticFeedback.lightImpact();
          _cubit.setIndex(index);
          if (index == 1) _consultationsKey.refresh();
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
          padding: EdgeInsets.symmetric(horizontal: isSelected ? 14 : 10, vertical: 9),
          decoration: BoxDecoration(
            color: isSelected ? context.clr.accent.withValues(alpha: 0.14) : Colors.transparent,
            borderRadius: BorderRadius.circular(22),
          ),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Stack(clipBehavior: Clip.none, children: [
              Icon(isSelected ? icon : outline, color: isSelected ? context.clr.accent : context.clr.txtMuted, size: 22),
              if (showBadge)
                Positioned(
                  top: -2,
                  right: -3,
                  child: Container(
                    width: 9,
                    height: 9,
                    decoration: BoxDecoration(color: context.clr.error, shape: BoxShape.circle, border: Border.all(color: context.clr.surface, width: 1.5)),
                  ),
                ),
            ]),
            // The open tab's name slides in next to its icon
            Flexible(
              child: AnimatedSize(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOut,
                child: isSelected
                    ? Padding(
                        padding: const EdgeInsets.only(left: 6),
                        child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: context.clr.accent, fontSize: 12.5, fontWeight: FontWeight.w700)),
                      )
                    : const SizedBox.shrink(),
              ),
            ),
          ]),
        ),
      ),
    );
    // Only the open tab is flexible: the closed icons keep their size and the open tab takes
    // the rest, so its name fits (and shortens with "…" on very narrow phones).
    return isSelected ? Flexible(child: item) : item;
  }

  Widget _buildIncomingRequestOverlay(BuildContext context, Map<String, dynamic> req) {
    final type = req['type'] ?? 'chat';
    final rawName = req['user']?['name']?.toString() ?? 'User';
    final userName = rawName.split(' ').map((w) => w.isNotEmpty ? w[0].toUpperCase() + w.substring(1) : '').join(' ');
    final rate = req['rate'] ?? 0;

    IconData icon;
    switch (type) {
      case 'voice':
        icon = Icons.phone_rounded;
        break;
      case 'video':
        icon = Icons.videocam_rounded;
        break;
      default:
        icon = Icons.chat_bubble_rounded;
    }

    return Positioned.fill(
      child: FadeTransition(
        opacity: _overlayFade,
        child: Material(
          color: Colors.black.withValues(alpha: 0.7),
          child: Center(
            child: ScaleTransition(
              scale: _overlayScale,
              child: Container(
                margin: const EdgeInsets.all(32),
                padding: const EdgeInsets.all(32),
                decoration: BoxDecoration(
                  color: context.clr.surface,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: context.clr.accent.withValues(alpha: 0.4), width: 1.5),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 64,
                      height: 64,
                      decoration: BoxDecoration(color: context.clr.accent.withValues(alpha: 0.2), shape: BoxShape.circle),
                      child: Icon(icon, color: context.clr.accent, size: 28),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'Incoming ${type.toUpperCase()} Consultation',
                      style: TextStyle(color: context.clr.txtMuted, fontSize: 11, letterSpacing: 1),
                    ),
                    const SizedBox(height: 8),
                    Text(userName, style: TextStyle(color: context.clr.txtPrimary, fontSize: 22, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 4),
                    Text(
                        req['scheduled_session_id'] != null
                            ? 'Booked session · ${req['booked_minutes'] ?? ''} min (prepaid)'
                            : req['is_free'] == true ? 'Free session' : '₹$rate/min',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                            color: req['scheduled_session_id'] != null ? context.clr.success : context.clr.txtSecondary,
                            fontSize: 14,
                            fontWeight: FontWeight.w600)),
                    const SizedBox(height: 24),
                    Row(children: [
                      Expanded(
                        child: ElevatedButton.icon(
                          onPressed: _accepting ? null : () => _declineRequest(req),
                          icon: const Icon(Icons.close, size: 18),
                          label: const Text('Decline'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: context.clr.error.withValues(alpha: 0.2),
                            foregroundColor: context.clr.error,
                            side: BorderSide(color: context.clr.error.withValues(alpha: 0.5)),
                            elevation: 0,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: ElevatedButton.icon(
                          onPressed: _accepting ? null : () => _acceptRequest(req),
                          icon: _accepting ? SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: context.clr.success)) : const Icon(Icons.check, size: 18),
                          label: Text(_accepting ? 'Connecting…' : 'Accept'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: context.clr.success.withValues(alpha: 0.2),
                            foregroundColor: context.clr.success,
                            side: BorderSide(color: context.clr.success.withValues(alpha: 0.5)),
                            elevation: 0,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                        ),
                      ),
                    ]),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
