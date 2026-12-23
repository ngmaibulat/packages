import addressparser from "nodemailer/lib/addressparser";
import MailComposer from "nodemailer/lib/mail-composer";

export type Address = { name: string; address: string };

export type Message = {
    from: Address[];
    to?: Address[];
    cc?: Address[];
    replyTo?: Address[];
    subject?: string;
    text: string;
    html?: string;
    headers?: Record<string, string>;
    attachments?: { filename: string; content: Buffer; contentType: string }[];
};

/** Every address in a header value, those inside a group included. */
export function parseAddresses(value: string): Address[] {
    return addressparser(value, { flatten: true }).map(({ name, address }) => ({
        name: name ?? "",
        address: address ?? "",
    }));
}

/**
 * The message as bytes. Each value is encoded on its own, so none of them can
 * add a header.
 */
export async function compose(message: Message): Promise<Buffer> {
    // Nothing in a message may make this read a file or a URL.
    return new MailComposer({ ...message, disableFileAccess: true, disableUrlAccess: true }).compile().build();
}
