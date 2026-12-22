export const MIN_SECONDS = 1

/** The longest wait a timer can do; a longer one would fire at once. */
const MAX_SECONDS = Math.floor((2 ** 31 - 1) / 1000)

/** A setting the user has to correct. */
export class ConfigError extends Error {}

export type EmailConfig = {
    from: string
    to: string[]
    subject: string
    /** Path of the template; the bundled one if undefined. */
    template: string | undefined
    /** Seconds between emails while over the threshold, 0 for only the first. */
    repeat: number | undefined
}

export type Config = {
    /** Milliseconds between checks. */
    interval: number
    threshold: number
    dir: string
    exec: string
    /** Undefined without EMAIL_TO: then nothing is sent. */
    email: EmailConfig | undefined
}

type Env = Record<string, string | undefined>

function number(env: Env, name: string, min: number, max: number): number | undefined {
    const text = env[name]?.trim()

    if (!text) {
        return undefined
    }

    const value = Number(text)

    if (!Number.isFinite(value) || value < min || value > max) {
        throw new ConfigError(`${name} must be a number from ${min} to ${max}, not "${text}"`)
    }

    return value
}

function header(env: Env, name: string, fallback: string): string {
    const value = env[name] || fallback

    // It would start a header, or the body, of the sender's choice.
    if (/[\r\n]/.test(value)) {
        throw new ConfigError(`${name} must not contain a line break`)
    }

    return value
}

export function getConfig(env: Env = process.env): Config {
    const seconds = number(env, 'INTERVAL', 0, MAX_SECONDS) ?? MIN_SECONDS
    const to = header(env, 'EMAIL_TO', '')
        .split(',')
        .map((address) => address.trim())
        .filter(Boolean)

    return {
        interval: Math.max(seconds, MIN_SECONDS) * 1000,
        threshold: number(env, 'THRESHOLD', 0, Number.MAX_SAFE_INTEGER) ?? 0,
        dir: env.DIR || '.',
        exec: env.EXEC?.trim() || 'ls -la',
        email: to.length
            ? {
                  from: header(env, 'EMAIL_FROM', 'wdc@example.com'),
                  to,
                  subject: header(env, 'EMAIL_SUBJECT', 'Queue Report'),
                  template: env.EMAIL_TEMPLATE || undefined,
                  repeat: number(env, 'EMAIL_REPEAT', 0, Number.MAX_SAFE_INTEGER),
              }
            : undefined,
    }
}

export function getSmtpPort(env: Env = process.env): number {
    return number(env, 'SMTP_PORT', 1, 65535) ?? 25
}
