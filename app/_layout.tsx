import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '@/lib/theme';
import { useAuth } from '@/stores/auth';

const queryClient = new QueryClient();

// Role-based access is enforced with Redirect guards inside each group's
// layout (expo-router 4 has no Stack.Protected). The root layout only shows
// a splash until the auth store has restored the session.
export default function RootLayout() {
  const initialized = useAuth((s) => s.initialized);
  const session = useAuth((s) => s.session);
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

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false }} />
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
