import 'dart:async';
import 'package:flutter/material.dart';
import '../../models/professional.dart';
import '../../services/api_service.dart';
import '../../services/socket_service.dart';
import '../../theme/app_theme.dart';
import '../consultation/call_screen.dart';
import '../consultation/chat_screen.dart';
import 'book_session_screen.dart';
import '../../widgets/app_shimmer.dart';

const _statusText = {
  'open': 'Waiting for a professional',
  'assigned': 'Professional confirmed',
  'in_progress': 'In progress',
  'completed': 'Completed',
  'cancelled': 'Cancelled',
  'expired': 'No professional available · refunded',
  'missed': 'Missed · refunded',
  'paused': 'Paused',
};

Color bookingColor(BuildContext context, String? s) => switch (s) {
      'open' => Colors.amber.shade700,
      'assigned' => Colors.blue,
      'in_progress' => Colors.purple,
      'completed' => context.clr.success,
      'cancelled' || 'expired' || 'missed' => context.clr.error,
      _ => context.clr.txtMuted,
    };

String _typeLabel(String? t) => t == 'chat' ? 'Chat' : t == 'voice' ? 'Call' : 'Video call';
IconData _typeIcon(String? t) => t == 'chat' ? Icons.chat_bubble_rounded : t == 'voice' ? Icons.call_rounded : Icons.videocam_rounded;
String _when(dynamic iso) {
  final d = DateTime.tryParse('$iso')?.toLocal();
  if (d == null) return '';
  const m = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '${d.day} ${m[d.month]} ${d.year}, $h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
}

/// The user's advance bookings with live status (updated over the socket), the timeline,
/// cancel, and Join when the slot opens.
class MyBookingsScreen extends StatefulWidget {
  const MyBookingsScreen({super.key});

  @override
  State<MyBookingsScreen> createState() => _MyBookingsScreenState();
}

class _MyBookingsScreenState extends State<MyBookingsScreen> {
  // Advance (scheduled) sessions
  List<Map<String, dynamic>>? _items;
  String? _error;
  Timer? _tick;

  static const _sessionUpcoming = {'open', 'assigned', 'in_progress', 'paused'};

  void _onUpdate(dynamic _) => _load();

  @override
  void initState() {
    super.initState();
    _load();
    SocketService.instance.on('scheduled_session_updated', _onUpdate);
    // "Join" becomes available at the slot time without a refresh
    _tick = Timer.periodic(const Duration(seconds: 30), (_) { if (mounted) _load(); });
  }

  @override
  void dispose() {
    SocketService.instance.offHandler('scheduled_session_updated', _onUpdate);
    _tick?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = await ApiService.mySessions();
      final all = <Map<String, dynamic>>[
        for (final e in r) Map<String, dynamic>.from(e as Map),
      ];
      if (mounted) setState(() { _items = all; _error = null; });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  bool _upcoming(Map<String, dynamic> b) => _sessionUpcoming.contains(b['status']);

  /// When it happens: the session slot, else the booking time.
  DateTime _when(Map<String, dynamic> b) => DateTime.tryParse('${b['scheduled_at'] ?? b['created_at']}') ?? DateTime(2000);

  void _book() => showModalBottomSheet(
        context: context,
        backgroundColor: context.clr.surface,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
        builder: (ctx) => SafeArea(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const SizedBox(height: 8),
            ListTile(
              leading: Icon(Icons.event_available_rounded, color: context.clr.accent),
              title: const Text('Book a session'),
              subtitle: const Text('Chat or call at a time you choose'),
              onTap: () { Navigator.pop(ctx); Navigator.push(context, MaterialPageRoute(builder: (_) => const BookSessionScreen())).then((_) => _load()); },
            ),
            const SizedBox(height: 8),
          ]),
        ),
      );

  Widget _list(List<Map<String, dynamic>> items, String empty) => RefreshIndicator(
        onRefresh: _load,
        child: items.isEmpty
            ? ListView(children: [
                const SizedBox(height: 100),
                Icon(Icons.event_available, size: 56, color: context.clr.txtMuted),
                const SizedBox(height: 12),
                Center(child: Text(empty, style: TextStyle(color: context.clr.txtMuted))),
              ])
            : ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 100),
                itemCount: items.length,
                separatorBuilder: (_, __) => const SizedBox(height: 12),
                itemBuilder: (_, i) => _BookingCard(b: items[i], onChanged: _load),
              ),
      );

  @override
  Widget build(BuildContext context) {
    final items = _items ?? const <Map<String, dynamic>>[];
    final upcoming = items.where(_upcoming).toList()..sort((a, b) => _when(a).compareTo(_when(b)));
    final past = items.where((b) => !_upcoming(b)).toList()..sort((a, b) => _when(b).compareTo(_when(a)));
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('My bookings'),
          bottom: TabBar(tabs: [
            Tab(text: 'Upcoming${upcoming.isNotEmpty ? ' (${upcoming.length})' : ''}'),
            const Tab(text: 'Past'),
          ]),
        ),
        floatingActionButton: FloatingActionButton.extended(onPressed: _book, icon: const Icon(Icons.add), label: const Text('Book')),
        body: _items == null
            ? (_error != null ? Center(child: TextButton(onPressed: _load, child: Text('$_error\nTap to retry', textAlign: TextAlign.center))) : const ShimmerSkeleton.list())
            : TabBarView(children: [
                _list(upcoming, 'No upcoming sessions'),
                _list(past, 'No past bookings yet'),
              ]),
      ),
    );
  }
}

