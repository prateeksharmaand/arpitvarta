import 'package:flutter/material.dart';
import '../../models/professional.dart';
import '../../services/api_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/coupon_widgets.dart';
import '../wallet/wallet_screen.dart';
import 'my_bookings_screen.dart';
import '../../services/feature_flags.dart';
import '../../widgets/app_shimmer.dart';

/// Book a consultation in advance: pick chat / call / video, a duration and a time,
/// pay the fixed price from the wallet. A professional then accepts the booking; its status
/// is shown in My Bookings. With [professional] set (e.g. from an offline professional's
/// profile) the booking goes straight to that professional.
class BookSessionScreen extends StatefulWidget {
  final Professional? professional;
  final String? initialType;
  const BookSessionScreen({super.key, this.professional, this.initialType});

  @override
  State<BookSessionScreen> createState() => _BookSessionScreenState();
}

class _BookSessionScreenState extends State<BookSessionScreen> {
  List<Map<String, dynamic>> _prices = [];
  Map<String, dynamic> _rules = {};
  String _type = 'chat';
  int? _duration;
  DateTime? _when;
  String _topic = 'health';
  String? _language;
  final _notes = TextEditingController();
  AppliedCoupon? _coupon;
  bool _loading = true;
  bool _booking = false;
  String? _error;

  static const _topics = {
    'health': 'Health', 'legal': 'Legal', 'finance': 'Finance', 'tax': 'Tax', 'career': 'Career',
    'education': 'Education', 'family': 'Family', 'business': 'Business', 'other': 'Other',
  };

  @override
  void initState() {
    super.initState();
    if (widget.initialType != null) _type = widget.initialType!;
    _init();
  }

