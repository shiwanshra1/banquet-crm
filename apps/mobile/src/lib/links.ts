import { useEffect, useRef } from 'react';
import { Linking } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

/** Opens a page's "add" form when it was reached from the + button (`?add=1`), once. */
export function useAddParam(open: () => void) {
  const { add } = useLocalSearchParams<{ add?: string }>();
  const done = useRef(false);
  const fn = useRef(open);
  fn.current = open;
  useEffect(() => {
    if (add && !done.current) {
      done.current = true;
      fn.current();
    }
  }, [add]);
}

/** Last 10 digits, or nothing when it is not a mobile number (hidden numbers come without one). */
export const mobile = (phone?: string | null) => {
  const d = (phone ?? '').replace(/\D/g, '').slice(-10);
  return /^[6-9]\d{9}$/.test(d) ? d : undefined;
};
export const callPhone = (phone?: string | null) => {
  const n = (phone ?? '').replace(/[^\d+]/g, '');
  if (n.length >= 3) void Linking.openURL(`tel:${n}`).catch(() => undefined);
};
/** Opens WhatsApp, or its web page when the app is not installed. */
export const whatsApp = (phone?: string | null, text?: string) => {
  const n = mobile(phone);
  if (n) void Linking.openURL(`https://wa.me/91${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`).catch(() => undefined);
};
