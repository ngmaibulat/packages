// Haraka Queueu Utils

import fs from "node:fs";
import path from "node:path";

import type { HQueueFile, QueueElement, HarakaMailAddr } from "./htypes.js";
import { tstampToDate, getTimeDiffSeconds, getTimeDiffHours } from "../utils/time.js";

export function parseFilename(filename: string): QueueElement {
    if (!filename) {
        throw new Error("No filename provided");
    }

    const basename = path.basename(filename);
    const p = basename.split("_");
    const timeArrival = parseInt(p[0]);
    const timeNext = parseInt(p[1]);

    const res: QueueElement = {
        dtArrival: tstampToDate(timeArrival),
        dtNextAttempt: tstampToDate(timeNext),
        attempts: +p[2],
        pid: +p[3],
        uniq: p[4],
        counter: +p[5],
        host: p[6],
        ageSeconds: getTimeDiffSeconds(timeArrival),
        ageHours: getTimeDiffHours(timeArrival),
    };

    return res;
}

function readLen(buff: Buffer): number {
    const len = buff.readUInt32BE();
    return len;
}

function readJson(buff: Buffer, len: number): HQueueFile {
    const newbuff = buff.subarray(4, len + 4);
    const strVal = newbuff.toString();
    const obj = JSON.parse(strVal);
    return obj as HQueueFile;
}

/**
 * Haraka stores a message as it goes over the wire, with a second dot on each
 * line that starts with one. nodemailer adds that dot itself.
 */
function readEml(buff: Buffer, len: number): Buffer {
    // latin1, so that no byte is lost.
    const stored = buff.toString("latin1", len + 4);
    return Buffer.from(stored.replace(/(^|\n)\.\./g, "$1."), "latin1");
}

/** "" for the empty sender of a bounce, and no "@" for a user without a host. */
function getAddr(addr: HarakaMailAddr): string {
    if (!addr.user) {
        return "";
    }
    return addr.host ? `${addr.user}@${addr.host}` : addr.user;
}

function getAddrList(addrs: HarakaMailAddr[]): string[] {
    const res: string[] = [];

    for (const item of addrs) {
        const rcpt = getAddr(item);
        if (!rcpt) {
            throw new Error("Empty recipient in the queue file");
        }
        res.push(rcpt);
    }

    return res;
}

export function readHQueueFile(file: string): HQueueFile {
    const data = fs.readFileSync(file);
    const ln = readLen(data);
    const obj = readJson(data, ln);

    obj.sender = getAddr(obj.mail_from);
    obj.recipients = getAddrList(obj.rcpt_to);

    obj.eml = readEml(data, ln);

    obj.dtQueue = new Date();
    obj.dtQueue.setTime(obj.queue_time);

    obj.filename = file;
    obj.fileinfo = parseFilename(file);

    return obj as HQueueFile;
}
