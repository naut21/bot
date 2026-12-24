import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { inspect } from "node:util"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const req = createRequire(path.join(root, "index.js"))
const AsyncFunction = (async () => {}).constructor
const names = ["sock", "m", "chat", "sender", "require", "fetch", "console"]
const native = { fetch, Headers, Request, Response, FormData, AbortController, AbortSignal }

function load(id) {
  if (id === "undici") return native
  return req(id)
}

export function format(value) {
  if (typeof value === "string") return value
  if (typeof value === "function") return value.toString()
  if (value instanceof Error) return value.stack || value.message
  return inspect(value, {
    depth: 6,
    colors: false,
    breakLength: 120,
    maxArrayLength: 10000000000,
    maxStringLength: 400000000000
  })
}

function sent(value) {
  return Boolean(
    value &&
    typeof value === "object" &&
    value.key?.id &&
    value.message &&
    "messageTimestamp" in value
  )
}

export async function run(code, { sock, m }) {
  const logs = []
  const log = (...args) => {
    logs.push(args.map(format).join(" "))
  }
  const console = { log, info: log, warn: log, error: log, debug: log }
  let fn

  try {
    fn = new AsyncFunction(...names, `return (${code}\n)`)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    fn = new AsyncFunction(...names, code)
  }

  let result
  try {
    result = await fn(sock, m, m.chat, m.sender, load, fetch, console)
  } catch (error) {
    error.logs = logs
    throw error
  }

  return { logs, result: sent(result) ? undefined : result }
}

export async function send(m, text) {
  const value = String(text ?? "").trim()
  if (!value) return

  await m.reply(value)
}
