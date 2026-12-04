import 'package:flutter/material.dart';

import 'published_listings_link.dart';

import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:go_router/go_router.dart';

import '../app.dart';
import '../data/cms_property.dart';
import '../data/aziziyah_house.dart';
import '../data/property_data.dart';
import '../data/ranouna_villa.dart';
import '../data/salam_offer.dart';
import 'contact_screen.dart';

class WorksScreen extends StatefulWidget {
  const WorksScreen({
    super.key,
    required this.onOpenProperty,
    this.published = const [],
  });
  final List<CmsProperty> published;
  final VoidCallback onOpenProperty;
  @override
  State<WorksScreen> createState() => _WorksScreenState();
}

class _WorksScreenState extends State<WorksScreen> {
  String query = '';
  String kind = 'الكل';

  bool matches(String category, String keywords) =>
      (kind == 'الكل' || category == kind) &&
      keywords.toLowerCase().contains(query.toLowerCase().trim());

  @override
  Widget build(BuildContext context) {
    final listings = [
      for (final property in widget.published)
        if (matches(
          property.kind,
          [
            property.title,
            property.location,
            property.text('reference'),
          ].join(' '),
        ))
          CmsListingCard(property: property),
      if (matches(
        'دور',
        '${AziziyahHouse.title} ${AziziyahHouse.location} MB-254 MB:254 MB254',
      ))
        const AziziyahHouseCard(),
      if (matches('فيلا', '${RanounaVilla.title} ${RanounaVilla.location}'))
        const RanounaVillaCard(),
      if (matches('شقة', '${PropertyData.title} ${PropertyData.location}'))
        _ListingCard(
          cover: Image.asset(
            'assets/images/banners/works-banner.png',
            fit: BoxFit.contain,
          ),
          title: PropertyData.title,
          subtitle: const LocationLine(text: PropertyData.location),
          facts: const [PropertyData.area, '٣ غرف نوم', 'تشطيب سوبر لوكس'],
          onTap: widget.onOpenProperty,
        ),
      if (matches(
        'شقة',
        '${SalamOffer.title} ${SalamOffer.district} ${SalamOffer.reference} MB-246 MB246',
      ))
        const SalamOfferCard(),
    ];
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(18, 24, 18, 28),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 1044),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Eyebrow('مشاريع مختارة'),
              const SizedBox(height: 5),
              Text(
                'عقار',
                style: Theme.of(context).textTheme.headlineMedium
                    ?.copyWith(color: AppColors.navy),
              ),
              const SizedBox(height: 4),
              const Text(
                'فرص عقارية في المدينة المنورة',
                style: TextStyle(color: AppColors.muted),
              ),
              const SizedBox(height: 20),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final (label, path) in const [
                    ('الشقق', '/apartments'),
                    ('العمائر', '/buildings'),
                    ('العقارات', '/properties'),
                    ('الجولات', '/tours'),
                  ])
                    OutlinedButton(
                      onPressed: () => context.go(path),
                      child: Text(label),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              const PublishedListingsLink(),
              const SizedBox(height: 12),
              TextField(
                onChanged: (value) => setState(() => query = value),
                textInputAction: TextInputAction.search,
                decoration: const InputDecoration(
                  labelText: 'البحث في العقارات المختارة',
                  prefixIcon: Icon(Icons.search),
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final option in [
                    'الكل',
                    'دور',
                    'فيلا',
                    'شقة',
                    ...['عمارة', 'أرض', 'عقار آخر'].where(
                      (option) => widget.published.any(
                        (property) => property.kind == option,
                      ),
                    ),
                  ])
                    ChoiceChip(
                      label: Text(option),
                      selected: kind == option,
                      onSelected: (_) => setState(() => kind = option),
                    ),
                ],
              ),
              const SizedBox(height: 16),
              if (listings.isEmpty)
                const Text('لا توجد عقارات تطابق البحث والفئة.'),
              if (listings.isNotEmpty) ...[
                PropertyCardLayout(cards: listings),
                const SizedBox(height: 18),
              ],
              const AppCard(
                child: Text(
                  'للاستفسار عن العقار أو ترتيب زيارة، تواصل مع صفوة الإنجاز.',
                  style: TextStyle(color: AppColors.muted, fontSize: 13),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Keeps cards readable at narrow sizes and uses the available desktop width.
class PropertyCardLayout extends StatelessWidget {
  const PropertyCardLayout({super.key, required this.cards});

  final List<Widget> cards;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      const gap = 18.0;
      final columns = constraints.maxWidth >= 820 && cards.length > 1 ? 2 : 1;
      final width = (constraints.maxWidth - gap * (columns - 1)) / columns;
      return Wrap(
        spacing: gap,
        runSpacing: gap,
        children: [
          for (final card in cards) SizedBox(width: width, child: card),
        ],
      );
    },
  );
}

class AziziyahHouseCard extends StatelessWidget {
  const AziziyahHouseCard({super.key});

  @override
  Widget build(BuildContext context) => _ListingCard(
    cover: Image.asset(
      AziziyahHouse.cover,
      fit: BoxFit.contain,
      semanticLabel: 'غلاف توضيحي لعرض دور العزيزية',
    ),
    title: AziziyahHouse.title,
    subtitle: const Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        LocationLine(text: AziziyahHouse.location),
        SizedBox(height: 5),
        Text(
          AziziyahHouse.price,
          style: TextStyle(color: AppColors.navy, fontWeight: FontWeight.w800),
        ),
      ],
    ),
    facts: const ['458 م²', '5 غرف', 'على شارعين'],
    onTap: () => context.go(AziziyahHouse.path),
    contactMessage: AziziyahHouse.inquiry,
  );
}

