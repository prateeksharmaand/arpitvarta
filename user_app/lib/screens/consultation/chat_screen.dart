import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import '../../blocs/chat/chat_bloc.dart';
import '../../l10n/app_strings.dart';
import '../../models/professional.dart';
import '../../services/api_service.dart';
import '../../services/socket_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/secure_chat_notice.dart';
import '../../widgets/chat_pin_sheet.dart';
import '../../widgets/encrypted_image.dart';
import '../../widgets/voice_note.dart';
import '../../services/chat_crypto.dart';
import '../../utils/contact_filter.dart';
import '../../widgets/contact_request.dart';
import '../../widgets/chat_consent_sheet.dart';
import '../../widgets/anonymous_button.dart';
import '../../providers/auth_provider.dart';
import 'chat_history_screen.dart';

class ChatMessage {
  final String id;
  final String content;
  final String senderType;
  final DateTime timestamp;
  final String type;

  ChatMessage({required this.id, required this.content, required this.senderType, required this.timestamp, this.type = 'text'});
}

class ChatScreen extends StatefulWidget {
  final Professional professional;
  final String? consultationId;

  const ChatScreen({super.key, required this.professional, this.consultationId});

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  int? _prepaidLeft; // seconds left in an already-paid booked session; null = pay per minute
  bool? _freeFromServer; // billing_tick says the session is free
  bool get _free => _freeFromServer ?? widget.professional.freeChat;
  final _messageCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  final SocketService _socket = SocketService.instance;
  late final ChatBloc _bloc;
  bool _dialogShown = false;

  // End-to-end encryption: the professional's public key for this consultation.
  // Null when they are on an older app without encrypted chat.
  String? _peerKey;
  bool get _e2e => _peerKey != null && ChatCrypto.instance.isReady;
  Map<String, dynamic>? _lastSent; // resent once if a key changed mid-chat
  final _recorder = VoiceRecorder();

  @override
  void initState() {
    super.initState();
    _bloc = ChatBloc();
    WidgetsBinding.instance.addPostFrameCallback((_) => _start());
  }

  /// Unlocks this device's chat key (asking for the chat PIN if needed)
  /// before the consultation is requested, so nothing is billed if the user backs out.
  Future<void> _start() async {
    // A new chat needs the user's consent first; it goes with the request and is stored on the consultation.
    if (widget.consultationId == null) {
      final consent = await askChatConsent(context, widget.professional.displayName);
      if (!mounted) return;
      if (consent == null) {
        Navigator.of(context).pop();
        return;
      }
      final id = widget.professional.id;
      SocketService.pendingExtras[id] = {...?SocketService.pendingExtras[id], 'consent': true, 'consent_text': consent};
    }
    final ok = await ensureChatUnlocked(context);
    if (!mounted) return;
    if (!ok) {
      Navigator.of(context).pop();
      return;
    }
    _loadHistory();
    _initSocket();
  }

  Future<void> _refreshPeerKey() async {
    final id = _bloc.state.consultationId;
    if (id == null) return;
    final key = await ChatCrypto.instance.peerKey(id);
    if (mounted) setState(() => _peerKey = key);
  }

  /// Turns a stored or received message into what the bubble shows.
  ({String content, String type}) _decode(String? content, String type) {
    if (type != 'e2e') return (content: content ?? '', type: type);
    final p = content == null ? null : ChatCrypto.instance.open(content);
    if (p == null) return (content: '🔒 This message can\'t be shown on this device', type: 'text');
    if (p['t'] == 'image') return (content: jsonEncode(p), type: 'e2e_image');
    if (p['t'] == 'audio') return (content: jsonEncode(p), type: 'e2e_audio');
    return (content: p['b'] as String? ?? '', type: 'text');
  }

  void _sendPayload(String consultationId, Map<String, dynamic> payload, {String? plain, String plainType = 'text'}) {
    if (_e2e) {
      _lastSent = {'cid': consultationId, 'payload': payload};
      _socket.sendMessage(consultationId, ChatCrypto.instance.seal(payload, _peerKey!), type: 'e2e');
    } else if (plain != null) {
      _socket.sendMessage(consultationId, plain, type: plainType);
    }
  }

