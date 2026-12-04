import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:safwat_property_app/data/salam_offer.dart';
import 'package:safwat_property_app/screens/property_details_screen.dart';

void main() {
  testWidgets(
    'gallery moves by controls, swipe and keyboard, and retains pinch zoom',
    (tester) async {
      final asset = SalamOffer.cover;
      await tester.pumpWidget(
        MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: PhotoViewer(startIndex: 0, photos: [asset, asset, asset]),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final viewer = find.byType(InteractiveViewer);
      final previous = find.byWidgetPredicate(
        (w) => w is IconButton && w.tooltip == 'الصورة السابقة',
      );
      final next = find.byWidgetPredicate(
        (w) => w is IconButton && w.tooltip == 'الصورة التالية',
      );
      expect(tester.widget<IconButton>(previous).onPressed, isNull);
      expect(find.bySemanticsLabel('صورة 1 من 3'), findsOneWidget);
      await tester.tap(next);
      await tester.pumpAndSettle();
      expect(find.text('2 / 3'), findsOneWidget);
      await tester.tap(previous);
      await tester.pumpAndSettle();

      await tester.drag(viewer, const Offset(220, 0));
      await tester.pumpAndSettle();
      expect(find.bySemanticsLabel('صورة 2 من 3'), findsOneWidget);

      final center = tester.getCenter(viewer);
      final first = await tester.startGesture(
        center - const Offset(30, 0),
        pointer: 1,
      );
      final second = await tester.startGesture(
        center + const Offset(30, 0),
        pointer: 2,
      );
      await first.moveBy(const Offset(-65, 0));
      await second.moveBy(const Offset(65, 0));
      await first.up();
      await second.up();
      await tester.pumpAndSettle();
      final transform = tester
          .widget<InteractiveViewer>(viewer)
          .transformationController!;
      expect(transform.value.getMaxScaleOnAxis(), greaterThan(1.1));
      await tester.drag(viewer, const Offset(100, 0));
      await tester.pumpAndSettle();
      expect(find.text('2 / 3'), findsOneWidget);

      await tester.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
      await tester.pumpAndSettle();
      expect(find.text('3 / 3'), findsOneWidget);
      expect(transform.value.getMaxScaleOnAxis(), 1);
      expect(tester.widget<IconButton>(next).onPressed, isNull);
    },
  );
}
