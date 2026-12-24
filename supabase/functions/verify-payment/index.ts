import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { checkoutDb, checkoutStatus, cors, json, readCheckoutBody } from "../_shared/checkout.ts";
import { tokenHash, tokenPattern } from "../_shared/dcm.mjs";

Deno.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    const reply = (body: object, status = 200) => json(body, status, cors);
    if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
    let body;
    try {
        body = await readCheckoutBody(req);
    } catch {
        return reply({ error: "Booking not found." }, 404);
    }
    if (typeof body.token !== "string" || !tokenPattern.test(body.token)) {
        return reply({ error: "Booking not found." }, 404);
    }

    try {
        const status = await checkoutStatus(checkoutDb(), await tokenHash(body.token));
        return status ? reply(status) : reply({ error: "Booking not found." }, 404);
    } catch {
        return reply({ error: "Payment status is temporarily unavailable." }, 503);
    }
});
