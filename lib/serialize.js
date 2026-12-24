import { downloadMediaMessage } from "baileys"
import { get } from "./cache.js"

const wrappers = [
  "ephemeralMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "documentWithCaptionMessage",
  "editedMessage"
]

const media = new Set([
  "imageMessage",
  "videoMessage",
  "audioMessage",
  "documentMessage",
  "stickerMessage"
])

const types = [
  "conversation",
  "extendedTextMessage",
  "imageMessage",
  "videoMessage",
  "audioMessage",
  "documentMessage",
  "stickerMessage",
  "reactionMessage",
  "pollCreationMessage",
  "buttonsResponseMessage",
  "listResponseMessage",
  "templateButtonReplyMessage",
  "interactiveMessage",
  "buttonsMessage",
  "listMessage",
  "templateMessage",
  "productMessage",
  "protocolMessage"
]

function present(value) {
  return value !== undefined && value !== null && value !== ""
}

function unwrap(message) {
  let msg = message
  for (const key of wrappers) msg = msg?.[key]?.message || msg
  return msg
}

function stripped(message) {
  const inner = unwrap(message)
  const type = getType(inner)
  return media.has(type) && !inner[type]?.mediaKey
}

function getText(msg) {
  return (
    msg?.conversation ||
    msg?.extendedTextMessage?.text ||
    msg?.imageMessage?.caption ||
    msg?.videoMessage?.caption ||
    msg?.documentMessage?.caption ||
    msg?.reactionMessage?.text ||
    msg?.buttonsResponseMessage?.selectedButtonId ||
    msg?.listResponseMessage?.singleSelectReply?.selectedRowId ||
    msg?.templateButtonReplyMessage?.selectedId ||
    ""
  )
}

function getType(msg) {
  if (!msg) return

  for (const name of types) {
    if (present(msg[name])) return name
  }

  return Object.keys(msg).find((name) => name !== "messageContextInfo" && present(msg[name]))
}

function findContext(value, depth = 0) {
  if (!value || typeof value !== "object" || depth > 4) return

  if (value.contextInfo) return value.contextInfo

  for (const key of Object.keys(value)) {
    const found = findContext(value[key], depth + 1)
    if (found) return found
  }
}

function isMe(sock, jid) {
  const me = sock?.user
  if (!jid || !me) return false

  const target = String(jid).replace(/:\d+@/, "@")
  return [me.id, me.lid].some((id) => id && String(id).replace(/:\d+@/, "@") === target)
}

export function serialize(raw, sock, depth = 0) {
  const key = raw.key || {}
  const message = unwrap(raw.message)
  const context = findContext(message)
  const meId = sock?.user?.id?.replace(/:\d+@/, "@")
  const type = getType(message)
  const m = {
    raw,
    key,
    id: key.id,
    chat: key.remoteJid,
    sender: key.participant || (key.fromMe ? meId : key.remoteJid),
    senderRaw: key.participant || key.remoteJid,
    fromMe: key.fromMe === true,
    isGroup: String(key.remoteJid || "").endsWith("@g.us"),
    pushName: raw.pushName,
    text: getText(message),
    type,
    mimetype: message?.[type]?.mimetype,
    isMedia: media.has(type),
    message,
    contextInfo: context,
    mentionedJid: context?.mentionedJid || [],
    time: Number(raw.messageTimestamp || 0) * 1000
  }

  if (context?.quotedMessage && depth < 3) {
    const chat = context.remoteJid || m.chat
    const quotedKey = {
      remoteJid: chat,
      fromMe: isMe(sock, context.participant),
      id: context.stanzaId,
      participant: context.participant
    }
    let quotedMessage = context.quotedMessage

    if (stripped(quotedMessage)) {
      const stored = get(context.stanzaId)?.message
      if (stored && !stripped(stored)) quotedMessage = stored
    }

    const quotedRaw = {
      key: quotedKey,
      message: quotedMessage,
      messageTimestamp: context.quotedTimestamp || context.timestamp || 0,
      pushName: context.pushName
    }
    const quoted = serialize(quotedRaw, sock, depth + 1)
    quoted.quoteInfo = context
    quoted.download = (kind = "buffer") =>
      downloadMediaMessage(quotedRaw, kind, {}, { reuploadRequest: sock.updateMediaMessage })
    quoted.reply = (text, options = {}) =>
      sock.sendMessage(m.chat, { text }, { quoted: quotedRaw, ...options })
    quoted.react = (emoji) =>
      sock.sendMessage(m.chat, { react: { text: emoji, key: quotedKey } })
    m.quoted = quoted
  }

  m.react = (emoji) => sock.sendMessage(m.chat, { react: { text: emoji, key } })
  m.reply = (text, options = {}) =>
    sock.sendMessage(m.chat, { text }, { quoted: raw, ...options })
  m.send = (content, options = {}) => sock.sendMessage(m.chat, content, options)

  return m
}
