import { useQuery } from '@tanstack/react-query';
import { StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Card,
  EmptyState,
  Heading,
  Loading,
  Muted,
  Screen,
} from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { colors, spacing } from '@/lib/theme';
import { addDays, dayName, formatWeekLabel, weekStart } from '@/lib/utils';
import { useAuth } from '@/stores/auth';
import type { HolidayAssignment } from '@/types/database';

interface WeekEntry {
  weekStartIso: string;
  assignment: HolidayAssignment | null;
}

export default function MyScheduleScreen() {
  const session = useAuth((s) => s.session);
  const employee = useAuth((s) => s.employee);

  const thisWeek = weekStart();
  const weeks = [thisWeek, addDays(thisWeek, 7), addDays(thisWeek, 14)];

  const weeksQuery = useQuery({
    queryKey: ['my-schedule', employee?.id, thisWeek],
    enabled: !!session && !!employee,
    queryFn: async (): Promise<WeekEntry[]> => {
      const deptId = employee!.department_id;
      const entries: WeekEntry[] = [];
      for (const w of weeks) {
        const { data: schedule } = await supabase
          .from('schedules')
          .select('id')
          .eq('department_id', deptId)
          .eq('week_start_date', w)
          .eq('status', 'published')
          .maybeSingle();
        let assignment: HolidayAssignment | null = null;
        if (schedule) {
          const { data } = await supabase
            .from('holiday_assignments')
            .select('*')
            .eq('schedule_id', schedule.id)
            .eq('employee_id', employee!.id)
            .maybeSingle();
          assignment = (data as HolidayAssignment | null) ?? null;
        }
        entries.push({ weekStartIso: w, assignment });
      }
      return entries;
    },
  });

  if (!employee) {
    return (
      <Screen>
        <EmptyState
          title="No employee profile"
          message="Your account is not linked to an employee record yet. Ask your manager to check your invite setup."
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Heading>Your fixed weekly holiday</Heading>
      <Muted style={styles.subtitle}>
        One fixed day off per week, published by your manager. This week and the next two:
      </Muted>

      {weeksQuery.isLoading ? (
        <Loading />
      ) : weeksQuery.isError ? (
        <Muted>Could not load your schedule: {(weeksQuery.error as Error).message}</Muted>
      ) : (
        weeksQuery.data?.map((entry) => (
          <Card key={entry.weekStartIso}>
            <View style={styles.cardHeader}>
              <Heading style={styles.weekLabel}>{formatWeekLabel(entry.weekStartIso)}</Heading>
              {entry.assignment ? <Badge status="published" /> : null}
            </View>
            {entry.assignment ? (
              <>
                <Text style={styles.dayBig}>{dayName(entry.assignment.day_of_week)}</Text>
                {entry.assignment.note ? <Muted>{entry.assignment.note}</Muted> : null}
              </>
            ) : (
              <Muted>No published schedule for this week yet.</Muted>
            )}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    marginBottom: spacing.lg,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  weekLabel: {
    fontSize: 15,
    marginBottom: 0,
  },
  dayBig: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.primary,
    marginBottom: spacing.xs,
  },
});
