import 'dart:convert';
import 'cms_feed_stub.dart' if (dart.library.js_interop) 'cms_feed_web.dart';

class CmsProperty {
  CmsProperty(this.record, {this.previewMedia = const {}});
  final Map<String, dynamic> record;
  final Map<String, String> previewMedia;
  static final _slug = RegExp(r'^[a-z0-9][a-z0-9-]{0,79}$');
  String text(String key) => record[key] is String ? record[key] as String : '';
  String get slug => text('slug');
  String get path => '/properties/$slug/';
  String get title => text('title');
  String get kind => text('kind');
  bool get isSale => text('transaction_type') == 'sale';
  String get inquiry => text('inquiry').isNotEmpty
      ? text('inquiry')
      : 'السلام عليكم، أود الاستفسار عن $title';
  Map<String, dynamic> get details =>
      record['details'] is Map<String, dynamic> ? record['details'] : {};
  String media(String key) => previewMedia.isNotEmpty
      ? (previewMedia[key] ?? '')
      : Uri.base
            .resolve(
              '$path'
              'media/${Uri.encodeComponent(key.split('/').last)}',
            )
            .toString();
  String get cover => media(text('cover'));
  List<String> paths(String key) =>
      (record[key] is List ? record[key] as List : const [])
          .whereType<String>()
          .where((s) => s.startsWith('$slug/'))
          .toList();
  List<String> get photos => paths('photos').map(media).toList();
  List<(String, String)> get clips => paths('videos').map((key) {
    final m = videoMetadata(key);
    return (
      (m['title'] as String?)?.trim().isNotEmpty == true
          ? m['title'] as String
          : 'جولة في العقار',
      media(key),
    );
  }).toList();
  Map<String, dynamic> videoMetadata(String key) {
    final all = record['video_details'];
    final value = all is Map ? all[key] : null;
    return value is Map<String, dynamic> ? value : {};
  }

  List<String> get posters => paths('videos').map((key) {
    final poster = videoMetadata(key)['poster'];
    return poster is String && paths('posters').contains(poster)
        ? media(poster)
        : (photos.firstOrNull ?? cover);
  }).toList();
  String get location => text('location');
  List<String> get facts => [
    kind,
    if (text('area').isNotEmpty) text('area'),
    if (details['land_area'] case final String x when x.isNotEmpty) '$x م² أرض',
    if (details['built_area'] case final String x when x.isNotEmpty)
      '$x م² بناء',
    if (details['rooms'] case final String x when x.isNotEmpty) '$x غرف',
    if (details['bathrooms'] case final String x when x.isNotEmpty)
      '$x دورات مياه',
    if (details['negotiable'] == true) 'قابل للتفاوض',
    if (record['transaction_type'] == 'rent') ...[
      'إيجار',
      if (details['rental_period'] case 'daily') 'يومي',
      if (details['rental_period'] case 'monthly') 'شهري',
      if (details['rental_period'] case 'yearly') 'سنوي',
    ] else
      'بيع',
    if (details['availability'] case 'available') 'متاح',
    if (details['availability'] case 'reserved') 'محجوز',
    if (details['availability'] case 'unavailable') 'غير متاح',
  ];
}

// Null denotes a failed read. An empty result is an authoritative absence.
Future<List<CmsProperty>?> loadPublishedProperties({String? slug}) async {
  try {
    final url = Uri(
      path: '/cms01-feed.json',
      queryParameters: slug == null ? null : {'slug': slug},
    );
    final response = await fetchCmsFeed(url);
    if (response == null) return null;
    if (slug != null && response.$1 == 404) return const [];
    if (response.$1 != 200 || response.$2 == null) return null;
    final parsed = jsonDecode(response.$2!);
    if (parsed is! List) return null;
    final unique = <String, CmsProperty>{};
    for (final row in parsed.whereType<Map<String, dynamic>>()) {
      final property = CmsProperty(row);
      if (row['published'] == true &&
          CmsProperty._slug.hasMatch(property.slug) &&
          property.title.isNotEmpty &&
          property.text('cover').startsWith('${property.slug}/')) {
        unique.putIfAbsent(property.slug, () => property);
      }
    }
    return unique.values.toList(growable: false);
  } catch (_) {
    return null;
  }
}
