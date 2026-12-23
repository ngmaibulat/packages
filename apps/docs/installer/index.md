# @aibulat/installer

Server-provisioning scripts for Ubuntu, packaged as commands. Each one automates
a setup that is otherwise a sequence of `apt` invocations and config edits.

Written with [zx](https://github.com/google/zx) — but the published bins run
under plain `node` and import `zx/globals` themselves, so `zx` does not have to
be installed separately.

## Install

```bash
npm install -g @aibulat/installer
```

## Commands

| Command          | What it does                                                     |
| ---------------- | ---------------------------------------------------------------- |
| `i-ubuntu-mysql` | install MySQL Server and set a random root password               |
| `i-ubuntu-vim`   | install vim                                                       |
| `c-vim`          | install [amix/vimrc](https://github.com/amix/vimrc) and turn on line numbers |
| `gen-pw`         | print a random password                                           |

## Use

```bash
gen-pw                 # no privileges needed
sudo i-ubuntu-mysql appdb    # must run as root; appdb is the database to create
sudo i-ubuntu-vim
c-vim
```

The two `i-ubuntu-*` commands must run as root and refuse otherwise. `gen-pw` prints a random
12-character password. `c-vim` changes your own configuration, so run it as yourself: it keeps
`~/.vimrc` and `~/.vim_runtime` as `.bak-<date>` and takes over your `my_configs.vim`.

`i-ubuntu-mysql` creates the database and two users, `appro` (read only) and `apprw` (all rights on
that database), sets a root password, and writes to the current directory:

| File | Contents |
| --- | --- |
| `root.env`, `appro.env`, `apprw.env` | connection settings with the password of that user |
| `db.js` | a knex setup that reads them |

Only you can read these files. If any of them exists, the command exits 1 before doing anything.

It also exits 1, and changes nothing, if MySQL is already set up: root needs a password, or one of the two
users exists. A MySQL that is installed but not set up is used as it is, and has to be running. A wrong
database name exits 2 before anything is installed.

If a step fails, the new users and files are removed, so the command can be run again. If even that is not
possible, it keeps the files, because their passwords may already be in use.
