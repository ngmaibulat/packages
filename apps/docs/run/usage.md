# Usage

## Help

```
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

## Order of options

Options for `run` go before the command. Everything after the command belongs to it, so
`run -r 2 lsd -l` needs no separator. `--` still works.

```bash
run -r 2 lsd -l
```

## Exit codes

`run` exits with the command's own code, so it can be used in scripts and with `&&`. Before 0.3.0 it
always exited 0.

| Code | Meaning |
| --- | --- |
| the command's | The command ran. With `-r`, the last code that was not 0 |
| `2` | `run` itself was called wrongly, for example with a missing env file |
| `126`, `127` | The command is not executable, or was not found |
| 128 + n | Signal n ended the command: 130 for Ctrl+C, 137 for `kill -9` |

## Input and output

Output is shown as it arrives and is logged at the same time. The command gets your keyboard, so
`run bash` and `run vim` work, and piped input goes to it unchanged: `run psql < dump.sql`.
Ctrl+C goes to the command; `run` then logs what there is and does not start further repeats.

## Examples

```bash
run env
run ls -la
run cat package.json
run bash
run node somescript.js
run -e file.env mysql -uroot -p
```

## Repeating runs

Run a command multiple times with `-r`. `-r 0` repeats infinitely. Pauses between runs
are set with `-p <seconds>`, for example `-p 0.5`.

```bash
# repeat infinitely, 1 second pause between runs
run -r 0 -p 1 ls -la

# run 5 times, 2 second pause between runs
run -r 5 -p 2 ls -la
```

## File monitoring

Instead of repeating, runs can be driven by filesystem events. Specify the monitored
path, the file extensions and the event types. In this mode `-r` and `-p` are ignored.

```bash
run --monpath . --monext ts,js,css --monevents create lsd -l
run --monpath . --monext ts,js,css --monevents all lsd -l
run --monpath ./src ls -l
```

When running by fs events you can use the `%path` variable among the command args — it
is replaced with the actual path. `%size` and `%mtime` work too, except for deleted files.
Output is printed when each command ends, because events can overlap.

```bash
run --monpath . --monevents change echo %path
```

See [chokidar event types](/notes/chokidar-event-types) for the underlying events.

## Logs

Logs are written to `$HOME/.local/state/ngm/logs`, readable only by you. A problem with the log is
a warning on stderr and never stops the command. Use `--logs` to print the actual log
directory.

```bash
run --logs
```

### Viewing logs

The package includes the `logview` utility to render the log table, and `output <id>`
to print the captured output of a single run. `output` exits 1 if there is no such log,
and 2 without a valid ID.

```bash
logview
output 42
```
