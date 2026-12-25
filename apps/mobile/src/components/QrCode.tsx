import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { qrPath } from '@/lib/qr';

/** A QR code (always dark on white, in dark mode too: scanners cannot read it inverted; with a quiet zone) for another phone to scan. */
export function QrCode({ value, size = 220, label, testID }: { value: string; size?: number; label: string; testID?: string }) {
  const { size: n, d } = useMemo(() => qrPath(value), [value]);
  const q = 4;
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={label} className="items-center">
      <Svg width={size} height={size} viewBox={`${-q} ${-q} ${n + 2 * q} ${n + 2 * q}`}>
        <Rect x={-q} y={-q} width={n + 2 * q} height={n + 2 * q} fill="#FFFFFF" />
        <Path d={d} fill="#101828" />
      </Svg>
    </View>
  );
}