class RanounaVillaCard extends StatelessWidget {
  const RanounaVillaCard({super.key});

  @override
  Widget build(BuildContext context) => _ListingCard(
    cover: Image.asset(
      RanounaVilla.cover,
      fit: BoxFit.contain,
      semanticLabel: 'غلاف فيلا الرانوناء',
    ),
    title: RanounaVilla.title,
    subtitle: const Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        LocationLine(text: RanounaVilla.location),
        SizedBox(height: 5),
        Text(
          RanounaVilla.price,
          style: TextStyle(color: AppColors.navy, fontWeight: FontWeight.w800),
        ),
      ],
    ),
    facts: const [
      'الأرض ${RanounaVilla.landArea}',
      'البناء ${RanounaVilla.builtArea}',
    ],
    onTap: () => context.go(RanounaVilla.path),
    contactMessage: RanounaVilla.inquiry,
  );
}

class KingFahdBuildingCard extends StatelessWidget {
  const KingFahdBuildingCard({super.key});

  @override
  Widget build(BuildContext context) => _ListingCard(
    cover: Image.asset(
      'assets/images/banners/home-banner.png',
      fit: BoxFit.contain,
    ),
    title: PropertyData.buildingTitle,
    subtitle: const LocationLine(text: PropertyData.location),
    facts: const [
      '٣ أدوار',
      '٦ شقق',
      'مواقف سيارات',
      'الأرضي ${PropertyData.area}',
      'الدور الثاني ${PropertyData.buildingUpperArea}',
    ],
    onTap: () => context.go(PropertyData.buildingPath),
    contactMessage: PropertyData.buildingInquiry,
  );
}

class SalamOfferCard extends StatelessWidget {
  const SalamOfferCard({super.key, this.showContact = false});

  final bool showContact;

  @override
  Widget build(BuildContext context) => _ListingCard(
    cover: Image.asset(SalamOffer.cover, fit: BoxFit.contain),
    title: SalamOffer.title,
    subtitle: const Eyebrow(
      'عرض ${SalamOffer.reference} · ${SalamOffer.district}',
    ),
    facts: const [SalamOffer.area, 'كل شقة دور كامل', 'مصعد'],
    onTap: () => context.go(SalamOffer.path),
    contactMessage: showContact
        ? 'السلام عليكم، أود الاستفسار عن العرض ${SalamOffer.reference}.'
        : null,
  );
}

class CmsListingCard extends StatelessWidget {
  const CmsListingCard({super.key, required this.property});
  final CmsProperty property;

  @override
  Widget build(BuildContext context) => _ListingCard(
    cover: Image.network(property.cover, fit: BoxFit.contain),
    title: property.title,
    subtitle: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        LocationLine(text: property.location),
        if (property.text('price').isNotEmpty)
          Text(
            property.text('price'),
            style: const TextStyle(fontWeight: FontWeight.w800),
          ),
      ],
    ),
    facts: property.facts,
    onTap: () => context.go(property.path),
    contactMessage: property.inquiry,
  );
}

class _ListingCard extends StatelessWidget {
  const _ListingCard({
    required this.cover,
    required this.title,
    required this.subtitle,
    required this.facts,
    required this.onTap,
    this.contactMessage,
  });

  final Widget cover;
  final String title;
  final Widget subtitle;
  final List<String> facts;
  final VoidCallback onTap;
  final String? contactMessage;

  @override
  Widget build(BuildContext context) => AppCard(
    padding: EdgeInsets.zero,
    onTap: onTap,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ClipRRect(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(18)),
          child: AspectRatio(aspectRatio: 2, child: cover),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              subtitle,
              const SizedBox(height: 7),
              Text(
                title,
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                  color: AppColors.ink,
                ),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final fact in facts)
                    _Chip(fact, prominent: contactMessage != null),
                ],
              ),
              const SizedBox(height: 13),
              if (contactMessage == null)
                const Row(
                  children: [
                    Expanded(
                      child: Text(
                        'عرض الصور والتفاصيل',
                        style: TextStyle(
                          color: AppColors.gold,
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
                        ),
                      ),
                    ),
                    Icon(Icons.chevron_left_rounded, color: AppColors.gold),
                  ],
                ),
              if (contactMessage case final message?) ...[
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: () => ContactScreen.call(context),
                        icon: const Icon(Icons.call_outlined, size: 18),
                        label: const Text('اتصال'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: () =>
                            ContactScreen.whatsapp(context, message: message),
                        icon: const FaIcon(FontAwesomeIcons.whatsapp, size: 18),
                        label: const Text('واتساب'),
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFF137B49),
                          foregroundColor: Colors.white,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    onPressed: onTap,
                    icon: const Icon(Icons.chevron_left_rounded, size: 18),
                    label: const Text('استعراض العقار'),
                    style: FilledButton.styleFrom(
                      backgroundColor: AppColors.navy,
                      foregroundColor: Colors.white,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    ),
  );
}

class _Chip extends StatelessWidget {
  const _Chip(this.text, {required this.prominent});
  final String text;
  final bool prominent;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
    decoration: BoxDecoration(
      color: prominent ? AppColors.navy : AppColors.background,
      borderRadius: BorderRadius.circular(20),
    ),
    child: Text(
      text,
      style: TextStyle(
        fontSize: 11,
        color: prominent ? Colors.white : AppColors.ink,
      ),
    ),
  );
}
