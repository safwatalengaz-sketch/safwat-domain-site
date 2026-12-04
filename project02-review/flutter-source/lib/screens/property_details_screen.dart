import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:video_player/video_player.dart';

import '../app.dart';
import '../data/cms_property.dart';
import '../data/aziziyah_house.dart';
import '../data/property_data.dart';
import '../data/ranouna_villa.dart';
import '../data/salam_offer.dart';
import '../widgets/common.dart';
import 'app_shell.dart';
import 'contact_screen.dart';
import 'privacy_screen.dart';
import 'works_screen.dart';

class PropertyDetailsScreen extends StatefulWidget {
  const PropertyDetailsScreen({
    super.key,
    this.isSalamOffer = false,
    this.isBuilding = false,
    this.isRanounaVilla = false,
    this.isAziziyahHouse = false,
    this.cms,
    this.preview = false,
  });
  final bool isSalamOffer;
  final bool isBuilding;
  final bool isRanounaVilla;
  final bool isAziziyahHouse;
  final CmsProperty? cms;
  final bool preview;
  @override
  State<PropertyDetailsScreen> createState() => _PropertyDetailsScreenState();
}

class _PropertyDetailsScreenState extends State<PropertyDetailsScreen> {
  late final PageController _pageController;
  int _index = 0;
  List<String> get _photos =>
      widget.cms?.photos ??
      (widget.isAziziyahHouse
          ? AziziyahHouse.photos
          : widget.isRanounaVilla
          ? RanounaVilla.photoAssets
          : widget.isSalamOffer
          ? SalamOffer.photos
          : PropertyData.photos);
  bool get _showsMap =>
      widget.cms == null &&
      !widget.isSalamOffer &&
      !widget.isRanounaVilla &&
      !widget.isAziziyahHouse;

