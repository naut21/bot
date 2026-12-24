import chalk from "chalk"

const tags = {
  info: { label: "[ INFO ]", color: "greenBright" },
  warn: { label: "[ WARN ]", color: "yellowBright" },
  error: { label: "[ ERROR ]", color: "redBright" },
  success: { label: "[ OK ]", color: "green" },
  debug: { label: "[ DEBUG ]", color: "magentaBright" }
}

function timestamp() {
  return new Date().toTimeString().slice(0, 8)
}

function formatArg(arg) {
  if (typeof arg === "string") return arg
  if (arg instanceof Error) return arg.stack || arg.message
  try {
    return JSON.stringify(arg)
  } catch {
    return String(arg)
  }
}

function paintBadge(level) {
  const tag = tags[level] || tags.info
  const color = chalk[tag.color] || chalk.greenBright
  return color.bold(tag.label)
}

function paint(level, args) {
  const badge = paintBadge(level)
  const message = args.map(formatArg).join(" ")
  return `${chalk.dim(timestamp())} ${chalk.gray("│")} ${badge} ${message}`
}

export const logger = {
  info(...args) {
    console.log(paint("info", args))
  },
  warn(...args) {
    console.log(paint("warn", args))
  },
  error(...args) {
    console.log(paint("error", args))
  },
  success(...args) {
    console.log(paint("success", args))
  },
  debug(...args) {
    console.log(paint("debug", args))
  },
  rule() {
    console.log(chalk.dim("─".repeat(46)))
  }
}

export default logger
