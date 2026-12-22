### CLI Markdown Render

```bash
npm install -g @aibulat/mark
cat somefile.md | mark
mark somefile.md
```

As a library:

```ts
import { render } from "@aibulat/mark";

console.log(render("# Title"));
```
