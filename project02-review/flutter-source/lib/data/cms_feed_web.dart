import 'dart:js_interop';

@JS('fetch')
external JSPromise<_Response> _fetch(JSString url);

extension type _Response(JSObject _) implements JSObject {
  external int get status;
  external JSPromise<JSString> text();
}

Future<(int, String?)?> fetchCmsFeed(Uri url) async {
  const timeout = Duration(seconds: 8);
  final response = await _fetch(url.toString().toJS).toDart.timeout(timeout);
  return (
    response.status,
    response.status == 200
        ? (await response.text().toDart.timeout(timeout)).toDart
        : null,
  );
}
