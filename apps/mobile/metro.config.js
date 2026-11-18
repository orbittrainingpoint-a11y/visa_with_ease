// Expo's dev-server manifest middleware and the release-build JS bundler both compute the
// JS entry path relative to the detected pnpm workspace root (via getMetroServerRoot),
// independently of the `unstable_serverRoot` override below. Left alone, those two disagree
// and module resolution breaks — e.g. a release build fails with "Unable to resolve module
// ./index.ts from <workspace root>/." This flag makes getMetroServerRoot (and everything that
// calls it) agree with the override by returning this app's own root instead of walking up to
// the workspace root. Must be set before `expo/metro-config` is required, since it's read when
// computing defaults.
process.env.EXPO_NO_METRO_WORKSPACE_ROOT = '1';

const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');
const config = getDefaultConfig(projectRoot);
config.server = config.server || {};
config.server.unstable_serverRoot = projectRoot;
// EXPO_NO_METRO_WORKSPACE_ROOT above also disables Metro's automatic watchFolders for the
// workspace root's node_modules — without it, Metro can't see the real (symlink-resolved)
// location of pnpm's hoisted dependencies. Restore it explicitly.
config.watchFolders = [path.resolve(workspaceRoot, 'node_modules')];


config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules')
];
config.resolver.disableHierarchicalLookup = false;
config.resolver.unstable_enableSymlinks = true;
config.resolver.extraNodeModules = new Proxy(
  {},
  {
    get: (_target, name) => path.join(projectRoot, 'node_modules', String(name))
  }
);

// Packages that must resolve to a single copy to avoid hook errors
const FORCE_LOCAL = new Set([
  'react',
  'react-native',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'react-native/Libraries/Utilities/Platform',
]);

// Intercept expo-asset/AssetUris and serve our patched version.
// Also force React/RN to always resolve from this project's node_modules
// to prevent the "multiple copies of React" invalid-hook-call error.
const ASSET_URIS_PATCH = path.resolve(projectRoot, 'patches/AssetUris.js');
const LOCAL_NM = path.resolve(projectRoot, 'node_modules');

const originalResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Redirect AssetUris to our patched version (bypasses stale transform cache)
  if (
    moduleName.endsWith('AssetUris') ||
    moduleName.endsWith('AssetUris.js') ||
    moduleName.endsWith('AssetUris.ts')
  ) {
    return { filePath: ASSET_URIS_PATCH, type: 'sourceFile' };
  }

  // Force single copy of React and React Native
  if (FORCE_LOCAL.has(moduleName)) {
    try {
      const filePath = require.resolve(moduleName, { paths: [LOCAL_NM] });
      return { filePath, type: 'sourceFile' };
    } catch (_) {
      // fall through to default resolver
    }
  }

  if (originalResolveRequest) {
    return originalResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
