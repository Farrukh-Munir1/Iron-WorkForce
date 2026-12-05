import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  Button,
  Card,
  DayPicker,
  EmptyState,
  Heading,
  Loading,
  Muted,
  Screen,
} from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { colors, radii, spacing } from '@/lib/theme';
import { WEEKDAYS, addDays, formatWeekLabel, weekStart } from '@/lib/utils';
import { validateWeekSchedule } from '@/scheduling/validation';
import { useAuth } from '@/stores/auth';
import type {
  Department,
  Employee,
  HolidayAssignment,
  StaffingRequirement,
  ValidationResult,
} from '@/types/database';

interface DraftBundle {
  scheduleId: string;
  assignments: HolidayAssignment[];
  requirements: StaffingRequirement[];
  employees: Employee[];
}

export default function SchedulingScreen() {
  const queryClient = useQueryClient();
  const session = useAuth((s) => s.session);
  const membership = useAuth((s) => s.membership);
  const permissions = useAuth((s) => s.permissions);
  const orgId = membership?.organization_id ?? null;
  const canSchedule = membership?.role === 'admin' || !!permissions?.can_manage_scheduling;

  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const [week, setWeek] = useState<string>(() => weekStart());
  const [localDays, setLocalDays] = useState<Record<string, number>>({});
  const [reqDraft, setReqDraft] = useState<Record<number, string>>({});
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const weeks = useMemo(() => [0, 1, 2, 3].map((i) => addDays(weekStart(), i * 7)), []);

  const departmentsQuery = useQuery({
    queryKey: ['departments', orgId],
    enabled: !!orgId && !!session && canSchedule,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('departments')
        .select('*')
        .eq('organization_id', orgId!)
        .order('name');
      if (error) throw error;
      return data as Department[];
    },
  });

  useEffect(() => {
    if (!departmentId && departmentsQuery.data && departmentsQuery.data.length > 0) {
      setDepartmentId(departmentsQuery.data[0].id);
    }
  }, [departmentsQuery.data, departmentId]);

  const draftQuery = useQuery({
    queryKey: ['schedule-draft', departmentId, week],
    enabled: !!departmentId && !!session && canSchedule,
    queryFn: async (): Promise<DraftBundle> => {
      const { data: scheduleId, error: rpcError } = await supabase.rpc('ensure_draft_schedule', {
        p_department: departmentId,
        p_week: week,
      });
      if (rpcError) throw rpcError;

      const [assignmentsRes, reqRes, empRes] = await Promise.all([
        supabase.from('holiday_assignments').select('*').eq('schedule_id', scheduleId as string),
        supabase
          .from('staffing_requirements')
          .select('*')
          .eq('department_id', departmentId!)
          .order('day_of_week'),
        supabase
          .from('employees')
          .select('*, profile:user_profiles(full_name)')
          .eq('department_id', departmentId!)
          .eq('is_active', true)
          .order('created_at'),
      ]);
      if (assignmentsRes.error) throw assignmentsRes.error;
      if (reqRes.error) throw reqRes.error;
      if (empRes.error) throw empRes.error;

      return {
        scheduleId: scheduleId as string,
        assignments: assignmentsRes.data as HolidayAssignment[],
        requirements: reqRes.data as StaffingRequirement[],
        employees: empRes.data as Employee[],
      };
    },
  });

  useEffect(() => {
    if (draftQuery.data) {
      const days: Record<string, number> = {};
      for (const a of draftQuery.data.assignments) days[a.employee_id] = a.day_of_week;
      setLocalDays(days);
      const reqs: Record<number, string> = {};
      for (const r of draftQuery.data.requirements) reqs[r.day_of_week] = String(r.min_staff);
      setReqDraft(reqs);
      setValidation(null);
      setMessage(null);
      setError(null);
    }
  }, [draftQuery.data]);

  // Instant client-side preview of the same rules the server enforces
  const clientValidation = useMemo(() => {
    if (!draftQuery.data) return null;
    return validateWeekSchedule({
      employees: draftQuery.data.employees.map((e) => ({
        id: e.id,
        name: e.profile?.full_name || e.employee_code || 'Unnamed employee',
      })),
      assignments: draftQuery.data.employees
        .filter((e) => localDays[e.id] != null)
        .map((e) => ({ employee_id: e.id, day_of_week: localDays[e.id] })),
      requirements: draftQuery.data.requirements,
    });
  }, [draftQuery.data, localDays]);

  if (!canSchedule) {
    return (
      <Screen>
        <EmptyState
          title="Scheduling not permitted"
          message="Your admin needs to grant you the 'Manage schedules' permission."
        />
      </Screen>
    );
  }

  const persistDraft = async (): Promise<void> => {
    const bundle = draftQuery.data;
    if (!bundle || !orgId) return;
    const rows = bundle.employees
      .filter((e) => localDays[e.id] != null)
      .map((e) => ({
        schedule_id: bundle.scheduleId,
        organization_id: orgId,
        employee_id: e.id,
        day_of_week: localDays[e.id],
        source: 'manager' as const,
      }));
    if (rows.length > 0) {
      const { error: upsertError } = await supabase
        .from('holiday_assignments')
        .upsert(rows, { onConflict: 'schedule_id,employee_id' });
      if (upsertError) throw upsertError;
    }
    await queryClient.invalidateQueries({ queryKey: ['schedule-draft', departmentId, week] });
  };

  const onSaveDraft = async () => {
    if (!draftQuery.data) return;
    setBusy('save');
    setError(null);
    setMessage(null);
    try {
      await persistDraft();
      setMessage('Draft saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the draft.');
    } finally {
      setBusy(null);
    }
  };

  const onValidate = async () => {
    if (!draftQuery.data) return;
    setBusy('validate');
    setError(null);
    setMessage(null);
    try {
      await persistDraft();
      const { data, error: rpcError } = await supabase.rpc('validate_week_schedule', {
        p_schedule: draftQuery.data.scheduleId,
      });
      if (rpcError) throw rpcError;
      setValidation(data as ValidationResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Validation failed.');
    } finally {
      setBusy(null);
    }
  };

  const doPublish = async () => {
    if (!draftQuery.data) return;
    setBusy('publish');
    setError(null);
    try {
      await persistDraft();
      const { error: rpcError } = await supabase.rpc('publish_schedule', {
        p_schedule: draftQuery.data.scheduleId,
      });
      if (rpcError) throw rpcError;
      setMessage('Published! Employees in this department have been notified.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Publish failed.';
      setError(
        msg.includes('VALIDATION_FAILED')
          ? 'The schedule failed server-side validation. Tap Validate to see the issues, fix them, then publish again.'
          : msg
      );
    } finally {
      setBusy(null);
    }
  };

  const onPublish = () => {
    if (!draftQuery.data) return;
    Alert.alert(
      'Publish schedule',
      `Publish the week of ${formatWeekLabel(week)}? Employees will be notified.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Publish', onPress: () => void doPublish() },
      ]
    );
  };

  const onSaveRequirements = async () => {
    const bundle = draftQuery.data;
    if (!bundle || !departmentId || !orgId) return;
    setBusy('req');
    setError(null);
    setMessage(null);
    try {
      const upserts = Object.entries(reqDraft)
        .map(([day, value]) => ({ day: Number(day), min: Number(value) }))
        .filter((r) => Number.isInteger(r.min) && r.min > 0);
      const toDelete = bundle.requirements
        .filter((r) => (reqDraft[r.day_of_week] ?? '').trim() === '')
        .map((r) => r.day_of_week);

      if (toDelete.length > 0) {
        const { error } = await supabase
          .from('staffing_requirements')
          .delete()
          .eq('department_id', departmentId)
          .in('day_of_week', toDelete);
        if (error) throw error;
      }
      if (upserts.length > 0) {
        const { error } = await supabase.from('staffing_requirements').upsert(
          upserts.map((r) => ({
            organization_id: orgId,
            department_id: departmentId,
            day_of_week: r.day,
            min_staff: r.min,
          })),
          { onConflict: 'department_id,day_of_week' }
        );
        if (error) throw error;
      }
      setMessage('Staffing requirements saved.');
      await queryClient.invalidateQueries({ queryKey: ['schedule-draft', departmentId, week] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save requirements.');
    } finally {
      setBusy(null);
    }
  };

  const employees = draftQuery.data?.employees ?? [];

  return (
    <Screen>
      <Heading>Weekly holiday planning</Heading>
      <Muted style={styles.subtitle}>
        One fixed day off per employee per week. Staffing minimums must hold every day.
      </Muted>

      {departmentsQuery.data && departmentsQuery.data.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {departmentsQuery.data.map((d) => (
            <Pressable
              key={d.id}
              onPress={() => setDepartmentId(d.id)}
              style={[styles.chip, departmentId === d.id && styles.chipActive]}
            >
              <Text style={[styles.chipText, departmentId === d.id && styles.chipTextActive]}>
                {d.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {departmentsQuery.data && departmentsQuery.data.length === 0 ? (
        <EmptyState title="No departments" message="Create a department in the Team tab first." />
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {weeks.map((w) => (
          <Pressable
            key={w}
            onPress={() => setWeek(w)}
            style={[styles.chip, week === w && styles.chipActive]}
          >
            <Text style={[styles.chipText, week === w && styles.chipTextActive]}>
              {formatWeekLabel(w)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {draftQuery.isLoading ? <Loading /> : null}
      {draftQuery.isError ? <Muted>{(draftQuery.error as Error).message}</Muted> : null}

      {draftQuery.data ? (
        <>
          <Card>
            <Heading style={styles.sectionTitle}>Staffing requirements</Heading>
            <Muted style={styles.hint}>
              Minimum employees on duty per day. Clear a value to remove the requirement.
            </Muted>
            {WEEKDAYS.map((label, index) => {
              const day = index + 1;
              return (
                <View key={day} style={styles.reqRow}>
                  <Text style={styles.reqLabel}>{label}</Text>
                  <TextInput
                    style={styles.reqInput}
                    keyboardType="number-pad"
                    placeholder="—"
                    value={reqDraft[day] ?? ''}
                    onChangeText={(t) =>
                      setReqDraft((prev) => ({ ...prev, [day]: t.replace(/[^0-9]/g, '') }))
                    }
                  />
                </View>
              );
            })}
            <Button
              title="Save requirements"
              variant="secondary"
              onPress={onSaveRequirements}
              loading={busy === 'req'}
            />
          </Card>

          <Heading style={styles.sectionTitle}>Employees</Heading>
          {employees.length === 0 ? (
            <EmptyState
              title="No employees"
              message="Invite employees to this department first (Team tab)."
            />
          ) : (
            employees.map((e) => (
              <Card key={e.id}>
                <Heading style={styles.empName}>
                  {e.profile?.full_name || e.employee_code || 'Unnamed employee'}
                </Heading>
                <DayPicker
                  value={localDays[e.id] ?? null}
                  onChange={(day) => setLocalDays((prev) => ({ ...prev, [e.id]: day }))}
                />
              </Card>
            ))
          )}

          {clientValidation && clientValidation.warnings.length > 0 ? (
            <Card style={styles.warningCard}>
              {clientValidation.warnings.map((w, i) => (
                <Text key={i} style={styles.warningText}>
                  ! {w.message}
                </Text>
              ))}
            </Card>
          ) : null}

          {validation ? (
            validation.ok ? (
              <Card style={styles.okCard}>
                <Text style={styles.okText}>All server-side checks passed. Ready to publish.</Text>
              </Card>
            ) : (
              <Card style={styles.errorCard}>
                {validation.errors.map((err, i) => (
                  <Text key={i} style={styles.errorItem}>
                    - {err.message}
                  </Text>
                ))}
              </Card>
            )
          ) : null}

          {message ? <Text style={styles.okText}>{message}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.actions}>
            <Button
              title="Save draft"
              variant="secondary"
              onPress={onSaveDraft}
              loading={busy === 'save'}
            />
            <Button
              title="Validate"
              variant="secondary"
              onPress={onValidate}
              loading={busy === 'validate'}
            />
            <Button title="Publish to employees" onPress={onPublish} loading={busy === 'publish'} />
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    marginBottom: spacing.md,
  },
  chipRow: {
    gap: spacing.xs,
    paddingBottom: spacing.xs,
    marginBottom: spacing.md,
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
  sectionTitle: {
    marginTop: spacing.sm,
  },
  hint: {
    marginBottom: spacing.md,
  },
  reqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  reqLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  reqInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    width: 72,
    textAlign: 'center',
    paddingVertical: spacing.sm,
    fontSize: 15,
    color: colors.text,
  },
  empName: {
    fontSize: 15,
    marginBottom: spacing.sm,
  },
  warningCard: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warning,
  },
  warningText: {
    color: colors.warning,
    fontSize: 13,
    marginBottom: spacing.xs,
  },
  okCard: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
  },
  okText: {
    color: colors.success,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  errorCard: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.danger,
  },
  errorItem: {
    color: colors.danger,
    fontSize: 13,
    marginBottom: spacing.xs,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    marginBottom: spacing.sm,
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.xl,
  },
});
