import fs from "node:fs";
import { parseArgs } from "node:util";

/** Something the user has to fix; nothing was changed yet. */
export class UsageError extends Error {}

export const USAGE = `Usage: ctl-ufw [options] <file.json>

Allow the ports listed in the file, block all other incoming traffic and
enable ufw. The file is a JSON array of port numbers, such as [22, 443].

Options:
  -y, --yes    do not ask for confirmation
  --force      go ahead even if that cuts off the SSH session in use
  -h, --help   show this help
`;

export type Options = { file: string; yes: boolean; force: boolean };

/** The parsed command line, or null when only the help was asked for. */
export function parseCommandLine(args: string[]): Options | null {
    let parsed;

    try {
        parsed = parseArgs({
            args,
            allowPositionals: true,
            options: {
                yes: { type: "boolean", short: "y", default: false },
                force: { type: "boolean", default: false },
                help: { type: "boolean", short: "h", default: false },
            },
        });
    } catch (err) {
        throw new UsageError((err as Error).message);
    }

    const { values, positionals } = parsed;

    if (values.help) {
        return null;
    }

    if (positionals.length !== 1) {
        throw new UsageError("Policy filename is required, for example: ctl-ufw fw.json");
    }

    return { file: positionals[0], yes: values.yes, force: values.force };
}

/** The ports in a policy file. An empty list would block everything, so it is refused. */
export function parsePolicy(text: string): number[] {
    let policy: unknown;

    try {
        policy = JSON.parse(text);
    } catch {
        throw new UsageError("The policy is not valid JSON");
    }

    if (!Array.isArray(policy)) {
        throw new UsageError("The policy must be a JSON array of port numbers");
    }

    if (policy.length === 0) {
        throw new UsageError("The policy lists no ports, which would block all incoming traffic");
    }

    for (const port of policy) {
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            throw new UsageError(`Not a port number from 1 to 65535: ${JSON.stringify(port)}`);
        }
    }

    return [...new Set<number>(policy)];
}

/** Commands to run, in this order. The ports are open before anything is blocked. */
export function plan(ports: number[]): string[][] {
    return [
        ["apt-get", "install", "-y", "ufw"],
        ...ports.map((port) => ["ufw", "allow", String(port)]),
        ["ufw", "default", "deny"],
        // ufw asks a question here when it is used over SSH. It has been
        // answered by then: see sshPort() and the confirmation.
        ["ufw", "--force", "enable"],
        ["ufw", "version"],
        ["ufw", "status"],
    ];
}

/**
 * The server port of the SSH session this runs in, or null outside of one.
 *
 * sudo removes SSH_CONNECTION from the environment, so the processes that led
 * here are asked as well: the shell that sudo was typed into still has it.
 */
export function sshPort(env = process.env, pid = process.pid, proc = "/proc"): number | null {
    let connection = env.SSH_CONNECTION;

    while (!connection && pid > 1) {
        try {
            const variables = fs.readFileSync(`${proc}/${pid}/environ`, "utf8").split("\0");
            connection = variables.find((v) => v.startsWith("SSH_CONNECTION="))?.slice(15);
        } catch {
            // Gone, or not ours to read.
        }

        try {
            const status = fs.readFileSync(`${proc}/${pid}/status`, "utf8");
            pid = Number(/^PPid:\s*(\d+)/m.exec(status)?.[1] ?? 0);
        } catch {
            break;
        }
    }

    // client address, client port, server address, server port
    const port = Number(connection?.trim().split(/\s+/)[3]);
    return Number.isInteger(port) && port > 0 ? port : null;
}

export type Io = {
    isRoot: boolean;
    sshPort: number | null;
    /** Ask for confirmation; null when there is nobody to ask. */
    confirm: ((question: string) => Promise<boolean>) | null;
    run(command: string[]): Promise<void>;
    log(message: string): void;
};

/** Returns false if the user said no. */
export async function apply(ports: number[], options: Omit<Options, "file">, io: Io): Promise<boolean> {
    if (!io.isRoot) {
        throw new UsageError("This program must be run via sudo");
    }

    if (io.sshPort !== null && !ports.includes(io.sshPort) && !options.force) {
        throw new UsageError(
            `You are connected over SSH on port ${io.sshPort}, which the policy does not list. ` +
                "You would lock yourself out. Add the port, or pass --force."
        );
    }

    io.log(`Ports to allow: ${ports.join(", ")}`);
    io.log("All other incoming traffic will be blocked.");

    if (!ports.includes(22) && io.sshPort === null) {
        io.log("Port 22 (SSH) is not in the list.");
    }

    if (!options.yes) {
        if (!io.confirm) {
            throw new UsageError("There is no terminal to ask for confirmation; pass --yes");
        }

        if (!(await io.confirm("Go ahead? [y/N] "))) {
            return false;
        }
    }

    for (const command of plan(ports)) {
        await io.run(command);
    }

    return true;
}
