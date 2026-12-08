import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'analytics_service.dart';
import '../models/user.dart';
import '../models/professional.dart';

class ApiService {
  /// Backend host. Production by default; point a test build elsewhere with
  /// `--dart-define=API_HOST=http://10.0.2.2:3000` (Android emulator).
  static const String apiHost = String.fromEnvironment('API_HOST', defaultValue: 'https://arpitvartaapi.noushealthcare.online');
  static const String baseUrl = '$apiHost/api';
  static const String socketUrl = apiHost;
  static const _storage = FlutterSecureStorage();

  /// Full URL for a photo/media path from the server. Some records store a
  /// server-relative path ("/uploads/..."); image loaders need an absolute URL.
  static String? mediaUrl(dynamic v) {
    if (v is! String || v.trim().isEmpty) return null;
    if (v.startsWith('http://') || v.startsWith('https://')) return v;
    if (v.startsWith('/')) return '$socketUrl$v';
    return null;
  }

  static Future<String?> getToken() => _storage.read(key: 'auth_token');
  static Future<void> saveToken(String t) => _storage.write(key: 'auth_token', value: t);
  static Future<void> clearToken() => _storage.delete(key: 'auth_token');

  static Future<Map<String, String>> _headers({bool auth = false}) async {
    final h = {'Content-Type': 'application/json'};
    if (auth) {
      final t = await getToken();
      if (t != null) h['Authorization'] = 'Bearer $t';
    }
    return h;
  }

  /// Called once when an authenticated request comes back 401 (token expired or
  /// revoked). main.dart signs the user out and returns to Login.
  static Future<void> Function()? onSessionExpired;
  static bool _expiring = false;

  static Future<Map<String, dynamic>> _handle(http.Response r) async {
    if (r.statusCode == 401 && r.request?.headers['Authorization'] != null && !_expiring) {
      _expiring = true;
      Future(() async {
        try {
          await onSessionExpired?.call();
        } finally {
          _expiring = false;
        }
      });
    }
    // Guard against HTML error pages / empty responses (nginx 502, 503, etc.)
    final body = r.body.trim();
    if (body.isEmpty) {
      throw ApiException('Server returned empty response (${r.statusCode})', r.statusCode);
    }
    if (!body.startsWith('{') && !body.startsWith('[')) {
      // Server returned HTML — likely a 502 Bad Gateway or nginx error page
      throw ApiException('Server error (${r.statusCode}): API server may be down or misconfigured', r.statusCode);
    }
    Map<String, dynamic> data;
    try {
      data = jsonDecode(body) as Map<String, dynamic>;
    } catch (_) {
      throw ApiException('Invalid response format (${r.statusCode})', r.statusCode);
    }
    if (r.statusCode >= 200 && r.statusCode < 300) return data;
    throw ApiException(data['message'] ?? 'Request failed', r.statusCode);
  }

  // ── Auth ──────────────────────────────────────────────────────
  /// Professionals sign up here themselves (account_type 'professional'), then submit their profile for review.
  static Future<Map<String, dynamic>> register({required String email, required String password, required String name, String? phone, String? city}) async {
    final r = await http.post(Uri.parse('$baseUrl/auth/register'), headers: await _headers(), body: jsonEncode({'email': email, 'password': password, 'name': name, 'phone': phone, 'city': city, 'account_type': 'professional'}));
    return _handle(r);
  }

  /// Forgot password, step 1: emails a 6-digit code (same answer whether or not the account exists).
  static Future<String> forgotPassword(String email) async {
    final r = await http.post(Uri.parse('$baseUrl/auth/forgot-password'), headers: await _headers(), body: jsonEncode({'email': email}));
    return ((await _handle(r))['message'] as String?) ?? 'Check your email for the code.';
  }

  /// Forgot password, step 2: the code from the email and the new password.
  static Future<String> resetPassword(String email, String code, String newPassword) async {
    final r = await http.post(Uri.parse('$baseUrl/auth/reset-password'), headers: await _headers(), body: jsonEncode({'email': email, 'code': code, 'new_password': newPassword}));
    return ((await _handle(r))['message'] as String?) ?? 'Password changed.';
  }

  static Future<Map<String, dynamic>> login(String email, String password, {String loginAs = 'user'}) async {
    final r = await http.post(Uri.parse('$baseUrl/auth/login'), headers: await _headers(), body: jsonEncode({'email': email, 'password': password, 'login_as': loginAs}));
    return _handle(r);
  }

