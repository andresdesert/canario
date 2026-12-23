// Node.js 22 and 24 warn that SQLite is experimental. It is true, and it is noise on every run.
const warn = process.emitWarning
process.emitWarning = (warning, ...rest) => /SQLite/.test(String(warning)) ? undefined : warn.call(process, warning, ...rest)
