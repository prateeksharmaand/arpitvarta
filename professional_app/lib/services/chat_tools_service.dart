// The professional's welcome message and saved savedReplies (stored on the server).
import 'package:flutter/foundation.dart';
import 'api_service.dart';

class SavedReply {
  final String id;
  final String title;
  final String body;
  const SavedReply({required this.id, required this.title, required this.body});
  factory SavedReply.fromJson(Map<String, dynamic> j) =>
      SavedReply(id: j['id'].toString(), title: (j['title'] ?? '') as String, body: (j['body'] ?? '') as String);
}

class ChatTools {
  final bool welcomeEnabled;
  final String welcomeMessage;
  final List<SavedReply> savedReplies;
  const ChatTools({this.welcomeEnabled = false, this.welcomeMessage = '', this.savedReplies = const []});
}

class ChatToolsService {
  ChatToolsService._();
  static final ChatToolsService instance = ChatToolsService._();

  final ValueNotifier<ChatTools> tools = ValueNotifier(const ChatTools());
  bool _loaded = false;

  Future<ChatTools> load({bool force = false}) async {
    if (_loaded && !force) return tools.value;
    final r = await ApiService.getChatSettings();
    final d = Map<String, dynamic>.from(r['data'] as Map);
    tools.value = ChatTools(
      welcomeEnabled: d['welcome_enabled'] == true,
      welcomeMessage: (d['welcome_message'] ?? '') as String,
      savedReplies: (d['saved_replies'] as List? ?? []).map((e) => SavedReply.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
    );
    _loaded = true;
    return tools.value;
  }

  Future<void> saveWelcome(bool enabled, String message) async {
    await ApiService.updateWelcome(enabled: enabled, message: message);
    final t = tools.value;
    tools.value = ChatTools(welcomeEnabled: enabled, welcomeMessage: message, savedReplies: t.savedReplies);
  }

  Future<void> saveSavedReply({String? id, required String title, required String body}) async {
    await ApiService.saveSavedReply(id: id, title: title, body: body);
    await load(force: true);
  }

  Future<void> deleteSavedReply(String id) async {
    await ApiService.deleteSavedReply(id);
    await load(force: true);
  }

  /// Welcome text with placeholders filled in: {name} = the user's first name.
  static String fillWelcome(String template, {required String userName, required String professionalName}) {
    final first = userName.trim().split(RegExp(r'\s+')).first;
    return template
        .replaceAll('{name}', first.isEmpty ? 'there' : first)
        .replaceAll('{professional}', professionalName);
  }
}
