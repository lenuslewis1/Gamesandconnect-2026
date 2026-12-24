import assert from "node:assert/strict";
import test from "node:test";
import { dcmCallback, dcmReference, newToken, tokenHash, tokenPattern } from "../supabase/functions/_shared/dcm.mjs";

test("DCM initiation and callback use the matching transaction reference", () => {
    assert.equal(dcmReference({ collectionTransactionID: "matching-ref" }), "matching-ref");
    assert.deepEqual(dcmCallback({
        transactionId: "matching-ref", paymentId: "different-provider-id", status: "000",
    }), { reference: "matching-ref", status: "completed", amount: null });
});

test("DCM callback uses explicit status and validates optional amount and currency", () => {
    assert.deepEqual(dcmCallback({ transactionId: "ref", status: "-200", amount: "0.01", currency: "GHS" }),
        { reference: "ref", status: "failed", amount: 0.01 });
    assert.equal(dcmCallback({ transactionId: "ref", description: "success", status: "pending" }).status, null);
    assert.equal(dcmCallback({ transactionId: "ref", status: "000", amount: "-1" }), null);
    assert.equal(dcmCallback({ transactionId: "ref", status: "000", currency: "USD" }), null);
    assert.equal(dcmCallback({ registration_id: 123, status: "000" }), null);
});

test("checkout and DCM credentials use independent 256-bit tokens stored as hashes", async () => {
    const token = newToken();
    assert.match(token, tokenPattern);
    assert.notEqual(newToken(), token);
    const digest = await tokenHash(token);
    assert.match(digest, tokenPattern);
    assert.notEqual(digest, token);
    assert.equal(await tokenHash(token), digest);
});
