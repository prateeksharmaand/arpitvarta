import 'dart:async';
import 'package:flutter/widgets.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../models/professional.dart';
import '../../services/api_service.dart';
import '../../services/socket_service.dart';
import 'home_state.dart';

class HomeCubit extends Cubit<HomeState> {
  HomeCubit() : super(const HomeInitial()) {
    // Live presence over the realtime socket: the "Online Professionals" row
    // updates as soon as a professional goes online/offline or toggles chat,
    // call or video — no pull to refresh needed.
    final socket = SocketService.instance;
    socket.on('professional_online', _onPresence);
    socket.on('professional_offline', _onPresence);
    socket.on('professional_availability', _onPresence);
    socket.connection.addListener(_onConnectionChanged);
    socket.ensureConnected();
    // iOS suspends the app without dropping the socket, so offline events sent
    // meanwhile are lost: re-fetch the online list whenever the app returns.
    _lifecycle = AppLifecycleListener(onResume: _scheduleRefetch);
  }

  late final AppLifecycleListener _lifecycle;

  static const _maxShown = 10;
  Timer? _refetch;

  late final Function(dynamic) _onPresence = (data) {
    final current = state;
    if (isClosed || current is! HomeLoaded || data is! Map) return;
    final event = Map<String, dynamic>.from(data);
    final id = event['professional_id'];
    final online = event['is_online'];
    final shown = current.onlineProfessionals.any((a) => a.id == id);
    // Moderation hold/ban sends just {professional_id} with professional_offline
    final wentOffline = online == false || event.length == 1;

    if (wentOffline) {
      if (shown) emit(current.copyWith(onlineProfessionals: current.onlineProfessionals.where((a) => a.id != id).toList()));
    } else if (shown) {
      emit(current.copyWith(
        onlineProfessionals: current.onlineProfessionals.map((a) => a.id == id ? a.withStatus(event) : a).toList(),
      ));
    } else if (online == true) {
      // Someone new came online — fetch their card (debounced for bursts)
      _scheduleRefetch();
    }
  };

  // Presence events missed while the connection was down — catch up on reconnect
  void _onConnectionChanged() {
    if (!isClosed && SocketService.instance.connection.value && state is HomeLoaded) _scheduleRefetch();
  }

  void _scheduleRefetch() {
    _refetch?.cancel();
    _refetch = Timer(const Duration(milliseconds: 400), _silentRefresh);
  }

  Future<void> _silentRefresh() async {
    if (isClosed || state is! HomeLoaded) return;
    try {
      final (data, forYou) = await _fetchOnline();
      final current = state;
      if (!isClosed && current is HomeLoaded) {
        emit(current.copyWith(
          onlineProfessionals: data.take(_maxShown).toList().cast<Professional>(),
          dashboardData: {...?current.dashboardData, 'online_for_you': forYou},
        ));
      }
    } catch (_) {}
  }

  /// Online professionals in the user's chosen services, or everyone online when
  /// none of those are (same rule as GET /dashboard). Returns (list, filtered?).
  Future<(List<Professional>, bool)> _fetchOnline() async {
    final current = state;
    final interests = current is HomeLoaded ? current.interestCategoryIds : const <int>[];
    if (interests.isNotEmpty) {
      final mine = await ApiService.getProfessionals(onlineOnly: true, categoryIds: interests);
      if (mine.isNotEmpty) return (mine, true);
    }
    return (await ApiService.getProfessionals(onlineOnly: true), false);
  }

  @override
  Future<void> close() {
    final socket = SocketService.instance;
    socket.offHandler('professional_online', _onPresence);
    socket.offHandler('professional_offline', _onPresence);
    socket.offHandler('professional_availability', _onPresence);
    socket.connection.removeListener(_onConnectionChanged);
    _refetch?.cancel();
    _lifecycle.dispose();
    return super.close();
  }

  // GET /dashboard returns categories, top-rated and online professionals
  // and live sessions in one round trip.
  Future<void> load() async {
    emit(const HomeLoading());
    try {
      final res = await ApiService.getDashboard();
      final data = (res['data'] as Map<String, dynamic>?) ?? {};
      List<Professional> pros(String key) =>
          ((data[key] as List?) ?? []).map((e) => Professional.fromJson(e)).toList();
      emit(HomeLoaded(
        dashboardData: data,
        categories: ((data['categories'] as List?) ?? []).map((e) => Category.fromJson(e)).toList(),
        topRated: pros('top_rated'),
        onlineProfessionals: pros('online_now'),
      ));
    } catch (_) {
      emit(const HomeError());
    }
  }

  Future<void> refreshProfessionals() async {
    final current = state;
    if (current is HomeLoaded) {
      emit(current.copyWith(professionalsRefreshing: true));
      try {
        final (data, forYou) = await _fetchOnline();
        emit(current.copyWith(
          dashboardData: {...?current.dashboardData, 'online_for_you': forYou},
          onlineProfessionals: data.take(_maxShown).toList(),
          professionalsRefreshing: false,
        ));
      } catch (_) {
        emit(current.copyWith(professionalsRefreshing: false));
      }
    }
  }

  Future<void> refresh() => load();
}
