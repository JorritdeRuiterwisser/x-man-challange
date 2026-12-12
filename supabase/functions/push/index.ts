// X-man challenge: verstuurt pushmeldingen. Staat al live op Supabase (functie "push").
// De geheime sleutel VAPID_PRIVATE_KEY staat alleen bij Supabase, nooit in de site.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const PUBLIC_KEY = "BKDM7825aVylJkeabxplWfaQCHY71tdNsO0ClsDX7dI1VyYeBgpAsSXKm74yG9gX3RWdrWaHMWoAs5Zbzpo-OSk";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!priv) return json({ error: "VAPID_PRIVATE_KEY ontbreekt" }, 500);
  webpush.setVapidDetails("mailto:admin@example.com", PUBLIC_KEY, priv);
  let idle = false;
  try { idle = (await req.json())?.idle === true; } catch (_) { /* geen body */ }
  const { data, error } = await sb.rpc("xm_push_claim", { p_idle: idle });
  if (error) return json({ error: error.message }, 500);
  let sent = 0, gone = 0, failed = 0;
  await Promise.all((data ?? []).map(async (n: Record<string, string>) => {
    try {
      await webpush.sendNotification(
        { endpoint: n.o_endpoint, keys: { p256dh: n.o_p256dh, auth: n.o_auth } },
        JSON.stringify({ title: n.o_title, body: n.o_body, url: "./" }),
        { TTL: 6 * 3600, urgency: "normal" },
      );
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { await sb.from("push_subs").delete().eq("id", n.o_sub); gone++; } else { failed++; }
    }
  }));
  return json({ sent, gone, failed });
});
