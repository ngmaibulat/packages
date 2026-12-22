import * as pty from "@lydell/node-pty";

/** Device Status Report: "where is the cursor?" */
const DSR = "\x1B[6n";

type exitData = {
    exitCode: number;
    signal?: number | undefined;
};

export class VT {
    name: string;
    cols: number;
    rows: number;
    cwd: string;
    env: NodeJS.ProcessEnv;
    ptyProcess: pty.IPty | null = null;
    buffer: string[] = [];
    running = false;
    private held = "";
    exitCode = 0;
    exitSignal = 0;

    constructor(
        name = "xterm-color",
        cols = 80,
        rows = 40,
        cwd = process.cwd(),
        env = process.env
    ) {
        this.name = name;
        this.cols = cols;
        this.rows = rows;
        this.cwd = cwd || ".";
        this.env = env;
    }

    /**
     * Run a command to its end.
     *
     * `onText` gets the output as it arrives, without cursor queries, which are
     * answered here. `onRaw` gets everything: pass it when a real terminal shows
     * the output and its replies come back through write().
     */
    spawn(
        cmd: string,
        args: string[],
        onText?: (data: string) => void,
        onRaw?: (data: string) => void
    ) {
        this.running = true;

        return new Promise<void>((resolve, reject) => {
            try {
                this.ptyProcess = pty.spawn(cmd, args, {
                    name: this.name,
                    cols: this.cols,
                    rows: this.rows,
                    cwd: this.cwd,
                    env: this.env,
                });

                const keep = (data: string) => {
                    if (!data) return;
                    this.buffer.push(data);
                    onText?.(data);
                };

                this.ptyProcess.onData((data) => {
                    onRaw?.(data);

                    // Programs such as `glow` ask for the cursor position and
                    // wait for an answer that node-pty never gives. The query
                    // is not output, so it is cut out of the text around it.
                    const parts = (this.held + data).split(DSR);
                    this.held = "";

                    if (!onRaw && parts.length > 1) {
                        this.write("\x1B[1;1R".repeat(parts.length - 1));
                    }

                    // A query can be split between two reads.
                    const last = parts.length - 1;
                    for (let size = DSR.length - 1; size > 0; size--) {
                        if (parts[last].endsWith(DSR.slice(0, size))) {
                            this.held = parts[last].slice(-size);
                            parts[last] = parts[last].slice(0, -size);
                            break;
                        }
                    }

                    keep(parts.join(""));
                });

                this.ptyProcess.onExit((e: exitData) => {
                    keep(this.held);
                    this.held = "";
                    this.exitSignal = e.signal || 0;
                    // node-pty reports 0 for a killed process.
                    this.exitCode = this.exitSignal ? 128 + this.exitSignal : e.exitCode;
                    this.running = false;
                    resolve();
                });
            } catch (error) {
                reject(error);
            }
        });
    }

    /** Type into the command's terminal. */
    write(data: string) {
        if (this.running) this.ptyProcess?.write(data);
    }

    resize(cols: number, rows: number) {
        if (this.running && cols > 0 && rows > 0) this.ptyProcess?.resize(cols, rows);
    }

    /** Signal the command and whatever it started, as Ctrl+C in a terminal does. */
    kill(signal: NodeJS.Signals) {
        const pid = this.ptyProcess?.pid;
        if (!this.running || !pid) return;

        try {
            process.kill(-pid, signal);
        } catch {
            // Already gone; onExit follows.
        }
    }

    output() {
        const out = this.buffer.join("");
        return out;
    }

    sleep(ms: number) {
        return new Promise((resolve, reject) => {
            setTimeout(resolve, ms);
        });
    }
}
