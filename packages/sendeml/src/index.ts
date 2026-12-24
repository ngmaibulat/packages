#!/usr/bin/env -S node --no-warnings

import { Command, InvalidArgumentError, Option } from "commander";

import packageJson from "$/package.json" with { type: "json" };

import { parseEnvelope } from "./template/compose.js";
import { loadSettings } from "./settings.js";
import { actionGen } from "./actions/gen.js";
import { actionGenTest } from "./actions/genTest.js";
import { actionLs } from "./actions/ls.js";
import { actionHView } from "./actions/hview.js";
import { actionHSendDir } from "./actions/hsenddir.js";
import { actionSendDir } from "./actions/senddir.js";
import { actionPing } from "./actions/ping.js";
import { actionSend } from "./actions/send.js";

const program = new Command();

// 1 means a message was not sent, so a mistyped option has to be something else.
// Set before the subcommands exist, because that is when they inherit it.
program.exitOverride((err) => process.exit(err.exitCode === 0 ? 0 : 2));

const name = "sendeml";
const description = "Send raw eml files to SMTP server specified via env vars or .env file";
const version = packageJson.version;

function parseMax(value: string): number {
    if (!/^\d+$/.test(value)) {
        throw new InvalidArgumentError("Not a whole number.");
    }
    return Number(value);
}

const headerRcpt = new Option(
    "--headerRcpt",
    "take the recipients from To, Cc and Bcc of the message, and remove Bcc"
).conflicts("rcpt");

const DEFAULT_RCPT = ["recipient@example.com"];

function parseAddressOption(value: string): string[] {
    try {
        return parseEnvelope(value);
    } catch (err: any) {
        throw new InvalidArgumentError(err.message);
    }
}

/** "" is the empty sender of a bounce. */
function parseSender(value: string): string {
    const addresses = parseAddressOption(value);

    if (addresses.length > 1 || (addresses.length === 0 && value !== "")) {
        throw new InvalidArgumentError("Not a single address.");
    }

    return addresses[0] ?? "";
}

/** Commander passes the default as `previous` the first time, if there is one. */
function addRcpt(value: string, previous: string[] = []): string[] {
    const addresses = parseAddressOption(value);

    if (addresses.length === 0) {
        throw new InvalidArgumentError("Not an address.");
    }

    return previous === DEFAULT_RCPT ? addresses : [...previous, ...addresses];
}

/** No default: mail for someone else's address would look like success. */
function checkRcpt(_this: Command, command: Command) {
    const { rcpt, headerRcpt } = command.opts();

    if (!rcpt && !headerRcpt) {
        console.error("Give the recipients with -r <rcpt>, or --headerRcpt to take them from the message");
        process.exit(2);
    }
}

/** Before anything is sent, so that a wrong setting does not look like a refusal. */
function checkSettings(_this: Command, command: Command) {
    try {
        command.setOptionValue("settings", loadSettings(command.opts().profile));
    } catch (err: any) {
        console.error(err.message);
        process.exit(2);
    }
}

program.name(name).description(description).version(version);

program
    .command("ping")
    .description("Test SMTP server by sending a generated message")
    .requiredOption("-s, --sender <sender>", "sender address", parseSender, "sender@example.com")
    .requiredOption("-r, --rcpt <rcpt>", "recipient address, can be repeated", addRcpt, DEFAULT_RCPT)
    .option("--subject <subject>", "Subject", "Hallar nisek?")
    .option("--text <text>", "Text", "Test Message")
    .option("--profile <name>", "use the settings of this profile in ~/.sendeml.json")
    .option("--debug", "Show debug output for SMTP conversation")
    .hook("preAction", checkSettings)
    .action(actionPing);

program
    .command("send")
    .description("Send eml file")
    .requiredOption("-s, --sender <sender>", "sender address", parseSender)
    .option("-r, --rcpt <rcpt>", "recipient address, can be repeated", addRcpt)
    .addOption(headerRcpt)
    .requiredOption("-f, --file <file>", "eml file path, or - for standard input")
    .option("--profile <name>", "use the settings of this profile in ~/.sendeml.json")
    .option("--debug", "Show debug output for SMTP conversation")
    .hook("preAction", checkRcpt)
    .hook("preAction", checkSettings)
    .action(actionSend);

program
    .command("senddir")
    .description("Send eml files from a dir")
    .requiredOption("-s, --sender <sender>", "sender address", parseSender)
    .option("-r, --rcpt <rcpt>", "recipient address, can be repeated", addRcpt)
    .addOption(headerRcpt)
    .requiredOption("-d, --dir <dir>", "directory with eml files")
    .requiredOption("-m, --moveDest <dir>", "directory where to move sent files")
    .option("--failDest <dir>", "directory where to move files that were refused for good")
    .option("--max <max>", "stop after <max> messages were sent", parseMax)
    .option("--profile <name>", "use the settings of this profile in ~/.sendeml.json")
    .option("--debug", "Show debug output for SMTP conversation")
    .hook("preAction", checkRcpt)
    .hook("preAction", checkSettings)
    .action(actionSendDir);

program
    .command("hsenddir")
    .description("Send eml files from a Haraka Queue dir")
    .requiredOption("-d, --dir <dir>", "Haraka Queue dir")
    .requiredOption("-m, --moveDest <dir>", "directory where to move sent files")
    .option("--failDest <dir>", "directory where to move files that were refused for good")
    .option("--max <max>", "stop after <max> messages were sent", parseMax)
    .option("--profile <name>", "use the settings of this profile in ~/.sendeml.json")
    .option("--debug", "Show debug output for SMTP conversation")
    .hook("preAction", checkSettings)
    .action(actionHSendDir);

program
    .command("hview")
    .description("View file from Haraka Queue dir")
    .requiredOption("-f, --file <path>", "Haraka Queue item")
    .action(actionHView);

program
    .command("gen")
    .description("Write one eml file for each row of data, from a template")
    .requiredOption("-t, --template <file>", "headers, an empty line, and the text")
    .option("--html <file>", "template of the HTML part")
    .option("-j, --json <file>", "data: a JSON array of objects")
    .option("--sqlite <file>", "data: a SQLite database, read with --query")
    .option("--query <sql>", "a single SELECT")
    .requiredOption("-o, --out <dir>", "empty directory for the files")
    .action(actionGen);

program
    .command("gen-test")
    .description("Write labelled messages that test your own mail filters. Sends nothing.")
    .option("--eicar", "the antivirus test file, which is harmless")
    .option("--gtube", "the spam filter test string")
    .option("--phishtank", "known phishing URLs, unusable unless --live-urls (needs PHISHTANK_APP_KEY)")
    .option("--live-urls", "write working phishing URLs")
    .option("--malshare", "hashes of known malware (needs MALSHARE_API_KEY)")
    .option("--live-samples", "attach the malware itself, for an isolated lab")
    .option("--count <n>", "how many messages from each feed", parseMax, 10)
    .option("-s, --sender <sender>", "From address in the messages", "sender@example.com")
    .option("-r, --rcpt <rcpt>", "To address in the messages", "recipient@example.com")
    .requiredOption("-o, --out <dir>", "empty directory for the files")
    .action((options) => actionGenTest(options));

program
    .command("ls")
    .description("List eml files in a dir")
    .requiredOption("-d, --dir <dir>", "dir")
    .action(actionLs);

try {
    await program.parseAsync();
} catch (err: any) {
    console.error(err.message);
    process.exitCode = 1;
}
