import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors } from '@/lib/theme';
import { useAuth } from '@/stores/auth';

// Redirect guard: expo-router 4 has no Stack.Protected, so each group layout
// checks the auth store itself before rendering its tabs. The manager home
// lives at /home (not /) so the employee area owns the launch route.
export default function ManagerLayout() {
  const initialized = useAuth((s) => s.initialized);
  const session = useAuth((s) => s.session);
  const role = useAuth((s) => s.role);
  const contextLoading = useAuth((s) => s.contextLoading);

  if (!initialized || (session && contextLoading)) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  if (!session || role === null) {
    return <Redirect href="/login" />;
  }
  if (role !== 'manager' && role !== 'admin') {
    return <Redirect href="/" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerTitleAlign: 'center',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { color: colors.text, fontWeight: '700' },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 12 },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="home" options={{ title: 'Dashboard' }} />
      <Tabs.Screen name="team" options={{ title: 'Team' }} />
      <Tabs.Screen name="scheduling" options={{ title: 'Scheduling' }} />
      <Tabs.Screen name="approvals" options={{ title: 'Approvals' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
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
