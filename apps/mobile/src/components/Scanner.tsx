import { useRef } from 'react';
import { Linking, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { sameScan } from '@atithi/shared';
import { color, useTheme } from '@/theme';
import { haptic } from '@/lib/haptics';
import { AppText } from './AppText';
import { BigButton } from './BigButton';
import { Icon } from './Icon';

/**
 * Reads QR codes with the camera. Nothing is photographed or saved. The camera asks permission only when this opens.
 * The same code counts again only after it has been out of sight for four seconds, so a card held still scans once.
 */
export function Scanner({ onCode, front = false, height = 320 }: { onCode: (code: string) => void; front?: boolean; height?: number }) {
  useTheme();
  const [perm, ask] = useCameraPermissions();
  const last = useRef({ code: '', at: 0 });
  if (!perm) return <View className="rounded-card bg-primary-soft" style={{ height }} />;
  if (!perm.granted)
    return (
      <View className="items-center justify-center gap-4 rounded-card bg-primary-soft p-6" style={{ minHeight: height }}>
        <Icon name="camera-outline" size={48} color={color.primary} />
        <AppText className="text-center">The camera is used only to read QR codes. No photo is taken.</AppText>
        <BigButton icon="camera-outline" label={perm.canAskAgain ? 'Allow camera' : 'Open phone settings'} onPress={() => (perm.canAskAgain ? void ask() : void Linking.openSettings())} />
      </View>
    );
  return (
    <View className="overflow-hidden rounded-card" style={{ height }} accessible accessibilityLabel="Camera, point it at a QR code">
      <CameraView
        style={{ flex: 1 }}
        facing={front ? 'front' : 'back'}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          const now = Date.now();
          const again = sameScan(last.current, data, now);
          last.current = { code: data, at: now };
          if (again) return;
          haptic('tick');
          onCode(data);
        }}
      />
      <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
        <View style={{ width: 200, height: 200, borderRadius: 24, borderWidth: 4, borderColor: '#FFFFFF' }} />
      </View>
    </View>
  );
}
