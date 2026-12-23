import fs from 'node:fs'
import pino from 'pino'
import { readJson } from '@aibulat/json'
import type { Logger as MailLogger } from 'nodemailer/lib/shared'

import { ConfigError } from './config.js'

const CONFIG_FILE = 'log.cfg.json'

/**
 * `log.cfg.json` keeps its bunyan-shaped schema on purpose: this is a published
 * CLI and its users already have these files. The translation is mechanical
 * because bunyan's level names *and* numbers are identical to pino's
 * (trace=10 .. fatal=60).
 */
type StreamCfg = {
    level?: pino.Level | number
    path?: string
    type?: string
}

type LogCfg = {
    name?: string
    level?: pino.Level | number
    streams?: StreamCfg[]
}

function toLevel(level: StreamCfg['level'], fallback: pino.Level): pino.Level {
    if (level === undefined) {
        return fallback
    }

    if (typeof level === 'number') {
        const label = pino.levels.labels[level]

        if (!label) {
            throw new ConfigError(`log.cfg.json: unknown level ${level}`)
        }

        return label as pino.Level
    }

    if (!(level in pino.levels.values)) {
        throw new ConfigError(`log.cfg.json: unknown level ${level}`)
    }

    return level
}

/** Without the file, problems with sending mail go to the terminal and nothing else. */
async function readConfig(): Promise<LogCfg> {
    if (!fs.existsSync(CONFIG_FILE)) {
        return { name: 'wdc', level: 'warn' }
    }

    let config: unknown

    try {
        config = await readJson(CONFIG_FILE)
    } catch (err: any) {
        throw new ConfigError(`${CONFIG_FILE}: ${err.message}`)
    }

    if (typeof config !== 'object' || config === null || Array.isArray(config)) {
        throw new ConfigError(`${CONFIG_FILE}: must contain an object`)
    }

    return config
}

/** The file or the terminal a stream writes to. */
function open(path: string | undefined) {
    if (!path) {
        return pino.destination({ dest: 1, sync: true })
    }

    try {
        // mkdir is deliberately new behaviour. bunyan died with ENOENT when the
        // directory named in `path` did not exist, which is why the README used
        // to open with `mkdir log`.
        return pino.destination({ dest: path, mkdir: true, sync: true })
    } catch (err: any) {
        throw new ConfigError(`${CONFIG_FILE}: cannot write to ${path}: ${err.message}`)
    }
}

/** The logger nodemailer writes to, set up from `log.cfg.json`. */
export async function createLogger(): Promise<MailLogger> {
    const config = await readConfig()
    const defaultLevel = toLevel(config.level, 'info')
    const configured = config.streams?.length ? config.streams : [{}]

    const streams = configured.map((s) => {
        if (s.type === 'rotating-file') {
            // bunyan implemented rotation through its optional `mv` dependency,
            // which is the whole reason this package moved off bunyan. Fail loudly
            // rather than silently write a file that never rotates.
            throw new ConfigError(
                'log.cfg.json: "rotating-file" streams are not supported; use logrotate'
            )
        }

        return {
            level: toLevel(s.level, defaultLevel),
            stream: open(s.path),
        }
    })

    // With multistream the logger's own level filters records *before* the streams
    // are consulted, so it has to sit at the most verbose of them - otherwise the
    // quietest stream silently decides what every other one gets.
    const minLevel = streams.reduce(
        (lo, s) =>
            pino.levels.values[s.level] < pino.levels.values[lo] ? s.level : lo,
        streams[0].level
    )

    const logger = pino(
        {
            name: config.name,
            level: minLevel,
            // bunyan wrote an ISO string; keep the field readable rather than
            // switching every existing log reader over to epoch milliseconds.
            timestamp: pino.stdTimeFunctions.isoTime,
        },
        pino.multistream(streams)
    )

    /**
     * nodemailer calls these with a (data, message, ...args) shape that pino's
     * overloads do not accept structurally, so adapt each level rather than cast.
     */
    const bind =
        (level: pino.Level) =>
        (...params: any[]) => {
            ;(logger[level] as (...p: any[]) => void)(...params)
        }

    return {
        trace: bind('trace'),
        debug: bind('debug'),
        info: bind('info'),
        warn: bind('warn'),
        error: bind('error'),
        fatal: bind('fatal'),
    }
}
