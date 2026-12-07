import { Redirect, Stack } from 'expo-router';
import { colors } from '@/lib/theme';
import { useAuth } from '@/stores/auth';

// Signed-in users with a known role belong in their role area. Users with a
// session but no organization (role === null) stay here to finish onboarding.
export default function AuthLayout() {
  const initialized = useAuth((s) => s.initialized);
  const session = useAuth((s) => s.session);
  const role = useAuth((s) => s.role);

  if (initialized && session && role === 'employee') {
    return <Redirect href="/" />;
  }
  if (initialized && session && (role === 'manager' || role === 'admin')) {
    return <Redirect href="/home" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  );
}
