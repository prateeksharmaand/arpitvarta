import 'dart:async';
import 'package:flutter/material.dart';
import '../../services/api_service.dart';
import '../../services/socket_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/app_shimmer.dart';

const _statusText = {
  'open': 'Waiting for a professional',
  'assigned': 'Confirmed by you',
  'in_progress': 'In progress',
  'completed': 'Completed',
  'cancelled': 'Cancelled',
  'expired': 'Expired',
  'missed': 'Missed',
  'paused': 'Paused',
};
const _topics = {
  'health': 'Health', 'legal': 'Legal', 'finance': 'Finance', 'tax': 'Tax', 'career': 'Career',
  'education': 'Education', 'family': 'Family', 'business': 'Business', 'other': 'General',
};

String _typeLabel(String? t) => t == 'chat' ? 'Chat' : t == 'voice' ? 'Call' : 'Video call';
IconData _typeIcon(String? t) => t == 'chat' ? Icons.chat_bubble_rounded : t == 'voice' ? Icons.call_rounded : Icons.videocam_rounded;
String _when(dynamic iso) {
  final d = DateTime.tryParse('$iso')?.toLocal();
  if (d == null) return '';
  const m = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const w = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '${w[d.weekday]}, ${d.day} ${m[d.month]} · $h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
}

/// Advance bookings made by users. "Open" lists sessions nobody has taken yet — tap Apply to
/// take one (the first professional to apply gets it; everyone else sees it disappear).
/// "My sessions" are the ones you confirmed, with the client's notes.
class ScheduledSessionsScreen extends StatefulWidget {
  const ScheduledSessionsScreen({super.key});

  @override
  State<ScheduledSessionsScreen> createState() => _ScheduledSessionsScreenState();
}

