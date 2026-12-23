#!/usr/bin/env -S node --no-warnings

import { existsSync, readFileSync } from "node:fs";
import { DBLog } from "@/logging/dblog";
import { getLogDir } from "@/logging/logging";

// Exit codes: 0 shown, 1 there is nothing to show, 2 wrong use.
const [arg = ""] = process.argv.slice(2);

if (!/^\d+$/.test(arg)) {
    console.error("Usage: output <logid>");
    process.exit(2);
}

const id = Number(arg);

const logDir = await getLogDir();
const db = new DBLog(logDir);

const row = db.getOne(id);

if (!row) {
    console.error("Log entry not found:", id);
    process.exit(1);
}

const outputFile = row.output;
const outputPath = `${logDir}/${outputFile}`;

if (!existsSync(outputPath)) {
    console.error("Output file not found:", outputPath);
    process.exit(1);
}

try {
    const content = readFileSync(outputPath, "utf8");
    console.log(content);
} catch (error) {
    console.error("Error reading output file:", error);
    process.exit(1);
}
