import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart' show defaultTargetPlatform;
import 'package:agora_rtc_engine/agora_rtc_engine.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:provider/provider.dart';
import '../../models/professional.dart';
import '../../providers/auth_provider.dart';
import '../../services/api_service.dart';
import '../../services/socket_service.dart';
import '../../theme/app_theme.dart';
import '../../utils/call_permissions.dart';
import '../../widgets/anonymous_button.dart';
import 'chat_history_screen.dart';

// Fallback only — the backend's /agora/token response carries the App ID it signed for
const String _agoraAppId = 'cfc5ddec9cdd48f09a301aba96991a25';

class CallScreen extends StatefulWidget {
  final Professional professional;
  final String callType; // 'voice' or 'video'
  final String? consultationId;

  const CallScreen({super.key, required this.professional, required this.callType, this.consultationId});

  @override
  State<CallScreen> createState() => _CallScreenState();
}

class _CallScreenState extends State<CallScreen> {
  int? _prepaidLeft; // seconds left in an already-paid call (advance session); null = pay per minute
  bool? _freeFromServer; // billing_tick says the session is free
  bool get _free => _freeFromServer ?? widget.professional.freeCalls;
  final SocketService _socket = SocketService.instance;

  RtcEngine? _engine;
  String? _consultationId;
  bool _isConnected = false;
  bool _isMuted = false;
  bool _isCameraOff = false;
  bool _isSpeakerOn = true;
  bool _isEnded = false;
  bool _dialogShown = false; // guard: show end dialog only once
  int _timerSeconds = 0;
  double _totalCharged = 0;
  int _remoteUid = 0;
  bool _remoteJoined = false;

  bool get _isVideo => widget.callType == 'video';

  @override
  void initState() {
    super.initState();
    _consultationId = widget.consultationId;
    WidgetsBinding.instance.addPostFrameCallback((_) => _start());
  }

  /// Microphone (and camera) must be allowed before the call is requested —
  /// otherwise the user would be billed for a call nobody can hear or see.
  Future<void> _start() async {
    if (!await ensureCallPermissions(context, video: _isVideo)) {
      if (!mounted) return;
      _isEnded = true; // nothing was requested
      Navigator.of(context).pop();
      return;
    }
    if (!mounted) return;
    _initSocket();
    // If consultationId already known (e.g. rejoining), start Agora immediately
    if (_consultationId != null) _initAgora(_consultationId!);
  }

