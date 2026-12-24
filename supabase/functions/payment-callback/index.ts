import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { checkoutDb, json, notifyCheckout, readCheckoutBody } from "../_shared/checkout.ts";
import { dcmCallback, tokenHash, tokenPattern } from "../_shared/dcm.mjs";

Deno.serve(async (req: Request) => {
    if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const token = new URL(req.url).searchParams.get("token");
    if (!token || !tokenPattern.test(token)) return json({ error: "Unauthorized." }, 401);

    let callback;
    try {
        callback = dcmCallback(await readCheckoutBody(req));
    } catch {
        return json({ error: "Invalid callback." }, 400);
    }
    if (!callback) return json({ error: "Invalid callback." }, 400);
    if (!callback.status) return json({ received: true });

    try {
        const db = checkoutDb();
        const { data, error } = await db.rpc("record_guest_dcm_payment", {
            p_callback_hash: await tokenHash(token), p_action: "callback",
            p_reference: callback.reference, p_status: callback.status, p_amount: callback.amount,
        });
        if (error) throw error;
        if (data.outcome === "unknown") return json({ error: "Unauthorized." }, 401);
        if (data.outcome === "mismatch") return json({ error: "Payment details do not match." }, 409);
        if (data.outcome === "settled") {
            notifyCheckout(db, data.attendee_id, data.reference, data.fully_paid);
        }
        return json({ received: true });
    } catch {
        console.error("DCM callback could not be recorded");
        return json({ error: "Callback temporarily unavailable." }, 503);
    }
});