  @override
  void initState() {
    super.initState();
    _pageController = PageController();
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 760;
    void select(int index) {
      if (!widget.preview) context.go(AppShell.destinations[index].path);
    }

    return Scaffold(
      bottomNavigationBar: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (!widget.preview)
            SafeArea(
              top: false,
              bottom: wide,
              minimum: const EdgeInsets.fromLTRB(12, 4, 12, 4),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  IconButton.filled(
                    tooltip: 'تواصل عبر واتساب',
                    style: IconButton.styleFrom(
                      backgroundColor: const Color(0xFF087648),
                      foregroundColor: Colors.white,
                    ),
                    onPressed: () => ContactScreen.whatsapp(
                      context,
                      message:
                          widget.cms?.inquiry ??
                          (widget.isRanounaVilla
                              ? RanounaVilla.inquiry
                              : widget.isAziziyahHouse
                              ? AziziyahHouse.inquiry
                              : widget.isBuilding
                              ? PropertyData.buildingInquiry
                              : widget.isSalamOffer
                              ? 'السلام عليكم، أود الاستفسار عن العرض ${SalamOffer.reference}.'
                              : null),
                    ),
                    icon: const FaIcon(FontAwesomeIcons.whatsapp, size: 24),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    tooltip: 'اتصل بنا',
                    style: IconButton.styleFrom(
                      backgroundColor: AppColors.navy,
                      foregroundColor: Colors.white,
                    ),
                    onPressed: () => ContactScreen.call(context),
                    icon: const Icon(Icons.call_rounded),
                  ),
                ],
              ),
            ),
          if (!wide) SafwatFloatingNav(index: 1, onSelect: select),
        ],
      ),
      appBar: AppBar(
        title: const Text(
          'تفاصيل العقار',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
        ),
        leading: IconButton(
          icon: const Icon(Icons.arrow_forward_rounded),
          onPressed: () {
            if (widget.preview) {
              launchUrl(
                Uri.base.resolve('/ads-dashboard/properties/#listing-library'),
                webOnlyWindowName: '_self',
              );
            } else {
              context.go('/works');
            }
          },
        ),
        actions: _showsMap
            ? [
                IconButton(
                  tooltip: 'مشاركة',
                  onPressed: () async {
                    await Clipboard.setData(
                      ClipboardData(text: PropertyData.propertyMap),
                    );
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('تم نسخ رابط موقع العقار'),
                        ),
                      );
                    }
                  },
                  icon: const Icon(Icons.share_outlined),
                ),
                const SizedBox(width: 6),
              ]
            : null,
      ),
      body: Row(
        children: [
          Expanded(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 800),
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 30),
                  children: widget.cms != null
                      ? _cmsSections(widget.cms!)
                      : widget.isAziziyahHouse
                      ? _aziziyahSections()
                      : [
                          if (widget.isRanounaVilla) ...[
                            ClipRRect(
                              borderRadius: BorderRadius.circular(18),
                              child: AspectRatio(
                                aspectRatio: 2,
                                child: Image.asset(
                                  RanounaVilla.cover,
                                  fit: BoxFit.contain,
                                  semanticLabel: 'غلاف فيلا الرانوناء',
                                ),
                              ),
                            ),
                            const SizedBox(height: 10),
                          ],
                          _galleryCard(),
                          const SizedBox(height: 18),
                          Eyebrow(
                            widget.isRanounaVilla
                                ? RanounaVilla.location
                                : widget.isSalamOffer
                                ? SalamOffer.district
                                : PropertyData.location,
                          ),
                          if (widget.isSalamOffer)
                            const Text('رقم العرض ${SalamOffer.reference}'),
                          const SizedBox(height: 4),
                          Text(
                            widget.isRanounaVilla
                                ? RanounaVilla.title
                                : widget.isSalamOffer
                                ? SalamOffer.title
                                : widget.isBuilding
                                ? PropertyData.buildingTitle
                                : PropertyData.title,
                            style: Theme.of(context).textTheme.titleLarge
                                ?.copyWith(color: AppColors.navy, fontSize: 22),
                          ),
                          if (widget.isRanounaVilla) ...[
                            const SizedBox(height: 6),
                            const Text(
                              RanounaVilla.price,
                              style: TextStyle(
                                color: AppColors.navy,
                                fontSize: 20,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ],
                          const SizedBox(height: 12),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: widget.isRanounaVilla
                                ? const [
                                    _DetailPill(
                                      Icons.square_foot_rounded,
                                      'الأرض ${RanounaVilla.landArea}',
                                    ),
                                    _DetailPill(
                                      Icons.apartment_outlined,
                                      'البناء ${RanounaVilla.builtArea}',
                                    ),
                                    _DetailPill(
                                      Icons.schedule_rounded,
                                      '٣ سنوات تقريبًا',
                                    ),
                                    _DetailPill(
                                      Icons.explore_outlined,
                                      'واجهة شرقية',
                                    ),
                                    _DetailPill(
                                      Icons.elevator_outlined,
                                      'مصعد مركب وجاهز',
                                    ),
                                    _DetailPill(
                                      Icons.ac_unit_rounded,
                                      '١٣ مكيف سبليت جديدًا',
                                    ),
                                  ]
                                : widget.isSalamOffer
                                ? const [
                                    _DetailPill(
                                      Icons.square_foot_rounded,
                                      SalamOffer.area,
                                    ),
                                    _DetailPill(
                                      Icons.apartment_outlined,
                                      '٣ شقق، كل شقة دور كامل',
                                    ),
                                    _DetailPill(
                                      Icons.elevator_outlined,
                                      'مصعد',
                                    ),
                                  ]
                                : widget.isBuilding
                                ? const [
                                    _DetailPill(
                                      Icons.apartment_outlined,
                                      '٣ أدوار',
                                    ),
                                    _DetailPill(
                                      Icons.meeting_room_outlined,
                                      '٦ شقق',
                                    ),
                                    _DetailPill(
                                      Icons.local_parking_rounded,
                                      'مواقف سيارات',
                                    ),
                                  ]
                                : const [
                                    _DetailPill(
                                      Icons.square_foot_rounded,
                                      '١٨٥ م²',
                                    ),
                                    _DetailPill(
                                      Icons.bed_outlined,
                                      '٣ غرف نوم',
                                    ),
                                    _DetailPill(
                                      Icons.door_front_door_outlined,
                                      'مدخلان',
                                    ),
                                  ],
                          ),
                          const SizedBox(height: 22),
                          SectionTitle(
                            widget.isRanounaVilla
                                ? 'وصف الفيلا'
                                : widget.isSalamOffer
                                ? 'وصف العرض'
                                : widget.isBuilding
                                ? 'وصف العمارة'
                                : 'وصف الشقة',
                          ),
                          const SizedBox(height: 10),
                          AppCard(
                            child: Text(
                              widget.isRanounaVilla
                                  ? RanounaVilla.description
                                  : widget.isSalamOffer
                                  ? SalamOffer.description
                                  : widget.isBuilding
                                  ? PropertyData.buildingDescription
                                  : PropertyData.descriptionIntro,
                              style: const TextStyle(
                                color: AppColors.ink,
                                fontSize: 15,
                                fontWeight: FontWeight.w500,
                                height: 1.9,
                              ),
                            ),
                          ),
                          const SizedBox(height: 20),
                          const SectionTitle('المساحات والتفاصيل'),
                          const SizedBox(height: 10),
                          if (widget.isSalamOffer || widget.isRanounaVilla) ...[
                            for (final (floor, description, reserved)
                                in widget.isRanounaVilla
                                    ? RanounaVilla.floors.map(
                                        (floor) => (floor.$1, floor.$2, false),
                                      )
                                    : SalamOffer.floors)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 10),
                                child: AppCard(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Wrap(
                                        spacing: 10,
                                        crossAxisAlignment:
                                            WrapCrossAlignment.center,
                                        children: [
                                          Text(
                                            floor,
                                            style: Theme.of(context)
                                                .textTheme
                                                .titleMedium,
                                          ),
                                          if (reserved) const Eyebrow('محجوز'),
                                        ],
                                      ),
                                      const SizedBox(height: 4),
                                      Text(description),
                                    ],
                                  ),
                                ),
                              ),
                          ] else if (widget.isBuilding)
                            const AppCard(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('الدور الأرضي: ${PropertyData.area}'),
                                  SizedBox(height: 6),
                                  Text(
                                    'الدور الثاني: ${PropertyData.buildingUpperArea}',
                                  ),
                                ],
                              ),
                            )
                          else ...[
                            _featuresCard(),
                            const SizedBox(height: 10),
                            const AppCard(
                              child: Text(
                                PropertyData.descriptionClose,
                                style: TextStyle(
                                  color: AppColors.navy,
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                  height: 1.8,
                                ),
                              ),
                            ),
                          ],
                          const SizedBox(height: 22),
                          const SectionTitle('شاهد العقار بالفيديو'),
                          const SizedBox(height: 10),
                          if (widget.isRanounaVilla)
                            const Center(
                              child: SizedBox(
                                width: 395,
                                child: PropertyVideo(
                                  clips: [
                                    ('جولة فيلا الرانوناء', RanounaVilla.tour),
                                  ],
                                  poster: RanounaVilla.poster,
                                ),
                              ),
                            )
                          else if (widget.isSalamOffer)
                            const PropertyVideo(
                              clips: SalamOffer.clips,
                              poster:
                                  'assets/images/mb-246/02-living-stairs.jpg',
                            )
                          else
                            const PropertyVideo(),
                          if (_showsMap) ...[
                            const SizedBox(height: 22),
                            const SectionTitle('موقع العقار'),
                            const SizedBox(height: 10),
                            AppCard(
                              onTap: () => _openMap(context),
                              child: const Row(
                                children: [
                                  Icon(
                                    Icons.location_on_outlined,
                                    size: 24,
                                    color: AppColors.gold,
                                  ),
                                  SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          PropertyData.location,
                                          style: TextStyle(
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                        SizedBox(height: 2),
                                        Text(
                                          '24.4940739, 39.6993904',
                                          style: TextStyle(
                                            fontSize: 11,
                                            color: AppColors.muted,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Icon(
                                    Icons.open_in_new_rounded,
                                    size: 18,
                                    color: AppColors.gold,
                                  ),
                                ],
                              ),
                            ),
                            if (!widget.isBuilding) ...[
                              const SizedBox(height: 16),
                              const Text(
                                'ترخيص الإعلان العقاري: ${PropertyData.license}',
                                style: TextStyle(
                                  color: AppColors.muted,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ],
                          const SizedBox(height: 18),
                          Row(
                            children: [
                              Expanded(
                                child: AppActionButton(
                                  label: 'اتصال',
                                  icon: Icons.call_rounded,
                                  onPressed: () => ContactScreen.call(context),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: AppActionButton(
                                  label: 'احجز موعد المعاينة',
                                  icon: Icons.chat_bubble_outline_rounded,
                                  onPressed: () => ContactScreen.whatsapp(
                                    context,
                                    message: widget.isRanounaVilla
                                        ? RanounaVilla.inquiry
                                        : widget.isSalamOffer
                                        ? 'السلام عليكم، أود الاستفسار عن العرض ${SalamOffer.reference}.'
                                        : widget.isBuilding
                                        ? PropertyData.buildingInquiry
                                        : null,
                                  ),
                                  gold: true,
                                ),
                              ),
                            ],
                          ),
                          if (widget.isSalamOffer || widget.isRanounaVilla) ...[
                            const SizedBox(height: 16),
                            Text(
                              widget.isRanounaVilla
                                  ? 'ترخيص الإعلان العقاري: ${RanounaVilla.license}'
                                  : SalamOffer.advertisingLicenseLabel,
                              style: const TextStyle(
                                color: AppColors.muted,
                                fontSize: 12,
                              ),
                            ),
                          ],
                          if (!widget.isBuilding &&
                              !widget.isSalamOffer &&
                              !widget.isRanounaVilla) ...[
                            const SizedBox(height: 18),
                            const AziziyahHouseCard(),
                          ],
                          const SizedBox(height: 12),
                          const PrivacyLink(),
                        ],
                ),
              ),
            ),
          ),
          if (wide) SafwatPublicRail(index: 1, onSelect: select),
        ],
      ),
    );
  }

  List<Widget> _aziziyahSections() => [
    ClipRRect(
      borderRadius: BorderRadius.circular(18),
      child: const AspectRatio(
        aspectRatio: 2,
        child: Image(
          image: AssetImage(AziziyahHouse.cover),
          fit: BoxFit.contain,
          semanticLabel: 'غلاف عرض دور العزيزية',
        ),
      ),
    ),
    const SizedBox(height: 10),
    _galleryCard(),
    const SizedBox(height: 18),
    const Eyebrow(AziziyahHouse.location),
    const Text('رقم العرض MB:254'),
    const Text('ترخيص الإعلان العقاري: ${AziziyahHouse.license}'),
    const SizedBox(height: 4),
    Text(
      AziziyahHouse.title,
      style: Theme.of(context).textTheme.titleLarge
          ?.copyWith(color: AppColors.navy, fontSize: 22),
    ),
    const SizedBox(height: 6),
    const Text(
      AziziyahHouse.price,
      style: TextStyle(
        color: AppColors.navy,
        fontSize: 20,
        fontWeight: FontWeight.w800,
      ),
    ),
    const SizedBox(height: 12),
    const Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        _DetailPill(Icons.square_foot_rounded, '458 م²'),
        _DetailPill(Icons.meeting_room_outlined, '5 غرف'),
        _DetailPill(Icons.explore_outlined, 'على شارعين'),
        _DetailPill(Icons.apartment_outlined, 'مؤسس لـ 3 أدوار'),
      ],
    ),
    const SizedBox(height: 22),
    const SectionTitle('وصف العقار'),
    const SizedBox(height: 10),
    const AppCard(
      child: Text(
        'دور قائم في العزيزية ت5 بالمدينة المنورة، على شارعين بمساحة 458 م². '
        'العقار مؤسس لثلاثة أدوار، والسعر قابل للتفاوض.',
        style: TextStyle(
          color: AppColors.ink,
          fontSize: 15,
          fontWeight: FontWeight.w500,
          height: 1.9,
        ),
      ),
    ),
    const SizedBox(height: 20),
    const SectionTitle('المساحات والتفاصيل'),
    const SizedBox(height: 10),
    const AppCard(
      child: Text(
        '5 غرف داخلية وصالة ومطبخ و3 دورات مياه، بالإضافة إلى مجلس خارجي وحوش كبير.',
      ),
    ),
    const SizedBox(height: 22),
    const SectionTitle('شاهد العقار بالفيديو'),
    const SizedBox(height: 10),
    Center(
      child: SizedBox(
        width: 395,
        child: PropertyVideo(
          clips: AziziyahHouse.clips,
          poster: AziziyahHouse.photos.first,
        ),
      ),
    ),
    const SizedBox(height: 22),
    const SectionTitle('موقع العقار'),
    const SizedBox(height: 10),
    AppCard(
      onTap: () => launchUrl(
        Uri.parse('https://maps.app.goo.gl/EW8p2RerLDRq7aH68?g_st=ic'),
        mode: LaunchMode.externalApplication,
      ),
      child: const LocationLine(text: AziziyahHouse.location),
    ),
    const SizedBox(height: 12),
    const PrivacyLink(),
  ];

  List<Widget> _cmsSections(CmsProperty p) => [
    ClipRRect(
      borderRadius: BorderRadius.circular(18),
      child: AspectRatio(
        aspectRatio: 2,
        child: Image.network(p.cover, fit: BoxFit.contain),
      ),
    ),
    const SizedBox(height: 12),
    if (_photos.isNotEmpty) _galleryCard(),
    const SizedBox(height: 16),
    Eyebrow(p.location),
    if (p.text('reference').isNotEmpty)
      Text('مرجع العرض: ${p.text('reference')}'),
    if (p.text('license').isNotEmpty)
      Text('ترخيص الإعلان العقاري: ${p.text('license')}'),
    Text(p.title, style: Theme.of(context).textTheme.headlineMedium),
    if (p.text('price').isNotEmpty)
      Text(
        p.text('price'),
        style: const TextStyle(fontWeight: FontWeight.w800),
      ),
    Wrap(
      spacing: 8,
      runSpacing: 6,
      children: p.facts.map((label) => Chip(label: Text(label))).toList(),
    ),
    const SectionTitle('وصف العقار'),
    AppCard(child: Text(p.text('description'))),
    for (final feature
        in p
            .text('features')
            .split('\n')
            .where((line) => line.trim().isNotEmpty))
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Text('• $feature'),
      ),
    for (final section
        in (p.details['units'] is List ? p.details['units'] as List : const [])
            .whereType<Map>())
      AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              section['title']?.toString() ?? '',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            for (final key in [
              'description',
              'area',
              'specifications',
              'availability',
            ])
              if (section[key]?.toString().isNotEmpty == true)
                Text(section[key].toString()),
          ],
        ),
      ),
    if (p.clips.isNotEmpty) ...[
      const SectionTitle('شاهد العقار بالفيديو'),
      Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 395),
          child: PropertyVideo(
            clips: p.clips,
            posters: p.posters,
            network: true,
          ),
        ),
      ),
    ],
    const SectionTitle('موقع العقار'),
    AppCard(
      child: LocationLine(text: p.location),
      onTap:
          !widget.preview && Uri.tryParse(p.text('map_url'))?.scheme == 'https'
          ? () => launchUrl(Uri.parse(p.text('map_url')))
          : null,
    ),
    if (!widget.preview)
      Row(
        children: [
          Expanded(
            child: FilledButton(
              onPressed: () => ContactScreen.call(context),
              child: const Text('اتصال'),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: FilledButton(
              onPressed: () =>
                  ContactScreen.whatsapp(context, message: p.inquiry),
              child: const Text('واتساب'),
            ),
          ),
        ],
      ),
    if (!widget.preview) const PrivacyLink(),
  ];

  Widget _propertyPhoto(String path, {required BoxFit fit, String? label}) =>
      widget.cms != null
      ? Image.network(path, fit: fit, semanticLabel: label)
      : Image.asset(path, fit: fit, semanticLabel: label);

  Widget _galleryCard() {
    final mediaWidth = MediaQuery.sizeOf(context).width;
    final imageWidth = (mediaWidth - 32).clamp(280.0, 800.0);
    // All supplied property photos are portrait 9:16 images. Match their
    // native ratio so the original photos fill the gallery without side bars.
    final galleryHeight = imageWidth * 16 / 9;
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(18),
            child: SizedBox(
              height: galleryHeight,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  PageView.builder(
                    controller: _pageController,
                    itemCount: _photos.length,
                    onPageChanged: (i) => setState(() => _index = i),
                    itemBuilder: (context, i) => GestureDetector(
                      onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => PhotoViewer(
                            startIndex: i,
                            photos: _photos,
                            network: widget.cms != null,
                          ),
                        ),
                      ),
                      child: ColoredBox(
                        color: Colors.white,
                        child: _propertyPhoto(
                          _photos[i],
                          fit: BoxFit.contain,
                          label: widget.isRanounaVilla
                              ? RanounaVilla.photos[i].$2
                              : null,
                        ),
                      ),
                    ),
                  ),
                  Positioned(
                    bottom: 12,
                    right: 14,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: Colors.black54,
                        borderRadius: BorderRadius.circular(18),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 5,
                        ),
                        child: Text(
                          '${_arabic(_index + 1)} / ${_arabic(_photos.length)}',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          SizedBox(
            height: 82,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
              itemCount: _photos.length,
              separatorBuilder: (context, index) => const SizedBox(width: 8),
              itemBuilder: (context, i) => GestureDetector(
                onTap: () => _pageController.animateToPage(
                  i,
                  duration: const Duration(milliseconds: 280),
                  curve: Curves.easeOut,
                ),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  width: 62,
                  decoration: BoxDecoration(
                    border: Border.all(
                      color: i == _index ? AppColors.gold : Colors.transparent,
                      width: 2,
                    ),
                    borderRadius: BorderRadius.circular(11),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(9),
                    child: _propertyPhoto(
                      widget.isRanounaVilla
                          ? '${RanounaVilla.images}/${RanounaVilla.photos[i].$1}-thumb.webp'
                          : _photos[i],
                      fit: BoxFit.cover,
                      label: widget.isRanounaVilla
                          ? RanounaVilla.photos[i].$2
                          : null,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _featuresCard() => AppCard(
    child: Column(
      children: PropertyData.features
          .map(
            (feature) => Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(
                    Icons.check_circle_outline,
                    size: 19,
                    color: AppColors.gold,
                  ),
                  const SizedBox(width: 9),
                  Expanded(
                    child: Text(feature, style: const TextStyle(fontSize: 13)),
                  ),
                ],
              ),
            ),
          )
          .toList(),
    ),
  );

  String _arabic(int n) => n
      .toString()
      .replaceAll('0', '٠')
      .replaceAll('1', '١')
      .replaceAll('2', '٢')
      .replaceAll('3', '٣')
      .replaceAll('4', '٤')
      .replaceAll('5', '٥')
      .replaceAll('6', '٦')
      .replaceAll('7', '٧')
      .replaceAll('8', '٨')
      .replaceAll('9', '٩');

  Future<void> _openMap(BuildContext context) async {
    final ok = await launchUrl(
      Uri.parse(PropertyData.propertyMap),
      mode: LaunchMode.externalApplication,
    );
    if (!ok && context.mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('تعذر فتح الخريطة')));
    }
  }
}

