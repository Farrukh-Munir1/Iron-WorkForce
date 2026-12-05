import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing } from '@/lib/theme';

const STATUS_STYLES: Record<string, { bg: string; fg: string }> = {
  pending: { bg: colors.warningSoft, fg: colors.warning },
  approved: { bg: colors.successSoft, fg: colors.success },
  published: { bg: colors.successSoft, fg: colors.success },
  rejected: { bg: colors.dangerSoft, fg: colors.danger },
  cancelled: { bg: colors.chip, fg: colors.muted },
  draft: { bg: colors.chip, fg: colors.muted },
};

export function Badge({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? { bg: colors.chip, fg: colors.muted };
  return (
    <View style={[styles.badge, { backgroundColor: s.bg }]}>
      <Text style={[styles.text, { color: s.fg }]}>{status}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
});
