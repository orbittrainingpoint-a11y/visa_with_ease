// react-native-webview's android/build.gradle declares its own standalone
// `classpath("com.android.tools.build:gradle:7.0.4")` in a buildscript block.
// That AGP version is never actually used to compile this module — the real
// Android Gradle Plugin version is the root project's, resolved through
// settings.gradle's plugin management — but Gradle still evaluates every
// subproject's buildscript block at configuration time regardless, and AGP
// 7.0.4's own transitive dependencies (kotlin-stdlib 1.4.32, jna 5.6.0, old
// grpc/netty) are no longer resolvable from the Gradle Plugin Portal. Removing
// the dead classpath line avoids that resolution entirely; it changes nothing
// about how this module actually gets built. Runs as a postinstall hook since
// this file lives in node_modules and a fresh `pnpm install` recreates it.
const fs = require('fs');
const path = require('path');

const target = path.join(__dirname, '..', 'node_modules', 'react-native-webview', 'android', 'build.gradle');
const BROKEN_LINE = /\s*classpath\("com\.android\.tools\.build:gradle:7\.0\.4"\)\n/;

if (!fs.existsSync(target)) {
  console.warn('[patch-webview-gradle] react-native-webview/android/build.gradle not found — skipping (not installed yet?)');
  process.exit(0);
}

const original = fs.readFileSync(target, 'utf8');
if (!BROKEN_LINE.test(original)) {
  console.log('[patch-webview-gradle] already patched (or upstream fixed it) — nothing to do');
  process.exit(0);
}

fs.writeFileSync(target, original.replace(BROKEN_LINE, '\n'));
console.log('[patch-webview-gradle] removed the stale AGP 7.0.4 classpath line from react-native-webview/android/build.gradle');
