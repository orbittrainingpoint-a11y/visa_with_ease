// First-launch introduction — four swipeable slides explaining what the business portal
// actually does, shown once before the app ever loads the WebView. Native, not a web page:
// a company's very first impression of the app shouldn't wait on a network round trip, and a
// plain WebView jumping straight to a sign-in form (which is what this app did before this
// file existed) gives a new user zero context for what they're signing in to.
//
// Paged with react-native-pager-view (a native ViewPager/UIPageViewController), not a
// horizontal ScrollView with pagingEnabled — on Android, a plain ScrollView's own fling/paging
// animation was found to leave a frozen, duplicate copy of sibling content on screen after the
// first swipe, reproducible with zero React re-renders involved (confirmed by disabling all
// state updates and still seeing it), independent of GPU backend and the New Architecture. A
// dedicated pager component has a completely different native implementation and doesn't share
// that failure mode.

import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

const NAVY = '#0b1f4b';
const BLUE = '#1a56db';
const SLATE = '#64748b';

interface Slide {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
}

// Four, not more — each one states something the product actually does, in the order a
// company would naturally ask about it: what do I send, what does the supplier have to do,
// what happens to what they send back, and what do I see at the end.
const SLIDES: Slide[] = [
  {
    icon: 'document-text-outline',
    title: 'Build a checklist once',
    body: 'List the documents you need — or start from a ready-made Import / Export template — and reuse it for every supplier.',
  },
  {
    icon: 'link-outline',
    title: 'No account for your supplier',
    body: 'Send a single link. They open it, upload, done — nothing to sign up for, nothing to install, on their end.',
  },
  {
    icon: 'scan-outline',
    title: 'Checked the moment it lands',
    body: 'Every upload is checked automatically for completeness — not a ruling on compliance, just a second pair of eyes before you look yourself.',
  },
  {
    icon: 'bar-chart-outline',
    title: 'One dashboard, every supplier',
    body: "See who's complete, who needs a second look, and who hasn't sent anything yet — at a glance, not spreadsheet by spreadsheet.",
  },
];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const pagerRef = useRef<PagerView>(null);
  const [page, setPage] = useState(0);
  const lastSlide = page === SLIDES.length - 1;

  function goTo(index: number) {
    pagerRef.current?.setPage(index);
    setPage(index);
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Pressable style={styles.skip} onPress={onDone} hitSlop={12}>
        <Text style={styles.skipText}>Skip</Text>
      </Pressable>

      <PagerView
        ref={pagerRef}
        style={styles.track}
        initialPage={0}
        onPageSelected={(e) => setPage(e.nativeEvent.position)}
      >
        {SLIDES.map((slide) => (
          <View key={slide.title} style={styles.slide}>
            <View style={styles.iconCircle}>
              <Ionicons name={slide.icon} size={56} color={BLUE} />
            </View>
            <Text style={styles.title}>{slide.title}</Text>
            <Text style={styles.body}>{slide.body}</Text>
          </View>
        ))}
      </PagerView>

      <View style={styles.bottomBar} pointerEvents="box-none">
        <View style={styles.dots}>
          {SLIDES.map((slide, i) => (
            <View key={slide.title} style={[styles.dot, i === page && styles.dotActive]} />
          ))}
        </View>

        <Pressable style={styles.cta} onPress={() => (lastSlide ? onDone() : goTo(page + 1))}>
          <Text style={styles.ctaText}>{lastSlide ? 'Get started' : 'Next'}</Text>
          <Ionicons name="arrow-forward" size={18} color="#ffffff" />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ffffff' },
  skip: { position: 'absolute', top: 16, right: 20, zIndex: 1, padding: 8 },
  skipText: { color: SLATE, fontWeight: '700', fontSize: 14 },
  track: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  slide: {
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32,
    paddingTop: 72, paddingBottom: 220,
  },
  iconCircle: {
    width: 120, height: 120, borderRadius: 60, backgroundColor: '#eff6ff',
    alignItems: 'center', justifyContent: 'center', marginBottom: 32,
  },
  title: { fontSize: 24, fontWeight: '800', color: NAVY, textAlign: 'center', marginBottom: 12 },
  body: { fontSize: 15, lineHeight: 22, color: SLATE, textAlign: 'center', maxWidth: 320 },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, marginBottom: 24 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#dbeafe' },
  dotActive: { width: 24, backgroundColor: BLUE },
  cta: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: BLUE, marginHorizontal: 24, marginBottom: 20, borderRadius: 12, paddingVertical: 16,
  },
  ctaText: { color: '#ffffff', fontWeight: '800', fontSize: 16 },
});
