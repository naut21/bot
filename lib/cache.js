import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { BufferJSON, normalizeMessageContent, toNumber } from "baileys"

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data")
const limit = 2000
const memory = new Map()

const wrapperTypes = new Set([
  "interactiveMessage", "buttonsMessage", "listMessage", "templateMessage", "productMessage",
  "albumMessage", "eventMessage", "pollCreationMessage", "pollCreationMessageV2", "pollCreationMessageV3",
  "viewOnceMessage", "viewOnceMessageV2", "viewOnceMessageV2Extension", "ephemeralMessage",
  "documentWithCaptionMessage", "editedMessage", "audioStickerMessage"
])

fs.mkdirSync(dataDir, { recursive: true })

let db = null
try {
  const sqlite = await import("node:sqlite")
  const Database = sqlite.DatabaseSync ?? sqlite.Database
  if (typeof Database === "function") {
    db = new Database(path.join(dataDir, "messages.sqlite"))
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;")
    db.exec("CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, chat TEXT, time INTEGER, data TEXT NOT NULL)")
  }
} catch (error) {
  console.warn("SQLite integrado no disponible; usando caché en memoria:", error?.message || error)
}

const insert = db?.prepare(`
  INSERT INTO messages (id, chat, time, data) VALUES (?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET chat = excluded.chat, time = excluded.time, data = excluded.data
`)
const find = db?.prepare("SELECT data FROM messages WHERE id = ?")
const trim = db?.prepare("DELETE FROM messages WHERE id NOT IN (SELECT id FROM messages ORDER BY time DESC LIMIT ?)")
let savedCount = 0

function shouldKeep(message) {
  if (!message || typeof message !== "object") return false
  if (Object.keys(message).some((key) => wrapperTypes.has(key))) return true
  const inner = normalizeMessageContent(message)
  return ["imageMessage", "videoMessage", "audioMessage"].some((key) => inner?.[key]?.viewOnce === true)
}

function remember(record) {
  memory.set(record.id, record)
  if (memory.size > limit) memory.delete(memory.keys().next().value)
}

export function save(raw, force = false) {
  const id = raw?.key?.id
  if (!id) return

  const prev = memory.get(id)
  const record = {
    id,
    key: raw.key || prev?.key,
    message: (force || shouldKeep(raw.message)) ? raw.message || prev?.message : prev?.message,
    rawNode: raw.rawNode || prev?.rawNode,
    timestamp: toNumber(raw.messageTimestamp) || prev?.timestamp || 0,
    pushName: raw.pushName || prev?.pushName || ""
  }

  remember(record)
  if (!record.message && !record.rawNode) return
  try {
    if (!insert) return
    insert.run(id, record.key?.remoteJid || "", record.timestamp, JSON.stringify(record, BufferJSON.replacer))
    if (++savedCount % 100 === 0) trim?.run(limit)
  } catch {}
}

export function get(id) {
  if (!id) return undefined
  if (memory.has(id)) return memory.get(id)
  try {
    const row = find?.get(id)
    if (!row) return undefined
    const record = JSON.parse(row.data, BufferJSON.reviver)
    remember(record)
    return record
  } catch {
    return undefined
  }
}

export function watch(sock) {
  const originalSend = sock.sendMessage?.bind(sock)
  if (originalSend) {
    sock.sendMessage = async (jid, content, options = {}) => {
      const res = await originalSend(jid, content, options)
      if (res?.key?.id) {
        const message = res.message || (typeof content?.text === "string" ? { conversation: content.text } : undefined)
        save({ key: res.key, message, messageTimestamp: res.messageTimestamp || Math.floor(Date.now() / 1000) }, true)
      }
      return res
    }
  }

  const originalRelay = sock.relayMessage?.bind(sock)
  if (originalRelay) {
    sock.relayMessage = async (jid, message, options = {}) => {
      const id = await originalRelay(jid, message, options)
      if (id) save({ key: { remoteJid: jid, id, fromMe: true }, message, messageTimestamp: options.timestamp || Math.floor(Date.now() / 1000) }, true)
      return id
    }
  }
}

export function close() {
  try { db?.close?.() } catch {}
}
