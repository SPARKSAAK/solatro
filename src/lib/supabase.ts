import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

export const SUPABASE_DASHBOARD_AUTH_URL =
  'https://supabase.com/dashboard/project/fugtbokyugtbnmivxlfx/auth/providers';

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !SUPABASE_URL || !SUPABASE_KEY) return null;
  if (!clientInstance) {
    clientInstance = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }
  return clientInstance;
}

export function isAnonymousProviderDisabledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; error_code?: string };
  return (
    e.code === 'anonymous_provider_disabled' ||
    e.error_code === 'anonymous_provider_disabled' ||
    (typeof e.message === 'string' && e.message.toLowerCase().includes('anonymous sign-ins are disabled'))
  );
}

/**
 * Ensures an anonymous Supabase Auth session exists (zero-friction guest login).
 * Display name is stored explicitly on showdown_players.display_name, NOT used for auth.
 */
export async function ensureAnonymousSession(displayName: string): Promise<{
  userId: string;
  error: null;
  providerDisabled?: false;
} | {
  userId: null;
  error: string;
  providerDisabled: boolean;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      userId: null,
      error: 'Supabase environment variables are not configured.',
      providerDisabled: false,
    };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session?.user?.id) {
      return { userId: sessionData.session.user.id, error: null };
    }

    const { data, error } = await supabase.auth.signInAnonymously({
      options: {
        data: {
          display_name: displayName.trim().slice(0, 24),
        },
      },
    });

    if (error) {
      return {
        userId: null,
        error: error.message,
        providerDisabled: isAnonymousProviderDisabledError(error),
      };
    }

    if (!data.user?.id) {
      return {
        userId: null,
        error: 'Anonymous guest session did not return a user ID.',
        providerDisabled: false,
      };
    }

    return { userId: data.user.id, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to connect to Supabase Auth.';
    return {
      userId: null,
      error: msg,
      providerDisabled: isAnonymousProviderDisabledError(err),
    };
  }
}

const DISPLAY_NAME_KEY = 'solatro_showdown_display_name_v1';

export function loadSavedDisplayName(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return window.localStorage.getItem(DISPLAY_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveDisplayName(name: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(DISPLAY_NAME_KEY, name.trim().slice(0, 24));
  } catch {
    // ignore storage errors
  }
}
