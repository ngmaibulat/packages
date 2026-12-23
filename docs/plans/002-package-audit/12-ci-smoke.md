# 12. CI smoke checks

**Status:** done on `main` (2026-12-23). [Audit](../004-plan-audit/README.md). The await rules run through type-aware oxlint;
they found six tests whose assertions could never fail. The three "Done when" cases were tried and all fail the script.

Not a package, but the cheapest protection against repeats. It can be done at any time, and adding each
check along with its package fix keeps CI green.

## Why

The same causes appear across packages:

| Cause | Where |
|---|---|
| Built commands never run in CI | auth, run, http, sendeml, wdc, and the startup crash in `auth@0.0.10` |
| Failures exit 0 | auth, run, sendeml |
| Missing `await` | auth, sendeml; the ignored upgrader result in Nexie is similar |
| Hardcoded versions | mark, fs, sendeml |
| Home-made date formatting | fs, run |
| Docs examples that do not work | run, sendeml, restclients, create-tsreact |

## Checks to add

1. **Every command starts.** After the build, run each published command safely and check the exit code
   and version. For commands that need setup, use a case that loads their dependencies: `auth ping`
   against a closed port, and `wdc` in an empty folder. **Never run `i-ubuntu-*`, `c-vim` or `ctl-ufw`
   for real**: use stand-in commands or test their functions.
2. **Every command can fail.** At least one failing case each, asserting a non-zero exit code. Each
   command gets a time limit, so a hang fails the job.
3. **Lint for missing `await`.** `no-floating-promises` and `no-misused-promises` across all packages.
   Only three packages are linted today, and neither rule is set in their configs. Check which linter
   supports them with the TypeScript versions in use.
4. **Install the packed package.** Pack each package, install it in an empty folder and run it. This
   catches missing files and wrong dependencies.
5. **Versions come from `package.json`.** The check in step 1 enforces it.

## Where

- One script, `scripts/smoke.ts`, reading each package's `bin` map so new commands are included
  automatically. A command without a listed test case should fail the script.
- Run it in `ci.yml` after the build, and in `scripts/release.ts` before anything is published. The
  release script matters more: it is the last step before npm.

## Done when

- Restoring the old `auth` import fails CI
- Making `run false` exit 0 fails CI
- A new command without a smoke case fails CI
