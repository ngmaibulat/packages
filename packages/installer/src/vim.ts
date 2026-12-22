import fs from "node:fs";
import path from "node:path";

const NUMBERS = "set nu";

/**
 * Put a fresh clone in place of `~/.vim_runtime`. The old directory and
 * `~/.vimrc`, which the vimrc installer overwrites, are kept as backups, and
 * the user's own `my_configs.vim` moves over. Returns the backups.
 */
export function replaceRuntime(home: string, fresh: string, stamp = timestamp()): string[] {
    const runtime = path.join(home, ".vim_runtime");
    const vimrc = path.join(home, ".vimrc");
    const backups: string[] = [];

    if (fs.existsSync(vimrc)) {
        const backup = `${vimrc}.bak-${stamp}`;
        fs.copyFileSync(vimrc, backup);
        backups.push(backup);
    }

    let mine = "";

    if (fs.existsSync(runtime)) {
        const configs = path.join(runtime, "my_configs.vim");
        mine = fs.existsSync(configs) ? fs.readFileSync(configs, "utf8") : "";

        const backup = `${runtime}.bak-${stamp}`;
        fs.renameSync(runtime, backup);
        backups.push(backup);
    }

    fs.renameSync(fresh, runtime);

    if (!mine.split("\n").includes(NUMBERS)) {
        mine += `${mine && !mine.endsWith("\n") ? "\n" : ""}${NUMBERS}\n`;
    }
    fs.writeFileSync(path.join(runtime, "my_configs.vim"), mine);

    return backups;
}

function timestamp() {
    return new Date().toISOString().replace(/\D/g, "").slice(0, 14);
}
