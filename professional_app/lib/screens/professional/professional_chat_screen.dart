import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shimmer/shimmer.dart';
import '../../cubits/chat_cubit.dart';
import '../../services/socket_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/secure_chat_notice.dart';
import '../../widgets/chat_pin_sheet.dart';
import '../../widgets/encrypted_image.dart';
import '../../widgets/voice_note.dart';
import '../../services/chat_tools_service.dart';
import '../../providers/auth_provider.dart';
import '../../services/sound_service.dart';
import '../../utils/block_user.dart';
import '../../utils/contact_filter.dart';
import '../../widgets/contact_request.dart';

class ProfessionalChatScreen extends StatefulWidget {
  final String consultationId;
  final String userName;
  final String? userId;

  const ProfessionalChatScreen({super.key, required this.consultationId, required this.userName, this.userId});

  @override
  State<ProfessionalChatScreen> createState() => _ProfessionalChatScreenState();
}

class _ProfessionalChatScreenState extends State<ProfessionalChatScreen> {
  late String _userName = widget.userName; // changes if the client switches anonymous mode
  bool _prepaid = false; // an advance (already paid) session: no per-minute earnings
  final _ctrl = TextEditingController();
  final _recorder = VoiceRecorder();
  final _scroll = ScrollController();
  late final ChatCubit _cubit;
  CameraDevice _cameraDevice = CameraDevice.front;

  @override
  void initState() {
    super.initState();
    _cubit = ChatCubit(consultationId: widget.consultationId, userId: widget.userId);
    WidgetsBinding.instance.addPostFrameCallback((_) => _start());
  }

  /// Chats are end-to-end encrypted: make sure this device has the chat key
  /// (asking for the chat PIN if needed) before loading and sending messages.
  Future<void> _start() async {
    final ok = await ensureChatUnlocked(context);
    if (!mounted) return;
    if (!ok) {
      Navigator.of(context).pop();
      return;
    }
    _setupSocket();
    await _cubit.loadHistory();
    if (mounted) setState(() {});
    _scrollBottom();
    _sendWelcomeIfNeeded();
  }

  /// Sends the professional's saved welcome message once, as soon as the chat
  /// starts (Settings → Welcome & saved replies).
  Future<void> _sendWelcomeIfNeeded() async {
    try {
      final tools = await ChatToolsService.instance.load();
      if (!mounted || !tools.welcomeEnabled || tools.welcomeMessage.trim().isEmpty) return;
      if (_cubit.state.isEnded || _cubit.professionalHasSpoken) return;
      final proName = context.read<AuthProvider>().professionalProfile?.displayName ?? '';
      final text = ChatToolsService.fillWelcome(tools.welcomeMessage, userName: _userName, professionalName: proName);
      if (ContactFilter.detect(text).isNotEmpty) return; // never auto-send contact details
      _cubit.sendTextMessage(text);
      _scrollBottom();
    } catch (_) {}
  }

