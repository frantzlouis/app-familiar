import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Membership } from './types';

type Ctx = {
  session: Session | null;
  membership: Membership | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastUser = useRef<string | null | undefined>(undefined);

  const loadMembership = useCallback(async (s: Session | null) => {
    setError(null);
    if (!s) { setMembership(null); setLoading(false); return; }
    setLoading(true);
    // Convierte una invitación pendiente de este correo en membresía
    const inv = await supabase.rpc('accept_invite');
    if (inv.error) console.warn(inv.error);
    const { data, error } = await supabase
      .from('family_users')
      .select('family_id, email, display_name, is_admin, is_manager, families(name)')
      .eq('user_id', s.user.id)
      .limit(1)
      .maybeSingle();
    if (error) setError(error.message);
    const row = data as any;
    setMembership(row ? {
      family_id: row.family_id,
      family_name: row.families?.name ?? 'Familia',
      email: row.email,
      display_name: row.display_name,
      is_admin: row.is_admin,
      is_manager: row.is_manager
    } : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      const uid = s?.user.id ?? null;
      if (uid !== lastUser.current) {
        lastUser.current = uid;
        // Fuera del callback: Supabase recomienda no llamar a su API dentro de él
        setTimeout(() => loadMembership(s), 0);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [loadMembership]);

  const value: Ctx = {
    session,
    membership,
    loading,
    error,
    refresh: () => loadMembership(session),
    signOut: async () => { await supabase.auth.signOut(); }
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Ctx {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession fuera de SessionProvider');
  return ctx;
}