class _DetailPill extends StatelessWidget {
  const _DetailPill(this.icon, this.label);
  final IconData icon;
  final String label;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
    decoration: BoxDecoration(
      color: const Color(0xFFECE6D7),
      borderRadius: BorderRadius.circular(24),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 15, color: AppColors.navy),
        const SizedBox(width: 5),
        Text(
          label,
          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
        ),
      ],
    ),
  );
}

class PhotoViewer extends StatefulWidget {
  const PhotoViewer({
    super.key,
    required this.startIndex,
    required this.photos,
    this.network = false,
  });
  final int startIndex;
  final List<String> photos;
  final bool network;
  @override
  State<PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<PhotoViewer> {
  final _transform = TransformationController();
  late int _index = widget.startIndex;
  Offset _drag = Offset.zero;
  bool _pageSwipe = false;

  void _move(int delta) {
    final target = _index + delta;
    if (target < 0 || target >= widget.photos.length) return;
    _transform.value = Matrix4.identity();
    setState(() => _index = target);
  }

  @override
  void dispose() {
    _transform.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final rtl = Directionality.of(context) == TextDirection.rtl;
    final photo = widget.photos[_index];
    final label = 'صورة ${_index + 1} من ${widget.photos.length}';
    return Focus(
      autofocus: true,
      onKeyEvent: (_, event) {
        if (event is! KeyDownEvent) return KeyEventResult.ignored;
        final key = event.logicalKey;
        if (key == LogicalKeyboardKey.arrowLeft) {
          _move(rtl ? 1 : -1);
        } else if (key == LogicalKeyboardKey.arrowRight) {
          _move(rtl ? -1 : 1);
        } else if (key == LogicalKeyboardKey.escape) {
          Navigator.pop(context);
        } else {
          return KeyEventResult.ignored;
        }
        return KeyEventResult.handled;
      },
      child: Scaffold(
        backgroundColor: const Color(0xFF0B1118),
        appBar: AppBar(
          backgroundColor: const Color(0xFF0B1118),
          foregroundColor: Colors.white,
          title: Text(
            '${_index + 1} / ${widget.photos.length}',
            style: const TextStyle(fontSize: 14),
          ),
          leading: IconButton(
            tooltip: 'إغلاق الصور',
            icon: const Icon(Icons.close),
            onPressed: () => Navigator.pop(context),
          ),
          actions: widget.photos.length > 1
              ? [
                  IconButton(
                    tooltip: 'الصورة السابقة',
                    onPressed: _index > 0 ? () => _move(-1) : null,
                    icon: Icon(rtl ? Icons.chevron_right : Icons.chevron_left),
                  ),
                  IconButton(
                    tooltip: 'الصورة التالية',
                    onPressed: _index + 1 < widget.photos.length
                        ? () => _move(1)
                        : null,
                    icon: Icon(rtl ? Icons.chevron_left : Icons.chevron_right),
                  ),
                ]
              : null,
        ),
        // A single recognizer handles both viewport panning and page changes.
        // A gesture that began zoomed or used multiple pointers stays on this photo.
        body: InteractiveViewer(
          key: ValueKey(_index),
          transformationController: _transform,
          minScale: 1,
          maxScale: 4,
          onInteractionStart: (details) {
            _drag = Offset.zero;
            _pageSwipe =
                details.pointerCount == 1 &&
                _transform.value.getMaxScaleOnAxis() <= 1.01;
          },
          onInteractionUpdate: (details) {
            if (details.pointerCount != 1 ||
                _transform.value.getMaxScaleOnAxis() > 1.01) {
              _pageSwipe = false;
            }
            _drag += details.focalPointDelta;
          },
          onInteractionEnd: (_) {
            if (!_pageSwipe ||
                _drag.dx.abs() < 48 ||
                _drag.dx.abs() <= _drag.dy.abs() * 1.3)
              return;
            _move((_drag.dx > 0) == rtl ? 1 : -1);
          },
          child: Center(
            child: widget.network
                ? Image.network(
                    photo,
                    fit: BoxFit.contain,
                    semanticLabel: label,
                  )
                : Image.asset(photo, fit: BoxFit.contain, semanticLabel: label),
          ),
        ),
      ),
    );
  }
}

class PropertyVideo extends StatefulWidget {
  const PropertyVideo({
    super.key,
    this.clips = _defaultClips,
    this.posters = const [],
    this.network = false,
    this.poster = 'assets/images/property/05-room-wide.jpg',
  });
  static const _defaultClips = <(String, String)>[
    ('جولة العقار ١', 'assets/videos/property-tour.mp4'),
    ('جولة العقار ٢', 'assets/videos/property-tour-2.mp4'),
    ('جولة العقار ٣', 'assets/videos/property-tour-3.mp4'),
  ];
  final List<(String, String)> clips;
  final List<String> posters;
  final bool network;
  final String poster;

