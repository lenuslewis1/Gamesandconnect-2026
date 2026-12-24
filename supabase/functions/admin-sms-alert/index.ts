import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from 'npm:@supabase/supabase-js@2.93.2';
import { sendBmsSms } from '../send-confirmation-email/bms-sms.mjs';

const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
});
const tokenFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const phone = Deno.env.get('ADMIN_SMS_PHONE') || '+233505891665';

Deno.serve(async request => {
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    const body = await request.json().catch(() => null);
    if (typeof body?.token !== 'string' || !tokenFormat.test(body.token)) {
        return new Response(null, { status: 400 });
    }

    const apiKey = Deno.env.get('BMS_API_KEY');
    const senderId = Deno.env.get('BMS_SENDER_ID');
    if (!apiKey || !senderId || senderId.length > 11) {
        return new Response(null, { status: 503 });
    }

    const { data: message, error } = await client.rpc('claim_admin_sms_alert', { alert_token: body.token });
    if (error) return new Response(null, { status: 500 });
    if (!message) return new Response(null, { status: 404 });

    const result = await sendBmsSms(phone, message, { apiKey, senderId });
    if (!result.success) {
        console.error('Admin SMS alert failed:', result.error);
        return new Response(null, { status: 502 });
    }
    return new Response(null, { status: 204 });
});
