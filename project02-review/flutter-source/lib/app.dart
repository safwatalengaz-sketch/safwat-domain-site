import 'dart:async';

import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:go_router/go_router.dart';

import 'analytics/marketing.dart';
import 'data/aziziyah_house.dart';
import 'data/cms_property.dart';
import 'data/property_data.dart';
import 'data/ranouna_villa.dart';
import 'data/salam_offer.dart';
import 'screens/app_shell.dart';
import 'screens/contact_screen.dart';
import 'screens/privacy_screen.dart';
import 'screens/property_details_screen.dart';

class AppColors {
  static const navy = Color(0xFF102B3F);
  static const gold = Color(0xFFC5A15D);
  static const background = Color(0xFFF6F7F9);
  static const ink = Color(0xFF1B2731);
  static const muted = Color(0xFF77818A);
  static const line = Color(0xFFE8EBED);
}

class SafwatApp extends StatefulWidget {
  const SafwatApp({super.key, this.preview});
  final CmsProperty? preview;

  @override
  State<SafwatApp> createState() => _SafwatAppState();
}

class _SafwatAppState extends State<SafwatApp> {
  bool _showSplash = true;
  final _published = ValueNotifier<List<CmsProperty>>(const []);
  bool _readingPublished = false;
  Timer? _refresh;
  bool _dismissedWelcome = false;

  @override
  void initState() {
    super.initState();
    if (widget.preview == null) {
      _refreshPublished();
      _refresh = Timer.periodic(const Duration(seconds: 45), (_) {
        _refreshPublished();
      });
    }
  }

  Future<void> _refreshPublished() async {
    if (_readingPublished) return;
    _readingPublished = true;
    final listings = await loadPublishedProperties();
    _readingPublished = false;
    if (mounted && listings != null) _published.value = listings;
  }

  void _closeWelcome(bool allow) {
    if (Marketing.privacyState == 'unset') Marketing.setAllowed(allow);
    Marketing.dismissWelcome();
    setState(() => _dismissedWelcome = true);
  }

  late final GoRouter _router = GoRouter(
    routes: widget.preview != null
        ? [
            GoRoute(
              path: '/ads-dashboard/properties/preview',
              builder: (context, state) => _MeasuredScreen(
                path: '/ads-dashboard/properties/preview/',
                preview: true,
                child: PropertyDetailsScreen(
                  cms: widget.preview,
                  preview: true,
                ),
              ),
            ),
          ]
        : [
            GoRoute(
              path: AziziyahHouse.path,
              builder: (context, state) => const _MeasuredScreen(
                path: AziziyahHouse.path,
                whatsappMessage: AziziyahHouse.inquiry,
                child: PropertyDetailsScreen(isAziziyahHouse: true),
              ),
            ),
            GoRoute(
              path: PrivacyScreen.path,
              builder: (context, state) => const _MeasuredScreen(
                path: PrivacyScreen.path,
                child: PrivacyScreen(),
              ),
            ),
            GoRoute(
              path: PropertyData.buildingPath,
              builder: (context, state) => const _MeasuredScreen(
                path: PropertyData.buildingPath,
                child: PropertyDetailsScreen(isBuilding: true),
              ),
            ),
            GoRoute(
              path: SalamOffer.path,
              builder: (context, state) => const _MeasuredScreen(
                path: SalamOffer.path,
                child: PropertyDetailsScreen(isSalamOffer: true),
              ),
            ),
            GoRoute(
              path: RanounaVilla.path,
              builder: (context, state) => const _MeasuredScreen(
                path: RanounaVilla.path,
                whatsappMessage: RanounaVilla.inquiry,
                child: PropertyDetailsScreen(isRanounaVilla: true),
              ),
            ),
            GoRoute(
              path: '/properties/:slug',
              builder: (context, state) => _PropertyRequest(
                key: ValueKey(state.pathParameters['slug']),
                slug: state.pathParameters['slug']!,
              ),
            ),
            for (final section in AppSection.values)
              GoRoute(
                path: section.path,
                builder: (context, state) {
                  final screen = section == AppSection.properties
                      ? const PropertyDetailsScreen()
                      : ValueListenableBuilder<List<CmsProperty>>(
                          valueListenable: _published,
                          builder: (context, listings, _) =>
                              AppShell(section: section, published: listings),
                        );
                  return _MeasuredScreen(path: section.path, child: screen);
                },
              ),
          ],
    errorBuilder: (context, state) => Scaffold(
      body: Center(
        child: TextButton(
          onPressed: () => context.go(AppSection.home.path),
          child: const Text('العودة إلى الرئيسية'),
        ),
      ),
    ),
  );

