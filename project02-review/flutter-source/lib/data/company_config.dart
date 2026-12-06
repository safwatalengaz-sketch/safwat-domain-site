import 'dart:convert';

import 'cms_feed_stub.dart' if (dart.library.js_interop) 'cms_feed_web.dart';
import 'property_data.dart';

class CompanyConfig {
  CompanyConfig(this.values);

  final Map<String, dynamic> values;

  static CompanyConfig current = CompanyConfig(const {});
  static final _phone = RegExp(r'^\+[1-9][0-9]{7,14}$');

  String text(String key, [String fallback = '']) {
    final value = values[key];
    return value is String && value.trim().isNotEmpty ? value.trim() : fallback;
  }

  static String? phoneNumber(String? value) {
    if (value == null) return null;
    final clean = value.replaceAll(RegExp(r'[\s()-]'), '');
    final canonical = clean.startsWith('05') && clean.length == 10
        ? '+966${clean.substring(1)}'
        : clean.startsWith('+')
        ? clean
        : '+$clean';
    return _phone.hasMatch(canonical) ? canonical : null;
  }

  String get name => text('company_name', 'صفوة الإنجاز');
  String get phone => phoneNumber(text('primary_phone')) ?? PropertyData.phone;
  String get whatsapp => phoneNumber(text('whatsapp')) ?? PropertyData.phone;
  String get inquiry => text('whatsapp_message');

  Iterable<String> get extraPhones =>
      text('extra_phones').split(',').map(phoneNumber).whereType<String>();

  Uri? url(String key, [String fallback = '']) {
    final uri = Uri.tryParse(text(key, fallback));
    return uri != null &&
            uri.scheme == 'https' &&
            uri.host.isNotEmpty &&
            uri.userInfo.isEmpty
        ? uri
        : null;
  }

  static const _socialHosts = {
    'snapchat': ['snapchat.com'],
    'tiktok': ['tiktok.com'],
    'instagram': ['instagram.com'],
    'facebook': ['facebook.com', 'fb.com', 'fb.me'],
    'youtube': ['youtube.com', 'youtu.be'],
    'x': ['x.com', 'twitter.com'],
  };

  Iterable<String> get socialKeys => _socialHosts.keys;
  Uri? socialUrl(String key) {
    final candidate = url(key);
    final domains = _socialHosts[key];
    if (candidate == null || domains == null || candidate.port != 443)
      return null;
    final host = candidate.host.toLowerCase();
    return domains.any((domain) => host == domain || host.endsWith('.$domain'))
        ? candidate
        : null;
  }

  static Future<void> load() async {
    try {
      final response = await fetchCmsFeed(Uri(path: '/company-settings.json'))
          .timeout(const Duration(seconds: 2));
      if (response?.$1 != 200 || response?.$2 == null) return;
      final values = jsonDecode(response!.$2!);
      if (values is Map<String, dynamic>) current = CompanyConfig(values);
    } catch (_) {
      // Existing website defaults remain available if the settings API is down.
    }
  }
}
