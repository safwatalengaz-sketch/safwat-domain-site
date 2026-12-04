import 'package:flutter_test/flutter_test.dart';
import 'package:safwat_property_app/data/company_config.dart';

void main() {
  test('validated public settings override defaults without exposing raw URLs', () {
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
  });
}
