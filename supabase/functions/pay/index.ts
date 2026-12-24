import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { checkoutDb, checkoutStatus, cors, json, notifyCheckout, readCheckoutBody } from "../_shared/checkout.ts";
import { dcmReference, newToken, tokenHash, tokenPattern } from "../_shared/dcm.mjs";

const networks = new Map([["300591", "mtn"], ["300592", "airteltigo"], ["300594", "vodafone"]]);

Deno.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    const reply = (body: object, status = 200) => json(body, status, cors);
    if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);

    let body;
    try {
        body = await readCheckoutBody(req);
    } catch {
        return reply({ error: "Invalid checkout details." }, 400);
    }
    const name = typeof body.full_name === "string" ? body.full_name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone : "";
    const network = networks.get(body.network);
    const wantsPrompt = body.mode === "full" || body.mode === "part";
    if (typeof body.token !== "string" || !tokenPattern.test(body.token)
        || !Number.isSafeInteger(body.event_id) || body.event_id < 1
        || (body.tier_id != null && (!Number.isSafeInteger(body.tier_id) || body.tier_id < 1))
        || !Number.isInteger(body.quantity) || body.quantity < 1 || body.quantity > 10
        || name.length < 2 || name.length > 200 || email.length > 254
        || !/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(email) || !/^\+\d{10,15}$/.test(phone)
        || !Number.isSafeInteger(body.expected_pesewas) || body.expected_pesewas < 0
        || (!wantsPrompt && body.mode !== "later")
        || (body.mode === "part" && (!Number.isSafeInteger(body.part_pesewas) || body.part_pesewas < 1))) {
        return reply({ error: "Check your booking details and try again." }, 400);
    }

    try {
        const db = checkoutDb();
        const hash = await tokenHash(body.token);
        const callbackToken = newToken();
        const callbackHash = await tokenHash(callbackToken);
        const partner = Deno.env.get("DCM_PARTNER_CODE");
        const gateway = Deno.env.get("PAYMENT_API_URL");
        const { data: booking, error } = await db.rpc("create_guest_checkout", {
            p_token_hash: hash, p_callback_hash: callbackHash,
            p_event_id: body.event_id, p_tier_id: body.tier_id ?? null,
            p_name: name, p_email: email, p_phone: phone, p_quantity: body.quantity, p_mode: body.mode,
            p_expected_pesewas: body.expected_pesewas,
            p_part_pesewas: body.mode === "part" ? body.part_pesewas : null,
            p_network: network ?? null, p_partner: gateway ? partner ?? null : null,
        });
        if (error?.code === "22023") return reply({ error: error.message }, 400);
        if (error) throw error;

        if (booking.created && booking.payment_id) {
            // DCM must deliver to the exact HTTPS callback URL for this attempt.
            const callbackUrl = new URL("/functions/v1/payment-callback", Deno.env.get("SUPABASE_URL")!);
            callbackUrl.searchParams.set("token", callbackToken);
            let gatewayPayload;
            try {
                const response = await fetch(gateway!, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", "x-partner-code": partner! },
                    body: JSON.stringify({
                        accountNumber: phone.slice(1),
                        amount: Number(booking.amount).toFixed(2),
                        narration: String(booking.title).replace(/[^\w\s-]/g, "").slice(0, 30) || "Event Payment",
                        network, partnerCode: partner, callbackUrl: callbackUrl.href,
                    }),
                    signal: AbortSignal.timeout(20_000),
                });
                gatewayPayload = await response.json();
                const decline = String(gatewayPayload?.data?.collection?.data?.status ?? "") === "-200";
                const reference = response.ok && !decline ? dcmReference(gatewayPayload) : null;
                if (decline || reference) {
                    const { data: result, error: bindError } = await db.rpc("record_guest_dcm_payment", {
                        p_callback_hash: callbackHash, p_action: decline ? "reject" : "bind",
                        p_reference: reference, p_status: null, p_amount: null,
                    });
                    if (bindError) throw bindError;
                    if (result.outcome === "settled") {
                        notifyCheckout(db, result.attendee_id, result.reference, result.fully_paid);
                    }
                }
            } catch {
                // An unknown upstream result may still have prompted the customer.
                // Retain the attempt so a retry cannot start a second payment.
                console.warn("Checkout gateway result could not be recorded");
            }
        }

        const status = await checkoutStatus(db, hash);
        if (!status) throw new Error("Checkout unavailable");
        if (booking.created && !booking.payment_id) {
            notifyCheckout(db, booking.attendee_id, "", status.status === "free");
        }
        return reply(status);
    } catch {
        console.error("Guest checkout could not be processed");
        return reply({ error: "We couldn’t confirm whether your booking was saved." }, 503);
    }
});
