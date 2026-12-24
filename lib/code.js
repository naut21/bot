import { createRequire } from "module"
import path from "path"
import { fileURLToPath } from "url"
import { inspect } from "util"

const require = createRequire(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../index.js"))
const AsyncFunction = (async () => {}).constructor
const params = ["sock", "m", "chat", "sender", "require", "fetch", "console"]

export function format(value) {
  if (typeof value === "string") return value
  if (typeof value === "function") return value.toString()
  if (value instanceof Error) return value.stack || value.message
  return inspect(value, { depth: 6, colors: false, breakLength: 120, maxArrayLength: null, maxStringLength: null })
}

export async function run(code, { sock, m }) {
  const logs = []
  const log = (...values) => logs.push(values.map(format).join(" "))
  const fakeConsole = { log, info: log, warn: log, error: log, debug: log }

  let fn
  try {
    fn = new AsyncFunction(...params, `return (${code}\n)`)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    fn = new AsyncFunction(...params, code)
  }

  let result
  try {
    result = await fn(sock, m, m.chat, m.sender, require, fetch, fakeConsole)
  } catch (error) {
    error.logs = logs
    throw error
  }

  const isSent = result && typeof result === "object" && result.key?.id && result.message && "messageTimestamp" in result
  return { logs, result: isSent ? undefined : result }
}

export async function send(m, text) {
  const value = String(text ?? "").trim()
  if (value) await m.reply(value)
}