class _BookingCard extends StatelessWidget {
  final Map<String, dynamic> b;
  final VoidCallback onChanged;
  const _BookingCard({required this.b, required this.onChanged});

  void _join(BuildContext context) {
    final pro = Professional.fromJson({'id': b['professional_id'], 'display_name': b['professional_name'] ?? 'Professional', 'avatar_url': b['professional_avatar'], 'is_online': true});
    SocketService.pendingExtras[pro.id] = {'scheduled_session_id': b['id']};
    final screen = b['type'] == 'chat' ? ChatScreen(professional: pro) : CallScreen(professional: pro, callType: b['type'] as String);
    Navigator.push(context, MaterialPageRoute(builder: (_) => screen)).then((_) => onChanged());
  }

  @override
  Widget build(BuildContext context) {
    final status = b['status'] as String?;
    final color = bookingColor(context, status);
    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => BookingDetailScreen(id: b['id'] as String))).then((_) => onChanged()),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: context.clr.border)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            CircleAvatar(backgroundColor: context.clr.accent.withValues(alpha: 0.15), child: Icon(_typeIcon(b['type'] as String?), color: context.clr.accent, size: 20)),
            const SizedBox(width: 10),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${_typeLabel(b['type'] as String?)} · ${b['duration_minutes']} min', style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.bold)),
              Text(_when(b['scheduled_at']), style: TextStyle(color: context.clr.txtSecondary, fontSize: 12)),
            ])),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
              child: Text(_statusText[status] ?? '$status', style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w600)),
            ),
          ]),
          const SizedBox(height: 10),
          Text(b['professional_name'] != null ? 'Professional: ${b['professional_name']}' : 'A professional will confirm your booking soon',
              style: TextStyle(color: context.clr.txtSecondary, fontSize: 13)),
          Text(b['is_free'] == true ? '${b['booking_no']} · Free session' : '${b['booking_no']} · Paid ₹${num.tryParse('${b['amount_paid']}')?.toStringAsFixed(0) ?? b['amount_paid']}',
              style: TextStyle(color: context.clr.txtMuted, fontSize: 11)),
          if (b['can_join'] == true) ...[
            const SizedBox(height: 10),
            SizedBox(width: double.infinity, child: ElevatedButton.icon(onPressed: () => _join(context), icon: Icon(_typeIcon(b['type'] as String?)), label: const Text('Join session'))),
          ] else if (status == 'assigned') ...[
            const SizedBox(height: 6),
            Text('You can join from ${_when(b['join_opens_at'])}', style: TextStyle(color: context.clr.accent, fontSize: 12)),
          ],
        ]),
      ),
    );
  }
}

/// One booking: details, status timeline and cancel.
class BookingDetailScreen extends StatefulWidget {
  final String id;
  const BookingDetailScreen({super.key, required this.id});

  @override
  State<BookingDetailScreen> createState() => _BookingDetailScreenState();
}

class _BookingDetailScreenState extends State<BookingDetailScreen> {
  Map<String, dynamic>? _b;
  bool _busy = false;

  void _onUpdate(dynamic d) { if (d is Map && d['id'] == widget.id) _load(); }

  @override
  void initState() {
    super.initState();
    _load();
    SocketService.instance.on('scheduled_session_updated', _onUpdate);
  }

  @override
  void dispose() {
    SocketService.instance.offHandler('scheduled_session_updated', _onUpdate);
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final b = await ApiService.getSession(widget.id);
      if (mounted) setState(() => _b = b);
    } catch (_) {}
  }

  Future<void> _cancel() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel booking?'),
        content: const Text('The full amount will be refunded to your wallet.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep it')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Cancel booking')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _busy = true);
    try {
      final msg = await ApiService.cancelSession(widget.id);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      await _load();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = _b;
    return Scaffold(
      appBar: AppBar(title: Text(b?['booking_no'] as String? ?? 'Booking')),
      body: b == null
          ? const ShimmerSkeleton.list()
          : ListView(padding: const EdgeInsets.all(16), children: [
              _BookingCard(b: b, onChanged: _load),
              const SizedBox(height: 16),
              Text('Status', style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.bold, fontSize: 16)),
              const SizedBox(height: 8),
              for (final e in (b['events'] as List? ?? []))
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Column(children: [
                    Container(width: 12, height: 12, margin: const EdgeInsets.only(top: 3), decoration: BoxDecoration(color: bookingColor(context, e['status'] as String?), shape: BoxShape.circle)),
                    Container(width: 2, height: 40, color: context.clr.border),
                  ]),
                  const SizedBox(width: 10),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(_statusText[e['status']] ?? '${e['status']}', style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.w600)),
                    if (e['note'] != null) Text('${e['note']}', style: TextStyle(color: context.clr.txtSecondary, fontSize: 12)),
                    Text(_when(e['created_at']), style: TextStyle(color: context.clr.txtMuted, fontSize: 11)),
                  ])),
                ]),
              const SizedBox(height: 12),
              if (num.tryParse('${b['refunded_amount']}') != null && num.parse('${b['refunded_amount']}') > 0)
                Text('₹${num.parse('${b['refunded_amount']}').toStringAsFixed(0)} refunded to your wallet.', style: TextStyle(color: context.clr.success)),
              if (b['status'] == 'open' || b['status'] == 'assigned')
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: OutlinedButton(onPressed: _busy ? null : _cancel, style: OutlinedButton.styleFrom(foregroundColor: context.clr.error), child: const Text('Cancel booking')),
                ),
            ]),
    );
  }
}