  @override
  State<PropertyVideo> createState() => _PropertyVideoState();
}

class _PropertyVideoState extends State<PropertyVideo> {
  int _selected = 0;
  VideoPlayerController? _controller;
  bool _loading = false;
  String? _playError;

  Future<void> _select(int index) async {
    if (_selected == index) return;
    final old = _controller;
    _controller = null;
    _selected = index;
    _loading = false;
    _playError = null;
    await old?.dispose();
    if (mounted) setState(() {});
  }

  Future<void> _start() async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _playError = null;
    });
    final controller =
        _controller ??
        (widget.network
            ? VideoPlayerController.networkUrl(
                Uri.parse(widget.clips[_selected].$2),
              )
            : VideoPlayerController.asset(widget.clips[_selected].$2));
    _controller = controller;
    try {
      if (!controller.value.isInitialized) await controller.initialize();
      if (!mounted || _controller != controller) return;
      await controller.play();
      if (mounted && _controller == controller) {
        setState(() => _loading = false);
      }
    } catch (_) {
      if (!mounted || _controller != controller) return;
      setState(() {
        _controller = null;
        _loading = false;
        _playError = 'تعذّر تشغيل الفيديو. حاول مرة أخرى.';
      });
      await controller.dispose();
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    final ready = controller != null && controller.value.isInitialized;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.clips.length > 1)
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (var i = 0; i < widget.clips.length; i++) ...[
                  if (i > 0) const SizedBox(width: 8),
                  ChoiceChip(
                    label: Text(widget.clips[i].$1),
                    selected: _selected == i,
                    selectedColor: AppColors.gold.withValues(alpha: .24),
                    onSelected: (_) => _select(i),
                  ),
                ],
              ],
            ),
          ),
        const SizedBox(height: 8),
        ClipRRect(
          borderRadius: BorderRadius.circular(17),
          child: !ready
              ? _poster()
              : Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    ColoredBox(
                      color: const Color(0xFF101820),
                      child: Center(
                        child: ConstrainedBox(
                          constraints: BoxConstraints(
                            maxHeight: MediaQuery.sizeOf(context).height * .72,
                          ),
                          child: AspectRatio(
                            aspectRatio: controller.value.aspectRatio,
                            child: Directionality(
                              textDirection: TextDirection.ltr,
                              child: VideoPlayer(controller),
                            ),
                          ),
                        ),
                      ),
                    ),
                    ColoredBox(
                      color: const Color(0xFF101820),
                      child: _VideoControls(
                        controller: controller,
                        onFullscreen: () => Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) =>
                                _FullscreenVideo(controller: controller),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
        ),
      ],
    );
  }

  Widget _poster() => LayoutBuilder(
    builder: (context, constraints) {
      final width = constraints.maxWidth.clamp(0.0, 760.0);
      final height = (width * 16 / 9)
          .clamp(0.0, MediaQuery.sizeOf(context).height * .72)
          .toDouble();
      return SizedBox(
        height: height,
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (widget.network && widget.posters.length > _selected)
              Image.network(widget.posters[_selected], fit: BoxFit.contain)
            else
              Image.asset(widget.poster, fit: BoxFit.contain),
            const ColoredBox(color: Colors.black26),
            Center(
              child: _loading
                  ? const CircularProgressIndicator(color: AppColors.gold)
                  : IconButton.filled(
                      tooltip: _playError == null
                          ? 'تشغيل الفيديو'
                          : 'إعادة محاولة تشغيل الفيديو',
                      onPressed: _start,
                      style: IconButton.styleFrom(
                        backgroundColor: AppColors.gold,
                        foregroundColor: AppColors.navy,
                        iconSize: 33,
                      ),
                      icon: const Icon(Icons.play_arrow_rounded),
                    ),
            ),
            if (_playError case final message?)
              Positioned(
                bottom: 48,
                right: 16,
                left: 16,
                child: Semantics(
                  liveRegion: true,
                  child: Text(
                    message,
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Colors.white),
                  ),
                ),
              ),
            Positioned(
              bottom: 14,
              right: 16,
              child: Text(
                widget.clips[_selected].$1,
                style: TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
        ),
      );
    },
  );
}

