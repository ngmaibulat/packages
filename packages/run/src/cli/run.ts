#!/usr/bin/env -S node --no-warnings

import { statSync } from "node:fs";
import { Command, InvalidArgumentError } from "commander";
import { FSMonitor, type FSMonitorEvent } from "@/fsmonitor";
import { execute, runMultiple, runForever } from "@/lib";
import { getLogDir } from "@/logging/logging";
import { getExtensions, getEvents, getPause, getRuns, replaceArgs } from "@/cli/args";
import type { Events } from "@/cli/args";

import packageJson from "$/package.json" with { type: "json" };

interface ProgramOptions {
    envFile?: string;
    clean?: boolean;
    debug?: boolean;
    logs?: boolean;
    runs?: number;
    pause?: number;
    monpath?: string;
    monext?: string;
    monevents?: string;
}

/** `run` was called wrongly, as opposed to the command having failed. */
const USAGE_ERROR = 2;

function fail(message: string): never {
    console.error(message);
    process.exit(USAGE_ERROR);
}

/** An option parser that reports what the function throws. */
function parser<T>(parse: (value: string) => T) {
    return (value: string) => {
        try {
            return parse(value);
        } catch (error) {
            throw new InvalidArgumentError((error as Error).message);
        }
    };
}

function getEnvFile(options: ProgramOptions): string {
    if (!options.envFile) {
        return "";
    }

    const stats = statSync(options.envFile, { throwIfNoEntry: false });

    if (!stats) {
        fail(`Specified env file does not exist: ${options.envFile}`);
    }

    if (stats.isDirectory()) {
        fail(`Specified env file is a directory: ${options.envFile}`);
    }

    return options.envFile;
}

async function runStandard(exe: string, args: string[], options: ProgramOptions) {
    const { runs = 1, pause = 0, clean } = options;

    if (options.debug) {
        console.log("Options:", options);
        console.log("Executable:", exe);
        console.log("Arguments:", args);
        console.log("\n\n");
    }

    const envFile = getEnvFile(options);
    const input = { input: true };

    if (runs === 0) {
        return runForever(exe, args, clean, envFile, pause, input);
    }

    const codes = await runMultiple(exe, args, clean, envFile, runs, pause, input);
    // One failure among the repeats has to show, whichever run it was.
    return codes.filter((rc) => rc !== 0).at(-1) ?? 0;
}

function runMonitoring(exe: string, args: string[], options: ProgramOptions) {
    if (options.debug) {
        console.log("Options:", options);
        console.log("Executable:", exe);
        console.log("Arguments:", args);

        console.log("Monitoring path:", options.monpath);
        console.log("Monitoring ext:", options.monext || "all");
        console.log("Monitoring events:", options.monevents || "all");

        console.log("\n\n");
    }

    const envFile = getEnvFile(options);
    const path = options.monpath || ".";
    const extensions = getExtensions(options.monext);
    const awaitWriteFinish = true;

    let events: Events[];

    try {
        events = getEvents(options.monevents);
    } catch (error) {
        fail((error as Error).message);
    }

    const monitor = new FSMonitor(path, extensions, awaitWriteFinish);
    let active = 0;
    let stopping = false;

    // Events can overlap, so each command's output is printed in one piece when
    // it ends, and none of them gets the keyboard.
    const start = async (nargs: string[]) => {
        active++;

        try {
            const { interrupted } = await execute(exe, nargs, options.clean, envFile, { live: false });
            stopping ||= interrupted;
        } catch (error) {
            console.error((error as Error).message);
        }

        active--;

        // The signal went to the commands first, so that they are all logged.
        if (stopping && active === 0) {
            process.exit(130);
        }
    };

    if (events.includes("all")) {
        monitor.setAllHandler((event, path, stats) => {
            const nargs = replaceArgs(args, path, stats);

            const msg = `\nevent: ${event} on path: ${path}, running: ${exe} with args: ${nargs}`;
            console.log(msg);

            void start(nargs);
        });
    } else {
        const handle = (event: FSMonitorEvent, label: string) => {
            monitor.on(event, (path, stats) => {
                console.log(`${label} Event: ${path}`);
                void start(replaceArgs(args, path, stats));
            });
        };

        if (events.includes("create")) handle("add", "Create");
        if (events.includes("change")) handle("change", "Change");
        if (events.includes("delete")) handle("unlink", "Delete");
    }

    monitor.watch();
}

async function main() {
    const program = new Command();
    const desc = "Run programs with environment variables preloaded from file";

    program
        .name("run")
        .description(desc)
        .version(packageJson.version)
        .option("-l, --logs", "show log dir and exit")
        .option("-d, --debug", "output extra debugging")
        .option("-e, --env-file <path>", "path to .env file")
        .option(
            "-c, --clean",
            "before loading .env file, clean all environment variables except PATH, HOME, SHELL",
        )
        .option("-r, --runs <count>", "run the command multiple times, 0 for ever", parser(getRuns))
        .option("-p, --pause <seconds>", "pause between runs", parser(getPause))
        .option(
            "--monpath <path>",
            "monitor path, run on fs change. --runs and --pause are ignored",
        )
        .option("--monext <ext>", "file extensions to monitor")
        .option("--monevents <events>", "event list: create,change,delete,all")
        .argument("[exe]", "executable to run")
        .argument("[args...]", "arguments for the executable")
        // Everything from the executable on belongs to it, `-l` included.
        .passThroughOptions()
        .exitOverride((err) => process.exit(err.exitCode === 0 ? 0 : USAGE_ERROR));

    program.parse(process.argv);
    const options = program.opts<ProgramOptions>();
    const [exe, ...args] = program.args;

    if (options.logs) {
        console.log(await getLogDir());
        return;
    }

    if (!exe) {
        fail("specify command to run");
    }

    if (options.monpath) {
        runMonitoring(exe, args, options);
        return;
    }

    // Explicitly, because an unread stdin would otherwise keep the process up.
    process.exit(await runStandard(exe, args, options));
}

main().catch((error) => fail((error as Error).message));
