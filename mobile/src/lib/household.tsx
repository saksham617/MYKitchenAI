import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';

import { useAuth } from '@/lib/auth';
import type { CookArrival } from '@/lib/meals';
import type { OnboardingStep } from '@/lib/onboarding';
import { supabase } from '@/lib/supabase';

export type Household = {
  id: string;
  name: string | null;
};

// One login is either a household member or a cook, never both (#072).
// 'none' = logged in, but hasn't created or joined anything yet.
export type Role = 'member' | 'cook' | 'none';

export type Cook = {
  id: string;
  name: string | null;
};

// What a cook may know about a household they currently cook for: only these
// four things, via my_cook_households() (see the standing RLS rule in
// CLAUDE.md, and #077 for the dietary restrictions).
export type CookHousehold = {
  household_id: string;
  household_name: string | null;
  // One per meal the cook comes for, earliest first. Empty = not set yet.
  arrivals: CookArrival[];
  // Codes like 'no_beef' (#067). Empty = no restrictions.
  dietary_restrictions: string[];
};

type HouseholdState = {
  role: Role;
  // Member only.
  household: Household | null;
  isAdmin: boolean;
  // The last onboarding screen this member finished (null = not started).
  // lib/onboarding.ts works out what comes next.
  onboardingStep: OnboardingStep | null;
  // Cook only.
  cook: Cook | null;
  cookHouseholds: CookHousehold[];
  // 'error' means we couldn't check (e.g. offline). We must not treat that as
  // "no household", or someone who has one would be sent to the create screen.
  status: 'loading' | 'ready' | 'error';
  refresh: () => Promise<void>;
};

type Loaded = {
  // Which login this result belongs to, so a previous login's answer is never
  // shown for a new one.
  userId: string;
  role: Role;
  household: Household | null;
  isAdmin: boolean;
  onboardingStep: OnboardingStep | null;
  cook: Cook | null;
  cookHouseholds: CookHousehold[];
  status: 'ready' | 'error';
};

const HouseholdContext = createContext<HouseholdState>({
  role: 'none',
  household: null,
  isAdmin: false,
  onboardingStep: null,
  cook: null,
  cookHouseholds: [],
  status: 'loading',
  refresh: async () => {},
});

function failed(userId: string): Loaded {
  return {
    userId,
    role: 'none',
    household: null,
    isAdmin: false,
    onboardingStep: null,
    cook: null,
    cookHouseholds: [],
    status: 'error',
  };
}

// Works out who this login is: looks for their person row (member) and their
// cook row at the same time, then loads what that role needs.
async function loadAccount(userId: string): Promise<Loaded> {
  const [personResult, cookResult] = await Promise.all([
    supabase
      .from('person')
      .select('is_admin, onboarding_step, household:household_id (id, name)')
      .eq('user_id', userId)
      .maybeSingle(),
    supabase.from('cook').select('id, name').eq('user_id', userId).maybeSingle(),
  ]);
  if (personResult.error || cookResult.error) return failed(userId);

  const person = personResult.data;
  if (person) {
    return {
      userId,
      role: 'member',
      // Without generated database types, supabase-js can't tell this join is
      // one household (person -> household is many-to-one), so it guesses a list.
      household: (person.household as unknown as Household | null) ?? null,
      isAdmin: person.is_admin ?? false,
      onboardingStep: (person.onboarding_step as OnboardingStep | null) ?? null,
      cook: null,
      cookHouseholds: [],
      status: 'ready',
    };
  }

  const cook = cookResult.data as Cook | null;
  if (cook) {
    const { data, error } = await supabase.rpc('my_cook_households');
    if (error) return failed(userId);
    return {
      userId,
      role: 'cook',
      household: null,
      isAdmin: false,
      onboardingStep: null,
      cook,
      cookHouseholds: (data as CookHousehold[] | null) ?? [],
      status: 'ready',
    };
  }

  return {
    userId,
    role: 'none',
    household: null,
    isAdmin: false,
    onboardingStep: null,
    cook: null,
    cookHouseholds: [],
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
    loadAccount(userId).then((result) => {
      if (!isStale) setLoaded(result);
    });
    return () => {
      isStale = true;
    };
  }, [userId]);

  const refresh = useCallback(async () => {
    if (userId) setLoaded(await loadAccount(userId));
  }, [userId]);

  const current = loaded && loaded.userId === userId ? loaded : null;
  const value: HouseholdState = {
    role: current?.role ?? 'none',
    household: current?.household ?? null,
    isAdmin: current?.isAdmin ?? false,
    onboardingStep: current?.onboardingStep ?? null,
    cook: current?.cook ?? null,
    cookHouseholds: current?.cookHouseholds ?? [],
    // Logged out: there's nothing to load, so nothing to wait for.
    status: !userId ? 'ready' : (current?.status ?? 'loading'),
    refresh,
  };

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}

export function useHousehold() {
  return useContext(HouseholdContext);
}
