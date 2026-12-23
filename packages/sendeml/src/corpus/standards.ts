import type { TestContent } from "./message.js";

// In pieces, or an antivirus would remove this file from node_modules.
const EICAR = ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$", "EICAR-STANDARD-", "ANTIVIRUS-TEST-FILE!$H+H*"].join("");
const GTUBE = ["XJS*C4JDBQADN1.NSBN3*2IDNEN*", "GTUBE-STANDARD-", "ANTI-UBE-TEST-EMAIL*C.34X"].join("");

/** https://www.eicar.org/download-anti-malware-testfile/ */
export function eicar(): TestContent {
    return {
        reason: "eicar",
        title: "EICAR antivirus test file",
        text: "The attachment is the EICAR test file. It is harmless, and every antivirus reports it.",
        attachment: { filename: "eicar.com.txt", content: Buffer.from(EICAR), contentType: "text/plain" },
    };
}

/** https://spamassassin.apache.org/gtube/ */
export function gtube(): TestContent {
    return {
        reason: "gtube",
        title: "GTUBE spam filter test",
        text: `The next line is the GTUBE test string, which spam filters report.\n\n${GTUBE}`,
    };
}