  @override
  void dispose() {
    _refresh?.cancel();
    _published.dispose();
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final showWelcome =
        widget.preview == null &&
        !_showSplash &&
        !_dismissedWelcome &&
        Marketing.showWelcome;
    final initialPath = _router.routeInformationProvider.value.uri.path;
    final scheme = ColorScheme.fromSeed(
      seedColor: AppColors.navy,
      primary: AppColors.navy,
      secondary: AppColors.gold,
      surface: Colors.white,
    );
    return MaterialApp.router(
      routerConfig: _router,
      title: 'صفوة الإنجاز العقارية',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        fontFamily: 'Tajawal',
        colorScheme: scheme,
        scaffoldBackgroundColor: AppColors.background,
        appBarTheme: const AppBarTheme(
          backgroundColor: Colors.white,
          foregroundColor: AppColors.ink,
          elevation: 0,
          centerTitle: false,
        ),
        textTheme: const TextTheme(
          displayLarge: TextStyle(
            fontSize: 40,
            fontWeight: FontWeight.w900,
            height: 1.2,
          ),
          headlineLarge: TextStyle(
            fontSize: 32,
            fontWeight: FontWeight.w900,
            height: 1.25,
          ),
          headlineMedium: TextStyle(
            fontSize: 28,
            fontWeight: FontWeight.w800,
            height: 1.35,
          ),
          titleLarge: TextStyle(
            fontSize: 23,
            fontWeight: FontWeight.w800,
            height: 1.4,
          ),
          titleMedium: TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w800,
            height: 1.4,
          ),
          titleSmall: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          bodyLarge: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w500,
            height: 1.85,
          ),
          bodyMedium: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w500,
            height: 1.75,
          ),
          bodySmall: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w700,
            height: 1.6,
          ),
          labelLarge: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
          labelMedium: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
        ),
      ),
      builder: (context, child) => Directionality(
        textDirection: TextDirection.rtl,
        child: Stack(
          fit: StackFit.expand,
          children: [
            ExcludeFocus(
              excluding: showWelcome,
              child: ExcludeSemantics(excluding: showWelcome, child: child),
            ),
            if (_showSplash && widget.preview == null)
              SplashGate(
                preloadCatalogBanners:
                    initialPath == AppSection.home.path ||
                    initialPath == AppSection.works.path,
                onReady: () => setState(() => _showSplash = false),
              ),
            if (showWelcome)
              MeasurementWelcome(
                canChooseMeasurement: Marketing.privacyState == 'unset',
                onClose: _closeWelcome,
              ),
          ],
        ),
      ),
    );
  }
}

class _PropertyRequest extends StatefulWidget {
  const _PropertyRequest({super.key, required this.slug});
  final String slug;

  @override
  State<_PropertyRequest> createState() => _PropertyRequestState();
}

class _PropertyRequestState extends State<_PropertyRequest> {
  late final Timer _refresh;
  CmsProperty? _property;
  bool _reading = false;
  bool _loaded = false;
  bool _offline = false;

  @override
  void initState() {
    super.initState();
    _read();
    _refresh = Timer.periodic(const Duration(seconds: 45), (_) => _read());
  }

