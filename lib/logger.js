import chalk from "chalk"

const levels = {
  info: ["[ INFO ]", chalk.greenBright.bold],
  warn: ["[ WARN ]", chalk.yellowBright.bold],
  error: ["[ ERROR ]", chalk.redBright.bold]
}

function write(level, values) {
  const [label, style] = levels[level] || levels.info
  const time = new Date().toTimeString().slice(0, 8)
  const text = values.map((v) => {
    if (typeof v === "string") return v
    if (v instanceof Error) return v.stack || v.message
    try { return JSON.stringify(v) } catch { return String(v) }
  }).join(" ")
  console.log(`${chalk.dim(time)} ${chalk.gray("│")} ${style(label)} ${text}`)
}

export const logger = {
  info: (...v) => write("info", v),
  warn: (...v) => write("warn", v),
  error: (...v) => write("error", v),
  rule: () => console.log(chalk.dim("─".repeat(46)))
}

export default logger
