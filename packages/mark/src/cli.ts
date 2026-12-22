import type { Readable } from 'node:stream'
import fs from 'node:fs/promises'
import isFile from '@aibulat/isfile'
import { render } from './lib.js'

async function streamToString(stream: Readable): Promise<string> {
    const chunks: Buffer[] = []
    for await (const chunk of stream) chunks.push(chunk)
    return Buffer.concat(chunks).toString('utf8')
}

export async function handle(file: string | undefined, options: { file?: string }) {
    const input = file ?? options.file

    if (input && !(await isFile(input))) {
        console.error('File not found:', input)
        process.exit(1)
    }

    const markdown = input
        ? await fs.readFile(input, 'utf-8')
        : await streamToString(process.stdin)

    console.log(render(markdown))
}