class _ScheduledSessionsScreenState extends State<ScheduledSessionsScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 3, vsync: this);
  List<Map<String, dynamic>>? _open, _mine, _past;
  final Set<String> _applying = {};
  Timer? _refresh;

  void _onChange(dynamic _) => _load();

  @override
  void initState() {
    super.initState();
    _load();
    final s = SocketService.instance;
    for (final e in const ['scheduled_session_new', 'scheduled_session_taken', 'scheduled_session_removed', 'scheduled_session_updated']) {
      s.on(e, _onChange);
    }
    _refresh = Timer.periodic(const Duration(seconds: 60), (_) => _load());
  }

  @override
  void dispose() {
    final s = SocketService.instance;
    for (final e in const ['scheduled_session_new', 'scheduled_session_taken', 'scheduled_session_removed', 'scheduled_session_updated']) {
      s.offHandler(e, _onChange);
    }
    _refresh?.cancel();
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = await Future.wait([
        ApiService.openScheduledSessions(),
        ApiService.myScheduledSessions(),
        ApiService.myScheduledSessions(scope: 'past'),
      ]);
      List<Map<String, dynamic>> m(List l) => l.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      DateTime at(Map<String, dynamic> b) => DateTime.tryParse('${b['scheduled_at']}') ?? DateTime(2000);
      final mine = m(r[1])..sort((a, b) => at(a).compareTo(at(b)));
      final past = m(r[2])..sort((a, b) => at(b).compareTo(at(a)));
      if (mounted) setState(() { _open = m(r[0]); _mine = mine; _past = past; });
    } catch (e) {
      if (mounted && _open == null) setState(() { _open = []; _mine = []; _past = []; });
    }
  }

  Future<void> _apply(Map<String, dynamic> s) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Take this session?'),
        content: Text('${_typeLabel(s['type'] as String?)} · ${s['duration_minutes']} min\n${_when(s['scheduled_at'])}\n\nYou earn ₹${(s['your_earning'] as num?)?.toStringAsFixed(0) ?? '-'} when it is completed. Please be online at that time.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Not now')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Apply')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _applying.add(s['id'] as String));
    try {
      final msg = await ApiService.applyScheduledSession(s['id'] as String);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg), backgroundColor: context.clr.success));
      await _load();
      _tabs.animateTo(1);
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message), backgroundColor: context.clr.error));
      _load(); // someone else took it: it disappears from the list
    } finally {
      if (mounted) setState(() => _applying.remove(s['id']));
    }
  }

  Future<void> _withdraw(Map<String, dynamic> s) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Give this session back?'),
        content: const Text('It goes back to the open list so another professional can take it.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep it')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Withdraw')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      final msg = await ApiService.withdrawScheduledSession(s['id'] as String);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      _load();
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message), backgroundColor: context.clr.error));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('My bookings'),
        bottom: TabBar(controller: _tabs, tabs: [
          Tab(text: 'Open${_open != null && _open!.isNotEmpty ? ' (${_open!.length})' : ''}'),
          Tab(text: 'Upcoming${_mine != null && _mine!.isNotEmpty ? ' (${_mine!.length})' : ''}'),
          const Tab(text: 'Past'),
        ]),
      ),
      body: _open == null
          ? const ShimmerSkeleton.list()
          : TabBarView(controller: _tabs, children: [
              _list(_open!, 'No open sessions right now. New bookings appear here instantly.', (s) => _card(s, open: true)),
              _list(_mine!, 'No upcoming sessions. Apply for a session from the Open tab.', (s) => _card(s)),
              _list(_past!, 'No past bookings yet.', (s) => _card(s, past: true)),
            ]),
    );
  }

  Widget _list(List<Map<String, dynamic>> items, String empty, Widget Function(Map<String, dynamic>) build) => RefreshIndicator(
        onRefresh: _load,
        child: items.isEmpty
            ? ListView(children: [
                const SizedBox(height: 100),
                Icon(Icons.event_note, size: 56, color: context.clr.txtMuted),
                const SizedBox(height: 12),
                Padding(padding: const EdgeInsets.symmetric(horizontal: 40), child: Text(empty, textAlign: TextAlign.center, style: TextStyle(color: context.clr.txtMuted))),
              ])
            : ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 100),
                itemCount: items.length,
                separatorBuilder: (_, __) => const SizedBox(height: 12),
                itemBuilder: (_, i) => build(items[i]),
              ),
      );

  Widget _card(Map<String, dynamic> s, {bool open = false, bool past = false}) {
    final status = s['status'] as String?;
    final applying = _applying.contains(s['id']);
    final hoursLeft = DateTime.tryParse('${s['scheduled_at']}')?.difference(DateTime.now()).inMinutes;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: open ? context.clr.accent.withValues(alpha: 0.5) : context.clr.border)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          CircleAvatar(backgroundColor: context.clr.accent.withValues(alpha: 0.15), child: Icon(_typeIcon(s['type'] as String?), color: context.clr.accent, size: 20)),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${_typeLabel(s['type'] as String?)} · ${s['duration_minutes']} min', style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.bold)),
            Text(_when(s['scheduled_at']), style: TextStyle(color: context.clr.accent, fontSize: 12, fontWeight: FontWeight.w600)),
          ])),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text('₹${(s['your_earning'] as num?)?.toStringAsFixed(0) ?? ''}', style: TextStyle(color: context.clr.success, fontWeight: FontWeight.bold, fontSize: 16)),
            Text(past && status == 'completed' ? 'earned' : 'you earn', style: TextStyle(color: context.clr.txtMuted, fontSize: 10)),
          ]),
        ]),
        const SizedBox(height: 10),
        Wrap(spacing: 6, runSpacing: 6, children: [
          if (s['booked_directly'] == true)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(color: context.clr.accent.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(20)),
              child: Text('Booked you directly', style: TextStyle(color: context.clr.accent, fontSize: 11, fontWeight: FontWeight.w600)),
            ),
          _chip('${s['user_name']}'),
          _chip(_topics[s['topic']] ?? 'General'),
          if (s['language'] != null) _chip('${s['language']}'),
          if (!open) _chip(_statusText[status] ?? '$status'),
        ]),
        if (s['notes'] != null) ...[
          const SizedBox(height: 6),
          Text('“${s['notes']}”', style: TextStyle(color: context.clr.txtSecondary, fontSize: 12, fontStyle: FontStyle.italic)),
        ],
        const SizedBox(height: 10),
        if (open)
          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              onPressed: applying ? null : () => _apply(s),
              icon: applying ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.how_to_reg),
              label: Text(applying ? 'Applying…' : 'Apply — I will take this session'),
            ),
          )
        else if (!past)
          Row(children: [
            const Spacer(),
            if (status == 'assigned' && (hoursLeft ?? 0) >= 120)
              TextButton(onPressed: () => _withdraw(s), child: Text('Withdraw', style: TextStyle(color: context.clr.error))),
          ]),
        if (!open && !past && status == 'assigned')
          Text('Stay online at the session time — the client joins from their app and you get the usual request popup.',
              style: TextStyle(color: context.clr.txtMuted, fontSize: 11)),
      ]),
    );
  }

  Widget _chip(String t) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(color: context.clr.surface, borderRadius: BorderRadius.circular(20), border: Border.all(color: context.clr.border)),
        child: Text(t, style: TextStyle(color: context.clr.txtSecondary, fontSize: 11)),
      );
}
