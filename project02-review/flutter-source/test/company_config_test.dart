import 'package:flutter_test/flutter_test.dart';
import 'package:safwat_property_app/data/company_config.dart';

void main() {
  test(
    'public social destinations reflect saved values, edits, and removal',
    () {
      final sample = {
        'tiktok': 'https://www.tiktok.com/@fixture',
        'snapchat': 'https://www.snapchat.com/add/fixture',
        'instagram': 'https://www.instagram.com/fixture/',
        'facebook': 'https://www.facebook.com/fixture',
        'youtube': 'https://youtu.be/fixture',
        'x': 'https://x.com/fixture',
      };
      for (final entry in sample.entries) {
        expect(
          CompanyConfig(sample).socialUrl(entry.key)?.toString(),
          entry.value,
        );
        final updated = entry.value.replaceFirst('fixture', 'updated');
        expect(
          CompanyConfig({...sample, entry.key: updated})
              .socialUrl(entry.key)
              ?.toString(),
          updated,
        );
        expect(
          CompanyConfig({...sample, entry.key: ''}).socialUrl(entry.key),
          isNull,
        );
        expect(
          CompanyConfig({...sample, entry.key: 'https://example.org/fixture'})
              .socialUrl(entry.key),
          isNull,
        );
      }
    },
  );

  test(
    'validated public settings override defaults without exposing raw URLs',
    () {
      final settings = CompanyConfig({
        'company_name': 'مرحلة الاختبار',
        'primary_phone': '+966500000001',
        'whatsapp': '+966500000002',
        'extra_phones': '+966500000003,+966500000004,invalid',
        'whatsapp_message': 'رسالة اختبار',
        'map_url': 'https://maps.example.com/office',
        'x': 'javascript:alert(1)',
        'facebook': 'https://user:pass@example.com',
      });
      expect(settings.phone, '+966500000001');
      expect(settings.whatsapp, '+966500000002');
      expect(settings.extraPhones, ['+966500000003', '+966500000004']);
      expect(settings.inquiry, 'رسالة اختبار');
      expect(settings.url('map_url')?.host, 'maps.example.com');
      expect(settings.url('x'), isNull);
      expect(settings.url('facebook'), isNull);
      expect(CompanyConfig.phoneNumber('050 000 0001'), '+966500000001');
      expect(CompanyConfig.phoneNumber('javascript:12345678'), isNull);
      expect(CompanyConfig({}).phone, isNotEmpty);
    },
  );
}