  String _sessionLabel(String? iso, String msgType) {
    try {
      final dt = DateTime.parse(iso!).toLocal();
      final now = DateTime.now();
      final today = DateTime(now.year, now.month, now.day);
      final msgDay = DateTime(dt.year, dt.month, dt.day);
      final months = ['', 'Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      final dateStr = msgDay == today
          ? 'Today'
          : msgDay == today.subtract(const Duration(days: 1))
              ? 'Yesterday'
              : '${dt.day} ${months[dt.month]} ${dt.year}';
      final timeStr = '${dt.hour.toString().padLeft(2,'0')}:${dt.minute.toString().padLeft(2,'0')}';
      return msgType == 'session_start'
          ? '─── Session on $dateStr at $timeStr ───'
          : '─── Session ended · $dateStr at $timeStr ───';
    } catch (_) {
      return msgType == 'session_start' ? '─── Session started ───' : '─── Session ended ───';
    }
  }

  Future<void> _loadHistory() async {
    try {
      final data = await ApiService.getThreadMessages(widget.professional.id);
      final raw = List<dynamic>.from(data['messages'] ?? []);
      if (raw.isEmpty) return;
      final history = raw.map((m) {
        final msgType = m['message_type'] as String? ?? m['type'] as String? ?? 'text';
        final isSession = msgType == 'session_start' || msgType == 'session_end';
        return ChatMessage(
          id: m['id']?.toString() ?? DateTime.now().millisecondsSinceEpoch.toString(),
          content: isSession
              ? _sessionLabel(m['created_at']?.toString(), msgType)
              : _decode(m['message'] as String? ?? m['content'] as String?, msgType).content,
          senderType: isSession ? 'system' : (m['sender_type'] as String? ?? m['sender_role'] as String? ?? 'user'),
          timestamp: m['created_at'] != null ? DateTime.tryParse(m['created_at'].toString()) ?? DateTime.now() : DateTime.now(),
          type: isSession ? 'text' : _decode(m['message'] as String? ?? m['content'] as String?, msgType).type,
        );
      }).toList();
      if (mounted) _bloc.add(ChatHistoryLoaded(history));
    } catch (_) {}
  }

  void _initSocket() {
    _socket.connect(
      onConnected: widget.consultationId == null ? _requestConsultation : null,
      onReconnect: () {
        final state = _bloc.state;
        // Never re-request if the session has already ended
        if (state.isEnded) return;

        if (state.consultationId == null) {
          _requestConsultation();
        } else {
          // Rejoin existing active consultation room only
          _socket.emit('request_consultation', {
            'professional_id': widget.professional.id,
            'type': 'chat',
          });
        }
      },
    );

    _socket.on('consultation_queued', (data) {
      _bloc.add(ChatConsultationQueued(
        consultationId: data['consultation_id'] as String,
        position: data['position'] as int? ?? 1,
        estimatedWait: data['estimated_wait'] as int? ?? 5,
      ));
      WidgetsBinding.instance.addPostFrameCallback((_) => _refreshPeerKey());
    });

    _socket.on('consultation_started', (data) {
      _bloc.add(ChatConsultationStarted());
      _refreshPeerKey();
      final m = data is Map ? data : const {};
      final prepaid = m['prepaid_seconds'] as num?;
      final couponInfo = m['coupon'];
      final coupon = couponInfo is Map ? couponInfo['summary'] as String? : null;
      if (prepaid != null) {
        _prepaidLeft = prepaid.toInt();
        _bloc.add(ChatSystemMessage('Your booked session has started (${(prepaid / 60).ceil()} min, already paid).'));
        return; // prepaid: no per-minute charge, so no wallet balance in the bar
      } else {
        if (_free) {
          _bloc.add(ChatSystemMessage('Consultation started. This chat is free — you will not be charged.'));
          return;
        }
        _bloc.add(ChatSystemMessage('Consultation started. You are being charged ₹${widget.professional.perMinuteRateChat.toInt()}/min'));
        if (coupon != null) _bloc.add(ChatSystemMessage('🎟️ Coupon applied: $coupon'));
      }
      // Fetch current wallet balance to display in billing bar
      ApiService.getWallet().then((wallet) {
        _bloc.add(ChatBillingCharged(wallet.balance));
      }).catchError((_) {});
    });

    _socket.on('new_message', (data) {
      // Own messages are shown when sent — except contact shares, which only the server creates
      if (data['sender_type'] != 'user' || data['message_type'] == 'contact_share') {
        final d = _decode(data['content'] as String?, (data['message_type'] ?? data['type'] ?? 'text') as String);
        _bloc.add(ChatMessageReceived(ChatMessage(
          id: data['id'] ?? DateTime.now().millisecondsSinceEpoch.toString(),
          content: d.content,
          senderType: data['sender_type'],
          timestamp: DateTime.now(),
          type: d.type,
        )));
        _scrollToBottom();
      }
    });

    _socket.on('peer_typing', (data) {
      _bloc.add(ChatTypingChanged(data['is_typing'] ?? false));
    });

    _socket.on('billing_tick', (data) {
      if (data is Map && data['prepaid'] == true) _prepaidLeft = (data['seconds_left'] as num?)?.toInt() ?? _prepaidLeft;
      if (data is Map && _freeFromServer != (data['free'] == true)) setState(() => _freeFromServer = data['free'] == true);
      _bloc.add(ChatBillingTick(
        seconds: data['seconds'] as int? ?? 0,
        amountCharged: (data['amount_charged'] as num?)?.toDouble() ?? 0,
      ));
    });

    _socket.on('billing_charged', (data) {
      _bloc.add(ChatBillingCharged(
        (data['balance_remaining'] as num?)?.toDouble() ?? 0,
      ));
    });

    _socket.on('consultation_ended', (data) {
      final cid = _bloc.state.consultationId;
      if (cid != null && data is Map && data['consultation_id'] != null && data['consultation_id'] != cid) return;
      _bloc.add(ChatConsultationEnded(Map<String, dynamic>.from(data)));
      if (!_dialogShown) {
        _dialogShown = true;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _showEndSummary(data);
        });
      }
      // Auto-close screen after summary dialog if user doesn't act
      Future.delayed(const Duration(seconds: 8), () {
        if (mounted) Navigator.of(context).popUntil((r) => r.isFirst || !r.isCurrent);
      });
    });

    _socket.on('consultation_rejected', (data) {
      final rc = _bloc.state.consultationId;
      if (rc != null && data is Map && data['consultation_id'] != null && data['consultation_id'] != rc) return;
      _bloc.add(ChatSystemMessage('Professional is busy. Please try again later.'));
    });

