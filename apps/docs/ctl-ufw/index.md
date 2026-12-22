# @aibulat/ctl-ufw

Configure [ufw](https://help.ubuntu.com/community/UFW) from a JSON list of
ports: allow each one, set the default policy to deny, then enable the firewall.

Written with [zx](https://github.com/google/zx), but the published bin runs
under plain `node` and imports `zx/globals` itself.

::: warning
This closes every inbound port you did not list. Run it over a console you will
not lose if SSH is cut off, and make sure your SSH port is in the file.
:::

## Install

```bash
sudo npm i -g @aibulat/ctl-ufw
```

## Input file

A JSON array of ports to allow:

```json
[22, 443, 8080]
```

## Run

```bash
sudo ctl-ufw fw.json          # asks before it starts
sudo ctl-ufw fw.json --yes    # does not ask, for scripts
```

It must run as root and refuses otherwise. It refuses, with exit code 2 and before changing anything, when

- the file is not a list of whole port numbers, or the list is empty,
- it is used over SSH and the port of that connection is not in the list (`--force` overrides this),
- there is no terminal to ask for confirmation and `--yes` was not given.

The SSH check covers the session you are in, also through `sudo`. It cannot see other people's
sessions, or a port that is only forwarded to this machine.

In order, it:

1. installs `ufw` if it is missing,
2. runs `ufw allow <port>` for each entry,
3. runs `ufw default deny`,
4. runs `ufw --force enable`, which does not ask again,
5. prints `ufw version` and `ufw status`.
