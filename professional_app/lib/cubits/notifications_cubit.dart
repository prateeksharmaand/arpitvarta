import 'package:flutter_bloc/flutter_bloc.dart';
import '../services/api_service.dart';

// --------------- State ---------------

class NotificationsState {
  final bool loading;
  final List<dynamic> notifications;

  const NotificationsState({
    this.loading = true,
    this.notifications = const [],
  });

  NotificationsState copyWith({
    bool? loading,
    List<dynamic>? notifications,
  }) =>
      NotificationsState(
        loading: loading ?? this.loading,
        notifications: notifications ?? this.notifications,
      );

  int get unreadCount => notifications.where((n) => n['is_read'] == false).length;
}

// --------------- Cubit ---------------

class NotificationsCubit extends Cubit<NotificationsState> {
  NotificationsCubit() : super(const NotificationsState());

  Future<void> load() async {
    try {
      final data = await ApiService.getNotifications();
      emit(state.copyWith(loading: false, notifications: data));
    } catch (_) {
      emit(state.copyWith(loading: false, notifications: const <Map<String, dynamic>>[]));
    }
  }

  Future<void> markAllRead() async {
    await ApiService.markAllNotificationsRead();
    final updated = state.notifications.map((n) => {...n, 'is_read': true}).toList();
    emit(state.copyWith(notifications: updated));
  }

}