    _socket.on('error', (data) {
      final msg = data['message'] ?? 'Something went wrong.';
      _bloc.add(ChatSystemMessage('⚠️ $msg'));
    });

    _socket.on('coupon_invalid', (data) {
      _bloc.add(ChatSystemMessage('⚠️ ${data is Map ? data['message'] : 'Coupon could not be applied'}'));
    });
    _socket.on('coupon_dropped', (data) {
      _bloc.add(ChatSystemMessage('⚠️ ${data is Map ? data['message'] : 'Coupon could not be applied. Normal rates apply.'}'));
    });
    _socket.on('session_time_warning', (_) {
      _bloc.add(ChatSystemMessage('⏰ 2 minutes left in your booked session.'));
    });

    _socket.on('insufficient_balance', (data) {
      _bloc.add(ChatSystemMessage('⚠️ Insufficient balance. Required: ₹${data['required']}'));
    });

    // A chat key changed (someone reset their chat PIN): reload keys and resend once
    _socket.on('e2e_key_stale', (_) async {
      final last = _lastSent;
      _lastSent = null;
      await ChatCrypto.instance.status();
      await _refreshPeerKey();
      if (last != null && _e2e) {
        _socket.sendMessage(last['cid'] as String, ChatCrypto.instance.seal(Map<String, dynamic>.from(last['payload'] as Map), _peerKey!), type: 'e2e');
      } else if (!ChatCrypto.instance.isReady && mounted) {
        _bloc.add(ChatSystemMessage('⚠️ Your chat is locked on this device. Reopen the chat to unlock it.'));
      }
    });

