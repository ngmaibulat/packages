const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

/** npx passes on a Ctrl-C that the terminal has already sent to this process. */
const SAME_KEYPRESS_MS = 500;

/**
 * Until `restore` is called, the first signal only sets `requested`, so that a
 * message being sent can be finished and moved. A second one ends the process.
 */
export function holdSignals() {
    let first: number | undefined;

    const onSignal = (signal: NodeJS.Signals) => {
        if (first === undefined) {
            first = performance.now();
            console.error("Stopping after the current message. Repeat to stop at once: it may then be sent twice.");
        } else if (performance.now() - first > SAME_KEYPRESS_MS) {
            restore();
            process.kill(process.pid, signal);
        }
    };

    const restore = () => {
        for (const signal of SIGNALS) {
            process.off(signal, onSignal);
        }
    };

    for (const signal of SIGNALS) {
        process.on(signal, onSignal);
    }

    return { requested: () => first !== undefined, restore };
}
