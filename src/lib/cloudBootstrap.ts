import { supabase } from "@/integrations/supabase/client";

let ensuring: Promise<boolean> | null = null;
let retryAfter = 0;

export async function ensureCloudSession(): Promise<boolean> {
  if (ensuring) return ensuring;
  ensuring = (async () => {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (data.session) {
        if (data.session.access_token && (data.session.expires_at ?? 0) > Date.now() / 1000 + 60) return true;
        const renewed = await supabase.auth.refreshSession();
        if (renewed.error) throw renewed.error;
        return Boolean(renewed.data.session?.access_token);
      }
      if (!navigator.onLine || Date.now() < retryAfter) return false;
      retryAfter = Date.now() + 60_000;
      const result = await supabase.auth.signInAnonymously();
      if (result.error) throw result.error;
      return Boolean(result.data.session?.access_token);
    } catch (error) {
      console.warn("Cloud session unavailable:", error);
      return false;
    }
  })();
  try { return await ensuring; }
  finally { ensuring = null; }
}