  static Future<User> getProfile() async {
    final r = await http.get(Uri.parse('$baseUrl/auth/profile'), headers: await _headers(auth: true));
    return User.fromJson((await _handle(r))['data']);
  }

  static Future<void> changePassword(String currentPassword, String newPassword) async {
    final r = await http.post(Uri.parse('$baseUrl/auth/change-password'),
        headers: await _headers(auth: true),
        body: jsonEncode({'current_password': currentPassword, 'new_password': newPassword}));
    await _handle(r);
  }

  static Future<Map<String, dynamic>> updateProfile(Map<String, dynamic> data) async {
    final r = await http.put(Uri.parse('$baseUrl/auth/profile'), headers: await _headers(auth: true), body: jsonEncode(data));
    return _handle(r);
  }

  static Future<Map<String, dynamic>> uploadAvatar(File imageFile) async {
    final token = await getToken();
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl/auth/avatar'));
    if (token != null) request.headers['Authorization'] = 'Bearer $token';
    request.files.add(await http.MultipartFile.fromPath('avatar', imageFile.path));
    final streamed = await request.send();
    final r = await http.Response.fromStream(streamed);
    return _handle(r);
  }

  /// Uploads a voice note for a chat that is not end-to-end encrypted; returns its URL.
  static Future<String> uploadChatAudio(File audioFile) async {
    final token = await getToken();
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl/consultations/upload-audio'));
    if (token != null) request.headers['Authorization'] = 'Bearer $token';
    request.files.add(await http.MultipartFile.fromPath('file', audioFile.path, contentType: MediaType('audio', 'mp4')));
    final r = await http.Response.fromStream(await request.send());
    final data = await _handle(r);
    return (data['data']?['url'] ?? data['url']) as String;
  }

  static Future<String> uploadChatImage(File imageFile) async {
    final token = await getToken();
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl/consultations/upload-image'));
    if (token != null) request.headers['Authorization'] = 'Bearer $token';
    request.files.add(await http.MultipartFile.fromPath('image', imageFile.path));
    final streamed = await request.send();
    final r = await http.Response.fromStream(streamed);
    final data = await _handle(r);
    return (data['data']?['url'] ?? data['url']) as String;
  }

  // ── Dashboard ─────────────────────────────────────────────────
  static Future<Map<String, dynamic>> getDashboard() async {
    final r = await http.get(Uri.parse('$baseUrl/dashboard'), headers: await _headers(auth: true));
    return _handle(r);
  }

  // ── Professionals ───────────────────────────────────────────────
  static Future<List<Professional>> getProfessionals({String? specialization, String? sort, bool? onlineOnly, int page = 1}) async {
    final params = <String, String>{'page': '$page', 'limit': '20'};
    if (specialization != null) params['specialization'] = specialization;
    if (sort != null) params['sort'] = sort;
    if (onlineOnly == true) params['online_only'] = 'true';
    final uri = Uri.parse('$baseUrl/professionals').replace(queryParameters: params);
    final r = await http.get(uri, headers: await _headers(auth: true));
    return ((await _handle(r))['data'] as List).map((e) => Professional.fromJson(e)).toList();
  }

