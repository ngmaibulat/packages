#!/usr/bin/env -S node --no-warnings

// The published bin runs under plain node, so zx's globals ($, chalk, echo,
// os, ...) have to be imported rather than supplied by the interpreter.
import "zx/globals";

// zx 8 defaults $.verbose to false. This script exists to show the output of
// the apt/systemctl/mysql commands it drives, which is what zx 7 did by default.
$.verbose = true;

import fs from "node:fs";
import {
    checkDatabaseName,
    genPassword,
    genSql,
    isRoot,
    outputFiles,
    removeFiles,
    writePrivate,
} from "./utils";

function stop(message: string, code: number): never {
    console.error(chalk.red(message));
    process.exit(code);
}

const msg = "The script will deploy MySQL Server and set a random root password";

console.log("");
console.log(chalk.yellowBright(msg));
console.log(chalk.yellowBright(`Platform: ${os.platform()}`));
console.log("");

if (!argv._.length) {
    console.log(chalk.greenBright("example: sudo npx i-ubuntu-mysql blogapp\n"));
    stop("Please specify database name to create", 2);
}

const dbname = String(argv._[0]);
const problem = checkDatabaseName(dbname);

if (problem) {
    stop(problem, 2);
}

if (!isRoot()) {
    stop("This program must be run as root!", 2);
}

const passwords = {
    root: genPassword(12),
    appro: genPassword(12),
    apprw: genPassword(12),
};
const files = outputFiles(dbname, passwords);

// An earlier run left these, and they may hold the only copy of its passwords.
const existing = Object.keys(files).filter((name) => fs.existsSync(name));

if (existing.length) {
    stop(`Already here, move them away first: ${existing.join(", ")}`, 1);
}

let written: string[] = [];

try {
    await $`DEBIAN_FRONTEND=noninteractive apt-get install -y -qq mysql-server`;
    echo(``);

    await $`systemctl start mysql.service`;
    echo(``);

    await $`systemctl enable mysql.service`;
    echo(``);

    const users = await $({
        nothrow: true,
        input: "select user from mysql.user where user in ('appro', 'apprw');",
    })`mysql --skip-column-names`;

    if (users.exitCode !== 0) {
        stop("MySQL is already set up: root cannot log in without a password. Nothing was changed.", 1);
    }

    if (users.stdout.trim()) {
        stop("MySQL is already set up: it has the users appro or apprw. Nothing was changed.", 1);
    }

    // Before the passwords are set, so that they cannot be set and then lost.
    written = writePrivate(".", files);

    // Through stdin: a file would leave the passwords on disk, and an argument
    // would show them to every user in the process list.
    await $({
        input: genSql(passwords.root, passwords.appro, passwords.apprw, dbname),
    })`mysql`;
    echo(``);
} catch (err) {
    removeFiles(written);
    stop(`Failed: ${err instanceof Error ? err.message : err}`, 1);
}

echo(chalk.yellowBright(`Created: ${Object.keys(files).join(", ")}`));
echo(chalk.yellowBright(`The .env files contain passwords. Only you can read them; keep it that way`));
echo(``);

echo(chalk.yellowBright(`Review db.js with knex initialization`));
echo(chalk.yellowBright(`To use it, you need to install knex, dotenv`));
echo(chalk.yellowBright(`Rename one of *.env files to just .env`));
echo(chalk.yellowBright(`And set "type"="module" in package.json`));
echo(``);
