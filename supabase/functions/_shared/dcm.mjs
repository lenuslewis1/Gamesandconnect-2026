export const tokenPattern = /^[a-f0-9]{64}$/;

function hex(bytes) {
    return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

export function newToken() {
    return hex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function tokenHash(token) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    return hex(new Uint8Array(digest));
}

export function dcmReference(payload, callback = false) {
    const collection = payload?.data?.collection?.data;
    const value = (callback ? payload?.transactionId : null) ?? payload?.collectionTransactionID ?? payload?.collectionTransactionId
        ?? collection?.transactionId ?? payload?.transactionId ?? payload?.transaction_id
        ?? payload?.reference ?? payload?.paymentId;
    if (typeof value !== "string" && !Number.isSafeInteger(value)) return null;
    const reference = String(value).trim();
    return reference.length > 0 && reference.length <= 128 ? reference : null;
}

export function dcmCallback(payload) {
    const collection = payload?.data?.collection?.data;
    const reference = dcmReference(payload, true);
    const status = String(collection?.status ?? payload?.status ?? "").trim().toLowerCase();
    const currency = collection?.currency ?? payload?.currency;
    const amount = collection?.amount ?? payload?.amount;
    if (!reference || (currency != null && String(currency).toUpperCase() !== "GHS")
        || (amount != null && !/^\d{1,10}(\.\d{1,2})?$/.test(String(amount)))) return null;

    let terminalStatus = null;
    if (["000", "success", "successful", "completed", "paid"].includes(status)) {
        terminalStatus = "completed";
    } else if (["-200", "failed", "declined", "cancelled", "canceled", "rejected"].includes(status)) {
        terminalStatus = "failed";
    }
    return { reference, status: terminalStatus, amount: amount == null ? null : Number(amount) };
}
