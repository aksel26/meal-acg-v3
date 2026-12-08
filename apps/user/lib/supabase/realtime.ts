import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

/**
 * 브라우저에서 Realtime 신호만 받는 클라이언트(anon 키). 테이블은 읽지 않는다.
 * 데이터는 늘 서버 API로 불러온다. 키가 없으면 null을 돌려주고 신호 없이 동작한다
 */
export function getRealtimeClient() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
