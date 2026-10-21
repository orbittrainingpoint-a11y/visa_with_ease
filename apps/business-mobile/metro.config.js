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
