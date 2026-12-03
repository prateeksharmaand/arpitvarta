import 'package:flutter_test/flutter_test.dart';
import 'package:arpitvarta/models/professional.dart';
import 'package:arpitvarta/services/feature_flags.dart';

void main() {
  test('Professional.fromJson parses profession fields', () {
    final p = Professional.fromJson({
      'id': 'p1',
      'user_id': 'u1',
      'display_name': 'adv. vikram singh',
      'profession_title': 'Property Lawyer',
      'category_slug': 'legal',
      'category_name': 'Lawyers',
      'qualifications': ['LLB', 'LLM'],
      'per_minute_rate_chat': '25.00',
      'rating': '4.80',
    });
    expect(p.displayName, 'Adv. Vikram Singh');
    expect(p.titleText, 'Property Lawyer');
    expect(p.qualificationsText, 'LLB, LLM');
    expect(p.perMinuteRateChat, 25);
  });

  test('Professional.canConsult follows the per-channel switches', () {
    final p = Professional.fromJson({
      'id': 'p1', 'user_id': 'u1', 'display_name': 'A',
      'is_online': true, 'is_available': true,
      'is_chat_available': true, 'is_call_available': false, 'is_video_available': false,
    });
    expect(p.canConsult('chat'), isTrue);
    expect(p.canConsult('voice'), isFalse);
    expect(p.canConsult('video'), isFalse);
  });

  test('Video calls need the admin switch as well as the professional', () {
    final p = Professional.fromJson({
      'id': 'p1', 'user_id': 'u1', 'display_name': 'A',
      'is_online': true, 'is_available': true, 'is_video_available': true,
    });
    FeatureFlags.video.value = false;
    expect(p.canConsult('video'), isFalse);
    FeatureFlags.video.value = true;
    expect(p.canConsult('video'), isTrue);
    FeatureFlags.video.value = false;
  });
}
