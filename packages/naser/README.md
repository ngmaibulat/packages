Full documentation: https://ngmaibulat.github.io/packages/naser/

### Overview

- CLI tool to convert files with ANSI output to HTML
- Based on Anser package

### Install/Upgrade

```bash
npm install -g @aibulat/naser
npm update -g @aibulat/naser
which naser
```

### Install/Upgrade via Bun

```bash
bun install -g @aibulat/naser
bun update -g @aibulat/naser --latest
bun pm ls -g
which naser
```

### Use

```bash
echo -e "\e[32m Hello \e[0m" > out.txt
naser out.txt > out.html
```

Since 0.0.11 `<`, `>`, `&` and quotes in the input are escaped, so a `<script>` in a log is shown and not run.
If you escaped the input yourself, stop doing so, or it is escaped twice.

As a library:

```ts
import { convert, convertFile } from "@aibulat/naser";

convert("\u001b[32mHello\u001b[0m"); // <span style="color:rgb(0,187,0)">Hello</span>
```
