# 4. `@aibulat/run`

**Status:** released as `run@0.3.0` (2026-12-23). [Audit](../004-plan-audit/README.md). Output streams live and input is forwarded.

Paths are relative to `packages/run/src/`.

## Findings

| # | | Finding | Location |
|---|---|---|---|
| 1 | C | Always exits 0, even when the command fails or does not exist. `run()` drops the code too, so API users cannot see it. A killed command is logged as 0. | `lib.ts:35-44`, `vt.ts:75` |
| 2 | C | Any command containing `/` runs, then crashes: the command goes into the log filename as is. Output and history are lost. | `logging/logging.ts:28`, `librun.ts:25` |
| 3 | C | Log names have one-second precision, so repeated runs overwrite each other | `logging/logging.ts:28` |
| 4 | C | Documented examples such as `run ls -la` do not run: `-l` is read as `--logs` | `cli/run.ts:162-187` |
| 5 | A | Parallel runs fail with `database is locked`. Of 25, 15 failed and 12 never ran their command. | `logging/dblog.ts:26-27` |
| 6 | A | Interactive commands hang, including the documented `run bash`; piped input is not forwarded | `librun.ts:16-28` |
| 7 | A | Ctrl+C loses the output and leaves no log | `librun.ts` |
| 8 | A | A web logger that does not respond hangs `run`, and the local record is lost too | `logging/weblog.ts:48, 67` |
| 9 | A | `logview` shows the previous month, and cuts off IDs of four or more digits | `cli/logview.ts:11, 32` |
| 10 | A | Output that arrives together with a cursor query is dropped | `vt.ts:64-68` |
| 11 | A | Monitoring: `%size` and `%mtime` are not filled in, `addDir` ignores the extension filter, and `$` in filenames corrupts `%path` | `cli/run.ts:122`, `cli/args.ts:50` |
| 12 | A | `shell`: lowercases input, crashes on `cd` to a missing folder, rejects absolute paths, exits 13 at end of input | `shell/lib.ts:43`, `shell/commands.ts:27` |

**Smaller (A):** `-p 0.5` means no pause; `-r abc` runs once; `-e <directory>` is ignored; log files are
readable by other users where parent folders allow it, and hold full output and arguments.

## Work, in order

1. **Exit codes (1).** Return the code from `run()` and exit with it. Use 128 + signal for killed
   commands and 127 for a missing one. For `-r`, exit with the last non-zero code.
2. **Log names (2, 3).** Use a sanitised basename plus part of the run's UUID. Old logs keep working,
   because the database stores each filename.
3. **Option parsing (4).** Stop parsing `run`'s options at the command name. Commander's
   `passThroughOptions` is the likely tool, but it has not been tried with `allowUnknownOption`. Keep
   `--` working.
4. **Never lose a run (5, 7, 8).** Set a SQLite busy timeout, write the local record before contacting
   the web logger, time out web requests, and save output on interruption. A logging failure should
   warn, not stop the command.
5. **Monitoring, `logview`, cursor queries (9, 10, 11).**
6. **Interactive use (6).** Decide first: forward input and stream output live, or document that
   interactive commands are unsupported and remove `run bash` from the docs. Live streaming is the
   larger change.
7. **`shell` (12)**, last, as it is labelled experimental.

## Tests

Nothing tests the built commands or `run()` end to end today. With `HOME` set to a temporary folder:

- Exit codes for success, failure, missing command and killed command
- `run ./script.sh` prints output and appears in `output <id>`
- `-r 5` produces five separate logs
- `run ls -la` lists files, and every README example works
- 20 parallel runs all execute and are all logged

## Release

Passing exit codes through is a visible change: scripts that ignored failures will now stop. Use a
minor version and say so in the README.
