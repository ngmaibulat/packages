/**
 * Why a message was not sent.
 *
 * - `server`: the server cannot be used, so every other message would fail too
 * - `lost`: the connection ended; only another attempt to connect tells whether
 *   that is the server or this one message
 * - `temporary`: refused for now
 * - `permanent`: refused for good
 * - `sender`: the same, but because of the sender and not the message
 */
export type FailureKind = "server" | "lost" | "temporary" | "permanent" | "sender";

const SERVER = ["EDNS", "ETLS", "EREQUIRETLS", "EAUTH", "ENOAUTH", "ECONFIG", "EPROXY"];
const LOST = ["ECONNECTION", "ESOCKET", "ETIMEDOUT", "EPROTOCOL"];

/** Login or encryption required: about the settings, whichever command it answers. */
const NOT_ALLOWED = [530, 534, 535, 538];

/** 503 says that the session was in the wrong state, not that the message is bad. */
function isPermanent(responseCode: number): boolean {
    return responseCode >= 500 && responseCode !== 503;
}

/** `err` is what nodemailer throws. */
export function classify(err: any): FailureKind {
    // `code` first: a failed STARTTLS has a 5xx responseCode as well.
    if (SERVER.includes(err.code) || err.syscall === "connect" || NOT_ALLOWED.includes(err.responseCode)) {
        return "server";
    }

    if (LOST.includes(err.code) || err.responseCode === 421) {
        return "lost";
    }

    if (err.code !== "EENVELOPE" && err.code !== "EMESSAGE") {
        return "temporary";
    }

    // nodemailer itself refuses a sender with <, > or a line break.
    if (err.command === "API" && /^Invalid sender/.test(err.message)) {
        return "sender";
    }

    // 552 answers the size, which is sent along with the sender.
    if (err.command === "MAIL FROM" && isPermanent(err.responseCode) && err.responseCode !== 552) {
        return "sender";
    }

    // One answer for each recipient if all were refused. Without any answer,
    // nodemailer itself found an invalid address or a message that is too large.
    const refused: any[] = err.rejectedErrors?.length ? err.rejectedErrors : [err];
    const codes = refused.map((item) => item.responseCode).filter(Boolean);
    return codes.every(isPermanent) ? "permanent" : "temporary";
}
