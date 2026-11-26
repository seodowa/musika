import { AccessibilityInfo, Platform, ToastAndroid } from 'react-native';

export const BUSY = 'Your queue is still loading. Try again in a moment.';

export function tell(message: string) {
  if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
  else AccessibilityInfo.announceForAccessibility(message);
}
