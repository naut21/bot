import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const folder = path.join(root, "data")
const messages = new Map()
const limit = 2000
const known = new Set([
  "conversation",
  "extendedTextMessage",
  "imageMessage",
  "videoMessage",
  "audioMessage",
  "documentMessage",
  "stickerMessage",
  "reactionMessage",
  "interactiveMessage",
  "buttonsMessage",
  "listMessage",
  "templateMessage",
  "productMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "ephemeralMessage",
  "documentWithCaptionMessage",
  "editedMessage",
  "protocolMessage"
])

const once = [
  "imageMessage",
  "videoMessage",
  "audioMessage"
]

const complex = new Set([
  "interactiveMessage",
  "buttonsMessage",
  "listMessage",
  "templateMessage",
  "productMessage",
  "albumMessage",
  "eventMessage",
  "pollCreationMessage",
  "pollCreationMessageV2",
  "pollCreationMessageV3",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "ephemeralMessage",
  "documentWithCaptionMessage",
  "editedMessage"
])

fs.mkdirSync(folder, { recursive: true })

let db = null
try {
  const sqlite = await import("node:sqlite")
  const Database = sqlite.DatabaseSync ?? sqlite.Database
  if (typeof Database === "function") {
    db = new Database(path.join(folder, "messages.sqlite"))
    db.exec("PRAGMA busy_timeout = 5000")
    db.exec("PRAGMA journal_mode = WAL")
    db.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        chat TEXT,
        time INTEGER,
        data TEXT NOT NULL
      )
    `)
  }
} catch (error) {
  db = null
  console.warn("SQLite integrado no disponible; usando caché en memoria:", error?.message || error)
}

const put = db?.prepare(`
  INSERT INTO messages (id, chat, time, data)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET chat = excluded.chat, time = excluded.time, data = excluded.data
`)
const find = db?.prepare("SELECT data FROM messages WHERE id = ?")
const trim = db?.prepare("DELETE FROM messages WHERE id NOT IN (SELECT id FROM messages ORDER BY time DESC LIMIT ?)")
let saved = 0

function seconds(value) {
  if (!value) return 0
  if (typeof value === "number") return value
  if (typeof value === "bigint") return Number(value)
  if (typeof value.toNumber === "function") return value.toNumber()
  return Number(value) || 0
}

function normalize(content) {
  if (!content || typeof content !== "object") return undefined
  if (typeof content.text === "string") return { conversation: content.text }
  return Object.keys(content).some((key) => known.has(key)) ? content : undefined
}

function interesting(message) {
  if (!message || typeof message !== "object") return false
  if (Object.keys(message).some((key) => complex.has(key))) return true
  return once.some((key) => message[key]?.viewOnce === true)
}

function encode(value) {
  return JSON.stringify(value, (key, item) => {
    if (typeof item === "bigint") {
      const num = Number(item)
      return Number.isSafeInteger(num) ? num : item.toString()
    }
    if (Buffer.isBuffer(item)) return { __buffer: item.toString("base64") }
    if (item?.type === "Buffer" && Array.isArray(item.data)) {
      return { __buffer: Buffer.from(item.data).toString("base64") }
    }
    if (item instanceof Uint8Array) {
      return { __buffer: Buffer.from(item).toString("base64") }
    }
    if (item && typeof item === "object" && typeof item.toNumber === "function" && "low" in item && "high" in item) {
      return item.toNumber()
    }
    if (typeof item === "function") return undefined
    return item
  })
}

function decode(value) {
  return JSON.parse(value, (key, item) => {
    if (item && typeof item === "object" && typeof item.__buffer === "string") {
      return Buffer.from(item.__buffer, "base64")
    }
    return item
  })
}

function weight(value) {
  try {
    return JSON.stringify(value || {}).length
  } catch {
    return 0
  }
}

function remember(record) {
  messages.set(record.id, record)
  if (messages.size > limit) messages.delete(messages.keys().next().value)
}

export function save(raw, force = false) {
  const id = raw?.key?.id
  if (!id) return

  const prev = messages.get(id)
  const keep = force || interesting(raw.message)
  const record = {
    id,
    key: raw.key || prev?.key,
    message: keep ? raw.message || prev?.message : prev?.message,
    rawNode: raw.rawNode || prev?.rawNode,
    timestamp: seconds(raw.messageTimestamp) || prev?.timestamp || 0,
    pushName: raw.pushName || prev?.pushName || ""
  }

  remember(record)

  try {
    if (put) {
      put.run(id, record.key?.remoteJid || "", record.timestamp, encode(record))
      saved++
      if (saved % 100 === 0) trim?.run(limit)
    }
  } catch {}
}

export function get(id) {
  if (!id) return undefined

  const hit = messages.get(id)
  if (hit) return hit

  try {
    if (!find) return undefined
    const row = find.get(id)
    if (!row) return undefined
    const record = decode(row.data)
    remember(record)
    return record
  } catch {
    return undefined
  }
}

export function pick(a, b) {
  return weight(a) >= weight(b) ? a : b
}

export function watch(sock) {
  const send = sock.sendMessage?.bind(sock)
  if (send) {
    sock.sendMessage = async (jid, content, options = {}) => {
      const result = await send(jid, content, options)
      if (result?.key?.id) {
        save({
          key: result.key,
          message: normalize(content),
          messageTimestamp: result.messageTimestamp || Math.floor(Date.now() / 1000)
        }, true)
      }
      return result
    }
  }

  const relay = sock.relayMessage?.bind(sock)
  if (relay) {
    sock.relayMessage = async (jid, message, options = {}) => {
      const id = await relay(jid, message, options)
      if (id) {
        save({
          key: { remoteJid: jid, id, fromMe: true },
          message,
          messageTimestamp: options.timestamp || Math.floor(Date.now() / 1000)
        }, true)
      }
      return id
    }
  }
}