  /// Saved-reply picker: tap a saved reply to send it to the user.
  Future<void> _showSavedReplies() async {
    if (_cubit.state.isEnded) return;
    List<SavedReply> savedReplies;
    try {
      savedReplies = (await ChatToolsService.instance.load(force: true)).savedReplies;
    } catch (e) {
      _showRuleSnack('Could not load saved replies: $e');
      return;
    }
    if (!mounted) return;
    final picked = await showModalBottomSheet<SavedReply>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.clr.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.7),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 4),
              child: Text('Send a saved reply', style: TextStyle(color: ctx.clr.txtPrimary, fontSize: 18, fontWeight: FontWeight.bold)),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
              child: Text('Tap one to send it to $_userName.', style: TextStyle(color: ctx.clr.txtMuted, fontSize: 12)),
            ),
            if (savedReplies.isEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                child: Text('No saved replies yet. Add them in Profile → Settings → Welcome & saved replies.',
                    style: TextStyle(color: ctx.clr.txtSecondary, height: 1.4)),
              )
            else
              Flexible(
                child: ListView.separated(
                  shrinkWrap: true,
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                  itemCount: savedReplies.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (_, i) {
                    final r = savedReplies[i];
                    return InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: () => Navigator.pop(ctx, r),
                      child: Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(color: ctx.clr.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: ctx.clr.border)),
                        child: Row(children: [
                          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(r.title, style: TextStyle(color: ctx.clr.txtPrimary, fontWeight: FontWeight.w600)),
                            const SizedBox(height: 4),
                            Text(r.body, maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(color: ctx.clr.txtMuted, fontSize: 12, height: 1.35)),
                          ])),
                          const SizedBox(width: 8),
                          Icon(Icons.send_rounded, color: ctx.clr.accent, size: 20),
                        ]),
                      ),
                    );
                  },
                ),
              ),
          ]),
        ),
      ),
    );
    if (picked == null || !mounted) return;
    final text = '🌿 ${picked.title}\n\n${picked.body}';
    final detected = ContactFilter.detect(text);
    if (detected.isNotEmpty) {
      _showRuleSnack(ContactFilter.blockedMessage(detected));
      return;
    }
    _cubit.sendTextMessage(text);
    _scrollBottom();
  }

  @override
  void dispose() {
    SocketService.instance.off('new_message');
    SocketService.instance.off('billing_tick');
    SocketService.instance.off('peer_typing');
    SocketService.instance.off('consultation_ended');
    SocketService.instance.off('message_blocked');
    SocketService.instance.off('contact_error');
    SocketService.instance.off('e2e_key_stale');
    SocketService.instance.offHandler('client_identity', _onIdentity);
    _recorder.dispose();
    _ctrl.dispose();
    _scroll.dispose();
    _cubit.close();
    super.dispose();
  }

  void _onIdentity(dynamic data) {
    if (!mounted || data is! Map || data['consultation_id'] != widget.consultationId) return;
    final name = data['name']?.toString() ?? '';
    if (name.isNotEmpty) setState(() => _userName = name);
  }

  void _setupSocket() {
    final socket = SocketService.instance;
    socket.joinConsultation(widget.consultationId);
    socket.on('client_identity', _onIdentity);
    socket.on('new_message', (data) {
      if (!mounted) return;
      final msg = Map<String, dynamic>.from(data as Map);
      final type = msg['message_type'] ?? msg['type'];
      // Own messages are shown when sent — except contact requests, which only the server creates
      if (msg['sender_type'] == 'professional' && type != 'contact_request') return;
      final normalized = {...msg, 'type': msg['message_type'] ?? msg['type'] ?? 'text'};
      _cubit.addMessage(normalized);
      SoundService.instance.playMessage(); // Settings → Sounds & vibration
      _scrollBottom();
    });
    socket.on('billing_tick', (data) {
      if (data is Map && data['prepaid'] == true) _prepaid = true; // booked session: paid upfront
      if (!mounted) return;
      final d = Map<String, dynamic>.from(data as Map);
      _cubit.updateBillingTick(d['seconds'] ?? _cubit.state.elapsed);
    });
    socket.on('peer_typing', (data) {
      if (!mounted) return;
      _cubit.setPeerTyping((data as Map)['is_typing'] == true);
    });
    socket.on('e2e_key_stale', (_) async {
      await _cubit.onKeyStale();
      if (mounted) setState(() {});
    });
    socket.on('contact_error', (data) {
      if (!mounted) return;
      _showRuleSnack((data is Map ? data['message'] : null) as String? ?? 'Could not send the request.');
    });
    socket.on('message_blocked', (data) {
      if (!mounted) return;
      _showRuleSnack((data is Map ? data['message'] : null) as String? ?? 'Message not sent.');
    });
    socket.on('consultation_ended', (data) {
      if (!mounted) return;
      if (data is Map && data['consultation_id'] != null && data['consultation_id'] != widget.consultationId) return;
      final alreadyEnded = _cubit.state.isEnded;
      _cubit.setEnded();
      if (!alreadyEnded) {
        final d = Map<String, dynamic>.from(data as Map);
        _showEndDialog(d);
        Future.delayed(const Duration(seconds: 6), () {
          if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
        });
      }
    });
  }

  void _showEndDialog(Map<String, dynamic> data) {
    final duration = data['duration'] ?? _cubit.state.elapsed;
    final total = double.tryParse(data['total_amount']?.toString() ?? '0') ?? 0;
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => AlertDialog(
        backgroundColor: context.clr.card,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Text('Session Ended', style: TextStyle(color: context.clr.txtPrimary)),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.check_circle_outline, color: context.clr.success, size: 48),
          const SizedBox(height: 12),
          Text('Duration: ${_formatTime(duration is int ? duration : (duration as num).toInt())}',
              style: TextStyle(color: context.clr.txtSecondary)),
          const SizedBox(height: 4),
          // Booked (prepaid) session: the earning is the booking's share, added when it completes
          Text(_prepaid ? 'Prepaid booking — your earning is added when the booking completes' : 'Earned: ₹${(total * 0.8).toStringAsFixed(2)}',
              textAlign: TextAlign.center,
              style: TextStyle(color: context.clr.success, fontSize: _prepaid ? 14 : 18, fontWeight: FontWeight.bold)),
        ]),
        actions: [
          ElevatedButton(
            onPressed: () => Navigator.of(context).popUntil((r) => r.isFirst),
            child: const Text('Done'),
          ),
        ],
      ),
    );
  }

  void _scrollBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.animateTo(_scroll.position.maxScrollExtent,
            duration: const Duration(milliseconds: 200), curve: Curves.easeOut);
      }
    });
  }

  void _showRuleSnack(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message), backgroundColor: context.clr.error, duration: const Duration(seconds: 4)));
  }

  Future<void> _blockUser() async {
    final userId = widget.userId;
    if (userId == null) return;
    final blocked = await confirmAndBlockUser(context, userId: userId, userName: _userName);
    if (blocked && mounted && !_cubit.state.isEnded) {
      _cubit.setEnded();
      SocketService.instance.professionalEndConsultation(widget.consultationId);
      Future.delayed(const Duration(milliseconds: 600), () {
        if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
      });
    }
  }

  void _sendMessage() {
    final text = _ctrl.text.trim();
    if (text.isEmpty || _cubit.state.isEnded) return;
    // Phone numbers / email addresses may not be shared in chat
    final detected = ContactFilter.detect(text);
    if (detected.isNotEmpty) {
      _showRuleSnack(ContactFilter.blockedMessage(detected));
      // The server can't read encrypted chats, so the app reports the attempt itself
      SocketService.instance.emit('report_blocked_message', {'consultation_id': widget.consultationId, 'detected': detected, 'content': text});
      return;
    }
    _cubit.sendTextMessage(text);
    _ctrl.clear();
    _scrollBottom();
  }

  Future<void> _requestContact() async {
    if (_cubit.state.isEnded) return;
    final fields = await pickContactFields(context);
    if (fields == null || fields.isEmpty || !mounted) return;
    SocketService.instance.emit('request_contact', {'consultation_id': widget.consultationId, 'fields': fields});
  }

  void _showImageOptions() {
    if (_cubit.state.isEnded) return;
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) => SafeArea(
        child: StatefulBuilder(
          builder: (ctx, setSheet) => Padding(
            padding: const EdgeInsets.symmetric(vertical: 20, horizontal: 16),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(color: Colors.grey[300], borderRadius: BorderRadius.circular(2))),
              const Text('Send', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
              const SizedBox(height: 16),
              ListTile(
                leading: CircleAvatar(backgroundColor: context.clr.accent, child: const Icon(Icons.photo_library, color: Colors.white)),
                title: const Text('Choose from Gallery'),
                onTap: () { Navigator.pop(context); _pickAndSendImage(ImageSource.gallery); },
              ),
              ListTile(
                leading: CircleAvatar(
                  backgroundColor: context.clr.accent,
                  child: Icon(_cameraDevice == CameraDevice.front ? Icons.camera_front : Icons.camera_rear, color: Colors.white),
                ),
                title: Text(_cameraDevice == CameraDevice.front ? 'Take Selfie (Front Camera)' : 'Take Photo (Rear Camera)'),
                trailing: IconButton(
                  tooltip: 'Switch Camera',
                  icon: Icon(Icons.switch_camera, color: context.clr.accent),
                  onPressed: () {
                    setSheet(() => _cameraDevice = _cameraDevice == CameraDevice.front ? CameraDevice.rear : CameraDevice.front);
                    setState(() {});
                  },
                ),
                onTap: () { Navigator.pop(context); _pickAndSendImage(ImageSource.camera); },
              ),
              ListTile(
                leading: CircleAvatar(backgroundColor: context.clr.accent, child: const Icon(Icons.contact_phone_outlined, color: Colors.white)),
                title: const Text('Request contact details'),
                subtitle: const Text('Ask the client for their phone number or email'),
                onTap: () { Navigator.pop(context); _requestContact(); },
              ),
            ]),
          ),
        ),
      ),
    );
  }

  Future<void> _pickAndSendImage(ImageSource source) async {
    final picked = await ImagePicker().pickImage(
      source: source,
      preferredCameraDevice: source == ImageSource.camera ? _cameraDevice : CameraDevice.rear,
      imageQuality: 80,
    );
    if (picked == null || !mounted) return;
    await _cubit.uploadAndSendImage(File(picked.path));
    _scrollBottom();
  }

  void _openFullscreen(String url) {
    Navigator.push(context, MaterialPageRoute(builder: (_) => _FullscreenImageScreen(url: url)));
  }

  void _endConsultation() {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: context.clr.card,
        title: Text('End Consultation', style: TextStyle(color: context.clr.txtPrimary)),
        content: Text('Are you sure you want to end this consultation?', style: TextStyle(color: context.clr.txtSecondary)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text('Cancel', style: TextStyle(color: context.clr.txtSecondary))),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(context);
              if (!_cubit.state.isEnded) {
                _cubit.setEnded();
                SocketService.instance.professionalEndConsultation(widget.consultationId);
                Future.delayed(const Duration(milliseconds: 300), () {
                  if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
                });
              }
            },
            child: const Text('End'),
          ),
        ],
      ),
    );
  }

  String _formatTime(int seconds) {
    final m = seconds ~/ 60;
    final s = seconds % 60;
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider.value(
      value: _cubit,
      child: BlocBuilder<ChatCubit, ChatState>(
        builder: (context, state) {
          return Scaffold(
            appBar: AppBar(
              backgroundColor: context.clr.surface,
              titleSpacing: 0,
              title: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _userName.split(' ').map((w) => w.isEmpty ? '' : '${w[0].toUpperCase()}${w.substring(1).toLowerCase()}').join(' '),
                    style: TextStyle(color: context.clr.txtPrimary, fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  if (state.elapsed > 0)
                    Text('Duration: ${_formatTime(state.elapsed)}', style: TextStyle(color: context.clr.accent, fontSize: 12)),
                ],
              ),
              actions: [
                TextButton.icon(
                  onPressed: _endConsultation,
                  icon: Icon(Icons.call_end, color: context.clr.error, size: 18),
                  label: Text('End', style: TextStyle(color: context.clr.error)),
                ),
                if (widget.userId != null)
                  PopupMenuButton<String>(
                    icon: Icon(Icons.more_vert, color: context.clr.txtPrimary),
                    color: context.clr.card,
                    onSelected: (v) {
                      if (v == 'block') _blockUser();
                      if (v == 'contact') _requestContact();
                    },
                    itemBuilder: (_) => [
                      if (!state.isEnded)
                        PopupMenuItem(
                          value: 'contact',
                          child: Row(children: [
                            Icon(Icons.contact_phone_outlined, color: context.clr.txtPrimary, size: 18),
                            const SizedBox(width: 10),
                            Text('Request contact details', style: TextStyle(color: context.clr.txtPrimary)),
                          ]),
                        ),
                      PopupMenuItem(
                        value: 'block',
                        child: Row(children: [
                          Icon(Icons.block, color: context.clr.error, size: 18),
                          const SizedBox(width: 10),
                          Text('Block user', style: TextStyle(color: context.clr.error)),
                        ]),
                      ),
                    ],
                  ),
              ],
            ),
            body: Column(
              children: [
                Expanded(
                  child: state.isEnded
                      ? Center(child: Text('Session ended', style: TextStyle(color: context.clr.txtMuted)))
                      : state.loading
                      ? _buildShimmer(context)
                      : state.messages.isEmpty
                          ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                              SecureChatNotice(endToEnd: _cubit.peerKey != null),
                              Text('No messages yet', style: TextStyle(color: context.clr.txtMuted)),
                            ]))
                          : ListView.builder(
                              controller: _scroll,
                              padding: const EdgeInsets.all(16),
                              itemCount: state.messages.length + 1,
                              itemBuilder: (_, i) {
                                if (i == 0) return SecureChatNotice(endToEnd: _cubit.peerKey != null);
                                final m = state.messages[i - 1];
                                return _AnimatedBubble(
                                  key: ValueKey(m['id'] ?? m['created_at'] ?? i),
                                  child: _buildMessage(context, m),
                                );
                              },
                            ),
                ),
                if (state.isPeerTyping) _buildTypingIndicator(context),
                if (!state.isEnded) _buildInput(context),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildShimmer(BuildContext context) {
    return Shimmer.fromColors(
      baseColor: context.clr.card,
      highlightColor: context.clr.surface,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: 8,
        itemBuilder: (_, i) {
          final isMe = i % 3 != 0;
          final width = (i % 3 == 0 ? 200.0 : i % 3 == 1 ? 140.0 : 240.0);
          return Align(
            alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
            child: Container(
              margin: const EdgeInsets.only(bottom: 10),
              width: width,
              height: 38,
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.only(
                  topLeft: const Radius.circular(16),
                  topRight: const Radius.circular(16),
                  bottomLeft: Radius.circular(isMe ? 16 : 4),
                  bottomRight: Radius.circular(isMe ? 4 : 16),
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildMessage(BuildContext context, Map<String, dynamic> msg) {
    final senderType = msg['sender_type'] ?? msg['sender_role'] ?? '';
    if (senderType == 'system') {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Center(child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
          decoration: BoxDecoration(color: context.clr.surface, borderRadius: BorderRadius.circular(20)),
          child: Text(msg['content'] ?? msg['message'] ?? '', style: TextStyle(color: context.clr.txtMuted, fontSize: 12), textAlign: TextAlign.center),
        )),
      );
    }
    final isMe = senderType == 'professional';
    final msgType = msg['type'] ?? 'text';
    final isImage = msgType == 'image';
    final isE2eImage = msgType == 'e2e_image';
    final isUploading = msgType == 'image_uploading';
    final created = DateTime.tryParse((msg['created_at'] ?? '').toString())?.toLocal();
    final borderRadius = BorderRadius.only(
      topLeft: const Radius.circular(16),
      topRight: const Radius.circular(16),
      bottomLeft: Radius.circular(isMe ? 16 : 4),
      bottomRight: Radius.circular(isMe ? 4 : 16),
    );

    Widget content;
    if (msgType == 'contact_request') {
      final body = contactBody(msg['content'] ?? msg['message']);
      final answered = _cubit.state.messages.any((m) =>
          (m['type'] ?? m['message_type']) == 'contact_share' && contactBody(m['content'] ?? m['message'])['rid'] == body['rid']);
      content = ContactRequestCard(body: body, answered: answered);
    } else if (msgType == 'contact_share') {
      content = ContactShareCard(body: contactBody(msg['content'] ?? msg['message']));
    } else if (msgType == 'e2e_audio' || msgType == 'audio') {
      content = VoiceNoteBubble(
        payloadJson: msgType == 'e2e_audio' ? (msg['content'] ?? msg['message']) as String? : null,
        url: msgType == 'audio' ? (msg['content'] ?? msg['message']) as String? : null,
        mine: isMe,
        time: created,
      );
    } else if (msgType == 'audio_uploading') {
      content = Container(
        width: 200, height: 52,
        decoration: BoxDecoration(color: context.clr.accent, borderRadius: borderRadius),
        child: const Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          SizedBox(width: 16, height: 16, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2)),
          SizedBox(width: 10),
          Text('Sending voice note…', style: TextStyle(color: Colors.white, fontSize: 12)),
        ]),
      );
    } else if (isUploading) {
      content = Container(
        width: 180, height: 140,
        decoration: BoxDecoration(color: isMe ? context.clr.accent : context.clr.card, borderRadius: borderRadius),
        child: const Center(child: CircularProgressIndicator(strokeWidth: 2)),
      );
    } else if (isE2eImage) {
      content = EncryptedImage(payloadJson: (msg['content'] ?? msg['message'] ?? '') as String, borderRadius: borderRadius);
    } else if (isImage) {
      final url = msg['content'] ?? msg['message'] ?? '';
      content = GestureDetector(
        onTap: () => _openFullscreen(url),
        child: ClipRRect(
          borderRadius: borderRadius,
          child: Image.network(
            url, width: 200, height: 160, fit: BoxFit.cover,
            loadingBuilder: (_, child, progress) => progress == null
                ? child
                : Container(width: 200, height: 160, color: context.clr.card,
                    child: const Center(child: CircularProgressIndicator(strokeWidth: 2))),
            errorBuilder: (_, __, ___) => Container(
              width: 200, height: 80,
              decoration: BoxDecoration(color: context.clr.card, borderRadius: borderRadius),
              child: Icon(Icons.broken_image, color: context.clr.txtMuted),
            ),
          ),
        ),
      );
    } else {
      content = Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.72),
        decoration: BoxDecoration(color: isMe ? context.clr.accent : context.clr.card, borderRadius: borderRadius),
        child: Text(msg['content'] ?? msg['message'] ?? '', style: TextStyle(color: isMe ? Colors.white : context.clr.txtPrimary, fontSize: 14)),
      );
    }

    final senderName = isMe
        ? 'You'
        : _userName.split(' ').map((w) => w.isEmpty ? '' : '${w[0].toUpperCase()}${w.substring(1).toLowerCase()}').join(' ');

    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(
        crossAxisAlignment: isMe ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          Padding(
            padding: EdgeInsets.only(left: isMe ? 0 : 4, right: isMe ? 4 : 0, bottom: 3),
            child: Text(senderName, style: TextStyle(color: context.clr.txtMuted, fontSize: 11, fontWeight: FontWeight.w500)),
          ),
          Align(
            alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
            child: content,
          ),
        ],
      ),
    );
  }

  Widget _buildTypingIndicator(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
      child: Row(children: [
        CircleAvatar(
          radius: 12,
          backgroundColor: context.clr.accent.withValues(alpha: 0.2),
          child: Text(_userName[0].toUpperCase(), style: TextStyle(color: context.clr.accent, fontSize: 10)),
        ),
        const SizedBox(width: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(18)),
          child: Row(children: List.generate(3, (i) => Container(
            margin: EdgeInsets.only(right: i < 2 ? 3 : 0),
            width: 6, height: 6,
            decoration: BoxDecoration(color: context.clr.txtMuted, shape: BoxShape.circle),
          ))),
        ),
      ]),
    );
  }

  Widget _buildInput(BuildContext context) {
    return Container(
      padding: EdgeInsets.only(left: 8, right: 16, top: 12, bottom: MediaQuery.of(context).padding.bottom + 12),
      color: context.clr.surface,
      child: AnimatedBuilder(animation: _recorder, builder: (context, _) => _recorder.isRecording
          ? VoiceRecordingBar(recorder: _recorder, onCancel: _recorder.cancel, onSend: _sendRecording)
          : Row(children: [
        IconButton(
          icon: Icon(Icons.add_circle_outline, color: context.clr.txtMuted),
          onPressed: _showImageOptions,
        ),
        IconButton(
          tooltip: 'Send a saved reply',
          icon: Icon(Icons.quickreply_outlined, color: context.clr.accent),
          onPressed: _showSavedReplies,
        ),
        Expanded(
          child: TextField(
            controller: _ctrl,
            style: TextStyle(color: context.clr.txtPrimary),
            decoration: InputDecoration(
              hintText: 'Type a message…',
              hintStyle: TextStyle(color: context.clr.txtMuted),
              filled: true,
              fillColor: context.clr.card,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: BorderSide.none),
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            ),
            onChanged: (v) {
              v.isNotEmpty
                  ? SocketService.instance.sendTypingStart(widget.consultationId)
                  : SocketService.instance.sendTypingStop(widget.consultationId);
            },
            onSubmitted: (_) => _sendMessage(),
          ),
        ),
        const SizedBox(width: 8),
        ValueListenableBuilder<TextEditingValue>(
          valueListenable: _ctrl,
          builder: (context, v, _) {
            final voice = v.text.trim().isEmpty; // empty box: the button records a voice note
            return GestureDetector(
              onTap: voice ? _startRecording : _sendMessage,
              child: Container(
                width: 44, height: 44,
                decoration: BoxDecoration(color: context.clr.accent, shape: BoxShape.circle),
                child: Icon(voice ? Icons.mic_rounded : Icons.send_rounded, color: Colors.white, size: 20),
              ),
            );
          },
        ),
      ])),
    );
  }

  Future<void> _startRecording() async {
    final ok = await _recorder.start(onMaxReached: _sendRecording);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Allow microphone access in Settings to send voice notes.')));
    }
  }

  Future<void> _sendRecording() async {
    final rec = await _recorder.stop();
    if (rec == null) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Hold on a little longer to record a voice note.'), duration: Duration(seconds: 2)));
      return;
    }
    _cubit.uploadAndSendVoiceNote(rec.file, rec.durationMs);
    _scrollBottom();
  }
}

