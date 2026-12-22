#!/usr/bin/env node

import { runVT } from "../librun";

await runVT("glow", ["one.md"], "out.txt");
