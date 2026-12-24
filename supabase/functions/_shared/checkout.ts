import { createClient } from "jsr:@supabase/supabase-js@2";

declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void };

export const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: object, status = 200, headers: HeadersInit = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
}

export function checkoutDb() {
    return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

export async function readCheckoutBody(req: Request) {
    const reader = req.body?.getReader();
    if (!reader) throw new Error("Body required");
    const decoder = new TextDecoder();
    let length = 0;
    let text = "";
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 16_384) {
            await reader.cancel();
            throw new Error("Body too large");
        }
        text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid body");
    return body;
}

export async function checkoutStatus(db: ReturnType<typeof checkoutDb>, hash: string) {
    const { data: attendee, error } = await db.from("event_registrations")
        .select("id,checkout_booking_id,total_amount,amount_paid,status").eq("checkout_token_hash", hash).maybeSingle();
    if (error) throw error;
    if (!attendee) return null;
    const { data: payment, error: paymentError } = await db.from("payments")
        .select("amount,status").eq("checkout_attendee_id", attendee.id).maybeSingle();
    if (paymentError) throw paymentError;
    return {
        id: attendee.checkout_booking_id ?? attendee.id,
        total: Number(attendee.total_amount),
        amount: Number(payment?.amount ?? 0),
        paid: Number(attendee.amount_paid),
        status: payment?.status === "completed" ? "completed"
            : ["failed", "cancelled"].includes(payment?.status) ? "failed"
            : payment ? "pending" : attendee.status === "confirmed" ? "free" : "pay_later",
    };
}

async function sendNotice(db: ReturnType<typeof checkoutDb>, attendeeId: number, transaction: string, confirmed: boolean) {
    const { data: attendee, error } = await db.from("event_registrations")
        .select("id,event_id,checkout_booking_id,email,phone,full_name,ticket_count,total_amount")
        .eq("id", attendeeId).single();
    if (error) throw error;
    const { data: event, error: eventError } = await db.from("events")
        .select("title,date,time_range,location").eq("id", attendee.event_id).single();
    if (eventError) throw eventError;
    let tierName = Number(attendee.total_amount) === 0 ? "Free" : "Standard";
    if (attendee.checkout_booking_id) {
        const { data: booking } = await db.from("registrations")
            .select("ticket_tiers(name)").eq("id", attendee.checkout_booking_id).maybeSingle();
        const tier = booking?.ticket_tiers;
        if (Array.isArray(tier) && tier[0]?.name) tierName = tier[0].name;
        else if (tier && !Array.isArray(tier)) tierName = (tier as { name: string }).name || tierName;
    }
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const response = await fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/send-confirmation-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({
            to: attendee.email, phone: attendee.phone, customer_name: attendee.full_name,
            event_title: event.title, event_date: event.date, event_time: event.time_range,
            event_location: event.location, ticket_count: attendee.ticket_count,
            ticket_tier: tierName, total_amount: attendee.total_amount,
            booking_reference: attendee.checkout_booking_id ?? attendee.id,
            transaction_id: transaction, registration_status: confirmed ? "confirmed" : "pending",
        }),
    });
    if (!response.ok) console.warn("Checkout confirmation delivery failed", response.status);
}

export function notifyCheckout(db: ReturnType<typeof checkoutDb>, attendeeId: number, transaction = "", confirmed = false) {
    EdgeRuntime.waitUntil(sendNotice(db, attendeeId, transaction, confirmed).catch(() => {
        console.warn("Checkout confirmation delivery failed");
    }));
}
