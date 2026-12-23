### FS Tools

```bash
npm install -g @aibulat/fs
npm install -g @aibulat/mark

fs ls
fs ls -d /

fs hashes
fs hashes -d ~

fs help-chmod -f markdown | mark
```

`fs hashes` reads regular files only. If it cannot read one, it shows the error in that row, carries on,
and exits 1 at the end.
