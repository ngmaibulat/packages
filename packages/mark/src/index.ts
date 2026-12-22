#!/usr/bin/env -S node --no-warnings

import { Command } from 'commander'
import packageJson from '$/package.json' with { type: 'json' }
import { handle } from './cli.js'

const program = new Command()

program
    .name('mark')
    .description('cli markdown renderer')
    .version(packageJson.version)

program
    .command('render', { isDefault: true })
    .description('render markdown from a file, or from stdin')
    .argument('[file]', 'file to render')
    .option('-f, --file <file>', 'render <file>')
    .action(handle)

await program.parseAsync()
