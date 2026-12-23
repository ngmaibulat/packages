Full documentation: https://ngmaibulat.github.io/packages/run/

### Support

- NodeJS v22.12.0 and above
- Linux

### Prerequisites

None beyond NodeJS itself.

The package uses `@lydell/node-pty` for its pseudoterminal. It ships prebuilt
binaries for each platform and runs no install scripts, so nothing is compiled
at install time and no build toolchain (gcc, make, python, node-gyp) is needed.

### FNM

Best way to manage your nodejs version is to use FNM:

- https://github.com/Schniz/fnm

```bash
curl -fsSL https://fnm.vercel.app/install | bash

fnm install 22
fnm use 22
fnm default 22
fnm list

node --version
```

### Deno/Bun Status

- Currently unsupported
- As we can't use node-pty there

### Run Process

- once
- multiple times
- infinitely
- on fs changes
- with specified pause between runs
- with specified env file
- with output logging

### Overview

Run a Process with specified ENV vars loaded.
By default, it tries to load .env file from the current directory.
Another env file can be specified with `-e` option.
If another file specified - it must exist.

You can run command multiple times by specifying `-r` option. For example,
`-r 4`. You can repeat running command infitely by specifying `-r 0`.
Pauses between command runs can be specified via `-p seconds`. Like: `run -r 4 -p 1 ls`

Another way to run commands, is filesystem events based. You can specify monitored path, file extensions
and event types.

When running by fs events, you can use `%path` variable among command args. It would be replaced with actual path.
Like: `run --monpath . --monevents change echo %path`

### Order of options

Options for `run` go before the command. Everything after the command belongs to it, so
`run -r 2 lsd -l` needs no separator. `--` still works.

### Exit codes

`run` exits with the command's own code, so it can be used in scripts and with `&&`. Before 0.3.0 it
always exited 0.

| Code | Meaning |
| --- | --- |
| the command's | The command ran. With `-r`, the last code that was not 0 |
| `2` | `run` itself was called wrongly, for example with a missing env file |
| `126`, `127` | The command is not executable, or was not found |
| 128 + n | Signal n ended the command: 130 for Ctrl+C, 137 for `kill -9` |

### Input and output

Output is shown as it arrives and is logged at the same time. The command gets your keyboard, so
`run bash` and `run vim` work, and piped input goes to it unchanged: `run psql < dump.sql`.
Ctrl+C goes to the command; `run` then logs what there is and does not start further repeats.

### Logs Location

- `$HOME/.local/state/ngm/logs`
- You can use `--logs` option to print actual logs directory

Example:

```bash
run -r 2 lsd -l
```

### View Logs

The package includes `logview` utility to view logs

Example:

```bash
logview
```

`output <id>` prints what one run printed. It exits 1 if there is no such log, and 2 without a valid ID.

### Install

```bash
npm install -g @aibulat/run
run --version
```

### Help

```bash
Usage: run [options] [exe] [args...]

Run programs with environment variables preloaded from file

Arguments:
  exe                    executable to run
  args                   arguments for the executable

Options:
  -V, --version          output the version number
  -l, --logs             show log dir and exit
  -d, --debug            output extra debugging
  -e, --env-file <path>  path to .env file
  -c, --clean            before loading .env file, clean all environment variables except PATH, HOME, SHELL
  -r, --runs <count>     run the command multiple times, 0 for ever
  -p, --pause <seconds>  pause between runs
  --monpath <path>       monitor path, run on fs change. --runs and --pause are ignored
  --monext <ext>         file extensions to monitor
  --monevents <events>   event list: create,change,delete,all
  -h, --help             display help for command
```

### Run command repeatedly/infitely, with a 1 second pause between runs

```bash
run -r 0 -p 1 ls -la
```

### Run command 5 times, with a 2 seconds pause between runs

```bash
run -r 5 -p 2 ls -la
```

### File Monitoring

```bash
run --monpath . --monext ts,js,css --monevents create lsd -l
run --monpath . --monext ts,js,css --monevents all lsd -l
run --monpath ./src ls -l
```

### Use as CLI with npx

1. `npx @aibulat/run --version`
1. `npx @aibulat/run --help`
1. `npx @aibulat/run <cmd>`
1. `npx @aibulat/run -e some-env-file <cmd>`

### CLI samples:

```sh
run env
run ls -la
run cat package.json
run bash
run node somescript.js
run -e file.env mysql -uroot -p
```

### Use API

```typescript
import { run } from "@aibulat/run";

const program = "ls";
const args = ["-l", "-a"];
const exitCode = await run(program, args);
```

### Function Signature

```typescript
run(cmd: string, args: string[], clean?: boolean, envfile?: string, options?): Promise<number>
```

- cmd: program to run
- args: program arguments
- clean: flag to cleanup all ENV, except PATH, HOME, SHELL - before loading envfile
- envfile: env file to load. If not specified, we try to load .env in current directory
- options: `input` gives the command this process's stdin (off by default), `live` prints output as it
  arrives (on by default)
