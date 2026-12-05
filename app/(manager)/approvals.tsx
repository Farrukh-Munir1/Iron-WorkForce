import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Card,
  EmptyState,
  Heading,
  Loading,
  Muted,
  Screen,
} from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { colors, spacing } from '@/lib/theme';
import { dayName, formatWeekLabel } from '@/lib/utils';
import { useAuth } from '@/stores/auth';
import type { HolidayChangeRequest } from '@/types/database';

export default function ApprovalsScreen() {
  const queryClient = useQueryClient();
  const session = useAuth((s) => s.session);
  const membership = useAuth((s) => s.membership);
  const permissions = useAuth((s) => s.permissions);
  const orgId = membership?.organization_id ?? null;
  const canApprove = membership?.role === 'admin' || !!permissions?.can_approve_requests;

  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const requestsQuery = useQuery({
    queryKey: ['pending-requests', orgId],
    enabled: !!orgId && !!session && canApprove,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('holiday_change_requests')
        .select(
          '*, employee:employees(id, profile:user_profiles(full_name), department:departments(name))'
        )
        .eq('organization_id', orgId!)
        .eq('status', 'pending')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data as HolidayChangeRequest[];
    },
  });

  if (!canApprove) {
    return (
      <Screen>
        <EmptyState
          title="Approvals not permitted"
          message="Your admin needs to grant you the 'Approve change requests' permission."
        />
      </Screen>
    );
  }

  const onDecide = async (requestId: string, decision: 'approve' | 'reject') => {
    setBusyId(requestId);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('approve_change_request', {
        p_request: requestId,
        p_decision: decision,
        p_note: null,
      });
      if (rpcError) throw rpcError;
      await queryClient.invalidateQueries({ queryKey: ['pending-requests', orgId] });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Action failed.';
      setError(
        msg.includes('APPROVAL_WOULD_VIOLATE_STAFFING') || msg.includes('VALIDATION_FAILED')
          ? 'Approving this would break staffing minimums for that week. Adjust the schedule first, then approve.'
          : msg
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Screen>
      <Heading>Pending change requests</Heading>
      <Muted style={styles.subtitle}>
        Approving moves the employee's holiday for that week and re-checks staffing automatically.
      </Muted>

      {requestsQuery.isLoading ? <Loading /> : null}
      {requestsQuery.isError ? (
        <Muted>{(requestsQuery.error as Error).message}</Muted>
      ) : null}

      {requestsQuery.data && requestsQuery.data.length > 0 ? (
        requestsQuery.data.map((r) => (
          <Card key={r.id}>
            <Heading style={styles.empName}>
              {r.employee?.profile?.full_name || 'Employee'}
            </Heading>
            <Muted>
              {r.employee?.department?.name ?? ''} · {formatWeekLabel(r.week_start_date)}
            </Muted>
            <Text style={styles.days}>
              {dayName(r.current_day)} → {dayName(r.requested_day)}
            </Text>
            {r.reason ? <Muted>"{r.reason}"</Muted> : null}
            <View style={styles.buttonRow}>
              <View style={styles.halfButton}>
                <Button
                  title="Approve"
                  onPress={() => void onDecide(r.id, 'approve')}
                  loading={busyId === r.id}
                />
              </View>
              <View style={styles.halfButton}>
                <Button
                  title="Reject"
                  variant="danger"
                  onPress={() => void onDecide(r.id, 'reject')}
                  loading={busyId === r.id}
                />
              </View>
            </View>
          </Card>
        ))
      ) : !requestsQuery.isLoading ? (
        <EmptyState title="All caught up" message="No pending change requests right now." />
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    marginBottom: spacing.md,
  },
  empName: {
    fontSize: 16,
    marginBottom: 2,
  },
  days: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
    marginVertical: spacing.sm,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  halfButton: {
    flex: 1,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    marginTop: spacing.md,
  },
});
