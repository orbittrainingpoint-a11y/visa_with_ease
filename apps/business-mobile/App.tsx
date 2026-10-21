// Visa With Ease — Business: a thin, native wrapper around the business web app
// (business.visawithease.com). The business portal — sign in, checklists, send a
// request, readiness dashboard, the supplier upload page — is a handful of forms
// and a file upload; none of it needs the consumer app's native depth (camera
// capture pipeline, face verification, ML Kit, biometrics). A WebView around the
// already-built, already-tested, mobile-responsive business web app gives the
// same product as an installable app without duplicating that work natively.
//
// This is a separate Expo app/package from @visaiq/mobile (the consumer app) —
// a different Android package name, a different icon and name, built and
// installed independently. Nothing here talks to the consumer app or its
// session storage; the WebView's own cookies/localStorage are this app's only
// state, exactly like opening the site in a browser.

import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { WebView, type WebViewNavigation } from 'react-native-webview';

// The deployed business portal. For local development against a dev server instead,
// change this to something like `http://10.0.2.2:5174` (Android emulator's alias for the
// host machine's localhost) and rebuild.
const BUSINESS_PORTAL_URL = 'https://business.visawithease.com/';

const NAVY = '#0b1f4b';
const BLUE = '#1a56db';

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.errorTitle}>Could not reach Visa With Ease for Business</Text>
      <Text style={styles.errorBody}>Check your connection and try again.</Text>
      <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
        <Text style={styles.retryText}>Retry</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function App() {
  const webviewRef = useRef<WebView>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loadKey, setLoadKey] = useState(0);

  const onNavigationStateChange = useCallback((nav: WebViewNavigation) => {
    setCanGoBack(nav.canGoBack);
  }, []);

  const retry = useCallback(() => {
    setFailed(false);
    setLoadKey((k) => k + 1);
  }, []);

  // Android hardware back button: step back through the WebView's own history first,
  // and only let the OS close the app once there's nowhere left to go back to.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack) {
        webviewRef.current?.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <ExpoStatusBar style="light" backgroundColor={NAVY} />
        {failed ? (
          <LoadError onRetry={retry} />
        ) : (
          <WebView
            key={loadKey}
            ref={webviewRef}
            source={{ uri: BUSINESS_PORTAL_URL }}
            style={styles.webview}
            onNavigationStateChange={onNavigationStateChange}
            onError={() => setFailed(true)}
            onHttpError={(e) => { if (e.nativeEvent.statusCode >= 500) setFailed(true); }}
            // The checklist/supply pages use <input type="file"> for uploads —
            // WebView's Android file chooser (camera or gallery) needs this on.
            allowFileAccess
            allowFileAccessFromFileURLs={false}
            allowUniversalAccessFromFileURLs={false}
            originWhitelist={['https://business.visawithease.com', 'https://*.visawithease.com']}
            setSupportMultipleWindows={false}
            sharedCookiesEnabled
            startInLoadingState
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NAVY },
  webview: { flex: 1, backgroundColor: '#f8fafc' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: '#f8fafc' },
  errorTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a', textAlign: 'center' },
  errorBody: { fontSize: 14, color: '#64748b', textAlign: 'center' },
  retryButton: { marginTop: 8, backgroundColor: BLUE, borderRadius: 8, paddingVertical: 12, paddingHorizontal: 24 },
  retryText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
});
