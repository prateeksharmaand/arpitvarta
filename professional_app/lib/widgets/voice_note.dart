import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import '../services/chat_crypto.dart';
import '../theme/app_theme.dart';

/// Longest voice note that can be recorded.
const kMaxVoiceNote = Duration(minutes: 5);

/// Records one voice note at a time as AAC (.m4a), which plays on Android, iOS and in browsers.
class VoiceRecorder extends ChangeNotifier {
  final _rec = AudioRecorder();
  Timer? _ticker;
  DateTime? _startedAt;
  String? _path;
  Duration elapsed = Duration.zero;
  double level = 0; // 0..1, for the live meter
  StreamSubscription<Amplitude>? _amp;

  bool get isRecording => _startedAt != null;

  /// Starts recording. Returns false if the microphone permission was refused.
  Future<bool> start({VoidCallback? onMaxReached}) async {
    if (isRecording) return true;
    if (!await _rec.hasPermission()) return false;
    final dir = await getTemporaryDirectory();
    _path = '${dir.path}/voice_${DateTime.now().millisecondsSinceEpoch}.m4a';
    await _rec.start(const RecordConfig(encoder: AudioEncoder.aacLc, bitRate: 64000, sampleRate: 44100, numChannels: 1), path: _path!);
    _startedAt = DateTime.now();
    elapsed = Duration.zero;
    _ticker = Timer.periodic(const Duration(milliseconds: 200), (_) {
      elapsed = DateTime.now().difference(_startedAt!);
      if (elapsed >= kMaxVoiceNote) onMaxReached?.call();
      notifyListeners();
    });
    _amp = _rec.onAmplitudeChanged(const Duration(milliseconds: 120)).listen((a) {
      level = ((a.current + 50) / 50).clamp(0.0, 1.0); // dBFS -50..0 → 0..1
    });
    notifyListeners();
    return true;
  }

  /// Stops and returns the recording, or null if it was too short to send.
  Future<({File file, int durationMs})?> stop() async {
    if (!isRecording) return null;
    final took = DateTime.now().difference(_startedAt!);
    final path = await _rec.stop();
    _reset();
    if (path == null || took < const Duration(milliseconds: 800)) {
      if (path != null) File(path).delete().ignore();
      return null;
    }
    return (file: File(path), durationMs: took.inMilliseconds);
  }

  Future<void> cancel() async {
    if (!isRecording) return;
    final path = _path;
    await _rec.cancel();
    _reset();
    if (path != null) File(path).delete().ignore();
  }

  void _reset() {
    _ticker?.cancel();
    _amp?.cancel();
    _startedAt = null;
    level = 0;
    notifyListeners();
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _amp?.cancel();
    _rec.dispose();
    super.dispose();
  }
}

String _fmt(Duration d) => '${d.inMinutes}:${(d.inSeconds % 60).toString().padLeft(2, '0')}';

/// Replaces the message box while recording: cancel, a pulsing dot with the timer, and send.
class VoiceRecordingBar extends StatelessWidget {
  final VoiceRecorder recorder;
  final VoidCallback onCancel;
  final VoidCallback onSend;
  const VoiceRecordingBar({super.key, required this.recorder, required this.onCancel, required this.onSend});

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    return AnimatedBuilder(
      animation: recorder,
      builder: (context, _) => Row(children: [
        IconButton(
          tooltip: 'Cancel',
          icon: Icon(Icons.delete_outline_rounded, color: c.txtMuted),
          onPressed: onCancel,
        ),
        Expanded(
          child: Container(
            height: 44,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            decoration: BoxDecoration(color: c.surfaceLight, borderRadius: BorderRadius.circular(24)),
            child: Row(children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 120),
                width: 10 + recorder.level * 6,
                height: 10 + recorder.level * 6,
                decoration: const BoxDecoration(color: Colors.redAccent, shape: BoxShape.circle),
              ),
              const SizedBox(width: 10),
              Text(_fmt(recorder.elapsed), style: TextStyle(color: c.txtPrimary, fontWeight: FontWeight.w600, fontFeatures: const [FontFeature.tabularFigures()])),
              const SizedBox(width: 10),
              Expanded(child: Text('Recording…', overflow: TextOverflow.ellipsis, style: TextStyle(color: c.txtMuted, fontSize: 13))),
            ]),
          ),
        ),
        const SizedBox(width: 4),
        Material(
          color: c.accent,
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onSend,
            child: SizedBox(width: 44, height: 44, child: Icon(Icons.send_rounded, color: Colors.white, size: 20)),
          ),
        ),
      ]),
    );
  }
}

