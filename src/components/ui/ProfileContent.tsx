import { useQuery } from '@tanstack/react-query';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { Card } from './Card';
import { EmptyState } from './EmptyState';
import { Heading, Muted } from './Text';
import { Loading } from './Loading';
import { supabase } from '@/lib/supabase';
import { colors, radii, spacing } from '@/lib/theme';
import { initials } from '@/lib/utils';
import { useAuth } from '@/stores/auth';
import type { AppNotification } from '@/types/database';

// Shared profile section used by both the employee and the manager profile tabs.
export function ProfileContent() {
  const session = useAuth((s) => s.session);
  const profile = useAuth((s) => s.profile);
  const membership = useAuth((s) => s.membership);
  const employee = useAuth((s) => s.employee);
  const permissions = useAuth((s) => s.permissions);
  const signOut = useAuth((s) => s.signOut);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', session!.user.id)
        .order('created_at', { ascending: false })
        .limit(5);
      if (error) throw error;
      return data as AppNotification[];
    },
  });

  const roleLabel =
    membership?.role === 'admin'
      ? 'Admin (company owner)'
      : membership?.role === 'manager'
        ? 'Manager'
        : 'Employee';

  const grantedPerms: string[] = [];
  if (membership?.role === 'admin') {
    grantedPerms.push('Full admin access');
  } else if (permissions) {
    if (permissions.can_manage_scheduling) grantedPerms.push('Manage schedules');
    if (permissions.can_approve_requests) grantedPerms.push('Approve change requests');
    if (permissions.can_manage_employees) grantedPerms.push('Manage employees');
    if (permissions.can_view_audit_logs) grantedPerms.push('View audit logs');
  }

  const onSignOut = () => {
    Alert.alert('Sign out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  return (
    <>
      <Card style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {initials(profile?.full_name || profile?.email || '?')}
          </Text>
        </View>
        <View style={styles.profileInfo}>
          <Heading>{profile?.full_name || 'Unnamed'}</Heading>
          <Muted>{profile?.email ?? ''}</Muted>
        </View>
      </Card>

      <Card>
        <Row label="Company" value={membership?.organization?.name ?? '—'} />
        <Row label="Role" value={roleLabel} />
        {employee ? <Row label="Department" value={employee.department?.name ?? '—'} /> : null}
        {grantedPerms.length > 0 ? (
          <Row label="Permissions" value={grantedPerms.join(', ')} />
        ) : null}
      </Card>

      <Heading>Recent notifications</Heading>
      {notificationsQuery.isLoading ? (
        <Loading />
      ) : notificationsQuery.data && notificationsQuery.data.length > 0 ? (
        notificationsQuery.data.map((n) => (
          <Card key={n.id}>
            <Heading style={styles.notifTitle}>{n.title}</Heading>
            <Muted>{n.body}</Muted>
          </Card>
        ))
      ) : (
        <EmptyState
          title="Nothing new"
          message="Notifications about schedules and approvals appear here."
        />
      )}

      <Button title="Sign out" variant="danger" onPress={onSignOut} style={styles.signOut} />
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  avatarText: {
    color: colors.white,
    fontSize: 20,
    fontWeight: '800',
  },
  profileInfo: {
    flex: 1,
  },
  notifTitle: {
    fontSize: 15,
    marginBottom: 2,
  },
  row: {
    paddingVertical: spacing.sm + 2,
  },
  rowLabel: {
    fontSize: 11,
    color: colors.muted,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  rowValue: {
    fontSize: 15,
    color: colors.text,
    fontWeight: '600',
  },
  signOut: {
    marginTop: spacing.md,
    marginBottom: spacing.xl,
  },
});
