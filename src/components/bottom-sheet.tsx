import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityRole,
  type AccessibilityState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Touchable } from '@/components/touchable';
import { Palette, Radius, Space, Type } from '@/constants/design';

type Props = {
  visible: boolean;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
};

export function BottomSheet({ visible, title, closeLabel, onClose, children }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
        <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + Space.xl }]}>
          <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
            {title}
          </Text>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type OptionProps = {
  label: string;
  role: AccessibilityRole;
  state?: AccessibilityState;
  strong?: boolean;
  trailing?: ReactNode;
  onPress: () => void;
};

export function SheetOption({ label, role, state, strong, trailing, onPress }: OptionProps) {
  return (
    <Touchable tone="surface" accessibilityRole={role} accessibilityState={state} onPress={onPress} style={styles.option}>
      <Text style={[styles.optionText, strong && styles.optionTextStrong]}>{label}</Text>
      {trailing}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(13, 19, 33, 0.7)' },
  sheet: {
    backgroundColor: Palette.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingTop: Space.xl,
    paddingHorizontal: Space.xl,
    gap: Space.sm,
  },
  title: { ...Type.heading, color: Palette.text },
  option: {
    minHeight: 52,
    marginHorizontal: -Space.sm,
    paddingHorizontal: Space.sm,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionText: { ...Type.body, color: Palette.text },
  optionTextStrong: { ...Type.bodyStrong },
});
