import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import type {
  AppRole,
  Employee,
  ManagerPermission,
  OrganizationMember,
  UserProfile,
} from '@/types/database';

interface AuthState {
  initialized: boolean;
  contextLoading: boolean;
  session: Session | null;
  profile: UserProfile | null;
  membership: OrganizationMember | null;
  employee: Employee | null;
  permissions: ManagerPermission | null;
  role: AppRole | null;
  initialize: () => Promise<void>;
  refreshContext: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearContext: () => void;
}

let authListenerBound = false;

// Loads everything the app needs to know about the signed-in user:
// profile, active org membership (with role), employee row (employees)
// and manager sub-permissions (managers). Role drives route guards.
async function loadContext(session: Session | null): Promise<Partial<AuthState>> {
  const user = session?.user;
  if (!user) {
    return { profile: null, membership: null, employee: null, permissions: null, role: null };
  }

  const [profileRes, memberRes] = await Promise.all([
    supabase.from('user_profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase
      .from('organization_members')
      .select('*, organization:organizations(*)')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle(),
  ]);

  const profile = (profileRes.data as UserProfile | null) ?? null;
  const membership = (memberRes.data as OrganizationMember | null) ?? null;
  const role = membership?.role ?? null;

  let employee: Employee | null = null;
  let permissions: ManagerPermission | null = null;

  if (role === 'employee') {
    const { data } = await supabase
      .from('employees')
      .select('*, department:departments(name)')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();
    employee = (data as Employee | null) ?? null;
  } else if (role === 'manager' && membership) {
    const { data } = await supabase
      .from('manager_permissions')
      .select('*')
      .eq('member_id', membership.id)
      .maybeSingle();
    permissions = (data as ManagerPermission | null) ?? null;
  }

  return { profile, membership, employee, permissions, role };
}

export const useAuth = create<AuthState>((set, get) => ({
  initialized: false,
  contextLoading: false,
  session: null,
  profile: null,
  membership: null,
  employee: null,
  permissions: null,
  role: null,

  initialize: async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    set({ session, contextLoading: true });
    try {
      const context = await loadContext(session);
      set(context);
    } finally {
      set({ contextLoading: false, initialized: true });
    }

    if (authListenerBound) return;
    authListenerBound = true;

    supabase.auth.onAuthStateChange((event, newSession) => {
      set({ session: newSession });
      if (event === 'SIGNED_OUT') {
        get().clearContext();
        return;
      }
      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        set({ contextLoading: true });
        loadContext(newSession)
          .then((context) => set(context))
          .finally(() => set({ contextLoading: false }));
      }
    });
  },

  refreshContext: async () => {
    set({ contextLoading: true });
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      set({ session });
      const context = await loadContext(session);
      set(context);
    } finally {
      set({ contextLoading: false });
    }
  },

  signIn: async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    set({ session: data.session, contextLoading: true });
    try {
      const context = await loadContext(data.session);
      set(context);
    } finally {
      set({ contextLoading: false });
    }
  },

  signOut: async () => {
    await supabase.auth.signOut();
    set({ session: null });
    get().clearContext();
  },

  clearContext: () => {
    set({ profile: null, membership: null, employee: null, permissions: null, role: null });
  },
}));
