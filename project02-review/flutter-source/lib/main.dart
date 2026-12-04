import 'dart:convert';
import 'dart:js_interop';

import 'package:flutter/material.dart';
import 'package:flutter_web_plugins/url_strategy.dart';

import 'app.dart';
import 'data/cms_property.dart';
import 'data/company_config.dart';

@JS('safwatCmsPreview')
external JSString? get _preview;

class CmsPathUrlStrategy extends PathUrlStrategy {
  static final _property = RegExp(r'^/properties/[a-z0-9][a-z0-9-]{0,79}$');
  static const _frozen = {
    '/properties/mb-254',
    '/properties/mb-246',
    '/properties/king-fahd-building',
    '/properties/listings',
  };

  @override
  String prepareExternalUrl(String internalUrl) {
    final uri = Uri.tryParse(internalUrl);
    if (uri != null &&
        _property.hasMatch(uri.path) &&
        !_frozen.contains(uri.path)) {
      return super.prepareExternalUrl(
        uri.replace(path: '${uri.path}/').toString(),
      );
    }
    return super.prepareExternalUrl(internalUrl);
  }
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  setUrlStrategy(CmsPathUrlStrategy());
  await CompanyConfig.load();
  final payload = _preview;
  if (payload == null) {
    runApp(const SafwatApp());
    return;
  }
  final data = jsonDecode(payload.toDart) as Map<String, dynamic>;
  runApp(
    SafwatApp(
      preview: CmsProperty(
        data['record'] as Map<String, dynamic>,
        previewMedia: Map<String, String>.from(data['media'] as Map),
      ),
    ),
  );
}
