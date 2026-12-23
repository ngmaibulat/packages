# 7. `@aibulat/installer` and `@aibulat/ctl-ufw`

**Status:** released as `installer@0.0.21` and `ctl-ufw@0.0.9` (2026-12-23). [Audit](../004-plan-audit/README.md). `i-ubuntu-mysql` and `c-vim` were run in an
Ubuntu 24.04 container with real MySQL and a stand-in `systemctl`. `ctl-ufw` was run there with
stand-in `ufw` and `apt-get`. **Not tested:** `ctl-ufw` with a real firewall over a real SSH session.

The findings below come from tests with **stand-in** `apt`, `ufw`, `systemctl` and `mysql` commands, not on a real
Ubuntu server.

## Findings: installer

Paths are relative to `packages/installer/src/`.

| # | | Finding | Location |
|---|---|---|---|
| 1 | C | **`apprw.env` gets the read-only user's password**, so that login cannot work | `ubuntu-mysql.ts:65` |
| 2 | C | `tmp.sql` and the `.env` files, all holding passwords, are readable by every user | `ubuntu-mysql.ts:43-67`, `utils.ts:51` |
| 3 | R | Passwords come from `Math.random()`, which is not secure. `gen-pw` is affected too. | `utils.ts:20-30` |
| 4 | C | Passwords have 13 characters, not the documented 12 | `utils.ts:24` |
| 5 | C | It drops any database named `test`, without saying so | `utils.ts:34` |
| 6 | R | A second run would probably fail, as root then has a password, after overwriting `tmp.sql` with passwords that were never set | `ubuntu-mysql.ts:43-54` |
| 7 | R | The database name is not quoted, so `my-app` would fail after MySQL is installed | `utils.ts:35` |
| 8 | R | `c-vim` deletes `~/.vim_runtime`, including your `my_configs.vim` | `c-vim.ts:33` |
| 9 | R | The docs say all three setup commands require root (`c-vim` does not check) and show `i-ubuntu-mysql` without its required database name | `apps/docs/installer/index.md` |

## Findings: ctl-ufw

| # | | Finding | Location |
|---|---|---|---|
| 10 | C | Hangs if `ufw enable` asks for confirmation: zx 8 gives commands no terminal input. `ufw` normally asks this over SSH. | `packages/ctl-ufw/src/ufw.ts:144` |
| 11 | R | `apt install` without `-y` would hang the same way if it asks. This also applies to `installer`. | `ufw.ts:130`, `ubuntu-mysql.ts:45` |
| 12 | C | Accepts ports such as `22.5` | `ufw.ts:104-122` |
| 13 | C | An empty list goes ahead and blocks all incoming traffic | `ufw.ts:104` |

## Work, in order

1. **installer:** use `apprwPw` for `apprw.env`. Release this straight away.
2. **Secrets:** create files with mode `0600`, use `crypto.randomInt`, and delete `tmp.sql` after use.
3. **Safety:** remove the `drop database test` line, or make it an option. Validate the database name
   before installing anything. Stop early if MySQL is already set up. Have `c-vim` back up an existing
   folder.
4. **ctl-ufw:** require whole numbers and refuse an empty list. If run over SSH and the SSH port is not
   listed, stop unless `--force` is given. Ask for confirmation itself, with `--yes` to skip, then run
   `ufw --force enable`.
5. Use `apt-get install -y` in both packages.
6. Correct the docs.

**Do not add `--force` to `ufw enable` before the SSH check exists.** Today the hang is the only thing
preventing a lockout.

## Tests

- Unit tests for the generated SQL, `.env` contents, file modes and password length
- `ctl-ufw` with stand-in commands on the `PATH`: exact command order, bad ports, empty list, SSH check
- Move validation and generation into functions that need neither root nor real commands
- By hand before release: one run of each on a disposable Ubuntu machine, over SSH
