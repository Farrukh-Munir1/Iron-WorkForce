import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  DayPicker,
  EmptyState,
  Heading,
  Input,
  Loading,
  Muted,
  Screen,
} from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { colors, radii, spacing } from '@/lib/theme';
import { addDays, dayName, formatWeekLabel, weekStart } from '@/lib/utils';
import { useAuth } from '@/stores/auth';
import type { HolidayChangeRequest } from '@/types/database';

function PressableChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export default function ChangeRequestsScreen() {
  const queryClient = useQueryClient();
  const session = useAuth((s) => s.session);
  const employee = useAuth((s) => s.employee);
  const membership = useAuth((s) => s.membership);

  const thisWeek = weekStart();
  const nextWeek = addDays(thisWeek, 7);
  const [targetWeek, setTargetWeek] = useState(thisWeek);
  const [currentDay, setCurrentDay] = useState<number | null>(null);
  const [requestedDay, setRequestedDay] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const requestsQuery = useQuery({
    queryKey: ['my-requests', employee?.id],
    enabled: !!session && !!employee,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('holiday_change_requests')
        .select('*')
        .eq('employee_id', employee!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as HolidayChangeRequest[];
    },
  });

  // Prefill the current holiday from the published schedule of the selected week
  useEffect(() => {
    if (!employee) return;
    let cancelled = false;
    (async () => {
      const { data: schedule } = await supabase
        .from('schedules')
        .select('id')
        .eq('department_id', employee.department_id)
        .eq('week_start_date', targetWeek)
        .eq('status', 'published')
        .maybeSingle();
      if (!schedule) {
        if (!cancelled) setCurrentDay(null);
        return;
      }
      const { data: assignment } = await supabase
        .from('holiday_assignments')
        .select('day_of_week')
        .eq('schedule_id', schedule.id)
        .eq('employee_id', employee.id)
        .maybeSingle();
      if (!cancelled) setCurrentDay(assignment?.day_of_week ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [employee, targetWeek]);

  const onSubmit = async () => {
    if (!employee || !membership) return;
    if (!currentDay) {
      setFormError(
        'No published holiday found for the selected week. You can request a change once the schedule is published.'
      );
      return;
    }
    if (!requestedDay) {
      setFormError('Choose the day you want instead.');
      return;
    }
    if (requestedDay === currentDay) {
      setFormError('The requested day must be different from your current holiday day.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const { error } = await supabase.from('holiday_change_requests').insert({
        organization_id: membership.organization_id,
        employee_id: employee.id,
        week_start_date: targetWeek,
        current_day: currentDay,
        requested_day: requestedDay,
        reason: reason.trim(),
      });
      if (error) throw error;
      setReason('');
      setRequestedDay(null);
      await queryClient.invalidateQueries({ queryKey: ['my-requests', employee.id] });
      Alert.alert('Request sent', 'Your manager will review it and decide.');
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not submit the request.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!employee) {
    return (
      <Screen>
        <EmptyState
          title="No employee profile"
          message="Change requests are only available to employees."
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Heading>Request a holiday change</Heading>
      <Muted style={styles.subtitle}>
        Pick the week, confirm your current day off, and choose the day you want instead.
      </Muted>

      <Card>
        <View style={styles.weekRow}>
          <PressableChip
            label="This week"
            active={targetWeek === thisWeek}
            onPress={() => setTargetWeek(thisWeek)}
          />
          <PressableChip
            label="Next week"
            active={targetWeek === nextWeek}
            onPress={() => setTargetWeek(nextWeek)}
          />
        </View>
        <Muted style={styles.weekLabel}>{formatWeekLabel(targetWeek)}</Muted>

        <Muted style={styles.currentLine}>
          Your current holiday: {currentDay ? dayName(currentDay) : 'not published'}
        </Muted>

        <Text style={styles.fieldLabel}>I want my holiday on</Text>
        <DayPicker value={requestedDay} onChange={setRequestedDay} />

        <Input
          label="Reason (optional)"
          placeholder="e.g. family appointment"
          value={reason}
          onChangeText={setReason}
          multiline
        />

        {formError ? <Text style={styles.error}>{formError}</Text> : null}
        <Button title="Send request" onPress={onSubmit} loading={submitting} />
      </Card>

      <Heading>My requests</Heading>
      {requestsQuery.isLoading ? (
        <Loading />
      ) : requestsQuery.data && requestsQuery.data.length > 0 ? (
        requestsQuery.data.map((r) => (
          <Card key={r.id}>
            <View style={styles.requestHeader}>
              <Muted>{formatWeekLabel(r.week_start_date)}</Muted>
              <Badge status={r.status} />
            </View>
            <Text style={styles.requestDays}>
              {dayName(r.current_day)} → {dayName(r.requested_day)}
            </Text>
            {r.reason ? <Muted>"{r.reason}"</Muted> : null}
            {r.review_note ? <Muted>Manager note: {r.review_note}</Muted> : null}
          </Card>
        ))
      ) : (
        <EmptyState
          title="No requests yet"
          message="When you request a change, it will show up here."
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    marginBottom: spacing.md,
  },
  weekRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.chip,
  },
  chipActive: {
    backgroundColor: colors.primary,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  chipTextActive: {
    color: colors.white,
  },
  weekLabel: {
    marginBottom: spacing.md,
  },
  currentLine: {
    marginBottom: spacing.md,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.xs,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    marginBottom: spacing.md,
  },
  requestHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  requestDays: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.xs,
  },
});
