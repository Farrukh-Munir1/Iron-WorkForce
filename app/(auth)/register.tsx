import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { Button, Card, Input, Muted, Screen, Title } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { colors, radii, spacing } from '@/lib/theme';
import { useAuth } from '@/stores/auth';
import type { InviteCodeCheck } from '@/types/database';

type Mode = 'join' | 'company';

export default function RegisterScreen() {
  const router = useRouter();
  const session = useAuth((s) => s.session);
  const profile = useAuth((s) => s.profile);
  const refreshContext = useAuth((s) => s.refreshContext);

  const [mode, setMode] = useState<Mode>('join');
  const [serverError, setServerError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [codeCheck, setCodeCheck] = useState<InviteCodeCheck | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);

  const schema = useMemo(
    () =>
      z
        .object({
          full_name: z.string().optional(),
          email: z.string().optional(),
          password: z.string().optional(),
          invite_code: z.string().optional(),
          company_name: z.string().optional(),
        })
        .superRefine((values, ctx) => {
          const addIssue = (path: keyof typeof values, message: string) => {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
          };
          if (!session) {
            if (!(values.full_name ?? '').trim()) addIssue('full_name', 'Your name is required');
            if (!/^\S+@\S+\.\S+$/.test((values.email ?? '').trim())) {
              addIssue('email', 'Enter a valid email address');
            }
            if ((values.password ?? '').length < 8) {
              addIssue('password', 'Use at least 8 characters');
            }
          }
          if (mode === 'join' && !(values.invite_code ?? '').trim()) {
            addIssue('invite_code', 'Invite code is required');
          }
          if (mode === 'company' && !(values.company_name ?? '').trim()) {
            addIssue('company_name', 'Company name is required');
          }
        }),
    [mode, session]
  );

  type FormValues = z.infer<typeof schema>;

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      full_name: '',
      email: '',
      password: '',
      invite_code: '',
      company_name: '',
    },
  });

  const inviteCode = watch('invite_code');

  const onCheckCode = async () => {
    const code = (inviteCode ?? '').trim().toUpperCase();
    if (!code) return;
    setCheckingCode(true);
    try {
      const { data, error } = await supabase.rpc('validate_invite_code', { p_code: code });
      if (error) throw error;
      setCodeCheck(
        (data as InviteCodeCheck | null) ?? { valid: false, organization_name: '', role: 'employee' }
      );
    } catch {
      setCodeCheck({ valid: false, organization_name: '', role: 'employee' });
    } finally {
      setCheckingCode(false);
    }
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setCodeCheck(null);
    setServerError(null);
    setNotice(null);
  };

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    setNotice(null);
    try {
      let userId = session?.user.id ?? null;
      if (!userId) {
        const { data, error } = await supabase.auth.signUp({
          email: (values.email ?? '').trim(),
          password: values.password ?? '',
          options: { data: { full_name: (values.full_name ?? '').trim() } },
        });
        if (error) throw error;
        userId = data.session?.user.id ?? null;
        if (!userId) {
          setNotice(
            'Account created. Check your email to confirm it, then sign in and continue with your invite code.'
          );
          return;
        }
      }

      if (mode === 'join') {
        const code = (values.invite_code ?? '').trim().toUpperCase();
        const { error: inviteError } = await supabase.rpc('accept_invite', { p_code: code });
        if (inviteError) throw inviteError;
      } else {
        const { error: orgError } = await supabase
          .from('organizations')
          .insert({ name: (values.company_name ?? '').trim(), owner_id: userId });
        if (orgError) throw orgError;
      }
      await refreshContext();
    } catch (e) {
      setServerError(e instanceof Error ? e.message : 'Registration failed');
    }
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Title>{session ? 'Complete setup' : 'Create your account'}</Title>
        <Muted>
          {session
            ? 'Join your employer with an invite code, or create your own company.'
            : 'Employees join with an invite code. Company owners create the company and invite their team.'}
        </Muted>
      </View>

      {session ? (
        <Muted style={styles.signedInAs}>Signed in as {profile?.email ?? 'current user'}</Muted>
      ) : null}

      <View style={styles.segment}>
        <Pressable
          style={[styles.segmentItem, mode === 'join' && styles.segmentItemActive]}
          onPress={() => switchMode('join')}
        >
          <Text style={[styles.segmentText, mode === 'join' && styles.segmentTextActive]}>
            Join a company
          </Text>
        </Pressable>
        <Pressable
          style={[styles.segmentItem, mode === 'company' && styles.segmentItemActive]}
          onPress={() => switchMode('company')}
        >
          <Text style={[styles.segmentText, mode === 'company' && styles.segmentTextActive]}>
            Create a company
          </Text>
        </Pressable>
      </View>

      <Card>
        {!session ? (
          <>
            <Controller
              control={control}
              name="full_name"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Full name"
                  placeholder="Jane Cooper"
                  value={value ?? ''}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.full_name?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Email"
                  placeholder="you@company.com"
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  value={value ?? ''}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.email?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Password"
                  placeholder="At least 8 characters"
                  secureTextEntry
                  value={value ?? ''}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.password?.message}
                />
              )}
            />
          </>
        ) : null}

        {mode === 'join' ? (
          <>
            <Controller
              control={control}
              name="invite_code"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Invite code"
                  placeholder="8-character code from your manager"
                  autoCapitalize="characters"
                  value={value ?? ''}
                  onChangeText={(t) => {
                    onChange(t);
                    setCodeCheck(null);
                  }}
                  onBlur={onBlur}
                  error={errors.invite_code?.message}
                />
              )}
            />
            <Button
              title="Check code"
              variant="secondary"
              onPress={() => void onCheckCode()}
              loading={checkingCode}
            />
            {codeCheck ? (
              codeCheck.valid ? (
                <Text style={styles.checkOk}>
                  Valid {codeCheck.role} invite for "{codeCheck.organization_name}".
                </Text>
              ) : (
                <Text style={styles.error}>This code is invalid, expired, or fully used.</Text>
              )
            ) : null}
          </>
        ) : (
          <Controller
            control={control}
            name="company_name"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Company name"
                placeholder="Acme Trading Ltd"
                value={value ?? ''}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.company_name?.message}
              />
            )}
          />
        )}

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {serverError ? <Text style={styles.error}>{serverError}</Text> : null}
        <Button
          title={session ? 'Continue' : 'Create account'}
          onPress={handleSubmit(onSubmit)}
          loading={isSubmitting}
        />
      </Card>

      {!session ? (
        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account? </Text>
          <Link href="/login">
            <Text style={styles.link}>Sign in</Text>
          </Link>
        </View>
      ) : null}

      {session ? (
        <Muted style={styles.backLink} onPress={() => router.back()}>
          Back
        </Muted>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
    gap: spacing.xs,
  },
  signedInAs: {
    marginBottom: spacing.md,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.chip,
    borderRadius: radii.md,
    padding: 3,
    marginBottom: spacing.md,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.sm + 2,
    alignItems: 'center',
  },
  segmentItemActive: {
    backgroundColor: colors.surface,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.muted,
  },
  segmentTextActive: {
    color: colors.primary,
  },
  checkOk: {
    color: colors.success,
    fontSize: 13,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  notice: {
    color: colors.warning,
    fontSize: 13,
    marginBottom: spacing.md,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  footerText: {
    color: colors.muted,
    fontSize: 14,
  },
  link: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  backLink: {
    textAlign: 'center',
    marginTop: spacing.md,
    textDecorationLine: 'underline',
  },
});
