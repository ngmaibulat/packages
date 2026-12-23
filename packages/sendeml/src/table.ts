import cliTable from "cli-table3";
import color from "@colors/colors";
import type { AddressObject, ParsedMail } from "mailparser";

/** The first address of a header, or "" for an empty one or a group such as undisclosed-recipients. */
function firstAddress(header?: AddressObject | AddressObject[]): string {
    const first = Array.isArray(header) ? header[0] : header;
    return first?.value[0]?.address ?? "";
}

export function tableEmails(data: ParsedMail[]): string {
    const table = new cliTable({
        head: [
            color.green("Date"),
            color.green("From"),
            color.green("To"),
            color.green("Subject"),
            color.green("Attach#"),
        ],
        colWidths: [36, 40, 25, 40, 10],
    });

    for (const row of data) {
        const attachCount = row.attachments.length;
        const from = firstAddress(row.from);
        const to = firstAddress(row.to);

        const arr = [
            color.green(row.date?.toString() || ""),
            color.yellow(from),
            color.yellow(to),
            color.yellow(row.subject || ""),
            color.yellow(attachCount.toString()),
        ];
        table.push(arr);
    }

    return table.toString();
}
