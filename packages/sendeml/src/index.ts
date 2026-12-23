#!/usr/bin/env -S node --no-warnings

import { Command, InvalidArgumentError } from "commander";

import packageJson from "$/package.json" with { type: "json" };

import { getSmtpOptions } from "./smtp.js";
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

/** Before anything is sent, so that a wrong setting does not look like a refusal. */
function checkSettings() {
    try {
        getSmtpOptions();
    } catch (err: any) {
        console.error(err.message);
        process.exit(2);
    }
}

program.name(name).description(description).version(version);

program
    .command("ping")
    .description("Test SMTP server by sending a generated message")
    .requiredOption("-s, --sender <sender>", "sender address", "sender@example.com")
    .requiredOption("-r, --rcpt <rcpt>", "recipient address", "recipient@example.com")
    .option("--subject <subject>", "Subject", "Hallar nisek?")
    .option("--text <text>", "Text", "Test Message")
    .option("--debug", "Show debug output for SMTP conversation")
    .hook("preAction", checkSettings)
    .action(actionPing);

program
    .command("send")
    .description("Send eml file")
    .requiredOption("-s, --sender <sender>", "sender address", "sender@example.com")
    .requiredOption("-r, --rcpt <rcpt>", "recipient address", "recipient@example.com")
    .requiredOption("-f, --file <file>", "eml file path")
    .option("--debug", "Show debug output for SMTP conversation")
    .hook("preAction", checkSettings)
    .action(actionSend);

program
    .command("senddir")
    .description("Send eml files from a dir")
    .requiredOption("-s, --sender <sender>", "sender address", "sender@example.com")
    .requiredOption("-r, --rcpt <rcpt>", "recipient address", "recipient@example.com")
    .requiredOption("-d, --dir <dir>", "directory with eml files")
    .requiredOption("-m, --moveDest <dir>", "directory where to move sent files")
    .option("--max <max>", "Send first <max> amount of emails", parseMax)
    .option("--debug", "Show debug output for SMTP conversation")
    .hook("preAction", checkSettings)
    .action(actionSendDir);

program
    .command("hsenddir")
    .description("Send eml files from a Haraka Queue dir")
    .requiredOption("-d, --dir <dir>", "Haraka Queue dir")
    .requiredOption("-m, --moveDest <dir>", "directory where to move sent files")
    .option("--max <max>", "Send first <max> amount of emails", parseMax)
    .option("--debug", "Show debug output for SMTP conversation")
    .hook("preAction", checkSettings)
    .action(actionHSendDir);

program
    .command("hview")
    .description("View file from Haraka Queue dir")
    .requiredOption("-f, --file <path>", "Haraka Queue item")
    .action(actionHView);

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
