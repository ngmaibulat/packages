# API

The package can be used as a library as well as a CLI.

```typescript
import { run } from "@aibulat/run";

const program = "ls";
const args = ["-l", "-a"];
const exitCode = await run(program, args);
```

## Function signature

```typescript
run(
    cmd: string,
    args: string[],
    clean?: boolean,
    envfile?: string,
    options?: { input?: boolean; live?: boolean }
): Promise<number>
```

- `cmd` — program to run
- `args` — program arguments
- `clean` — clean up all env vars except `PATH`, `HOME` and `SHELL` before loading the
  env file
- `envfile` — env file to load. If not specified, `.env` in the current directory is
  loaded when present.
- `options.input` — give the command this process's stdin. Off by default
- `options.live` — print output as it arrives (default) or in one piece at the end

It resolves to the exit code, with the same meaning as in the [CLI](./usage.md#exit-codes).
