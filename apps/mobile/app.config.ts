import { existsSync } from 'node:fs';
import type { ExpoConfig } from 'expo/config';

/**
 * Android only for now (iOS later: add 'ios' to platforms + an ios block).
 * google-services.json comes from the Firebase console (git-ignored); see README.
 */
/** The separate "AtithiFlow Demo" app: installs beside the real one, no Google sign-in, its own server (see src/lib/demo.ts). */
const isDemo = process.env.APP_VARIANT === 'demo';
const googleServicesFile = !isDemo && existsSync('./google-services.json') ? './google-services.json' : undefined;
const isDev = process.env.APP_VARIANT !== 'production' && !isDemo;

const config: ExpoConfig = {
  name: isDemo ? 'AtithiFlow Demo' : 'AtithiFlow',
  slug: 'atithiflow',
  scheme: isDemo ? 'atithiflowdemo' : 'atithiflow',
  version: '0.3.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  icon: './assets/brand/icon.png',
  platforms: ['android'],
  backgroundColor: '#F2F7FC',
  android: {
    package: isDemo ? 'in.atithiflow.demo' : 'in.atithiflow.app',
    versionCode: 3,
    predictiveBackGestureEnabled: true,
    adaptiveIcon: { foregroundImage: './assets/brand/adaptive-icon.png', backgroundColor: isDemo ? '#1B7A4B' : '#0755A6' },
    ...(googleServicesFile ? { googleServicesFile } : {}),
    permissions: ['VIBRATE', 'CAMERA'],
    // The camera only reads QR codes: no sound, no saved pictures.
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  plugins: [
    './plugins/withReleaseSigning',
    'expo-router',
    'expo-font',
    'expo-status-bar',
    ['expo-splash-screen', { image: './assets/brand/splash.png', imageWidth: 200, resizeMode: 'contain', backgroundColor: '#F2F7FC' }],
    ...(googleServicesFile ? ['@react-native-firebase/app', '@react-native-firebase/auth'] : []),
    '@react-native-google-signin/google-signin',
    ['expo-camera', { cameraPermission: 'Reads staff QR codes for attendance.', recordAudioAndroid: false }],
    'expo-document-picker',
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
