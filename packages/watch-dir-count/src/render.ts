import fs from 'node:fs'
import path from 'node:path'
import handlebars from 'handlebars'

import type { EmailConfig } from './config.js'

/**
 * Locate the bundled `templates/` directory.
 *
 * The default template used to be resolved as './templates/default.eml', which
 * only worked when the process happened to be started from the package root.
 * Installed as a global CLI it never was, and the read threw ENOENT.
 *
 * Walk up from this module instead. The walk (rather than a fixed '../templates')
 * is deliberate: tsdown splits code unconditionally, so this module lands in
 * dist/ in one build and dist/chunks/ in another, and a hardcoded depth silently
 * points at the wrong place.
 */
function templatesDir(): string {
    let dir = import.meta.dirname

    while (true) {
        const candidate = path.join(dir, 'templates')

        if (fs.existsSync(candidate)) {
            return candidate
        }

        const parent = path.dirname(dir)

        if (parent === dir) {
            throw new Error('could not locate the templates directory')
        }

        dir = parent
    }
}

/** Handlebars, with the values escaped for HTML in the body but not in the headers. */
function renderMessage(template: string, values: Record<string, unknown>): string {
    const end = /\r?\n\r?\n/.exec(template)
    const split = end ? end.index : template.length

    for (const [name, value] of Object.entries(values)) {
        const inHeader = new RegExp(`{{\\s*${name}\\s*}}`).test(template.slice(0, split))

        if (inHeader && /[\r\n]/.test(String(value))) {
            throw new Error(`${name} contains a line break and cannot be used in an email header`)
        }
    }

    const headers = handlebars.compile(template.slice(0, split), { noEscape: true })
    const body = handlebars.compile(template.slice(split))
    return headers(values) + body(values)
}

export function renderEmail(
    email: Pick<EmailConfig, 'from' | 'to' | 'subject' | 'template'>,
    directory: string,
    numFiles: number,
    execStr: string,
    retcode: number | string
): string {
    const templatePath = email.template ?? path.join(templatesDir(), 'default.eml')

    return renderMessage(fs.readFileSync(templatePath, 'utf8'), {
        from: email.from,
        to: email.to.join(', '),
        subject: email.subject,
        directory,
        numFiles,
        date: new Date().toTimeString(),
        execStr,
        retcode,
    })
}