  Future<void> _initAgora(String channelName) async {
    // Request permissions before initializing
    final perms = _isVideo
        ? [Permission.microphone, Permission.camera]
        : [Permission.microphone];
    final results = await perms.request();
    final denied = results.values.any((s) => s.isDenied || s.isPermanentlyDenied);
    if (denied) {
      // Without mic/camera the call can't happen: end it so the user isn't billed for silence
      _socket.endConsultation(channelName);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: const Text('Microphone/Camera permission required for calls. Allow it in Settings and try again.'), backgroundColor: context.clr.error),
        );
        Navigator.of(context).maybePop();
      }
      return;
    }

    try {
      final tokenData = await ApiService.getAgoraToken(channelName, uid: 2);
      final token = tokenData['data']?['token'] ?? tokenData['token'];
      final appId = (tokenData['app_id'] ?? tokenData['data']?['app_id'] ?? _agoraAppId) as String;

      _engine = createAgoraRtcEngine();
      await _engine!.initialize(RtcEngineContext(appId: appId));

      // Event handlers
      _engine!.registerEventHandler(RtcEngineEventHandler(
        // Call diagnostics (shown in device logs)
        onError: (err, msg) => debugPrint('[call] agora error $err $msg'),
        onConnectionStateChanged: (_, state, reason) => debugPrint('[call] connection $state ($reason)'),
        onLocalAudioStateChanged: (_, state, reason) => debugPrint('[call] local audio $state ($reason)'),
        onRemoteAudioStateChanged: (_, uid, state, reason, __) => debugPrint('[call] remote audio uid=$uid $state ($reason)'),
        onAudioRoutingChanged: (routing) => debugPrint('[call] audio route $routing'),
        onJoinChannelSuccess: (connection, elapsed) {
          debugPrint('[call] user joined channel');
          if (mounted) setState(() => _isConnected = true);
          // Force speakerphone — default for audio calls is earpiece
          _engine?.setEnableSpeakerphone(_isSpeakerOn);
        },
        // uids 900000–900999 are the call-transcription bots (backend
        // transcription.js), not the professional — never treat them as the peer,
        // otherwise a bot leaving would end the call.
        onUserJoined: (connection, remoteUid, elapsed) {
          if (remoteUid >= 900000 && remoteUid < 901000) return;
          if (mounted) setState(() { _remoteUid = remoteUid; _remoteJoined = true; });
        },
        onUserOffline: (connection, remoteUid, reason) {
          if (remoteUid >= 900000 && remoteUid < 901000) return;
          if (!mounted) return;
          setState(() { _remoteJoined = false; _isEnded = true; });
          if (!_dialogShown) _cleanup().then((_) => _showEndDialog({}));
        },
        onLeaveChannel: (connection, stats) {},
      ));

      await _engine!.enableAudio();
      if (_isVideo) {
        await _engine!.enableVideo();
        await _engine!.startPreview();
      }

      await _engine!.setClientRole(role: ClientRoleType.clientRoleBroadcaster);
      await _engine!.joinChannel(
        token: token ?? '',
        channelId: channelName,
        uid: 2,
        options: ChannelMediaOptions(
          channelProfile: ChannelProfileType.channelProfileCommunication,
          clientRoleType: ClientRoleType.clientRoleBroadcaster,
          publishMicrophoneTrack: true,
          publishCameraTrack: _isVideo,
          autoSubscribeAudio: true,
          autoSubscribeVideo: _isVideo,
        ),
      );
    } catch (e) {
      debugPrint('Agora init error: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Call connection failed: $e'), backgroundColor: context.clr.error),
        );
      }
    }
  }

  void _initSocket() {
    _socket.connect(
      onConnected: _consultationId == null ? _requestConsultation : null,
      // A reconnect drops the socket out of the call room — rejoin it (the
      // server also replies at once if the professional already hung up/declined)
      onReconnect: () { if (_consultationId != null && !_isEnded) _socket.joinConsultation(_consultationId!); },
    );

    _socket.on('consultation_queued', (data) {
      final id = data['consultation_id'] as String?;
      if (id == null) return;
      setState(() => _consultationId = id);
      // Join Agora now so we're ready when professional accepts
      _initAgora(id);
    });

    bool other(dynamic data) =>
        _consultationId != null && data is Map && data['consultation_id'] != null && data['consultation_id'] != _consultationId;

    _socket.on('consultation_started', (data) {
      if (other(data)) return;
      // Advance session: already paid — show the time left instead of a charge
      final prepaid = data is Map ? (data['prepaid_seconds'] as num?)?.toInt() : null;
      if (mounted) setState(() { _isConnected = true; if (prepaid != null) _prepaidLeft = prepaid; });
    });

    _socket.on('billing_tick', (data) {
      if (mounted) setState(() {
        _timerSeconds = data['seconds'];
        _totalCharged = (data['amount_charged'] as num?)?.toDouble() ?? _totalCharged;
        if (data['prepaid'] == true) _prepaidLeft = (data['seconds_left'] as num?)?.toInt() ?? _prepaidLeft;
        _freeFromServer = data['free'] == true;
      });
    });

    _socket.on('consultation_ended', (data) {
      if (!mounted || _isEnded || other(data)) return;
      setState(() => _isEnded = true);
      _cleanup().then((_) => _showEndDialog(data));
    });

    // Professional offline / this call type switched off / blocked / account on hold
    _socket.on('consultation_unavailable', (data) => _closeWithMessage(data is Map ? data['message'] as String? : null));
    _socket.on('consultation_rejected', (data) { if (!other(data)) _closeWithMessage('The professional declined the call.'); });
    _socket.on('insufficient_balance', (data) => _closeWithMessage('Insufficient balance. Required: ₹${data is Map ? data['required'] : ''}'));
  }

  Future<void> _closeWithMessage(String? message) async {
    if (!mounted || _isEnded) return;
    setState(() => _isEnded = true);
    await _cleanup();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(message ?? 'This call could not be started.'),
      backgroundColor: context.clr.error,
    ));
    Navigator.of(context).pop();
  }

  void _requestConsultation() {
    _socket.requestConsultation(widget.professional.id, widget.callType);
  }

  Future<void> _toggleMute() async {
    await _engine?.muteLocalAudioStream(!_isMuted);
    setState(() => _isMuted = !_isMuted);
  }

  Future<void> _toggleCamera() async {
    await _engine?.muteLocalVideoStream(!_isCameraOff);
    setState(() => _isCameraOff = !_isCameraOff);
  }

  Future<void> _toggleSpeaker() async {
    await _engine?.setEnableSpeakerphone(!_isSpeakerOn);
    setState(() => _isSpeakerOn = !_isSpeakerOn);
  }

  /// Ends the call, or cancels the request if it hasn't been confirmed yet,
  /// so the professional's incoming-call popup closes.
  void _endOrCancel() {
    if (_consultationId != null) {
      _socket.endConsultation(_consultationId!);
    } else {
      _socket.cancelRequest(widget.professional.id);
    }
  }

  Future<void> _endCall() async {
    if (_isEnded) return;
    setState(() => _isEnded = true);
    _endOrCancel();
    await _cleanup();
    await _showEndDialog({});
  }

  Future<void> _cleanup() async {
    await _engine?.leaveChannel();
    await _engine?.release();
    _engine = null;
  }

  Future<void> _showEndDialog(Map data) async {
    if (!mounted || _dialogShown) return;
    _dialogShown = true;

    final viewChats = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => AlertDialog(
        backgroundColor: context.clr.card,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Text('Call Ended', style: TextStyle(color: context.clr.txtPrimary)),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(_isVideo ? Icons.videocam_off : Icons.call_end, color: context.clr.error, size: 48),
          const SizedBox(height: 12),
          Text('Duration: ${_formatTime(_timerSeconds)}', style: TextStyle(color: context.clr.txtSecondary)),
          Text(_free ? 'Free session · no charge' : 'Total: ₹${_totalCharged.toStringAsFixed(2)}', style: TextStyle(color: context.clr.accent, fontSize: 18, fontWeight: FontWeight.bold)),
        ]),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text('Back', style: TextStyle(color: context.clr.txtMuted)),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('View Chats'),
          ),
        ],
      ),
    );

    if (!mounted) return;
    if (viewChats == true) {
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const ChatHistoryScreen()));
    } else {
      Navigator.of(context).pop();
    }
  }

  String _formatTime(int s) => '${(s ~/ 60).toString().padLeft(2, '0')}:${(s % 60).toString().padLeft(2, '0')}';

  @override
  void dispose() {
    // Left with the back button / gesture: stop the request or call too
    if (!_isEnded) _endOrCancel();
    _cleanup();
    _socket.off('consultation_queued');
    _socket.off('consultation_started');
    _socket.off('billing_tick');
    _socket.off('consultation_ended');
    _socket.off('consultation_unavailable');
    _socket.off('consultation_rejected');
    _socket.off('insufficient_balance');
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.clr.mediaBg,
      body: Stack(children: [
        // Remote video / voice background
        if (_isVideo && _remoteJoined && _engine != null && !_isEnded)
          Positioned.fill(child: AgoraVideoView(
            controller: VideoViewController.remote(
              // iOS: render into Flutter so the call controls stay on top of the video
              useFlutterTexture: defaultTargetPlatform == TargetPlatform.iOS,
              rtcEngine: _engine!,
              canvas: VideoCanvas(uid: _remoteUid),
              connection: RtcConnection(channelId: _consultationId ?? widget.professional.id),
            ),
          ))
        else
          _buildVoiceBackground(),

        // Local video PiP (video call only)
        if (_isVideo && _engine != null && !_isEnded)
          Positioned(top: MediaQuery.paddingOf(context).top + 12, right: 16, child: Container(
            width: 100, height: 140,
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: context.clr.accent.withValues(alpha: 0.5))),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: _isCameraOff
                  ? Container(color: context.clr.mediaBg, child: Icon(Icons.videocam_off, color: context.clr.onMedia.withValues(alpha: 0.54)))
                  : AgoraVideoView(
                      controller: VideoViewController(
                        // iOS: render into Flutter so the call controls stay on top of the video
                        useFlutterTexture: defaultTargetPlatform == TargetPlatform.iOS,
                        rtcEngine: _engine!,
                        canvas: const VideoCanvas(uid: 0),
                      ),
                    ),
            ),
          )),

        // Top bar
        Positioned(top: 0, left: 0, right: 0, child: SafeArea(child: _buildTopBar())),

        // Bottom controls
        Positioned(bottom: 0, left: 0, right: 0, child: _buildControls()),
      ]),
    );
  }

  Widget _buildVoiceBackground() {
    return Container(
      decoration: BoxDecoration(
        gradient: RadialGradient(center: Alignment.topCenter, radius: 1.5, colors: [context.clr.surface, context.clr.bg]),
      ),
      child: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
        CircleAvatar(
          radius: 70,
          backgroundImage: widget.professional.avatarUrl != null ? NetworkImage(widget.professional.avatarUrl!) : null,
          backgroundColor: context.clr.accent.withValues(alpha: 0.2),
          child: widget.professional.avatarUrl == null
              ? Text(widget.professional.displayName[0], style: TextStyle(fontSize: 56, color: context.clr.accent, fontWeight: FontWeight.bold))
              : null,
        ),
        const SizedBox(height: 24),
        Text(widget.professional.displayName, style: TextStyle(color: context.clr.onMedia, fontSize: 22, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        Text(_isConnected ? _formatTime(_timerSeconds) : 'Connecting…', style: TextStyle(color: context.clr.txtSecondary, fontSize: 16)),
        if (_isConnected) ...[
          const SizedBox(height: 8),
          Text(_prepaidLeft != null ? 'Prepaid · ${_formatTime(_prepaidLeft!)} left' : _free ? 'Free session' : '₹${_totalCharged.toStringAsFixed(2)} charged',
              style: TextStyle(color: context.clr.accent, fontSize: 13)),
        ],
      ])),
    );
  }

  Widget _buildTopBar() {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Row(children: [
        GestureDetector(
          onTap: () {
            if (_isEnded) {
              Navigator.of(context).pop();
            } else {
              _endCall();
            }
          },
          child: Container(padding: EdgeInsets.all(8), decoration: BoxDecoration(color: context.clr.mediaScrim.withValues(alpha: 0.26), shape: BoxShape.circle), child: Icon(Icons.arrow_back_ios, color: context.clr.onMedia, size: 18)),
        ),
        const Spacer(),
        if (_isConnected)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(color: context.clr.mediaScrim.withValues(alpha: 0.38), borderRadius: BorderRadius.circular(20)),
            child: Row(children: [
              Icon(Icons.timer, color: context.clr.accent, size: 14),
              const SizedBox(width: 4),
              Text(_formatTime(_timerSeconds), style: TextStyle(color: context.clr.onMedia, fontSize: 14, fontWeight: FontWeight.bold)),
            ]),
          ),
      ]),
    );
  }

  bool _anonSaving = false;

  Future<void> _toggleAnonymous() async {
    if (_anonSaving) return;
    _anonSaving = true;
    await toggleAnonymousInSession(context, widget.professional.displayName);
    _anonSaving = false;
  }

  Widget _buildControls() {
    final anonymous = context.watch<AuthProvider>().user?.anonymousMode ?? false;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (_isConnected)
            Container(
              margin: const EdgeInsets.only(bottom: 16),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              decoration: BoxDecoration(color: context.clr.mediaScrim.withValues(alpha: 0.38), borderRadius: BorderRadius.circular(20)),
              child: Text(
                _prepaidLeft != null ? 'Prepaid session' : _free ? 'Free session' : '₹${_isVideo ? widget.professional.perMinuteRateVideo.toInt() : widget.professional.perMinuteRateCall.toInt()}/min',
                style: TextStyle(color: context.clr.accent, fontWeight: FontWeight.bold),
              ),
            ),
          Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
            _ctrlBtn(Icons.mic_off, 'Mute', _isMuted, _toggleMute),
            if (_isVideo) _ctrlBtn(Icons.videocam_off, 'Camera', _isCameraOff, _toggleCamera),
            _ctrlBtn(Icons.volume_up, 'Speaker', !_isSpeakerOn, _toggleSpeaker),
            _ctrlBtn(anonymous ? Icons.visibility_off_rounded : Icons.visibility_outlined, 'Anonymous', anonymous, _toggleAnonymous),
            GestureDetector(
              onTap: _endCall,
              child: Column(children: [
                Container(width: 64, height: 64, decoration: BoxDecoration(color: context.clr.error, shape: BoxShape.circle), child: Icon(Icons.call_end, color: context.clr.onMedia, size: 28)),
                const SizedBox(height: 6),
                Text('End', style: TextStyle(color: context.clr.onMedia, fontSize: 11)),
              ]),
            ),
          ]),
        ]),
      ),
    );
  }

  Widget _ctrlBtn(IconData icon, String label, bool isActive, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Column(children: [
        Container(
          width: 56, height: 56,
          decoration: BoxDecoration(color: isActive ? context.clr.accent.withValues(alpha: 0.8) : context.clr.onMedia.withValues(alpha: 0.12), shape: BoxShape.circle),
          child: Icon(icon, color: context.clr.onMedia, size: 24),
        ),
        const SizedBox(height: 6),
        Text(label, style: TextStyle(color: context.clr.onMedia.withValues(alpha: 0.70), fontSize: 11)),
      ]),
    );
  }
}
