// Sends the notes that are due. Deploy as "notify" with "Verify JWT" OFF.
// A note that fails to send stays queued and is tried again (see migration 3).
// Why no password on it: it only sends what the database says is due, each once, so an
// outside call can do nothing but send a note a few seconds early.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const publicKey = Deno.env.get('VAPID_PUBLIC'), privateKey = Deno.env.get('VAPID_PRIVATE');
  if (!publicKey || !privateKey) return reply({ error: 'keys not set' }, 500);
  if (req.method === 'GET') return reply({ publicKey });          // the app needs this to subscribe

  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@example.com', publicKey, privateKey);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await db.rpc('claim_outbox');
  if (error) return reply({ error: 'database' }, 500);

  let sent = 0;
  await Promise.all((data ?? []).map(async (n: Record<string, string>) => {
    const ur = n.lang === 'ur', none = Number(n.qty) === 0;
    const unit = n.unit === 'kg' ? (ur ? 'کلو' : 'kg') : (ur ? 'لیٹر' : 'L');
    const body = ur
      ? (none ? 'آج دودھ نہیں لکھا گیا' : `آج: ${n.qty} ${unit} دودھ`)
      : (none ? 'Today: no milk' : `Today: ${n.qty} ${unit} of milk`);
    try {
      await webpush.sendNotification({ endpoint: n.endpoint, keys: { p256dh: n.p256dh, auth: n.auth } },
        JSON.stringify({ title: n.rider || 'Dairy Trio', body }), { TTL: 43200 });
      await db.rpc('note_sent', { p_note: n.note });      // only now is it off the queue
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // 404 and 410: that phone has unsubscribed, so forget it. Anything else is retried.
      if (status === 404 || status === 410) await db.from('push_subs').delete().eq('endpoint', n.endpoint);
      else console.error('send failed', status ?? 'no status');
    }
  }));
  return reply({ sent });
});
