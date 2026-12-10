import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { configError } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { useAuth } from '@/stores/auth';

const queryClient = new QueryClient();

// Full-screen diagnostic display. A release APK has no Metro or adb, so any
// startup problem is shown as text on screen instead of an empty screen.
function DiagnosticScreen({ title, detail }: { title: string; detail: string }) {
  return (
    <View style={styles.errorWrap}>
      <Text style={styles.errorTitle}>{title}</Text>
      <ScrollView style={styles.errorScroll}>
        <Text style={styles.errorDetail}>{detail}</Text>
      </ScrollView>
      <Text style={styles.errorHint}>
        Screenshot this screen and share it - it tells us exactly what broke.
      </Text>
    </View>
  );
}

// Catches render-time crashes anywhere below the root layout.
class GlobalErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[IronWorkForce] Render crash:', error.message, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <DiagnosticScreen
          title="App crashed"
          detail={`${this.state.error.message}\n\n${this.state.error.stack ?? '(no stack trace)'}`}
        />
      );
    }
    return this.props.children;
  }
}

// Role-based access is enforced with Redirect guards inside each group's
// layout (expo-router 4 has no Stack.Protected). The root layout only shows
// a splash until the auth store has restored the session.
function RootLayoutInner() {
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

export default function RootLayout() {
  // Missing build-time env vars: show a readable message instead of failing silently.
  if (configError) {
    return <DiagnosticScreen title="Configuration problem" detail={configError} />;
  }

  return (
    <GlobalErrorBoundary>
      <RootLayoutInner />
    </GlobalErrorBoundary>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  errorWrap: {
    flex: 1,
    backgroundColor: '#7A1E1E',
    padding: 24,
    paddingTop: 60,
  },
  errorTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 12,
  },
  errorScroll: {
    flex: 1,
  },
  errorDetail: {
    color: '#FFE9E9',
    fontSize: 13,
    fontFamily: 'monospace',
  },
  errorHint: {
    color: '#FFC9C9',
    fontSize: 12,
    marginTop: 12,
  },
});
