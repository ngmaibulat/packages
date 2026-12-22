import child_process from 'node:child_process'

import color from '@colors/colors'
import { countDir } from '@aibulat/fs'
import type { Config, EmailConfig } from './config.js'
import { renderEmail } from './render.js'

export { ConfigError, getConfig, type Config, type EmailConfig } from './config.js'
export { renderEmail } from './render.js'

/** Sends a complete message. Resolves to whether that worked. */
export type SendMail = (eml: string, from: string, to: string[]) => Promise<boolean>

export function sleep(ms: number) {
    return new Promise((resolve) => {
        setTimeout(resolve, ms)
    })
}

/** What became of the command: its exit code, or why there is none. */
export function exec(cmd: string, args: string[]): Promise<number | string> {
    return new Promise((resolve) => {
        const child = child_process.spawn(cmd, args, { stdio: 'inherit' })

        child.on('error', (err: NodeJS.ErrnoException) => {
            resolve(`could not start: ${err.code ?? err.message}`)
        })

        child.on('close', (code, signal) => {
            resolve(code ?? `ended by ${signal}`)
        })
    })
}

/**
 * Split the command into words, then fill in the values, so that a directory
 * with a space in its name stays one argument.
 */
export function parseCommand(command: string, dir: string, count: number): string[] {
    return command.split(/\s+/).map((word) =>
        word.replaceAll('{{dir}}', () => dir).replaceAll('{{count}}', () => String(count)),
    )
}

/**
 * Returns the function that does one check. It never throws: whatever goes
 * wrong is reported, and the next check gets its chance.
 */
export function createWatcher(config: Config, send: SendMail, now = Date.now) {
    /** When the last email went out since the count crossed the threshold. */
    let lastEmail: number | undefined

    function isEmailDue(email: EmailConfig): boolean {
        if (email.repeat === undefined || lastEmail === undefined) return true
        if (email.repeat === 0) return false
        return now() - lastEmail >= email.repeat * 1000
    }

    return async function check(): Promise<void> {
        try {
            const { dir, threshold, email } = config
            const count = await countDir(dir)
            const over = count > threshold
            const time = new Date().toTimeString()
            const msg = `\n[${time}] dir=${dir} threshold=${threshold} count=${count}`

            console.log(over ? color.red(msg) : color.green(msg))

            if (!over) {
                lastEmail = undefined
                return
            }

            const [program = '', ...args] = parseCommand(config.exec, dir, count)
            const command = [program, ...args].join(' ')
            const result = await exec(program, args)

            if (result === 0) {
                console.log(color.green(`exec="${command}" retcode=0`))
            } else {
                console.error(color.red(`exec="${command}" retcode=${result}`))
            }

            if (email && isEmailDue(email)) {
                const eml = renderEmail(email, dir, count, command, result)

                if (await send(eml, email.from, email.to)) {
                    lastEmail = now()
                }
            }
        } catch (err) {
            console.error(color.red(`Check failed: ${err instanceof Error ? err.message : err}`))
        }
    }
}