  Future<void> _init() async {
    try {
      final r = await ApiService.getSessionPrices();
      if (!mounted) return;
      setState(() {
        _prices = (r['data'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
        _rules = Map<String, dynamic>.from(r['rules'] as Map? ?? {});
        _pickDefaultDuration();
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<Map<String, dynamic>> get _forType => _prices.where((p) => p['type'] == _type).toList();
  Map<String, dynamic>? get _price => _forType.where((p) => p['duration_minutes'] == _duration).firstOrNull;
  /// Booked with a professional who offers this kind of session for free (the server checks again).
  bool get _free => widget.professional?.isFree(_type) ?? false;
  double get _amount => _free ? 0 : ((_price?['price'] as num?) ?? 0).toDouble();
  double get _discount => _free ? 0 : ((_coupon?.benefit['discount'] as num?) ?? 0).toDouble();

  void _pickDefaultDuration() {
    final list = _forType;
    if (list.isEmpty) { _duration = null; return; }
    if (!list.any((p) => p['duration_minutes'] == _duration)) _duration = list.length > 1 ? list[1]['duration_minutes'] as int : list.first['duration_minutes'] as int;
  }

  Future<void> _pickWhen() async {
    final lead = Duration(minutes: (_rules['min_lead_minutes'] as num?)?.toInt() ?? 60);
    final first = DateTime.now().add(lead);
    final last = DateTime.now().add(Duration(days: (_rules['max_ahead_days'] as num?)?.toInt() ?? 30));
    final d = await showDatePicker(context: context, initialDate: _when ?? first, firstDate: DateTime(first.year, first.month, first.day), lastDate: last, helpText: 'Session date');
    if (d == null || !mounted) return;
    final t = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_when ?? first.add(const Duration(minutes: 30))), helpText: 'Session time');
    if (t == null) return;
    final when = DateTime(d.year, d.month, d.day, t.hour, t.minute);
    if (when.isBefore(first)) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Please choose a time at least ${lead.inMinutes >= 60 ? '${lead.inMinutes ~/ 60} hour(s)' : '${lead.inMinutes} minutes'} from now')));
      return;
    }
    setState(() => _when = when);
  }

  String _fmtWhen(DateTime d) {
    const m = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return '${d.day} ${m[d.month]} ${d.year}, ${TimeOfDay.fromDateTime(d).format(context)}';
  }

  Future<void> _book() async {
    if (_duration == null || _price == null) return _snack('Choose a duration');
    if (_when == null) return _snack('Choose the date and time');
    final payable = _amount - _discount;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Confirm booking'),
        content: Text(_free
            ? '${_typeLabel(_type)} · $_duration min\n${_fmtWhen(_when!)}\n\nWith ${widget.professional!.displayName}. This session is free — nothing is paid from your wallet.'
            : '${_typeLabel(_type)} · $_duration min\n${_fmtWhen(_when!)}\n\n₹${payable.toStringAsFixed(0)} will be paid from your wallet.'
            '${_discount > 0 ? ' (₹${_discount.toStringAsFixed(0)} coupon discount)' : ''}\n\n'
            '${widget.professional != null ? 'With ${widget.professional!.displayName}. ' : ''}If no professional takes it, or you cancel, the full amount is refunded.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Back')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: Text(_free ? 'Book free' : 'Pay ₹${payable.toStringAsFixed(0)}')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _booking = true);
    try {
      await ApiService.bookSession({
        'type': _type,
        'duration_minutes': _duration,
        'scheduled_at': _when!.toUtc().toIso8601String(),
        'topic': _topic,
        if (_language != null) 'language': _language,
        if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
        if (_coupon != null && !_free) 'coupon_code': _coupon!.code,
        if (widget.professional != null) 'professional_id': widget.professional!.id,
      });
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(widget.professional != null
          ? 'Booked with ${widget.professional!.displayName}! You will get a reminder before it starts.'
          : 'Booked! We will tell you as soon as a professional accepts.')));
      Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => const MyBookingsScreen()));
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.statusCode == 402) {
        final add = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Low balance'),
            content: Text(e.message),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
              ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Add money')),
            ],
          ),
        );
        if (add == true && mounted) Navigator.push(context, MaterialPageRoute(builder: (_) => const WalletScreen()));
      } else {
        _snack(e.message);
      }
    } catch (e) {
      _snack(e.toString());
    } finally {
      if (mounted) setState(() => _booking = false);
    }
  }

  void _snack(String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));
  String _typeLabel(String t) => t == 'chat' ? 'Chat' : t == 'voice' ? 'Call' : 'Video call';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.professional != null ? 'Book with ${widget.professional!.displayName}' : 'Book a session'),
        actions: [TextButton(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const MyBookingsScreen())), child: const Text('My bookings'))],
      ),
      body: _loading
          ? const ShimmerSkeleton.detail()
          : _error != null
              ? Center(child: TextButton(onPressed: () { setState(() { _loading = true; _error = null; }); _init(); }, child: Text('$_error\nTap to retry', textAlign: TextAlign.center)))
              : ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(color: context.clr.accent.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(14)),
                    child: Text(widget.professional != null
                        ? '${widget.professional!.displayName} is not online right now. Pick a time that suits you and the session is booked with them. You will get a reminder before it starts.'
                        : 'Pick a time that suits you. Our professionals see your booking and one of them confirms it. You will get a reminder before it starts.',
                        style: TextStyle(color: context.clr.txtSecondary, fontSize: 12)),
                  ),
                  const SizedBox(height: 16),
                  _label('Consultation type'),
                  Row(children: [
                    for (final t in [const ['chat', Icons.chat_bubble_rounded], const ['voice', Icons.call_rounded], if (FeatureFlags.videoEnabled) const ['video', Icons.videocam_rounded]])
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          child: ChoiceChip(
                            avatar: Icon(t[1] as IconData, size: 16),
                            label: Text(_typeLabel(t[0] as String)),
                            selected: _type == t[0],
                            onSelected: (_) => setState(() { _type = t[0] as String; _pickDefaultDuration(); }),
                          ),
                        ),
                      ),
                  ]),
                  const SizedBox(height: 16),
                  _label('Duration'),
                  if (_forType.isEmpty) Text('Not available right now.', style: TextStyle(color: context.clr.txtMuted)),
                  Wrap(spacing: 10, runSpacing: 10, children: [
                    for (final p in _forType)
                      GestureDetector(
                        onTap: () => setState(() => _duration = p['duration_minutes'] as int),
                        child: Container(
                          width: 100,
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          decoration: BoxDecoration(
                            color: _duration == p['duration_minutes'] ? context.clr.accent.withValues(alpha: 0.15) : context.clr.card,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: _duration == p['duration_minutes'] ? context.clr.accent : context.clr.border, width: 1.4),
                          ),
                          child: Column(children: [
                            Text('${p['duration_minutes']} min', style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.bold)),
                            Text(_free ? 'Free' : '₹${(p['price'] as num).toStringAsFixed(0)}', style: TextStyle(color: _free ? context.clr.success : context.clr.accent, fontWeight: FontWeight.w600)),
                          ]),
                        ),
                      ),
                  ]),
                  const SizedBox(height: 16),
                  _label('Date & time'),
                  OutlinedButton.icon(
                    onPressed: _pickWhen,
                    icon: const Icon(Icons.event),
                    label: Text(_when == null ? 'Choose date and time' : _fmtWhen(_when!)),
                  ),
                  const SizedBox(height: 16),
                  _label('Topic'),
                  Wrap(spacing: 8, runSpacing: 4, children: [
                    for (final e in _topics.entries) ChoiceChip(label: Text(e.value), selected: _topic == e.key, onSelected: (_) => setState(() => _topic = e.key)),
                  ]),
                  const SizedBox(height: 16),
                  _label('Preferred language (optional)'),
                  Wrap(spacing: 8, children: [
                    for (final l in const ['Hindi', 'English', 'Hinglish'])
                      ChoiceChip(label: Text(l), selected: _language == l, onSelected: (_) => setState(() => _language = _language == l ? null : l)),
                  ]),
                  const SizedBox(height: 12),
                  TextField(controller: _notes, maxLines: 3, maxLength: 1000, decoration: const InputDecoration(labelText: 'Your question (optional)', hintText: 'What would you like to ask?')),
                  const SizedBox(height: 18),
                  if (!_free) ...[
                    _label('Coupon'),
                    CouponField(couponContext: 'scheduled_session', amount: _amount, onChanged: (c) => setState(() => _coupon = c)),
                    const SizedBox(height: 16),
                  ],
                  if (_price != null)
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(color: context.clr.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: context.clr.border)),
                      child: Column(children: [
                        _row('Price', _free ? 'Free' : '₹${_amount.toStringAsFixed(0)}', color: _free ? context.clr.success : null),
                        if (_discount > 0) _row('Coupon', '−₹${_discount.toStringAsFixed(0)}', color: context.clr.success),
                        const Divider(),
                        _row('You pay', '₹${(_amount - _discount).toStringAsFixed(0)}', bold: true),
                      ]),
                    ),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: _booking || _price == null ? null : _book,
                    child: _booking ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(_free ? 'Book free session' : 'Book & pay ₹${(_amount - _discount).toStringAsFixed(0)}'),
                  ),
                  const SizedBox(height: 8),
                  Text('Free cancellation up to ${(_rules['user_cancel_hours'] as num?)?.toString() ?? '1'} hour(s) before the start. Full refund if no professional accepts.',
                      textAlign: TextAlign.center, style: TextStyle(color: context.clr.txtMuted, fontSize: 11)),
                ]),
    );
  }

  Widget _label(String t) => Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(t, style: TextStyle(color: context.clr.txtPrimary, fontWeight: FontWeight.w700)));
  Widget _row(String k, String v, {Color? color, bool bold = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          Text(k, style: TextStyle(color: context.clr.txtSecondary)),
          const Spacer(),
          Text(v, style: TextStyle(color: color ?? context.clr.txtPrimary, fontWeight: bold ? FontWeight.bold : FontWeight.w500)),
        ]),
      );
}
