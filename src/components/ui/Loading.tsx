import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors, spacing } from '@/lib/theme';

export function Loading() {
  return (
    <View style={styles.wrap}>
      <ActivityIndicator size="small" color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: spacing.lg,
    alignItems: 'center',
  },
});