  Future<void> _read() async {
    if (_reading) return;
    _reading = true;
    final rows = await loadPublishedProperties(slug: widget.slug);
    _reading = false;
    if (!mounted) return;
    setState(() {
      _loaded = true;
      _offline = rows == null;
      if (rows != null) {
        _property = rows.where((item) => item.slug == widget.slug).firstOrNull;
      }
    });
  }

  @override
  void dispose() {
    _refresh.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final property = _property;
    if (!_loaded) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (_offline || property == null) {
      return Scaffold(
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(_offline ? 'تعذر تحديث العرض مؤقتًا' : 'العرض غير متاح'),
              if (_offline)
                TextButton(
                  onPressed: _read,
                  child: const Text('إعادة المحاولة'),
                ),
              TextButton(
                onPressed: () => context.go('/works'),
                child: const Text('العودة إلى العقارات'),
              ),
            ],
          ),
        ),
      );
    }
    return _MeasuredScreen(
      path: '/properties/${property.slug}',
      whatsappMessage: property.text('inquiry'),
      whatsappNumber: property.details['whatsapp']?.toString(),
      phoneNumber: property.details['phone']?.toString(),
      child: PropertyDetailsScreen(cms: property),
    );
  }
}

class _MeasuredScreen extends StatefulWidget {
  const _MeasuredScreen({
    required this.path,
    required this.child,
    this.whatsappMessage,
    this.whatsappNumber,
    this.phoneNumber,
    this.preview = false,
  });

  final String path;
  final Widget child;
  final String? whatsappMessage;
  final String? whatsappNumber;
  final String? phoneNumber;
  final bool preview;

  @override
  State<_MeasuredScreen> createState() => _MeasuredScreenState();
}

class _MeasuredScreenState extends State<_MeasuredScreen> {
  @override
  void initState() {
    super.initState();
    _record();
  }

  @override
  void didUpdateWidget(covariant _MeasuredScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.path != oldWidget.path) _record();
  }

  void _record() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted &&
        !widget.preview &&
        ModalRoute.of(context)?.isCurrent == true) {
      Marketing.page(widget.path);
    }
  });

  @override
  Widget build(BuildContext context) => Stack(
    fit: StackFit.expand,
    children: [
      widget.child,
      if (!widget.preview &&
          widget.child is! PropertyDetailsScreen &&
          !AppSection.values.any((section) => section.path == widget.path))
        SafeArea(
          minimum: const EdgeInsets.only(right: 8),
          child: Align(
            alignment: Alignment.centerRight,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                IconButton.filled(
                  tooltip: 'تواصل عبر واتساب',
                  style: IconButton.styleFrom(
                    minimumSize: const Size.square(48),
                    backgroundColor: const Color(0xFF087648),
                    foregroundColor: Colors.white,
                    disabledBackgroundColor: const Color(0xFF087648),
                    disabledForegroundColor: Colors.white,
                  ),
                  onPressed: widget.preview
                      ? null
                      : () => ContactScreen.whatsapp(
                          context,
                          message: widget.whatsappMessage,
                          number: widget.whatsappNumber,
                        ),
                  icon: const FaIcon(FontAwesomeIcons.whatsapp, size: 24),
                ),
                const SizedBox(height: 8),
                IconButton.filled(
                  tooltip: 'اتصل بنا',
                  style: IconButton.styleFrom(
                    minimumSize: const Size.square(48),
                    backgroundColor: AppColors.navy,
                    foregroundColor: Colors.white,
                    disabledBackgroundColor: AppColors.navy,
                    disabledForegroundColor: Colors.white,
                  ),
                  onPressed: widget.preview
                      ? null
                      : () => ContactScreen.call(
                          context,
                          number: widget.phoneNumber,
                        ),
                  icon: const Icon(Icons.call_rounded, size: 23),
                ),
              ],
            ),
          ),
        ),
    ],
  );
}
