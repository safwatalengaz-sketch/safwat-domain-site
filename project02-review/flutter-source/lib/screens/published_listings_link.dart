import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

class PublishedListingsLink extends StatelessWidget {
  const PublishedListingsLink({super.key});

  @override
  Widget build(BuildContext context) => OutlinedButton.icon(
    onPressed: () async {
      const prefix = '/safwat-domain-site/';
      final directory = Uri.base.path.startsWith(prefix) ? prefix : '/';
      final destination = Uri.base.resolve('${directory}properties/listings/');
      final opened = await launchUrl(destination, webOnlyWindowName: '_self');
      if (!opened && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تعذر فتح العروض. حاول مرة أخرى.')),
        );
      }
    },
    icon: const Icon(Icons.domain_outlined),
    label: const Text('أحدث العروض العقارية'),
  );
}
