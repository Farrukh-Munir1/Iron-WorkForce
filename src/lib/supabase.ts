import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// A module-level throw here would kill the bundle before React renders, which
// shows up as a completely blank APK. Instead we expose the problem as a flag
// that the root layout displays on screen, and build a placeholder client so
// nothing crashes at import time.
export const configError: string | null =
  !supabaseUrl || !supabaseAnonKey
    ? 'Missing Supabase configuration. EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY were not baked into this build. Rebuild the APK after running the .env cell in the Colab notebook.'
    : null;

// Persistent session across app restarts (AsyncStorage), auto token refresh.
// Only the anon key ever lives in the client - the service_role key stays server-side.
export const supabase = createClient(
  supabaseUrl ?? 'https://placeholder.invalid',
  supabaseAnonKey ?? 'placeholder-anon-key',
  {
    auth: {
      storage: AsyncStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  }
);
