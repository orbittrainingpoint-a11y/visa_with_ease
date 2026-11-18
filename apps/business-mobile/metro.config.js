// Expo's dev-server manifest middleware computes the JS entry path relative to the
// detected pnpm workspace root (via getMetroServerRoot), independently of the
// `unstable_serverRoot` override below. Left alone, those two disagree — the dev
// client's bundle requests get a doubled path like
// "apps/business-mobile/apps/business-mobile/index" and 404. This flag makes
// getMetroServerRoot (and everything that calls it) agree with the override by
// returning this app's own root instead of walking up to the workspace root. Must be
// set before `expo/metro-config` is required, since it's read when computing defaults.
process.env.EXPO_NO_METRO_WORKSPACE_ROOT = '1';

const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');
const config = getDefaultConfig(projectRoot);

// Expo's monorepo detection defaults server.unstable_serverRoot to the workspace root
// (D:\VISA_IQ B2B), which doesn't match the project-root-relative entry path Gradle's
// release bundling passes ("index.ts", relative to apps/business-mobile) — Metro then
// looks for "D:\VISA_IQ B2B\index.ts" and fails. This app doesn't use expo-router's
// monorepo-wide file serving, so pin the server root back to this app's own directory.
config.server.unstable_serverRoot = projectRoot;

// EXPO_NO_METRO_WORKSPACE_ROOT above also disables Metro's automatic watchFolders for
// the workspace root's node_modules — without it, Metro can't see the real
// (symlink-resolved) location of pnpm's hoisted dependencies like react-native, and
// bundling fails with "Failed to get the SHA-1 for: ...\.pnpm\...\react-native\index.js
// — the file is not watched." Restore it explicitly.
config.watchFolders = [path.resolve(workspaceRoot, 'node_modules')];

// Monorepo: resolve from this app's own node_modules first, then the workspace root's.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];
config.resolver.disableHierarchicalLookup = false;
config.resolver.unstable_enableSymlinks = true;

// Force a single copy of React/React Native, same as @visaiq/mobile — a pnpm
// workspace can otherwise resolve two copies and React throws "invalid hook call".
const FORCE_LOCAL = new Set([
  'react',
  'react-native',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
]);
const LOCAL_NM = path.resolve(projectRoot, 'node_modules');
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (FORCE_LOCAL.has(moduleName)) {
    try {
      return { filePath: require.resolve(moduleName, { paths: [LOCAL_NM] }), type: 'sourceFile' };
    } catch {
      // fall through to default resolver
    }
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
