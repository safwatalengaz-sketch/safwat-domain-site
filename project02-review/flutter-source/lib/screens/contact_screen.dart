import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

import '../analytics/marketing.dart';
import '../app.dart';
import '../data/property_data.dart';
import '../data/company_config.dart';
import '../widgets/common.dart';
import 'privacy_screen.dart';

class ContactScreen extends StatelessWidget {
  const ContactScreen({super.key});

  static Future<void> call(BuildContext context, {String? number}) async =>
      _launch(
        context,
        Uri(
          scheme: 'tel',
          path:
              CompanyConfig.phoneNumber(number) ?? CompanyConfig.current.phone,
        ),
      );

  static Future<void> whatsapp(
    BuildContext context, {
    String? message,
    String? number,
  }) async {
    final company = CompanyConfig.current;
    final target = CompanyConfig.phoneNumber(number) ?? company.whatsapp;
    final inquiry = message?.trim().isNotEmpty == true
        ? message!
        : company.inquiry;
    final uri = Uri.https(
      'wa.me',
      '/${target.substring(1)}',
      inquiry.isEmpty ? null : {'text': inquiry},
    );
    return _launch(context, uri);
  }

  static Future<void> _launch(BuildContext context, Uri uri) async {
    if (uri.scheme == 'tel') Marketing.contact('phone');
    if (uri.host == 'wa.me') Marketing.contact('whatsapp');
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تعذر فتح الرابط على هذا الجهاز')),
      );
    }
  }

  static Future<void> _launchAccount(BuildContext context) async {
    final account = Uri.base.resolve('/account/');
    final opened = await launchUrl(
      account,
      mode: LaunchMode.platformDefault,
      webOnlyWindowName: '_self',
    );
    if (!opened && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تعذر فتح صفحة الحساب. حاول مرة أخرى.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    padding: const EdgeInsets.fromLTRB(18, 26, 18, 30),
    child: Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 600),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Eyebrow('يسعدنا تواصلكم'),
            const SizedBox(height: 5),
            Text(
              'تواصل معنا',
              style: Theme.of(context).textTheme.headlineMedium
                  ?.copyWith(color: AppColors.navy),
            ),
            const SizedBox(height: 5),
            Text(
              'فريق ${CompanyConfig.current.name} جاهز للرد على استفساراتكم.',
              style: const TextStyle(color: AppColors.muted),
            ),
            const SizedBox(height: 18),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: () => _launchAccount(context),
                child: const Text('تسجيل الدخول'),
              ),
            ),
            const SizedBox(height: 21),
            _ContactTile(
              icon: const Icon(Icons.call_rounded),
              color: AppColors.navy,
              title: 'اتصال هاتفي',
              subtitle: CompanyConfig.current.phone,
              onTap: () => call(context),
            ),
            const SizedBox(height: 10),
            _ContactTile(
              icon: const FaIcon(FontAwesomeIcons.whatsapp),
              color: const Color(0xFF25D366),
              title: 'واتساب',
              subtitle: 'راسل صفوة الإنجاز',
              onTap: () => whatsapp(context),
            ),
            for (final number in CompanyConfig.current.extraPhones) ...[
              const SizedBox(height: 10),
              _ContactTile(
                icon: const Icon(Icons.call_rounded),
                color: AppColors.navy,
                title: 'هاتف إضافي',
                subtitle: number,
                onTap: () => call(context, number: number),
              ),
            ],
            if (CompanyConfig.current.text('official_email').isNotEmpty) ...[
              const SizedBox(height: 10),
              _ContactTile(
                icon: const Icon(Icons.email_outlined),
                color: AppColors.navy,
                title: 'البريد الرسمي',
                subtitle: CompanyConfig.current.text('official_email'),
                onTap: () => _launch(
                  context,
                  Uri(
                    scheme: 'mailto',
                    path: CompanyConfig.current.text('official_email'),
                  ),
                ),
              ),
            ],
            const SizedBox(height: 22),
            const SectionTitle('تابعونا'),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _SocialSquare(
                    icon: const FaIcon(
                      FontAwesomeIcons.snapchat,
                      color: Colors.black,
                      size: 24,
                    ),
                    color: const Color(0xFFFFFC00),
                    foreground: Colors.black,
                    label: 'سناب شات',
                    onTap: () => _launch(
                      context,
                      CompanyConfig.current.url(
                        'snapchat',
                        PropertyData.snapchat,
                      )!,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _SocialSquare(
                    icon: const FaIcon(
                      FontAwesomeIcons.tiktok,
                      color: Colors.white,
                      size: 24,
                    ),
                    color: Colors.black,
                    foreground: Colors.white,
                    label: 'تيك توك',
                    onTap: () => _launch(
                      context,
                      CompanyConfig.current.url('tiktok', PropertyData.tiktok)!,
                    ),
                  ),
                ),
              ],
            ),
            for (final (key, label, icon, color) in [
              (
                'instagram',
                'إنستغرام',
                FontAwesomeIcons.instagram,
                const Color(0xFFC13584),
              ),
              (
                'facebook',
                'فيسبوك',
                FontAwesomeIcons.facebook,
                const Color(0xFF1877F2),
              ),
              (
                'youtube',
                'يوتيوب',
                FontAwesomeIcons.youtube,
                const Color(0xFFFF0000),
              ),
              ('x', 'إكس', FontAwesomeIcons.xTwitter, Colors.black),
            ])
              if (CompanyConfig.current.url(key) case final Uri uri) ...[
                const SizedBox(height: 10),
                _ContactTile(
                  icon: FaIcon(icon),
                  color: color,
                  title: label,
                  subtitle: uri.host,
                  onTap: () => _launch(context, uri),
                ),
              ],
            const SizedBox(height: 22),
            const SectionTitle('موقع المكتب'),
            const SizedBox(height: 5),
            Text(
              CompanyConfig.current.text(
                'address',
                'زورونا في المدينة المنورة، وافتحوا موقع المكتب مباشرةً على الخريطة.',
              ),
              style: const TextStyle(color: AppColors.muted, fontSize: 13),
            ),
            const SizedBox(height: 12),
            AppCard(
              padding: const EdgeInsets.all(8),
              child: Column(
                children: [
                  if (CompanyConfig.current.url('map_url') == null)
                    ClipRRect(
                      borderRadius: BorderRadius.circular(13),
                      child: SizedBox(
                        height: 220,
                        child: FlutterMap(
                          options: const MapOptions(
                            initialCenter: LatLng(24.4768611, 39.5066111),
                            initialZoom: 14,
                            interactionOptions: InteractionOptions(
                              flags:
                                  InteractiveFlag.all & ~InteractiveFlag.rotate,
                            ),
                          ),
                          children: [
                            TileLayer(
                              urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                              userAgentPackageName: 'com.safwat.property',
                            ),
                            MarkerLayer(
                              markers: [
                                Marker(
                                  point: LatLng(24.4768611, 39.5066111),
                                  width: 48,
                                  height: 48,
                                  child: const Icon(
                                    Icons.location_on_rounded,
                                    color: AppColors.gold,
                                    size: 42,
                                    shadows: [
                                      Shadow(
                                        color: Colors.white,
                                        blurRadius: 5,
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            RichAttributionWidget(
                              attributions: [
                                TextSourceAttribution(
                                  '© OpenStreetMap contributors',
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(8, 12, 8, 4),
                    child: Row(
                      children: [
                        const Icon(
                          Icons.location_on_outlined,
                          color: AppColors.gold,
                        ),
                        const SizedBox(width: 8),
                        const Expanded(
                          child: Text(
                            'موقع المكتب على الخريطة',
                            style: TextStyle(fontWeight: FontWeight.w700),
                          ),
                        ),
                        TextButton.icon(
                          onPressed: () => _launch(
                            context,
                            CompanyConfig.current.url(
                              'map_url',
                              PropertyData.officeMap,
                            )!,
                          ),
                          icon: const Icon(Icons.directions_rounded, size: 18),
                          label: const Text('الاتجاهات'),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),
            const Text(
              'ترخيص الإعلان العقاري: ${PropertyData.license}',
              style: TextStyle(color: AppColors.muted, fontSize: 12),
            ),
            const PrivacyLink(),
          ],
        ),
      ),
    ),
  );
}

class _ContactTile extends StatelessWidget {
  const _ContactTile({
    required this.icon,
    required this.color,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });
  final Widget icon;
  final Color color;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => AppCard(
    onTap: onTap,
    child: Row(
      children: [
        Container(
          width: 46,
          height: 46,
          decoration: BoxDecoration(
            color: color.withValues(alpha: .1),
            borderRadius: BorderRadius.circular(15),
          ),
          child: Center(child: icon),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
              Text(
                subtitle,
                style: const TextStyle(fontSize: 12, color: AppColors.muted),
              ),
            ],
          ),
        ),
        const Icon(Icons.chevron_left_rounded, color: AppColors.gold),
      ],
    ),
  );
}

class _SocialSquare extends StatelessWidget {
  const _SocialSquare({
    required this.icon,
    required this.color,
    required this.foreground,
    required this.label,
    required this.onTap,
  });
  final Widget icon;
  final Color color;
  final Color foreground;
  final String label;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => AppCard(
    onTap: onTap,
    padding: const EdgeInsets.symmetric(vertical: 17, horizontal: 12),
    child: Column(
      children: [
        Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: color,
            shape: BoxShape.circle,
            boxShadow: const [
              BoxShadow(
                color: Color(0x12102B3F),
                blurRadius: 10,
                offset: Offset(0, 3),
              ),
            ],
          ),
          child: Center(child: icon),
        ),
        const SizedBox(height: 9),
        Text(
          label,
          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12),
        ),
      ],
    ),
  );
}
