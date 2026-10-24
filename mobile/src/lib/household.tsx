import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';

import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export type Household = {
  id: string;
  name: string | null;
};

type HouseholdState = {
  household: Household | null;
  isAdmin: boolean;
  // 'error' means we couldn't check (e.g. offline). We must not treat that as
  // "no household", or someone who has one would be sent to the create screen.
  status: 'loading' | 'ready' | 'error';
  refresh: () => Promise<void>;
};

type Loaded = {
  // Which login this result belongs to, so a previous login's answer is never
  // shown for a new one.
  userId: string;
  household: Household | null;
  isAdmin: boolean;
  status: 'ready' | 'error';
};

const HouseholdContext = createContext<HouseholdState>({
  household: null,
  isAdmin: false,
  status: 'loading',
  refresh: async () => {},
});

// Looks up the caller's own person row, with its household joined in.
async function loadHousehold(userId: string): Promise<Loaded> {
  const { data, error } = await supabase
    .from('person')
    .select('is_admin, household:household_id (id, name)')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    return { userId, household: null, isAdmin: false, status: 'error' };
  }
  return {
    userId,
    // Without generated database types, supabase-js can't tell this join is
    // one household (person -> household is many-to-one), so it guesses a list.
    household: (data?.household as unknown as Household | null) ?? null,
    isAdmin: data?.is_admin ?? false,
    status: 'ready',
  };
}

export function HouseholdProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!userId) return;
    // Ignore a slow answer that arrives after the login has already changed.
    let isStale = false;
    loadHousehold(userId).then((result) => {
      if (!isStale) setLoaded(result);
    });
    return () => {
      isStale = true;
    };
  }, [userId]);

  const refresh = useCallback(async () => {
    if (userId) setLoaded(await loadHousehold(userId));
  }, [userId]);

  const current = loaded && loaded.userId === userId ? loaded : null;
  const value: HouseholdState = {
    household: current?.household ?? null,
    isAdmin: current?.isAdmin ?? false,
    // Logged out: there's nothing to load, so nothing to wait for.
    status: !userId ? 'ready' : (current?.status ?? 'loading'),
    refresh,
  };

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}

export function useHousehold() {
  return useContext(HouseholdContext);
}
