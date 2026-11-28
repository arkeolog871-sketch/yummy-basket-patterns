import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { writeSessionHintCookie } from "@/lib/session-hint-cookie";

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  loading: boolean;
};

const AuthContext = createContext<AuthContextValue>({ session: null, user: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession);
        setLoading(false);
        writeSessionHintCookie(Boolean(nextSession));
      });

      void supabase.auth
        .getSession()
        .then(({ data: current }) => {
          setSession(current.session);
          setLoading(false);
          writeSessionHintCookie(Boolean(current.session));
        })
        .catch(() => setLoading(false));

      return () => data.subscription.unsubscribe();
    } catch {
      setLoading(false);
      return undefined;
    }
  }, []);

  return (
    <AuthContext.Provider value={{ session, user: session?.user ?? null, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