/// A voice note in the chat: play/pause, progress and length.
/// Pass [url] for a plain upload, or [payloadJson] for an end-to-end encrypted one.
class VoiceNoteBubble extends StatefulWidget {
  final String? url;
  final String? payloadJson;
  final bool mine;
  final DateTime? time;
  const VoiceNoteBubble({super.key, this.url, this.payloadJson, required this.mine, this.time});

  @override
  State<VoiceNoteBubble> createState() => _VoiceNoteBubbleState();
}

class _VoiceNoteBubbleState extends State<VoiceNoteBubble> {
  static _VoiceNoteBubbleState? _playing; // one voice note plays at a time
  final _player = AudioPlayer();
  bool _loading = false;
  bool _loaded = false;
  bool _failed = false;
  Duration _total = Duration.zero;
  StreamSubscription? _sub;

  @override
  void initState() {
    super.initState();
    if (widget.payloadJson != null) {
      try {
        final d = (jsonDecode(widget.payloadJson!) as Map)['d'];
        if (d is num) _total = Duration(milliseconds: d.toInt());
      } catch (_) {}
    }
    _sub = _player.playerStateStream.listen((s) {
      if (s.processingState == ProcessingState.completed) {
        _player.pause();
        _player.seek(Duration.zero);
      }
      if (mounted) setState(() {});
    });
  }

  Future<void> _ensureLoaded() async {
    if (_loaded) return;
    setState(() => _loading = true);
    try {
      Duration? d;
      if (widget.payloadJson != null) {
        final payload = Map<String, dynamic>.from(jsonDecode(widget.payloadJson!) as Map);
        final bytes = await ChatCrypto.loadAudio(payload);
        final dir = await getTemporaryDirectory();
        final f = File('${dir.path}/vn_${(payload['u'] as String).hashCode}.m4a');
        if (!await f.exists()) await f.writeAsBytes(bytes, flush: true);
        d = await _player.setFilePath(f.path);
      } else {
        d = await _player.setUrl(widget.url!);
      }
      if (d != null && d > Duration.zero) _total = d;
      _loaded = true;
    } catch (_) {
      _failed = true;
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _toggle() async {
    if (_player.playing) return _player.pause();
    await _ensureLoaded();
    if (!_loaded) return;
    if (_playing != null && _playing != this && _playing!.mounted) _playing!._player.pause();
    _playing = this;
    _player.play();
  }

  @override
  void dispose() {
    if (_playing == this) _playing = null;
    _sub?.cancel();
    _player.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.clr;
    final fg = widget.mine ? Colors.white : c.txtPrimary;
    final muted = widget.mine ? Colors.white.withValues(alpha: 0.65) : c.txtMuted;
    final playing = _player.playing;
    return Container(
      width: 240,
      padding: const EdgeInsets.fromLTRB(6, 6, 14, 8),
      decoration: BoxDecoration(
        color: widget.mine ? c.accent : c.card,
        borderRadius: BorderRadius.only(
          topLeft: const Radius.circular(18),
          topRight: const Radius.circular(18),
          bottomLeft: Radius.circular(widget.mine ? 18 : 4),
          bottomRight: Radius.circular(widget.mine ? 4 : 18),
        ),
      ),
      child: Row(children: [
        IconButton(
          onPressed: _failed ? null : _toggle,
          icon: _loading
              ? SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: fg))
              : Icon(_failed ? Icons.error_outline_rounded : playing ? Icons.pause_rounded : Icons.play_arrow_rounded, color: fg, size: 28),
        ),
        Expanded(
          child: StreamBuilder<Duration>(
            stream: _player.positionStream,
            builder: (context, snap) {
              final pos = snap.data ?? Duration.zero;
              final frac = _total.inMilliseconds == 0 ? 0.0 : (pos.inMilliseconds / _total.inMilliseconds).clamp(0.0, 1.0);
              return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                const SizedBox(height: 6),
                ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(value: frac, minHeight: 4, color: fg, backgroundColor: muted.withValues(alpha: 0.3)),
                ),
                const SizedBox(height: 6),
                Row(children: [
                  Icon(Icons.mic_rounded, size: 13, color: muted),
                  const SizedBox(width: 3),
                  Text(_failed ? 'Can\'t play this voice note' : _fmt(playing || pos > Duration.zero ? pos : _total),
                      style: TextStyle(color: muted, fontSize: 11)),
                  const Spacer(),
                  if (widget.time != null)
                    Text(TimeOfDay.fromDateTime(widget.time!).format(context), style: TextStyle(color: muted, fontSize: 10)),
                ]),
              ]);
            },
          ),
        ),
      ]),
    );
  }
}
