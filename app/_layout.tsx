import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '@/lib/theme';
import { useAuth } from '@/stores/auth';

const queryClient = new QueryClient();

export default function RootLayout() {
  const initialized = useAuth((s) => s.initialized);
  const session = useAuth((s) => s.session);
  const role = useAuth((s) => s.role);
  const contextLoading = useAuth((s) => s.contextLoading);

  useEffect(() => {
    void useAuth.getState().initialize();
  }, []);

  // Splash while restoring the session / loading the role context
  if (!initialized || (session && contextLoading)) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  // Role-based route guards: employees get the employee app,
  // managers/admins get the manager app, everyone else gets auth.
  const showAuth = !session || role === null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={showAuth}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Protected guard={role === 'employee'}>
            <Stack.Screen name="(employee)" />
          </Stack.Protected>
          <Stack.Protected guard={role === 'manager' || role === 'admin'}>
            <Stack.Screen name="(manager)" />
          </Stack.Protected>
        </Stack>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
});
