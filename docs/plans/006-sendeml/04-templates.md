# 4. Templates: `0.3.0`

Create `.eml` files from a template and a row source, look at them, then send them. Creating and sending stay
separate, so a mistake shows before anything leaves.

```bash
sendeml gen -t welcome.txt --html welcome.html -j people.json -o ./out
sendeml gen -t welcome.txt --sqlite app.db --query "SELECT name, email FROM users WHERE active = 1" -o ./out
sendeml ls -d ./out
sendeml senddir -d ./out --moveDest ./sent -s me@example.com --headerRcpt
```

## 1. `gen`

The text template starts with headers, then an empty line, then the body:

```
From: me@example.com
To: {{email}}
Subject: Welcome, {{name}}

Hello {{name}}
```

- The data is a list of rows, and each gives one file: `0001.eml`, `0002.eml` and so on. Two sources, one
  of which must be given:
  - `-j <file>`: a JSON array of objects. Each object is one row.
  - `--sqlite <file> --query <sql>`: each result row is an object keyed by column name. Read with
    `node:sqlite` (`DatabaseSync`), the same dependency-free reader `@aibulat/run` uses, opened read-only.
    The query is used as given; it is the user's own database, so this is not an injection surface, but
    reject anything that is not a single `SELECT` so a stray `;DELETE` cannot run. Exit 2 for a missing
    file, a bad query, or a row whose column is not a string or number.
- Use Handlebars, as `watch-dir-count` does, in strict mode: a missing field is an error, not a blank.
- Escape values in the HTML part, not in the text or headers.
- **Split the headers before filling them in,** and pass each value to nodemailer separately. nodemailer
  turned a line break in a subject into a space, so data could not add a `Bcc` header (tested). Refuse
  a line break in an address.
- Allow only `From`, `To`, `Cc`, `Reply-To` and `Subject` at first.
- Check every row before writing anything. Any problem exits 2 and names the row.
- Exit 2 if the output directory is missing or not empty, so that old files are not sent again.

## 2. `--headerRcpt`

`senddir` sends every file to the same `-r`, so generated messages would all go to one address.
`--headerRcpt` takes the recipients of each file from its `To`, `Cc` and `Bcc` instead.

- It cannot be combined with `-r`. `-r` has a default (`recipient@example.com`), so check whether the user
  really gave it.
- Remove `Bcc` from the message before sending and before DKIM signing.
- A file without a recipient fails; the others go on.
- Also offer it on `send`.

## Tests

- Non-English names in the subject and body survive a round trip through `mailparser`
- A line break in the data adds no header and no recipient
- A bad third row writes no files
- `--headerRcpt`: each message goes to its own recipients, and `Bcc` is not in what arrives
- JSON and SQLite over the same rows produce identical files
- A temporary SQLite file built in the test yields one message per row; a non-`SELECT` query exits 2;
  the database file is untouched (opened read-only)

## Not included

Attachments, unsubscribe links, sending limits. This is for small batches, not newsletters. A data source
other than JSON or SQLite (CSV, a live query) can export to JSON first.

## Done when

- The three commands above work from the packed package, against a local server
