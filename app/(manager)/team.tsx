import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Button,
  Card,
  EmptyState,
  Heading,
  Input,
  Loading,
  Muted,
  Screen,
} from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { colors, radii, spacing } from '@/lib/theme';
import { useAuth } from '@/stores/auth';
import type { Department, Employee, Invitation } from '@/types/database';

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

export default function TeamScreen() {
  const queryClient = useQueryClient();
  const session = useAuth((s) => s.session);
  const membership = useAuth((s) => s.membership);
  const permissions = useAuth((s) => s.permissions);
  const orgId = membership?.organization_id ?? null;
  const canManage = membership?.role === 'admin' || !!permissions?.can_manage_employees;

  // --- departments ---
  const departmentsQuery = useQuery({
    queryKey: ['departments', orgId],
    enabled: !!orgId && !!session,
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

  const [deptName, setDeptName] = useState('');
  const [deptError, setDeptError] = useState<string | null>(null);
  const [creatingDept, setCreatingDept] = useState(false);

  const onCreateDepartment = async () => {
    if (!orgId) return;
    if (!deptName.trim()) {
      setDeptError('Enter a department name.');
      return;
    }
    setCreatingDept(true);
    setDeptError(null);
    try {
      const { error } = await supabase
        .from('departments')
        .insert({ organization_id: orgId, name: deptName.trim() });
      if (error) throw error;
      setDeptName('');
      await queryClient.invalidateQueries({ queryKey: ['departments', orgId] });
    } catch (e) {
      setDeptError(e instanceof Error ? e.message : 'Could not create the department.');
    } finally {
      setCreatingDept(false);
    }
  };

  // --- employees ---
  const employeesQuery = useQuery({
    queryKey: ['employees', orgId],
    enabled: !!orgId && !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('employees')
        .select('*, profile:user_profiles(full_name), department:departments(name)')
        .eq('organization_id', orgId!)
        .eq('is_active', true)
        .order('created_at');
      if (error) throw error;
      return data as Employee[];
    },
  });

  // --- invitations ---
  const [inviteRole, setInviteRole] = useState<'employee' | 'manager'>('employee');
  const [inviteDeptId, setInviteDeptId] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);

  const invitationsQuery = useQuery({
    queryKey: ['invitations', orgId],
    enabled: !!orgId && !!session && canManage,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invitations')
        .select('*, department:departments(name)')
        .eq('organization_id', orgId!)
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) throw error;
      return data as Invitation[];
    },
  });

  const onCreateInvite = async () => {
    if (!orgId) return;
    if (inviteRole === 'employee' && !inviteDeptId) {
      setInviteError('Pick a department for this employee invite.');
      return;
    }
    setCreatingInvite(true);
    setInviteError(null);
    try {
      const { data, error } = await supabase.rpc('create_invitation', {
        p_role: inviteRole,
        p_department: inviteRole === 'employee' ? inviteDeptId : null,
      });
      if (error) throw error;
      setInviteCode(data as string);
      await queryClient.invalidateQueries({ queryKey: ['invitations', orgId] });
    } catch (e) {
      setInviteError(e instanceof Error ? e.message : 'Could not create the invite.');
    } finally {
      setCreatingInvite(false);
    }
  };

  return (
    <Screen>
      <Heading>Departments</Heading>
      {departmentsQuery.isLoading ? (
        <Loading />
      ) : departmentsQuery.data && departmentsQuery.data.length > 0 ? (
        <Card>
          {departmentsQuery.data.map((d) => (
            <Text key={d.id} style={styles.listRow}>
              {d.name}
            </Text>
          ))}
        </Card>
      ) : (
        <EmptyState title="No departments" message="Create your first department below." />
      )}

      {canManage ? (
        <Card>
          <Input
            label="New department"
            placeholder="e.g. Kitchen"
            value={deptName}
            onChangeText={setDeptName}
          />
          {deptError ? <Text style={styles.error}>{deptError}</Text> : null}
          <Button
            title="Create department"
            variant="secondary"
            onPress={onCreateDepartment}
            loading={creatingDept}
          />
        </Card>
      ) : null}

      <Heading>Team members</Heading>
      {employeesQuery.isLoading ? (
        <Loading />
      ) : employeesQuery.data && employeesQuery.data.length > 0 ? (
        employeesQuery.data.map((e) => (
          <Card key={e.id}>
            <Heading style={styles.memberName}>
              {e.profile?.full_name || e.employee_code || 'Unnamed'}
            </Heading>
            <Muted>
              {e.department?.name ?? 'No department'}
              {e.job_title ? ` · ${e.job_title}` : ''}
            </Muted>
          </Card>
        ))
      ) : (
        <EmptyState title="No employees yet" message="Invite employees with a code below." />
      )}

      {canManage ? (
        <>
          <Heading>Invite people</Heading>
          <Card>
            <View style={styles.chipRow}>
              <PressableChip
                label="Employee"
                active={inviteRole === 'employee'}
                onPress={() => {
                  setInviteRole('employee');
                  setInviteError(null);
                }}
              />
              <PressableChip
                label="Manager"
                active={inviteRole === 'manager'}
                onPress={() => {
                  setInviteRole('manager');
                  setInviteError(null);
                }}
              />
            </View>

            {inviteRole === 'employee' ? (
              <>
                <Text style={styles.fieldLabel}>Department</Text>
                <View style={styles.chipRow}>
                  {departmentsQuery.data?.map((d) => (
                    <PressableChip
                      key={d.id}
                      label={d.name}
                      active={inviteDeptId === d.id}
                      onPress={() => {
                        setInviteDeptId(d.id);
                        setInviteError(null);
                      }}
                    />
                  ))}
                </View>
                {departmentsQuery.data && departmentsQuery.data.length === 0 ? (
                  <Muted style={styles.hint}>
                    Create a department first — employee invites need one.
                  </Muted>
                ) : null}
              </>
            ) : null}

            {inviteError ? <Text style={styles.error}>{inviteError}</Text> : null}
            <Button
              title="Create invite code"
              onPress={onCreateInvite}
              loading={creatingInvite}
              disabled={inviteRole === 'employee' && !inviteDeptId}
            />
          </Card>

          {inviteCode ? (
            <Card style={styles.codeCard}>
              <Muted style={styles.codeHint}>
                Share this 8-character code — new users enter it on the Register screen.
              </Muted>
              <Text style={styles.codeText}>{inviteCode}</Text>
            </Card>
          ) : null}

          <Heading>Recent invite codes</Heading>
          {invitationsQuery.isLoading ? (
            <Loading />
          ) : invitationsQuery.data && invitationsQuery.data.length > 0 ? (
            invitationsQuery.data.map((inv) => (
              <Card key={inv.id}>
                <View style={styles.requestHeader}>
                  <Text style={styles.codeSmall}>{inv.code}</Text>
                  <Text style={styles.roleTag}>{inv.role}</Text>
                </View>
                <Muted>
                  {inv.department?.name ? `${inv.department.name} · ` : ''}
                  {inv.uses}/{inv.max_uses} used
                  {inv.expires_at
                    ? ` · expires ${new Date(inv.expires_at).toLocaleDateString()}`
                    : ''}
                </Muted>
                {inv.revoked_at ? <Text style={styles.revoked}>Revoked</Text> : null}
              </Card>
            ))
          ) : (
            <EmptyState title="No invite codes yet" message="Codes you create will appear here." />
          )}
        </>
      ) : (
        <Muted style={styles.permNote}>
          Ask your admin for the employee-management permission to invite people.
        </Muted>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  listRow: {
    fontSize: 14,
    color: colors.text,
    paddingVertical: spacing.xs,
  },
  memberName: {
    fontSize: 15,
    marginBottom: 2,
  },
  chipRow: {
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
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.xs,
  },
  hint: {
    marginBottom: spacing.md,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    marginBottom: spacing.md,
  },
  codeCard: {
    alignItems: 'center',
  },
  codeHint: {
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  codeText: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 4,
    color: colors.primary,
  },
  codeSmall: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 2,
    color: colors.text,
  },
  roleTag: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: colors.muted,
  },
  revoked: {
    color: colors.danger,
    fontSize: 12,
    marginTop: spacing.xs,
    fontWeight: '600',
  },
  permNote: {
    marginTop: spacing.md,
  },
  requestHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
});
