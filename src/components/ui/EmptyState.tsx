import { StyleSheet, View } from 'react-native';
import { Body, Muted } from './Text';
import { colors, radii, spacing } from '@/lib/theme';

export function EmptyState({ title, message }: { title: string; message?: string }) {
  return (
    <View style={styles.wrap}>
      <Body style={styles.title}>{title}</Body>
      {message ? <Muted style={styles.message}>{message}</Muted> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontWeight: '600',
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  message: {
    textAlign: 'center',
  },
});