  static Future<Professional> getProfessional(String id) async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/$id'), headers: await _headers(auth: true));
    return Professional.fromJson((await _handle(r))['data']);
  }

  static Future<List<Review>> getProfessionalReviews(String id) async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/$id/reviews'), headers: await _headers(auth: true));
    return ((await _handle(r))['data'] as List).map((e) => Review.fromJson(e)).toList();
  }

  static Future<void> submitReview(String professionalId, int rating, String text, String consultationId) async {
    final r = await http.post(Uri.parse('$baseUrl/professionals/$professionalId/reviews'), headers: await _headers(auth: true), body: jsonEncode({'rating': rating, 'review_text': text, 'consultation_id': consultationId}));
    await _handle(r);
  }

  static Future<void> endConsultation(String consultationId) async {
    final r = await http.patch(Uri.parse('$baseUrl/consultations/$consultationId/end'), headers: await _headers(auth: true));
    await _handle(r);
  }

  static Future<List<Consultation>> getConsultationHistory() async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/consultations/history'), headers: await _headers(auth: true));
    return ((await _handle(r))['data'] as List).map((e) => Consultation.fromJson(e)).toList();
  }

  // ── Wallet ────────────────────────────────────────────────────
  static Future<WalletData> getWallet() async {
    final r = await http.get(Uri.parse('$baseUrl/wallet'), headers: await _headers(auth: true));
    return WalletData.fromJson((await _handle(r))['data']);
  }

  static Future<Map<String, dynamic>> getWalletStats() async {
    final r = await http.get(Uri.parse('$baseUrl/wallet/stats'), headers: await _headers(auth: true));
    return _handle(r);
  }

  static Future<List<WalletTransaction>> getTransactions() async {
    final r = await http.get(Uri.parse('$baseUrl/wallet/transactions'), headers: await _headers(auth: true));
    return ((await _handle(r))['data'] as List).map((e) => WalletTransaction.fromJson(e)).toList();
  }

  static Future<Map<String, dynamic>> createAddMoneyOrder(double amount) async {
    final r = await http.post(Uri.parse('$baseUrl/wallet/add-money/order'), headers: await _headers(auth: true), body: jsonEncode({'amount': amount}));
    final res = await _handle(r);
    AnalyticsService.instance.logBeginCheckout(amount: amount, orderId: res['data']?['order_id']?.toString());
    return res;
  }

  static Future<WalletData> verifyAndCredit(Map<String, dynamic> payload) async {
    final r = await http.post(Uri.parse('$baseUrl/wallet/add-money/verify'), headers: await _headers(auth: true), body: jsonEncode(payload));
    final wallet = WalletData.fromJson((await _handle(r))['data']);
    AnalyticsService.instance.logPurchase(orderId: payload['order_id']?.toString());
    return wallet;
  }

  static Future<List<SubscriptionPlan>> getSubscriptionPlans() async {
    final r = await http.get(Uri.parse('$baseUrl/wallet/plans'), headers: await _headers(auth: true));
    return ((await _handle(r))['data'] as List).map((e) => SubscriptionPlan.fromJson(e)).toList();
  }

  static Future<void> purchaseSubscription(String planId) async {
    final r = await http.post(Uri.parse('$baseUrl/wallet/subscribe'), headers: await _headers(auth: true), body: jsonEncode({'plan_id': planId}));
    await _handle(r);
    AnalyticsService.instance.log('purchase_subscription', {'plan_id': planId});
  }

  // ── Agora ─────────────────────────────────────────────────────
  static Future<Map<String, dynamic>> getAgoraToken(String channel, {int uid = 0}) async {
    final r = await http.get(Uri.parse('$baseUrl/agora/token?channel=$channel&uid=$uid'), headers: await _headers(auth: true));
    return await _handle(r);
  }

  // ── Live & Community ──────────────────────────────────────────
  static Future<List<LiveSession>> getLiveSessions() async {
    final r = await http.get(Uri.parse('$baseUrl/live/sessions?mine=1'), headers: await _headers(auth: true));
    return ((await _handle(r))['data'] as List).map((e) => LiveSession.fromJson(e)).toList();
  }

  static Future<List<CommunityPost>> getCommunityPosts({String? category}) async {
    final r = await http.get(Uri.parse('$baseUrl/live/community${category != null ? "?category=$category" : ""}'), headers: await _headers(auth: true));
    return ((await _handle(r))['data'] as List).map((e) => CommunityPost.fromJson(e)).toList();
  }

  static Future<void> toggleLike(String postId) async {
    final r = await http.post(Uri.parse('$baseUrl/live/community/$postId/like'), headers: await _headers(auth: true));
    await _handle(r);
  }

  static Future<void> createPost(String content, {String? category}) async {
    final r = await http.post(Uri.parse('$baseUrl/live/community'), headers: await _headers(auth: true), body: jsonEncode({'content': content, 'category': category}));
    await _handle(r);
  }

  // ── Notifications ─────────────────────────────────────────────
  static Future<List<dynamic>> getNotifications() async {
    final r = await http.get(Uri.parse('$baseUrl/live/notifications'), headers: await _headers(auth: true));
    return (await _handle(r))['data'] as List;
  }

  static Future<void> markAllNotificationsRead() async {
    final r = await http.patch(Uri.parse('$baseUrl/live/notifications/read-all'), headers: await _headers(auth: true));
    await _handle(r);
  }

  static Future<void> registerPushToken(String token, String platform) async {
    final r = await http.post(Uri.parse('$baseUrl/live/push-token'), headers: await _headers(auth: true), body: jsonEncode({'token': token, 'platform': platform, 'app_type': 'professional_app'}));
    await _handle(r);
  }

  // ── Categories & documents ────────────────────────────────
  static Future<List<Category>> getCategories() async {
    final r = await http.get(Uri.parse('$baseUrl/categories'), headers: await _headers());
    return ((await _handle(r))['data'] as List).map((e) => Category.fromJson(e)).toList();
  }

  /// Uploads license / degree proofs for verification. Returns their URLs.
  static Future<List<String>> uploadDocuments(List<File> files) async {
    final token = await getToken();
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl/upload/document'));
    if (token != null) request.headers['Authorization'] = 'Bearer $token';
    for (final f in files) {
      request.files.add(await http.MultipartFile.fromPath('files', f.path));
    }
    final r = await http.Response.fromStream(await request.send());
    return ((await _handle(r))['urls'] as List).map((e) => e.toString()).toList();
  }

  static Future<Map<String, dynamic>> getMyProfessionalProfile() async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/me'), headers: await _headers(auth: true));
    return (await _handle(r))['data'] as Map<String, dynamic>;
  }

  static Future<Map<String, dynamic>> updateMyProfessionalProfile(Map<String, dynamic> data) async {
    final r = await http.put(Uri.parse('$baseUrl/professionals/me'), headers: await _headers(auth: true), body: jsonEncode(data));
    return (await _handle(r))['data'] as Map<String, dynamic>;
  }

  // ── Professional Self (dashboard, register, availability) ──────
  static Future<Map<String, dynamic>> getProfessionalDashboard() async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/me/dashboard'), headers: await _headers(auth: true));
    return _handle(r);
  }

  static Future<Map<String, dynamic>> registerAsProfessional(Map<String, dynamic> data) async {
    final r = await http.post(Uri.parse('$baseUrl/professionals/register'), headers: await _headers(auth: true), body: jsonEncode(data));
    final res = await _handle(r);
    AnalyticsService.instance.log('professional_registration_submitted');
    return res;
  }

  static Future<void> updateAvailability(bool isAvailable) async {
    final r = await http.patch(Uri.parse('$baseUrl/professionals/availability'), headers: await _headers(auth: true), body: jsonEncode({'is_available': isAvailable}));
    await _handle(r);
    AnalyticsService.instance.log(isAvailable ? 'professional_go_online' : 'professional_go_offline');
  }

  /// Master switch and/or per-channel switches. Only non-null values are sent.
  static Future<Map<String, dynamic>> updateChannelAvailability({bool? online, bool? chat, bool? call, bool? video}) async {
    final r = await http.patch(
      Uri.parse('$baseUrl/professionals/availability'),
      headers: await _headers(auth: true),
      body: jsonEncode({
        if (online != null) 'is_available': online,
        if (chat != null) 'is_chat_available': chat,
        if (call != null) 'is_call_available': call,
        if (video != null) 'is_video_available': video,
      }),
    );
    return Map<String, dynamic>.from((await _handle(r))['data'] ?? {});
  }

  // ── Blocked users ─────────────────────────────────────────────
  static Future<List<Map<String, dynamic>>> getBlockedUsers() async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/me/blocked-users'), headers: await _headers(auth: true));
    return List<Map<String, dynamic>>.from(((await _handle(r))['data'] as List? ?? []).map((e) => Map<String, dynamic>.from(e)));
  }

  /// Returns ids of consultations with this user that are still active (to end them).
  static Future<List<String>> blockUser(String userId, {String? reason}) async {
    final r = await http.post(
      Uri.parse('$baseUrl/professionals/me/blocked-users/$userId'),
      headers: await _headers(auth: true),
      body: jsonEncode({if (reason != null && reason.isNotEmpty) 'reason': reason}),
    );
    final body = await _handle(r);
    return List<String>.from((body['active_consultation_ids'] as List? ?? []).map((e) => e.toString()));
  }

  static Future<void> unblockUser(String userId) async {
    final r = await http.delete(Uri.parse('$baseUrl/professionals/me/blocked-users/$userId'), headers: await _headers(auth: true));
    await _handle(r);
  }

  // ── Call transcript ───────────────────────────────────────────
  static Future<Map<String, dynamic>> getConsultationTranscript(String consultationId) async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/consultations/$consultationId/transcript'), headers: await _headers(auth: true));
    return Map<String, dynamic>.from((await _handle(r))['data'] ?? {});
  }

  static Future<Map<String, dynamic>> requestWithdrawal(double amount, Map<String, dynamic> bankDetails) async {
    final r = await http.post(Uri.parse('$baseUrl/withdrawal'), headers: await _headers(auth: true), body: jsonEncode({'amount': amount, ...bankDetails}));
    return _handle(r);
  }

  static Future<List<dynamic>> getWithdrawals() async {
    final r = await http.get(Uri.parse('$baseUrl/withdrawal'), headers: await _headers(auth: true));
    return (await _handle(r))['data'] as List;
  }

  static Future<List<dynamic>> getProfessionalTransactions() async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/me/transactions'), headers: await _headers(auth: true));
    return (await _handle(r))['data'] as List;
  }

  static Future<Map<String, dynamic>> getProfessionalWallet() async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/me/wallet'), headers: await _headers(auth: true));
    return _handle(r);
  }

  static Future<Map<String, dynamic>> createLiveSession(Map<String, dynamic> data) async {
    final r = await http.post(Uri.parse('$baseUrl/live/sessions'), headers: await _headers(auth: true), body: jsonEncode(data));
    return _handle(r);
  }

  static Future<void> startLiveSession(String id) async {
    final r = await http.patch(Uri.parse('$baseUrl/live/sessions/$id/start'), headers: await _headers(auth: true));
    await _handle(r);
  }

  static Future<void> endLiveSession(String id) async {
    final r = await http.patch(Uri.parse('$baseUrl/live/sessions/$id/end'), headers: await _headers(auth: true));
    await _handle(r);
  }

  static Future<void> deletePost(String postId) async {
    final r = await http.delete(Uri.parse('$baseUrl/live/community/$postId'), headers: await _headers(auth: true));
    await _handle(r);
  }

  static Future<List<dynamic>> getPostComments(String postId) async {
    final r = await http.get(Uri.parse('$baseUrl/live/community/$postId/comments'), headers: await _headers(auth: true));
    return (await _handle(r))['data'] as List;
  }

  static Future<void> addComment(String postId, String content) async {
    final r = await http.post(Uri.parse('$baseUrl/live/community/$postId/comments'), headers: await _headers(auth: true), body: jsonEncode({'content': content}));
    await _handle(r);
  }

  static Future<List<dynamic>> getProfessionalConsultations({String? status, int page = 1}) async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/consultations/history'), headers: await _headers(auth: true));
    final data = (await _handle(r))['data'] as List;
    if (status == null) return data;
    return data.where((c) => c['status'] == status).toList();
  }

  static Future<List<dynamic>> getProfessionalConsultationMessages(String consultationId) async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/consultations/$consultationId/messages'), headers: await _headers(auth: true));
    return (await _handle(r))['data'] as List;
  }

  // ── Chat Threads (professional-wise history) ──────────────────────
  static Future<List<dynamic>> getChatThreads() async {
    final r = await http.get(Uri.parse('$baseUrl/threads'), headers: await _headers(auth: true));
    final data = await _handle(r);
    // Accept both 'threads' and 'data' keys from the backend
    final list = data['threads'] ?? data['data'] ?? data['thread_list'] ?? [];
    return List<dynamic>.from(list);
  }

  static Future<Map<String, dynamic>> getThreadMessages(String professionalId, {String? before, int limit = 50}) async {
    var url = '$baseUrl/threads/$professionalId/messages?limit=$limit';
    if (before != null) url += '&before=${Uri.encodeComponent(before)}';
    final r = await http.get(Uri.parse(url), headers: await _headers(auth: true));
    return await _handle(r);
  }

  // ── Professional Chat Threads (user-wise history) ─────────────────
  static Future<List<dynamic>> getProfessionalChatThreads() async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/threads'), headers: await _headers(auth: true));
    final data = await _handle(r);
    final list = data['threads'] ?? data['data'] ?? [];
    return List<dynamic>.from(list);
  }

  static Future<Map<String, dynamic>> getProfessionalUserMessages(String userId, {String? before, int limit = 50}) async {
    var url = '$baseUrl/professionals/threads/$userId/messages?limit=$limit';
    if (before != null) url += '&before=${Uri.encodeComponent(before)}';
    final r = await http.get(Uri.parse(url), headers: await _headers(auth: true));
    return await _handle(r);
  }

  // ── Professional tools ──────────────────────────────────────────
  static Future<Map<String, dynamic>> getChatSettings() async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/me/chat-settings'), headers: await _headers(auth: true));
    return _handle(r);
  }

  static Future<Map<String, dynamic>> updateWelcome({required bool enabled, required String message}) async {
    final r = await http.put(Uri.parse('$baseUrl/professionals/me/welcome'), headers: await _headers(auth: true),
        body: jsonEncode({'welcome_enabled': enabled, 'welcome_message': message}));
    return _handle(r);
  }

  static Future<Map<String, dynamic>> saveSavedReply({String? id, required String title, required String body}) async {
    final payload = jsonEncode({'title': title, 'body': body});
    final r = id == null
        ? await http.post(Uri.parse('$baseUrl/professionals/me/saved-replies'), headers: await _headers(auth: true), body: payload)
        : await http.put(Uri.parse('$baseUrl/professionals/me/saved-replies/$id'), headers: await _headers(auth: true), body: payload);
    return _handle(r);
  }

  static Future<Map<String, dynamic>> deleteSavedReply(String id) async {
    final r = await http.delete(Uri.parse('$baseUrl/professionals/me/saved-replies/$id'), headers: await _headers(auth: true));
    return _handle(r);
  }

  static Future<Map<String, dynamic>> getNotificationPrefs() async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/me/notification-prefs'), headers: await _headers(auth: true));
    return _handle(r);
  }

  static Future<Map<String, dynamic>> updateNotificationPrefs(Map<String, dynamic> prefs) async {
    final r = await http.put(Uri.parse('$baseUrl/professionals/me/notification-prefs'), headers: await _headers(auth: true), body: jsonEncode(prefs));
    return _handle(r);
  }

  static Future<Map<String, dynamic>> getSchedule() async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/me/schedule'), headers: await _headers(auth: true));
    return _handle(r);
  }

  static Future<Map<String, dynamic>> updateSchedule(Map<String, dynamic> schedule) async {
    final r = await http.put(Uri.parse('$baseUrl/professionals/me/schedule'), headers: await _headers(auth: true), body: jsonEncode({'schedule': schedule}));
    return _handle(r);
  }

  static Future<Map<String, dynamic>> getPerformance(int days) async {
    final r = await http.get(Uri.parse('$baseUrl/professionals/me/performance?days=$days'), headers: await _headers(auth: true));
    return _handle(r);
  }


  static Future<Map<String, String>> authHeaders() => _headers(auth: true);

  // ── Advance (scheduled) sessions ─────────────────────────────
  static Future<List<dynamic>> openScheduledSessions() async {
    final r = await http.get(Uri.parse('$baseUrl/scheduled-sessions/professional/open'), headers: await _headers(auth: true));
    return (await _handle(r))['data'] as List? ?? [];
  }

  /// scope: 'upcoming' (confirmed / in progress) | 'past'
  static Future<List<dynamic>> myScheduledSessions({String scope = 'upcoming'}) async {
    final r = await http.get(Uri.parse('$baseUrl/scheduled-sessions/professional/mine?scope=$scope'), headers: await _headers(auth: true));
    return (await _handle(r))['data'] as List? ?? [];
  }

  /// Takes the session. Throws ApiException 409 when another professional was faster
  /// (or it clashes with one of your booked sessions).
  static Future<String> applyScheduledSession(String id) async {
    final r = await http.post(Uri.parse('$baseUrl/scheduled-sessions/$id/apply'), headers: await _headers(auth: true), body: '{}');
    return (await _handle(r))['message'] as String? ?? 'Session confirmed';
  }

  static Future<String> withdrawScheduledSession(String id) async {
    final r = await http.post(Uri.parse('$baseUrl/scheduled-sessions/$id/withdraw'), headers: await _headers(auth: true), body: '{}');
    return (await _handle(r))['message'] as String? ?? 'Session withdrawn';
  }
}

class ApiException implements Exception {
  final String message;
  final int statusCode;
  ApiException(this.message, this.statusCode);
  @override
  String toString() => message;
}
