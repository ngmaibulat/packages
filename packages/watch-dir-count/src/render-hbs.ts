import { renderEmail } from './render.js'

const email = { from: 'wdc@example.com', to: ['to@example.com'], subject: 'Queue Report', template: undefined }
const html = renderEmail(email, '/var/queue/dir', 55, 'ls -la', 0)

// Log the generated HTML for testing purposes
console.log(html)