class _FullscreenImageScreen extends StatelessWidget {
  final String url;
  const _FullscreenImageScreen({required this.url});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        iconTheme: const IconThemeData(color: Colors.white),
      ),
      body: Center(
        child: InteractiveViewer(
          child: Image.network(
            url,
            fit: BoxFit.contain,
            loadingBuilder: (_, child, progress) => progress == null
                ? child
                : const Center(child: CircularProgressIndicator(color: Colors.white)),
            errorBuilder: (_, __, ___) => const Icon(Icons.broken_image, color: Colors.white, size: 64),
          ),
        ),
      ),
    );
  }
}

class _AnimatedBubble extends StatefulWidget {
  final Widget child;
  const _AnimatedBubble({super.key, required this.child});

  @override
  State<_AnimatedBubble> createState() => _AnimatedBubbleState();
}

class _AnimatedBubbleState extends State<_AnimatedBubble> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;
  late final Animation<double> _fade;
  late final Animation<Offset> _slide;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 280));
    _fade = CurvedAnimation(parent: _ctrl, curve: Curves.easeOut);
    _slide = Tween<Offset>(begin: const Offset(0, 0.12), end: Offset.zero)
        .animate(CurvedAnimation(parent: _ctrl, curve: Curves.easeOut));
    _ctrl.forward();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(
        opacity: _fade,
        child: SlideTransition(position: _slide, child: widget.child),
      );
}