    // Server-side safety net for the contact-details rule
    _socket.on('contact_error', (data) {
      if (!mounted) return;
      final msg = (data is Map ? data['message'] : null) as String? ?? 'Could not share your details.';
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
    });
    _socket.on('message_blocked', (data) {
      if (!mounted) return;
      final msg = (data is Map ? data['message'] : null) as String? ?? 'Message not sent.';
      _bloc.add(ChatSystemMessage('⚠️ $msg'));
      _showContactBlocked(msg);
    });
  }

  bool _requested = false;

  void _requestConsultation() {
    _requested = true;
    _socket.requestConsultation(widget.professional.id, 'chat');
    _bloc.add(ChatSystemMessage('Connecting to ${widget.professional.displayName}…'));
  }

  void _showContactBlocked(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text(message),
        backgroundColor: context.clr.error,
        duration: const Duration(seconds: 4),
      ));
  }

  void _sendMessage() {
    final text = _messageCtrl.text.trim();
    final state = _bloc.state;
    if (text.isEmpty || state.consultationId == null) return;

    // Phone numbers / email addresses may not be shared in chat
    final detected = ContactFilter.detect(text);
    if (detected.isNotEmpty) {
      _showContactBlocked(ContactFilter.blockedMessage(detected));
      // The server can't read encrypted chats, so the app reports the attempt itself
      _socket.emit('report_blocked_message', {'consultation_id': state.consultationId, 'detected': detected, 'content': text});
      return; // keep the text so the user can edit it
    }

    _bloc.add(ChatMessageSent(text));
    _sendPayload(state.consultationId!, {'t': 'text', 'b': text}, plain: text);
    _socket.sendTypingStop(state.consultationId!);
    _messageCtrl.clear();
    _scrollToBottom();
  }

  CameraDevice _cameraDevice = CameraDevice.front;

  void _showImageOptions() {
    final state = _bloc.state;
    if (state.consultationId == null) return;
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) => SafeArea(
        child: StatefulBuilder(
          builder: (ctx, setSheet) => Padding(
            padding: const EdgeInsets.symmetric(vertical: 20, horizontal: 16),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(color: context.clr.handle, borderRadius: BorderRadius.circular(2))),
              const Text('Send Image', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
              const SizedBox(height: 16),
              ListTile(
                leading: CircleAvatar(backgroundColor: context.clr.accent, child: Icon(Icons.photo_library, color: context.clr.onAccent)),
                title: const Text('Choose from Gallery'),
                onTap: () { Navigator.pop(context); _pickAndSendImage(ImageSource.gallery); },
              ),
              ListTile(
                leading: CircleAvatar(
                  backgroundColor: context.clr.accent,
                  child: Icon(_cameraDevice == CameraDevice.front ? Icons.camera_front : Icons.camera_rear, color: context.clr.onAccent),
                ),
                title: Text(_cameraDevice == CameraDevice.front ? 'Take Selfie (Front Camera)' : 'Take Photo (Rear Camera)'),
                trailing: IconButton(
                  tooltip: 'Switch Camera',
                  icon: Icon(Icons.switch_camera, color: context.clr.accent),
                  onPressed: () { setSheet(() => _cameraDevice = _cameraDevice == CameraDevice.front ? CameraDevice.rear : CameraDevice.front); setState(() {}); },
                ),
                onTap: () { Navigator.pop(context); _pickAndSendImage(ImageSource.camera); },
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
    final state = _bloc.state;
    if (state.consultationId == null) return;

    final localId = DateTime.now().millisecondsSinceEpoch.toString();
    _bloc.add(ChatMessageSent('__uploading__', type: 'image_uploading', id: localId));
    _scrollToBottom();

    try {
      if (_e2e) {
        final bytes = await File(picked.path).readAsBytes();
        final payload = await ChatCrypto.instance.uploadEncryptedImage(bytes, picked.mimeType ?? 'image/jpeg');
        _bloc.add(ChatImageUploaded(localId, jsonEncode(payload), type: 'e2e_image'));
        _sendPayload(state.consultationId!, payload);
      } else {
        final url = await ApiService.uploadChatImage(File(picked.path));
        _bloc.add(ChatImageUploaded(localId, url));
        _socket.sendMessage(state.consultationId!, url, type: 'image');
      }
      _scrollToBottom();
    } catch (_) {
      _bloc.add(ChatImageUploadFailed(localId));
    }
  }

  // ── Voice notes ──────────────────────────────────────────────────────────

  Future<void> _startRecording() async {
    final state = _bloc.state;
    if (state.consultationId == null || state.isEnded) return;
    final ok = await _recorder.start(onMaxReached: _sendRecording);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Allow microphone access in Settings to send voice notes.')));
    }
  }

  Future<void> _sendRecording() async {
    final rec = await _recorder.stop();
    final state = _bloc.state;
    if (rec == null) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Hold on a little longer to record a voice note.'), duration: Duration(seconds: 2)));
      return;
    }
    if (state.consultationId == null) return;
    final localId = DateTime.now().millisecondsSinceEpoch.toString();
    _bloc.add(ChatMessageSent('__uploading__', type: 'audio_uploading', id: localId));
    _scrollToBottom();
    try {
      if (_e2e) {
        final payload = await ChatCrypto.instance.uploadEncryptedAudio(await rec.file.readAsBytes(), 'audio/mp4', rec.durationMs);
        _bloc.add(ChatImageUploaded(localId, jsonEncode(payload), type: 'e2e_audio'));
        _sendPayload(state.consultationId!, payload);
      } else {
        final url = await ApiService.uploadChatAudio(rec.file);
        _bloc.add(ChatImageUploaded(localId, url, type: 'audio'));
        _socket.sendMessage(state.consultationId!, url, type: 'audio');
      }
      _scrollToBottom();
    } catch (_) {
      _bloc.add(ChatImageUploadFailed(localId, label: '⚠️ Voice note failed to send'));
    } finally {
      rec.file.delete().ignore();
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      }
    });
  }

  String _formatTime(int seconds) {
    final m = seconds ~/ 60;
    final s = seconds % 60;
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }

  void _showEndSummary(Map data) {
    final duration = data['duration'] ?? _bloc.state.timerSeconds;
    final total = data['total_amount'] ?? _bloc.state.totalCharged;

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => AlertDialog(
        backgroundColor: context.clr.card,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Text('Session Ended', style: TextStyle(color: context.clr.txtPrimary)),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.check_circle, color: context.clr.success, size: 48),
          const SizedBox(height: 12),
          Text('Duration: ${_formatTime(duration is int ? duration : (duration as num).toInt())}',
              style: TextStyle(color: context.clr.txtSecondary)),
          const SizedBox(height: 4),
          Text('Total: ₹${double.tryParse(total.toString())?.toStringAsFixed(2) ?? total}',
              style: TextStyle(color: context.clr.accent, fontSize: 18, fontWeight: FontWeight.bold)),
        ]),
        actions: [
          TextButton(
            onPressed: () {
              Navigator.pop(context); // close dialog
              Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => const ChatHistoryScreen()));
            },
            child: Text('View Chats', style: TextStyle(color: context.clr.txtMuted)),
          ),
          ElevatedButton(
            onPressed: () { Navigator.pop(context); _showRatingDialog(); },
            child: const Text('Rate Professional'),
          ),
        ],
      ),
    );
  }

  void _showRatingDialog() {
    double rating = 5;
    final reviewCtrl = TextEditingController();
    final consultationId = _bloc.state.consultationId;

    showDialog(
      context: context,
      builder: (_) => StatefulBuilder(builder: (ctx, setS) => AlertDialog(
        backgroundColor: context.clr.card,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Text('Rate ${widget.professional.displayName}', style: TextStyle(color: context.clr.txtPrimary)),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Row(mainAxisAlignment: MainAxisAlignment.center, children: List.generate(5, (i) => GestureDetector(
            onTap: () => setS(() => rating = i + 1.0),
            child: Icon(Icons.star, color: i < rating ? context.clr.accentAlt : context.clr.border, size: 36),
          ))),
          const SizedBox(height: 16),
          TextField(
            controller: reviewCtrl,
            maxLines: 3,
            style: TextStyle(color: context.clr.txtPrimary),
            decoration: InputDecoration(hintText: 'Write your review…', hintStyle: TextStyle(color: context.clr.txtMuted)),
          ),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text('Skip', style: TextStyle(color: context.clr.txtMuted))),
          ElevatedButton(onPressed: () async {
            if (consultationId != null) {
              await ApiService.submitReview(widget.professional.id, rating.toInt(), reviewCtrl.text, consultationId);
            }
            if (ctx.mounted) Navigator.pop(ctx);
            if (mounted) Navigator.pop(context);
          }, child: const Text('Submit')),
        ],
      )),
    );
  }

  void _endConsultation() {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: context.clr.card,
        title: Text(context.s.endSession, style: TextStyle(color: context.clr.txtPrimary)),
        content: Text(context.s.endSessionMsg, style: TextStyle(color: context.clr.txtSecondary)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(context.s.stayInSession, style: TextStyle(color: context.clr.txtMuted))),
          ElevatedButton(
            onPressed: () async {
              Navigator.pop(context);
              final id = _bloc.state.consultationId;
              if (id != null) {
                _socket.endConsultation(id);
                if (!_socket.isConnected) {
                  await ApiService.endConsultation(id).catchError((_) {});
                }
              } else {
                Navigator.pop(context);
              }
            },
            style: ElevatedButton.styleFrom(backgroundColor: context.clr.error),
            child: Text(context.s.endNow),
          ),
        ],
      ),
    );
  }

  @override
  void dispose() {
    _recorder.dispose();
    _messageCtrl.dispose();
    _scrollCtrl.dispose();
    final state = _bloc.state;
    if (state.consultationId != null && !state.isEnded) {
      _socket.endConsultation(state.consultationId!);
    } else if (state.consultationId == null && _requested) {
      // Left before the request was confirmed — make sure the professional stops ringing
      _socket.cancelRequest(widget.professional.id);
    }
    _socket.off('consultation_queued');
    _socket.off('consultation_started');
    _socket.off('new_message');
    _socket.off('peer_typing');
    _socket.off('billing_tick');
    _socket.off('billing_charged');
    _socket.off('consultation_ended');
    _socket.off('consultation_rejected');
    _socket.off('insufficient_balance');
    _socket.off('coupon_invalid');
    _socket.off('coupon_dropped');
    _socket.off('session_time_warning');
    _socket.off('error');
    _socket.off('message_blocked');
    _socket.off('contact_error');
    _socket.off('e2e_key_stale');
    _socket.reset();
    _bloc.close();
    super.dispose();
  }

  static const _quickReplies = [
    '🙏 Hello! I need your advice',
    '📄 Can I share a document?',
    '❓ What are my options?',
    '⏱️ How long will this take?',
    '💰 What will the next steps cost?',
    '📝 Please summarise what I should do',
  ];

  Future<bool> _onWillPop() async {
    final state = _bloc.state;
    if (state.isEnded) return true;
    if (state.consultationId == null && !state.isConnected) return true;

    final confirm = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: context.clr.card,
        title: Text(context.s.endSession, style: TextStyle(color: context.clr.txtPrimary)),
        content: Text(context.s.endSessionMsg, style: TextStyle(color: context.clr.txtSecondary)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(context.s.stayInSession, style: TextStyle(color: context.clr.txtMuted))),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, true),
            style: ElevatedButton.styleFrom(backgroundColor: context.clr.error),
            child: Text(context.s.endNow),
          ),
        ],
      ),
    );

    if (confirm == true) {
      _socket.endConsultation(state.consultationId!);
      await Future.delayed(const Duration(milliseconds: 300));
      return true;
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider.value(
      value: _bloc,
      child: WillPopScope(
        onWillPop: _onWillPop,
        child: Scaffold(
          resizeToAvoidBottomInset: true,
          appBar: _buildAppBar(),
          body: Column(children: [
            // Go anonymous / show my name
            BlocBuilder<ChatBloc, ChatState>(
              buildWhen: (prev, curr) => prev.isEnded != curr.isEnded,
              builder: (_, state) => state.isEnded ? const SizedBox.shrink() : AnonymousStrip(professionalName: widget.professional.displayName),
            ),
            // Billing bar — rebuilds only on timer/charge changes
            BlocBuilder<ChatBloc, ChatState>(
              buildWhen: (prev, curr) =>
                  prev.isConnected != curr.isConnected ||
                  prev.timerSeconds != curr.timerSeconds ||
                  prev.totalCharged != curr.totalCharged ||
                  prev.walletBalance != curr.walletBalance,
              builder: (_, state) => state.isConnected ? _buildBillingBar(state) : const SizedBox.shrink(),
            ),
            // Messages — rebuilds only when messages list changes
            Expanded(child: Stack(children: [
              Positioned.fill(child: CustomPaint(painter: _ChatBgPainter(
                backdrop: context.clr.chatBackdrop,
                speck: context.clr.chatSpeck,
                glow: context.clr.chatGlow,
                glowAlt: context.clr.chatGlowAlt,
              ))),
              BlocBuilder<ChatBloc, ChatState>(
                buildWhen: (prev, curr) => prev.messages != curr.messages,
                builder: (_, state) => _buildMessages(state),
              ),
            ])),
            // Typing indicator — rebuilds only on typing change
            BlocBuilder<ChatBloc, ChatState>(
              buildWhen: (prev, curr) => prev.isPeerTyping != curr.isPeerTyping,
              builder: (_, state) => state.isPeerTyping ? _buildTypingIndicator() : const SizedBox.shrink(),
            ),
            // Quick replies — rebuilds only on connection/ended change
            BlocBuilder<ChatBloc, ChatState>(
              buildWhen: (prev, curr) =>
                  prev.isConnected != curr.isConnected || prev.isEnded != curr.isEnded,
              builder: (_, state) =>
                  !state.isEnded && !state.isConnected ? _buildQuickReplies() : const SizedBox.shrink(),
            ),
            // Input bar — rebuilds only on connection/ended change
            BlocBuilder<ChatBloc, ChatState>(
              buildWhen: (prev, curr) =>
                  prev.isConnected != curr.isConnected || prev.isEnded != curr.isEnded,
              builder: (_, state) => state.isEnded ? const SizedBox.shrink() : _buildInputBar(state),
            ),
          ]),
        ),
      ),
    );
  }

  AppBar _buildAppBar() {
    return AppBar(
      backgroundColor: context.clr.surface,
      leading: IconButton(
        icon: Icon(Icons.arrow_back_ios, color: context.clr.txtPrimary),
        onPressed: () async {
          final canPop = await _onWillPop();
          if (canPop && mounted) Navigator.pop(context);
        },
      ),
      title: BlocBuilder<ChatBloc, ChatState>(
        buildWhen: (prev, curr) =>
            prev.isConnected != curr.isConnected || prev.timerSeconds != curr.timerSeconds,
        builder: (_, state) => Row(children: [
          CircleAvatar(
            radius: 18,
            backgroundColor: context.clr.accent.withValues(alpha: 0.2),
            child: Text(widget.professional.displayName[0], style: TextStyle(color: context.clr.accent)),
          ),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(widget.professional.displayName,
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: context.clr.txtPrimary)),
            Text(
              state.isConnected ? 'In session · ${_formatTime(state.timerSeconds)}' : 'Connecting…',
              style: TextStyle(fontSize: 11, color: context.clr.txtMuted),
            ),
          ])),
        ]),
      ),
      actions: [
        BlocBuilder<ChatBloc, ChatState>(
          buildWhen: (prev, curr) =>
              prev.isConnected != curr.isConnected || prev.isEnded != curr.isEnded || prev.consultationId != curr.consultationId,
          builder: (_, state) => !state.isEnded && (state.consultationId != null || state.isConnected)
              ? TextButton(
                  onPressed: _endConsultation,
                  child: Text(context.s.endConsultation, style: TextStyle(color: context.clr.error, fontWeight: FontWeight.w600)),
                )
              : const SizedBox.shrink(),
        ),
      ],
    );
  }

  Widget _buildBillingBar(ChatState state) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      color: context.clr.accent.withValues(alpha: 0.1),
      child: Row(children: [
        Icon(Icons.timer, color: context.clr.accent, size: 16),
        const SizedBox(width: 6),
        Text(_formatTime(state.timerSeconds),
            style: TextStyle(color: context.clr.accent, fontWeight: FontWeight.bold, fontSize: 14)),
        const Spacer(),
        // Advance session (already paid): the time left, no charge or wallet
        if (_prepaidLeft != null) ...[
          Icon(Icons.verified_rounded, color: context.clr.success, size: 14),
          const SizedBox(width: 4),
          Text('Prepaid · ${_formatTime(_prepaidLeft!)} left', style: TextStyle(color: context.clr.success, fontSize: 12, fontWeight: FontWeight.w600)),
        ] else if (_free) ...[
          Icon(Icons.card_giftcard_rounded, color: context.clr.success, size: 14),
          const SizedBox(width: 4),
          Text('Free session', style: TextStyle(color: context.clr.success, fontSize: 12, fontWeight: FontWeight.w600)),
        ] else ...[
          Text('₹${state.totalCharged.toStringAsFixed(2)} charged',
              style: TextStyle(color: context.clr.txtSecondary, fontSize: 12)),
          const SizedBox(width: 12),
          Icon(Icons.account_balance_wallet_outlined, color: context.clr.accentAlt, size: 14),
          const SizedBox(width: 4),
          Text('₹${state.walletBalance.toStringAsFixed(0)}',
              style: TextStyle(color: context.clr.accentAlt, fontSize: 12, fontWeight: FontWeight.bold)),
        ],
      ]),
    );
  }

  Widget _buildMessages(ChatState state) {
    if (state.messages.isEmpty) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
        SecureChatNotice(endToEnd: _peerKey != null || _bloc.state.consultationId == null),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(color: context.clr.accent.withValues(alpha: 0.1), shape: BoxShape.circle),
          child: Icon(Icons.stars, color: context.clr.accent, size: 48),
        ),
        const SizedBox(height: 16),
        Text('Connecting to ${widget.professional.displayName}…',
            style: TextStyle(color: context.clr.txtSecondary, fontSize: 15)),
        const SizedBox(height: 8),
        Text('Select a quick reply below to start',
            style: TextStyle(color: context.clr.txtMuted, fontSize: 12)),
      ]));
    }

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOut,
        );
      }
    });

    return ListView.builder(
      controller: _scrollCtrl,
      padding: const EdgeInsets.all(16),
      itemCount: state.messages.length + 1,
      itemBuilder: (_, i) {
        if (i == 0) return SecureChatNotice(endToEnd: _peerKey != null || _bloc.state.consultationId == null);
        final m = state.messages[i - 1];
        return _AnimatedBubble(key: ValueKey(m.id), child: _buildMessageBubble(m));
      },
    );
  }

  void _openFullscreen(String imageUrl) {
    Navigator.push(context, MaterialPageRoute(builder: (_) => _FullscreenImageScreen(url: imageUrl)));
  }

  Future<void> _respondToContactRequest(Map<String, dynamic> body) async {
    final cid = _bloc.state.consultationId;
    if (cid == null) return;
    final me = context.read<AuthProvider>().user;
    final res = await showShareContactSheet(
      context,
      professionalName: widget.professional.displayName,
      fields: List.from(body['fields'] as List? ?? const []),
      phone: me?.phone,
      email: me?.email,
    );
    if (res == null || !mounted) return;
    _socket.emit('share_contact', {
      'consultation_id': cid,
      'rid': body['rid'],
      if (res.declined) 'declined': true,
      if (res.phone != null) 'phone': res.phone,
      if (res.email != null) 'email': res.email,
      if (!res.declined) 'consent': true,
      if (res.consentText != null) 'consent_text': res.consentText,
    });
  }

  Widget _buildMessageBubble(ChatMessage msg) {
    if (msg.senderType == 'system') {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Center(child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
          decoration: BoxDecoration(color: context.clr.surfaceLight, borderRadius: BorderRadius.circular(20)),
          child: Text(msg.content, style: TextStyle(color: context.clr.txtMuted, fontSize: 12), textAlign: TextAlign.center),
        )),
      );
    }

    final isUser = msg.senderType == 'user';
    final isImage = msg.type == 'image';
    final isE2eImage = msg.type == 'e2e_image';
    final isUploading = msg.type == 'image_uploading';
    final isAudioUploading = msg.type == 'audio_uploading';
    final borderRadius = BorderRadius.only(
      topLeft: const Radius.circular(18),
      topRight: const Radius.circular(18),
      bottomLeft: Radius.circular(isUser ? 18 : 4),
      bottomRight: Radius.circular(isUser ? 4 : 18),
    );

    Widget bubbleContent;
    if (msg.type == 'contact_request') {
      final body = contactBody(msg.content);
      final answered = _bloc.state.messages.any((m) => m.type == 'contact_share' && contactBody(m.content)['rid'] == body['rid']);
      bubbleContent = ContactRequestCard(
        body: body,
        professionalName: widget.professional.displayName,
        answered: answered,
        canAnswer: !_bloc.state.isEnded && _bloc.state.consultationId != null,
        onRespond: () => _respondToContactRequest(body),
      );
    } else if (msg.type == 'contact_share') {
      bubbleContent = ContactShareCard(body: contactBody(msg.content));
    } else if (msg.type == 'e2e_audio' || msg.type == 'audio') {
      bubbleContent = VoiceNoteBubble(
        payloadJson: msg.type == 'e2e_audio' ? msg.content : null,
        url: msg.type == 'audio' ? msg.content : null,
        mine: isUser,
        time: msg.timestamp,
      );
    } else if (isAudioUploading) {
      bubbleContent = Container(
        width: 200, height: 52,
        decoration: BoxDecoration(color: isUser ? context.clr.accent : context.clr.card, borderRadius: borderRadius),
        child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          SizedBox(width: 16, height: 16, child: CircularProgressIndicator(color: context.clr.onAccent, strokeWidth: 2)),
          const SizedBox(width: 10),
          Text('Sending voice note…', style: TextStyle(color: context.clr.onAccent, fontSize: 12)),
        ]),
      );
    } else if (isUploading) {
      bubbleContent = Container(
        width: 180, height: 140,
        decoration: BoxDecoration(color: isUser ? context.clr.accent : context.clr.card, borderRadius: borderRadius),
        child: Center(child: CircularProgressIndicator(color: context.clr.onAccent, strokeWidth: 2)),
      );
    } else if (isE2eImage) {
      bubbleContent = EncryptedImage(payloadJson: msg.content, borderRadius: borderRadius);
    } else if (isImage) {
      bubbleContent = GestureDetector(
        onTap: () => _openFullscreen(msg.content),
        child: ClipRRect(
          borderRadius: borderRadius,
          child: Image.network(
            msg.content,
            width: 200, height: 160, fit: BoxFit.cover,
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
      bubbleContent = Container(
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.7),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(color: isUser ? context.clr.accent : context.clr.card, borderRadius: borderRadius),
        child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(msg.content, style: TextStyle(color: isUser ? context.clr.onAccent : context.clr.txtPrimary, fontSize: 14)),
          const SizedBox(height: 3),
          Text(DateFormat('h:mm a').format(msg.timestamp),
              style: TextStyle(color: isUser ? context.clr.onAccent.withValues(alpha: 0.60) : context.clr.txtMuted, fontSize: 10)),
        ]),
      );
    }

    final senderName = isUser ? 'You' : widget.professional.displayName;

    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(
        crossAxisAlignment: isUser ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          Padding(
            padding: EdgeInsets.only(
              left: isUser ? 0 : 36,
              right: isUser ? 4 : 0,
              bottom: 3,
            ),
            child: Text(
              senderName,
              style: TextStyle(
                color: context.clr.txtMuted,
                fontSize: 11,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
          Row(
            mainAxisAlignment: isUser ? MainAxisAlignment.end : MainAxisAlignment.start,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              if (!isUser) ...[
                CircleAvatar(
                  radius: 14,
                  backgroundColor: context.clr.accent.withValues(alpha: 0.2),
                  child: Text(widget.professional.displayName[0], style: TextStyle(color: context.clr.accent, fontSize: 11)),
                ),
                const SizedBox(width: 8),
              ],
              Flexible(child: bubbleContent),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildTypingIndicator() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
      child: Row(children: [
        CircleAvatar(
          radius: 12,
          backgroundColor: context.clr.accent.withValues(alpha: 0.2),
          child: Text(widget.professional.displayName[0], style: TextStyle(color: context.clr.accent, fontSize: 10)),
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

  Widget _buildInputBar(ChatState state) {
    final bottomInset = MediaQuery.of(context).padding.bottom;
    return Container(
      padding: EdgeInsets.fromLTRB(12, 8, 12, bottomInset > 0 ? bottomInset : 12),
      decoration: BoxDecoration(
        color: context.clr.surface,
        boxShadow: [BoxShadow(color: context.clr.shadow, blurRadius: 10)],
      ),
      child: AnimatedBuilder(animation: _recorder, builder: (context, _) => _recorder.isRecording
          ? VoiceRecordingBar(recorder: _recorder, onCancel: _recorder.cancel, onSend: _sendRecording)
          : Row(children: [
        IconButton(icon: Icon(Icons.add_circle_outline, color: context.clr.txtMuted), onPressed: _showImageOptions),
        Expanded(child: TextField(
          controller: _messageCtrl,
          style: TextStyle(color: context.clr.txtPrimary, fontSize: 14),
          maxLines: 5, minLines: 1,
          onChanged: (v) {
            final id = state.consultationId;
            if (id != null && state.isConnected) {
              v.isNotEmpty ? _socket.sendTypingStart(id) : _socket.sendTypingStop(id);
            }
          },
          decoration: InputDecoration(
            hintText: context.s.typeMessage,
            hintStyle: TextStyle(color: context.clr.txtMuted),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: BorderSide.none),
            filled: true, fillColor: context.clr.surfaceLight,
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          ),
        )),
        const SizedBox(width: 4),
        ValueListenableBuilder<TextEditingValue>(
          valueListenable: _messageCtrl,
          builder: (context, v, _) {
            final ready = state.consultationId != null;
            final voice = v.text.trim().isEmpty; // empty box: the button records a voice note
            return Material(
              color: ready ? context.clr.accent : context.clr.border,
              shape: const CircleBorder(),
              child: InkWell(
                customBorder: const CircleBorder(),
                onTap: ready ? (voice ? _startRecording : _sendMessage) : null,
                child: SizedBox(
                  width: 44, height: 44,
                  child: Icon(voice ? Icons.mic_rounded : Icons.send_rounded,
                      color: ready ? context.clr.onAccent : context.clr.txtMuted, size: 20),
                ),
              ),
            );
          },
        ),
      ])),
    );
  }

  Widget _buildQuickReplies() {
    return Container(
      height: 44,
      margin: const EdgeInsets.only(bottom: 8),
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        itemCount: _quickReplies.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (_, i) => GestureDetector(
          onTap: () {
            _messageCtrl.text = _quickReplies[i];
            _sendMessage();
          },
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            decoration: BoxDecoration(
              color: context.clr.accent.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: context.clr.accent.withValues(alpha: 0.4)),
            ),
            child: Text(_quickReplies[i],
                style: TextStyle(color: context.clr.accent, fontSize: 12, fontWeight: FontWeight.w500)),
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

class _ChatBgPainter extends CustomPainter {
  final List<Color> backdrop;
  final Color speck, glow, glowAlt;
  const _ChatBgPainter({required this.backdrop, required this.speck, required this.glow, required this.glowAlt});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..style = PaintingStyle.fill;
    final rng = Random(42);

    final rect = Rect.fromLTWH(0, 0, size.width, size.height);
    canvas.drawRect(rect,
        Paint()..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: backdrop,
        ).createShader(rect));

    paint.color = speck.withValues(alpha: 0.06);
    for (int i = 0; i < 60; i++) {
      canvas.drawCircle(
        Offset(rng.nextDouble() * size.width, rng.nextDouble() * size.height),
        rng.nextDouble() * 1.5 + 0.5,
        paint,
      );
    }

    for (final orb in [
      [size.width * 0.1, size.height * 0.15, 80.0, glow.withValues(alpha: 0.05)],
      [size.width * 0.9, size.height * 0.4, 100.0, glow.withValues(alpha: 0.03)],
      [size.width * 0.3, size.height * 0.75, 70.0, glow.withValues(alpha: 0.04)],
      [size.width * 0.8, size.height * 0.85, 90.0, glowAlt.withValues(alpha: 0.03)],
    ]) {
      canvas.drawCircle(
        Offset(orb[0] as double, orb[1] as double),
        orb[2] as double,
        Paint()..shader = RadialGradient(colors: [orb[3] as Color, Colors.transparent])
            .createShader(Rect.fromCircle(center: Offset(orb[0] as double, orb[1] as double), radius: orb[2] as double)),
      );
    }

    final linePaint = Paint()
      ..color = speck.withValues(alpha: 0.04)
      ..strokeWidth = 0.5
      ..style = PaintingStyle.stroke;
    final points = List.generate(8, (_) => Offset(rng.nextDouble() * size.width, rng.nextDouble() * size.height));
    for (int i = 0; i < points.length - 1; i++) {
      canvas.drawLine(points[i], points[i + 1], linePaint);
    }
  }

  @override
  bool shouldRepaint(_) => false;
}

class _FullscreenImageScreen extends StatelessWidget {
  final String url;
  const _FullscreenImageScreen({required this.url});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.clr.mediaBg,
      appBar: AppBar(
        backgroundColor: context.clr.mediaBg,
        iconTheme: IconThemeData(color: context.clr.onMedia),
      ),
      body: Center(
        child: InteractiveViewer(
          child: Image.network(
            url,
            fit: BoxFit.contain,
            loadingBuilder: (_, child, progress) => progress == null
                ? child
                : Center(child: CircularProgressIndicator(color: context.clr.onMedia)),
            errorBuilder: (_, __, ___) => Icon(Icons.broken_image, color: context.clr.onMedia, size: 64),
          ),
        ),
      ),
    );
  }
}
