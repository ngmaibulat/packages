### Overview

Package to perform various installation automations.
Created by using:

- typescript
- google zx

### Install

- Create a stub npm project
- Install the tool there
- Use via `npx`. Or via `sudo npx`

```bash
mkdir tools
cd tools
npm init -y

npm i @aibulat/installer
```

### Uninstall

```bash
# just remove the folder where you have run npm init previosly
# for example:
rm -rf tools
```

### Update

```bash
cd tools # navigate to folder you have created
npm outdated
npm info    @aibulat/installer
npm install @aibulat/installer@latest
cat package-lock.json
```

### Use

- navigate to the folder with npm project, you have created
- run commands via `npx` or `sudo npx`

```bash
npx c-vim     # configure vim, make it nicer; keeps a backup of your setup
npx gen-pw    # generate random password
```

On `Ubuntu Linux`, you can use mysql installer:

```bash
# install mysql, set random root password
# create database appdb
# create users: appro, apprw
# with read-only and read-write access to database
# create 3 .env files with db access params:
# root.env, appro.env, apprw.env, readable only by you
# stops without changes if MySQL is already set up

sudo npx i-ubuntu-mysql appdb
```

It exits 1 if MySQL is already set up, if one of its files already exists, or if a step fails, and 2 for a
wrong database name or without root. A MySQL that is installed but not set up is used as it is; it has to
be running.
