import 'package:flutter/widgets.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../models/professional.dart';
import '../../services/api_service.dart';
import '../../services/socket_service.dart';
import 'marketplace_state.dart';

class MarketplaceCubit extends Cubit<MarketplaceState> {
  MarketplaceCubit() : super(const MarketplaceInitial()) {
    // Live presence: professionals going online/offline or switching
    // chat / call / video on or off update the list without a reload.
    final socket = SocketService.instance;
    socket.on('professional_online', _onOnline);
    socket.on('professional_offline', _onOffline);
    socket.on('professional_availability', _onAvailability);
    socket.connection.addListener(_onConnectionChanged);
    socket.connect();
    // Presence events can be missed while the app is in the background (iOS
    // keeps the socket looking connected): reload the list when it comes back.
    _lifecycle = AppLifecycleListener(onResume: () {
      if (!isClosed) _reloadFromCurrent();
    });
  }

  late final AppLifecycleListener _lifecycle;

  // Missed presence events while disconnected — reload the list on reconnect
  void _onConnectionChanged() {
    if (!isClosed && SocketService.instance.connection.value) _reloadFromCurrent();
  }

  late final Function(dynamic) _onOnline = (d) => _applyPresence(d, true);
  late final Function(dynamic) _onOffline = (d) => _applyPresence(d, false);
  late final Function(dynamic) _onAvailability = (d) => _applyPresence(d, null);

  void _applyPresence(dynamic data, bool? online) {
    final current = state;
    if (isClosed || current is! MarketplaceLoaded || data is! Map) return;
    final id = data['professional_id'];
    if (!current.professionals.any((a) => a.id == id)) return;
    final event = Map<String, dynamic>.from(data);
    var updated = current.professionals
        .map((a) => a.id == id ? a.withStatus(event, forceOnline: event['is_online'] == null ? online : null) : a)
        .toList();
    if (current.onlineOnly) updated = updated.where((a) => a.isOnline).toList();
    emit(current.copyWith(professionals: updated));
  }

  @override
  Future<void> close() {
    final socket = SocketService.instance;
    socket.offHandler('professional_online', _onOnline);
    socket.offHandler('professional_offline', _onOffline);
    socket.offHandler('professional_availability', _onAvailability);
    socket.connection.removeListener(_onConnectionChanged);
    _lifecycle.dispose();
    return super.close();
  }

  List<Category> _categories = [];

  Future<void> load({String? category}) async {
    final current = state;
    final String sortBy = current is MarketplaceLoaded ? current.sortBy : 'rating';
    final bool onlineOnly = current is MarketplaceLoaded ? current.onlineOnly : false;
    final String? cat = category ?? (current is MarketplaceLoaded ? current.selectedCategory : null);
    final String q = current is MarketplaceLoaded ? current.searchQuery : '';

    emit(const MarketplaceLoading());
    try {
      if (_categories.isEmpty) {
        _categories = await ApiService.getCategories().catchError((_) => <Category>[]);
      }
      final data = await ApiService.getProfessionals(category: cat, query: q, sort: sortBy, onlineOnly: onlineOnly, limit: 50);
      emit(MarketplaceLoaded(
        professionals: data,
        categories: _categories,
        sortBy: sortBy,
        onlineOnly: onlineOnly,
        selectedCategory: cat,
        searchQuery: q,
      ));
    } catch (_) {
      emit(const MarketplaceError());
    }
  }

  /// Local filter for instant feedback; [submitSearch] queries the server.
  Future<void> search(String q) async {
    final current = state;
    if (current is MarketplaceLoaded) emit(current.copyWith(searchQuery: q));
  }

  Future<void> submitSearch(String q) async {
    final current = state;
    if (current is MarketplaceLoaded) {
      emit(current.copyWith(searchQuery: q));
      await _reloadFromCurrent();
    }
  }

  Future<void> selectCategory(String? slug) async {
    final current = state;
    if (current is MarketplaceLoaded) {
      emit(current.copyWith(selectedCategory: slug));
      await _reloadFromCurrent();
    } else {
      await load(category: slug);
    }
  }

  /// Everyone, online and offline: clears the category, search and "Online Only".
  Future<void> showAll() async {
    final current = state;
    if (current is MarketplaceLoaded) {
      emit(current.copyWith(selectedCategory: null, searchQuery: '', onlineOnly: false));
      await _reloadFromCurrent();
    } else {
      await load();
    }
  }

  Future<void> toggleOnline() async {
    final current = state;
    if (current is MarketplaceLoaded) {
      emit(current.copyWith(onlineOnly: !current.onlineOnly));
      await _reloadFromCurrent();
    }
  }

  Future<void> changeSortBy(String sort) async {
    final current = state;
    if (current is MarketplaceLoaded) {
      emit(current.copyWith(sortBy: sort));
      await _reloadFromCurrent();
    }
  }

  Future<void> _reloadFromCurrent() async {
    final current = state;
    if (current is! MarketplaceLoaded) return;
    // Keep the current loaded state visible while fetching; replace list when done
    try {
      final data = await ApiService.getProfessionals(
        category: current.selectedCategory,
        query: current.searchQuery,
        sort: current.sortBy,
        onlineOnly: current.onlineOnly,
        limit: 50,
      );
      if (!isClosed && state is MarketplaceLoaded) {
        emit((state as MarketplaceLoaded).copyWith(professionals: data));
      }
    } catch (_) {
      // silently keep old list on error
    }
  }
}
