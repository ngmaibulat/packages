#!/usr/bin/env -S node --no-warnings

// The published bin runs under plain node, so zx's globals ($, chalk, echo,
// os, ...) have to be imported rather than supplied by the interpreter.
import "zx/globals";

// zx 8 defaults $.verbose to false. This script exists to show the output of
// the apt/systemctl/mysql commands it drives, which is what zx 7 did by default.
$.verbose = true;

import { deploy, StopError, type System } from "./deploy";
import { checkDatabaseName, isRoot } from "./utils";

function stop(message: string, code: number): never {
    console.error(chalk.red(message));
    process.exit(code);
}

const msg = "The script will deploy MySQL Server and set a random root password";

console.log("");
console.log(chalk.yellowBright(msg));
console.log(chalk.yellowBright(`Platform: ${os.platform()}`));
console.log("");

// Not zx's argv, which turns a name such as 007 into the number 7.
const [dbname] = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));

if (dbname === undefined) {
    console.log(chalk.greenBright("example: sudo npx i-ubuntu-mysql blogapp\n"));
    stop("Please specify database name to create", 2);
}

const problem = checkDatabaseName(dbname);

if (problem) {
    stop(problem, 2);
}

if (!isRoot()) {
    stop("This program must be run as root!", 2);
}

const system: System = {
    async hasServer() {
        const found = await $({ nothrow: true, quiet: true })`PATH=$PATH:/usr/sbin command -v mysqld mariadbd`;
        return found.stdout.trim() !== "";
    },

    async install() {
        await $`DEBIAN_FRONTEND=noninteractive apt-get install -y -qq mysql-server`;
        echo(``);

        await $`systemctl start mysql.service`;
        echo(``);

        await $`systemctl enable mysql.service`;
        echo(``);
    },

    async query(sql) {
        const result = await $({ nothrow: true, input: sql })`mysql --skip-column-names`;
        return result.exitCode === 0 ? result.stdout : null;
    },

    async execute(sql) {
        // Through stdin: a file would leave the passwords on disk, and an argument
        // would show them to every user in the process list.
        const result = await $({ nothrow: true, input: sql })`mysql`;

        if (result.exitCode !== 0) {
            throw new Error(result.stderr.trim() || `mysql ended with ${result.exitCode ?? result.signal}`);
        }

        echo(``);
    },
};

let files: string[];

try {
    files = await deploy(system, dbname, ".");
} catch (err) {
    stop(err instanceof StopError ? err.message : `Failed: ${err instanceof Error ? err.message : err}`, 1);
}

echo(chalk.yellowBright(`Created: ${files.join(", ")}`));
echo(chalk.yellowBright(`The .env files contain passwords. Only you can read them; keep it that way`));
echo(``);

echo(chalk.yellowBright(`Review db.js with knex initialization`));
echo(chalk.yellowBright(`To use it, you need to install knex, dotenv`));
echo(chalk.yellowBright(`Rename one of *.env files to just .env`));
echo(chalk.yellowBright(`And set "type"="module" in package.json`));
echo(``);
