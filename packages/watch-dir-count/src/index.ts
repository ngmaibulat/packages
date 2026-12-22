#!/usr/bin/env -S node --no-warnings

import dotenv from 'dotenv'

import { ConfigError, getConfig } from './config.js'
import { createWatcher, sleep } from './lib.js'
import { createLogger } from './logger.js'
import { createMailer } from './smtp.js'

dotenv.config({ quiet: true })

try {
    // Everything that can be wrong with the settings is found here, before the
    // first check, and not when the alarm is needed.
    const config = getConfig()
    const send = createMailer(await createLogger())
    const check = createWatcher(config, send)

    while (true) {
        await check()
        await sleep(config.interval)
    }
} catch (err) {
    if (!(err instanceof ConfigError)) {
        throw err
    }

    console.error(`wdc: ${err.message}`)
    process.exit(2)
}
