import "./env.js";

import fs from "node:fs";
import path from "node:path";
import winston from "winston";

import { printableLine } from "./utils/printable.js";

export const logDir = process.env.LOG_DIR || "./log";
const logLevel = process.env.LOG_LEVEL || "info";
const pathAll = path.resolve(logDir, "all.log");
const pathErr = path.resolve(logDir, "error.log");

const defaultFormat = winston.format.combine(winston.format.timestamp(), winston.format.json());

/** JSON leaves the 8-bit control characters as they are, and a terminal may obey them. */
const forScreen = winston.format((info) => {
    const message = Symbol.for("message");
    info[message] = printableLine(String(info[message]));
    return info;
});

const cliJsonFormat = winston.format.combine(
    winston.format.prettyPrint({ depth: 4, colorize: true }),
    winston.format.timestamp(),
    winston.format.json(),
    forScreen()
);

const cliFormat = winston.format.combine(
    winston.format.timestamp(),
    winston.format.colorize(),
    winston.format.cli(),
    winston.format.printf((info) => {
        return `${info.timestamp} ${info.level}: ${info.message}`;
    })
);

/** The files, or none if they cannot be written: that must not stop the mail. */
function fileTransports() {
    try {
        fs.mkdirSync(path.resolve(logDir), { recursive: true });

        return [
            //
            // - Write all logs with importance level of `error` or less to `error.log`
            // - Write all logs with importance level of `info` or less to `combined.log`
            //
            new winston.transports.File({ filename: pathErr, level: "error" }),
            new winston.transports.File({ filename: pathAll }),
        ];
    } catch (err: any) {
        console.error(`No logs are written: ${err.message}`);
        return [new winston.transports.Console({ silent: true })];
    }
}

function create(): winston.Logger {
    const logger = winston.createLogger({
        level: logLevel,
        // format: winston.format.json(),
        format: defaultFormat,
        // defaultMeta: { service: "user-service" },
        transports: fileTransports(),
    });

    // A file that cannot be opened is reported here, once for each file.
    let reported = false;

    logger.on("error", (err) => {
        if (!reported) {
            reported = true;
            console.error(`No logs are written: ${err.message}`);
        }
    });

    //
    // If we're not in production then log to the `console` with the format:
    // `${info.level}: ${info.message} JSON.stringify({ ...rest }) `
    //
    if (process.env.LOG_CLI) {
        const transport = new winston.transports.Console({
            level: "debug",
            format: cliJsonFormat,
        });

        logger.add(transport);
    }

    return logger;
}

let created: winston.Logger | undefined;

/** Opens the files with the first entry, so that a command that logs nothing leaves no directory behind. */
export const logger = {
    info: (entry: any) => void (created ??= create()).info(entry),
    error: (entry: any) => void (created ??= create()).error(entry),
};

// winston.add(winston.transports.Console, {'timestamp':true,'colorize':true);
