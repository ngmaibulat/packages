# 2. Sending: `0.1.0`

## 1. Read a message from standard input

`sendeml send -f - -s a@example.com -r b@example.com < message.eml`

- Read bytes, never text, so that other charsets survive.
- Exit 2 if the input is a terminal or empty.
- This is what replaces the queue and API wishes: any tool that can print a message can send one.

## 2. Several recipients

`-r` can be repeated on `ping`, `send` and `senddir`. Today only the last one counts.

If the server refuses some of them, print the addresses and exit 1, as `hsenddir` does. `send` and
`senddir` ignore a partial refusal today, because there is only one recipient.

## 3. One connection per run

`senddir` and `hsenddir` opened 5 connections for 5 messages. With `pool: true` and `maxConnections: 1`,
nodemailer used one (both tested). It opens a new one after 100 messages, which is left as it is because
servers have such limits too.

- `drainDir` creates the transport and closes it in `finally`, or the process does not exit.
- One connection keeps the order of the messages. Parallel sending is not planned.
- Test a server that closes the connection between two messages: the second must still arrive, once.

## 4. Temporary and permanent failures

Today both look the same: "Fail/skip", exit 1, and the file stays.

| Kind | How to recognise it | What happens |
|---|---|---|
| Server not usable | Connection, DNS, TLS or login failure | **Stop the run**: every other message would fail too |
| Temporary | Answer 4xx | The file stays; the next run tries again |
| Permanent | Answer 5xx to the sender, recipient or message | The file stays, or moves to `--failDest <dir>` if given |

- An answer such as 530, "authentication required", is about the settings, so it counts as "server not
  usable" whatever command it answers. As a permanent refusal it would move a whole queue to `--failDest`.
- Look at nodemailer's `code` before `responseCode`: a failed STARTTLS arrives as `ETLS` **with**
  `responseCode` 500 (tested), and must not count as a permanent refusal.
- A connection lost partway through one message is not "server not usable". Try the next message, and stop
  if connecting fails.
- `--failDest` gets the same checks as `--moveDest`: it exists, and is neither `--dir` nor `--moveDest`.
- Print the kind with each failure, and a last line such as `3 sent, 1 temporary, 1 permanent`.
- Retry by running the command again, for example from cron. There is no waiting inside a run and no bounce
  message: that is Haraka's job.

## Tests

- Input from a pipe: a Latin-1 message arrives unchanged; empty input exits 2
- Two recipients, one refused: delivered to the other, exit 1, the refused address printed
- 5 messages, 1 connection, in order; the command exits by itself
- One test for each row of the table, plus `ETLS`
- `--failDest` receives only permanent failures, and never replaces a file

## Done when

- `cat x.eml | sendeml send -f -` works from the packed package
- With the server down, a queue of 100 files stops after one attempt, and nothing has moved
