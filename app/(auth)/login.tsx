import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { Button, Card, Input, Muted, Screen, Title } from '@/components/ui';
import { colors, spacing } from '@/lib/theme';
import { useAuth } from '@/stores/auth';

const schema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginForm = z.infer<typeof schema>;

export default function LoginScreen() {
  const router = useRouter();
  const session = useAuth((s) => s.session);
  const profile = useAuth((s) => s.profile);
  const signIn = useAuth((s) => s.signIn);
  const [error, setError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginForm) => {
    setError(null);
    try {
      await signIn(values.email.trim(), values.password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed. Please try again.');
    }
  };

  // Signed in but not part of a company yet -> complete onboarding
  if (session) {
    return (
      <Screen>
        <View style={styles.header}>
          <Title>Welcome back</Title>
          <Muted>
            {profile?.full_name || profile?.email || 'You'} — finish setting up your account.
          </Muted>
        </View>
        <Card>
          <Muted style={styles.cardText}>
            You are signed in but not part of a company yet. Join your employer with an invite
            code, or create your own company as its admin.
          </Muted>
          <Button title="Complete setup" onPress={() => router.push('/register')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Title>Iron WorkForce</Title>
        <Muted>Sign in to manage weekly holidays for your team.</Muted>
      </View>

      <Card>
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
              value={value}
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
              placeholder="Your password"
              secureTextEntry
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.password?.message}
            />
          )}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title="Sign in" onPress={handleSubmit(onSubmit)} loading={isSubmitting} />
      </Card>

      <View style={styles.footer}>
        <Text style={styles.footerText}>New here? </Text>
        <Link href="/register">
          <Text style={styles.link}>Create an account</Text>
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
    gap: spacing.xs,
  },
  cardText: {
    marginBottom: spacing.md,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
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
});
