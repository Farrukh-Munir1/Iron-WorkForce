import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  Card,
  EmptyState,
  Heading,
  Loading,
  Muted,
  Screen,
  StatCard,
} from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { spacing } from '@/lib/theme';
import { useAuth } from '@/stores/auth';
import type { AppNotification } from '@/types/database';

export default function ManagerDashboardScreen() {
  const router = useRouter();
  const session = useAuth((s) => s.session);
  const membership = useAuth((s) => s.membership);
  const orgId = membership?.organization_id ?? null;

  const statsQuery = useQuery({
    queryKey: ['dashboard', orgId],
    enabled: !!orgId && !!session,
    queryFn: async () => {
      const [empRes, reqRes, deptRes] = await Promise.all([
        supabase
          .from('employees')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId!)
          .eq('is_active', true),
        supabase
          .from('holiday_change_requests')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId!)
          .eq('status', 'pending'),
        supabase
          .from('departments')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId!),
      ]);
      return {
        employees: empRes.count ?? 0,
        pending: reqRes.count ?? 0,
        departments: deptRes.count ?? 0,
      };
    },
  });

  const notificationsQuery = useQuery({
    queryKey: ['notifications', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', session!.user.id)
        .order('created_at', { ascending: false })
        .limit(3);
      if (error) throw error;
      return data as AppNotification[];
    },
  });

  return (
    <Screen>
      <Heading>Welcome back</Heading>
      <Muted style={styles.subtitle}>{membership?.organization?.name ?? 'Your company'}</Muted>

      {statsQuery.isLoading ? (
        <Loading />
      ) : (
        <View style={styles.statsRow}>
          <StatCard value={statsQuery.data?.employees ?? 0} label="Employees" />
          <StatCard value={statsQuery.data?.pending ?? 0} label="Pending requests" />
          <StatCard value={statsQuery.data?.departments ?? 0} label="Departments" />
        </View>
      )}

      <Card>
        <Heading style={styles.quickTitle}>Quick actions</Heading>
        <View style={styles.quickActions}>
          <Button
            title="Plan this week's schedule"
            onPress={() => router.push('/scheduling')}
          />
          <Button
            title="Review change requests"
            variant="secondary"
            onPress={() => router.push('/approvals')}
          />
          <Button
            title="Invite / manage team"
            variant="secondary"
            onPress={() => router.push('/team')}
          />
        </View>
      </Card>

      <Heading>Recent notifications</Heading>
      {notificationsQuery.data && notificationsQuery.data.length > 0 ? (
        notificationsQuery.data.map((n) => (
          <Card key={n.id}>
            <Heading style={styles.notifTitle}>{n.title}</Heading>
            <Muted>{n.body}</Muted>
          </Card>
        ))
      ) : (
        <EmptyState title="Nothing new" message="Notifications will appear here." />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    marginBottom: spacing.lg,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  quickTitle: {
    marginBottom: spacing.sm,
  },
  quickActions: {
    gap: spacing.sm,
  },
  notifTitle: {
    fontSize: 15,
    marginBottom: 2,
  },
});
