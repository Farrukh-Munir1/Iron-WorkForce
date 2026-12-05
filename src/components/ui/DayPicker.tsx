import { Pressable, StyleSheet, Text, View } from 'react-native';
import { WEEKDAYS } from '@/lib/utils';
import { colors, radii, spacing } from '@/lib/theme';

export function DayPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: number | null;
  onChange: (day: number) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.row}>
      {WEEKDAYS.map((label, index) => {
        const day = index + 1;
        const selected = value === day;
        return (
          <Pressable
            key={day}
            disabled={disabled}
            onPress={() => onChange(day)}
            style={[styles.chip, selected && styles.chipSelected, disabled && styles.chipDisabled]}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.chip,
    minWidth: 46,
    alignItems: 'center',
  },
  chipSelected: {
    backgroundColor: colors.primary,
  },
  chipDisabled: {
    opacity: 0.5,
  },
  chipText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: colors.white,
  },
});