class _VideoControls extends StatelessWidget {
  const _VideoControls({required this.controller, required this.onFullscreen});
  final VideoPlayerController controller;
  final VoidCallback onFullscreen;
  @override
  Widget build(BuildContext context) =>
      ValueListenableBuilder<VideoPlayerValue>(
        valueListenable: controller,
        builder: (context, value, _) {
          final max = value.duration.inMilliseconds.toDouble().clamp(
            1.0,
            double.infinity,
          );
          final current = value.position.inMilliseconds.toDouble().clamp(
            0.0,
            max,
          );
          return Row(
            children: [
              IconButton(
                color: Colors.white,
                onPressed: () =>
                    value.isPlaying ? controller.pause() : controller.play(),
                icon: Icon(value.isPlaying ? Icons.pause : Icons.play_arrow),
              ),
              Expanded(
                child: Slider(
                  value: current,
                  max: max,
                  activeColor: AppColors.gold,
                  onChanged: (v) =>
                      controller.seekTo(Duration(milliseconds: v.round())),
                ),
              ),
              IconButton(
                color: Colors.white,
                tooltip: 'ملء الشاشة',
                onPressed: onFullscreen,
                icon: const Icon(Icons.fullscreen),
              ),
            ],
          );
        },
      );
}

class _FullscreenVideo extends StatelessWidget {
  const _FullscreenVideo({required this.controller});
  final VideoPlayerController controller;
  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Colors.black,
    appBar: AppBar(
      backgroundColor: Colors.black,
      foregroundColor: Colors.white,
      leading: IconButton(
        icon: const Icon(Icons.close),
        onPressed: () => Navigator.pop(context),
      ),
    ),
    body: Center(
      child: AspectRatio(
        aspectRatio: controller.value.aspectRatio,
        child: VideoPlayer(controller),
      ),
    ),
  );
}
