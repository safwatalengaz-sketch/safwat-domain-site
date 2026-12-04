import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../app.dart';
import '../data/cms_property.dart';
import '../data/property_data.dart';
import 'contact_screen.dart';
import 'property_details_screen.dart';
import 'works_screen.dart';

class ApartmentsScreen extends StatelessWidget {
  const ApartmentsScreen({super.key, this.published = const []});
  final List<CmsProperty> published;

  @override
  Widget build(BuildContext context) => _CatalogPage(
    title: 'الشقق المعروضة للبيع',
    published: published.where((p) => p.isSale && p.kind == 'شقة').toList(),
    extraListing: const SalamOfferCard(),
    children: [
      Image.asset(PropertyData.photos[4], fit: BoxFit.cover, height: 240),
      const SizedBox(height: 16),
      const LocationLine(text: PropertyData.location),
      const SizedBox(height: 8),
      const Text(
        'شقة أرضية بمساحة ١٨٥ م²، ثلاث غرف نوم منها غرفة ماستر، '
        'مدخلان مستقلان، موقف خاص وتشطيب سوبر لوكس.',
      ),
      const _PropertyActions(detailsLabel: 'تفاصيل الشقة والصور'),
    ],
  );
}

class BuildingsScreen extends StatelessWidget {
  const BuildingsScreen({super.key, this.published = const []});
  final List<CmsProperty> published;

  @override
  Widget build(BuildContext context) => _CatalogPage(
    title: 'عمارة سكنية في حي الملك فهد',
    published: published.where((p) => p.isSale && p.kind == 'عمارة').toList(),
    children: [
      Image.asset(
        'assets/images/banners/works-banner.png',
        fit: BoxFit.contain,
      ),
      const SizedBox(height: 16),
      const LocationLine(text: PropertyData.location),
      const SizedBox(height: 8),
      const Text(
        'عمارة من ٣ أدوار تضم ٦ شقق. للشقق العلوية أسطح خاصة، '
        'ويوجد مصعد وموقف خاص لكل شقة.',
      ),
      const Text('تواصل معنا لمعرفة السعر والتوفر وترتيب المعاينة.'),
      const _PropertyActions(
        detailsLabel: 'اطّلع على تفاصيل العمارة',
        detailsPath: PropertyData.buildingPath,
      ),
    ],
  );
}

class ToursScreen extends StatelessWidget {
  const ToursScreen({super.key});

  @override
  Widget build(BuildContext context) => const _CatalogPage(
    title: 'الجولات العقارية المصورة',
    children: [
      Text('شاهد جولات العقار في حي الملك فهد بالمدينة المنورة.'),
      SizedBox(height: 16),
      PropertyVideo(),
      _PropertyActions(detailsLabel: 'تفاصيل العقار والصور'),
    ],
  );
}

class _CatalogPage extends StatelessWidget {
  const _CatalogPage({
    required this.title,
    required this.children,
    this.extraListing,
    this.published = const [],
  });
  final String title;
  final List<Widget> children;
  final Widget? extraListing;
  final List<CmsProperty> published;

  @override
  Widget build(BuildContext context) => Center(
    child: ConstrainedBox(
      constraints: BoxConstraints(maxWidth: published.length > 1 ? 1044 : 600),
      child: ListView(
        padding: const EdgeInsets.all(18),
        children: [
          Text(
            title,
            style: Theme.of(context).textTheme.headlineMedium
                ?.copyWith(color: AppColors.navy),
          ),
          const SizedBox(height: 16),
          if (published.isNotEmpty) ...[
            PropertyCardLayout(
              cards: [
                for (final property in published)
                  CmsListingCard(property: property),
              ],
            ),
            const SizedBox(height: 18),
          ],
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: children,
            ),
          ),
          if (extraListing case final listing?) ...[
            const SizedBox(height: 18),
            listing,
          ],
        ],
      ),
    ),
  );
}

class _PropertyActions extends StatelessWidget {
  const _PropertyActions({
    required this.detailsLabel,
    this.detailsPath = '/properties',
  });
  final String detailsLabel;
  final String detailsPath;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        FilledButton(
          onPressed: () => context.go(detailsPath),
          child: Text(detailsLabel),
        ),
        OutlinedButton(
          onPressed: () => ContactScreen.whatsapp(context),
          child: const Text('واتساب'),
        ),
        OutlinedButton(
          onPressed: () => ContactScreen.call(context),
          child: const Text('اتصل الآن'),
        ),
      ],
    ),
  );
}
