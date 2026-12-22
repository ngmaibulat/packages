### Info

- Tool to automatically configure ufw rules
- Must be run as root (eg via sudo)

### Input file

Create a file, with list of ports:

```json
[22, 443, 8080]
```

Save it. For example: fw.json

### Install

```bash
sudo npm i -g @aibulat/ctl-ufw
```

### Run

```
sudo ctl-ufw fw.json
```

It asks for confirmation; `--yes` skips that.

It refuses, with exit code 2 and before changing anything, when

- the file is not a list of whole port numbers, or the list is empty,
- it is used over SSH and the port of that connection is not in the list (`--force` overrides this),
- there is no terminal to ask for confirmation and `--yes` was not given.

The SSH check covers the session you are in, also through `sudo`. It cannot see other people's
sessions, or a port that is only forwarded to this machine.
