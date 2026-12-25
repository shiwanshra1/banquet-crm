import { existsSync } from 'node:fs';
import type { ExpoConfig } from 'expo/config';

/**
 * Android only for now (iOS later: add 'ios' to platforms + an ios block).
 * google-services.json comes from the Firebase console (git-ignored); see README.
 */
const googleServicesFile = existsSync('./google-services.json') ? './google-services.json' : undefined;
const isDev = process.env.APP_VARIANT !== 'production';

const config: ExpoConfig = {
  name: 'AtithiFlow',
  slug: 'atithiflow',
  scheme: 'atithiflow',
  version: '0.2.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  icon: './assets/brand/icon.png',
  platforms: ['android'],
  backgroundColor: '#F2F7FC',
  android: {
    package: 'in.atithiflow.app',
    versionCode: 2,
    predictiveBackGestureEnabled: true,
    adaptiveIcon: { foregroundImage: './assets/brand/adaptive-icon.png', backgroundColor: '#0755A6' },
    ...(googleServicesFile ? { googleServicesFile } : {}),
    permissions: ['VIBRATE'],
  },
  plugins: [
    './plugins/withReleaseSigning',
    'expo-router',
    'expo-font',
    'expo-status-bar',
    ['expo-splash-screen', { image: './assets/brand/splash.png', imageWidth: 200, resizeMode: 'contain', backgroundColor: '#F2F7FC' }],
    ...(googleServicesFile ? ['@react-native-firebase/app', '@react-native-firebase/auth'] : []),
    '@react-native-google-signin/google-signin',
    [
      'expo-build-properties',
      {
        android: {
          // Local API over plain HTTP only in dev builds.
          usesCleartextTraffic: isDev,
          // RN Firebase 27.2's Android libraries need Kotlin ≥ 2.3 (same fix as farms).
          kotlinVersion: '2.3.21',
        },
      },
    ],
  ],
  experiments: { typedRoutes: false },
  extra: { hasFirebase: !!googleServicesFile },
};

export default config;
