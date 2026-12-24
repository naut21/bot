import { downloadMediaMessage } from "baileys"
import { get } from "./cache.js"

const wrappers = ["ephemeralMessage", "viewOnceMessage", "viewOnceMessageV2", "viewOnceMessageV2Extension", "documentWithCaptionMessage", "editedMessage"]
const mediaTypes = new Set(["imageMessage", "videoMessage", "audioMessage", "documentMessage", "stickerMessage"])
const knownTypes = [
  "conversation", "extendedTextMessage", "imageMessage", "videoMessage", "audioMessage",
  "documentMessage", "stickerMessage", "reactionMessage", "pollCreationMessage",
  "buttonsResponseMessage", "listResponseMessage", "templateButtonReplyMessage",
  "interactiveMessage", "buttonsMessage", "listMessage", "templateMessage", "productMessage", "protocolMessage"
]

const cleanJid = (jid) => String(jid || "").replace(/:\d+@/, "@")

function unwrap(message) {
  let result = message
  for (const key of wrappers) result = result?.[key]?.message || result
  return result
}

function typeOf(message) {
  if (!message) return
  for (const type of knownTypes) {
    if (message[type] !== undefined && message[type] !== null && message[type] !== "") return type
  }
  return Object.keys(message).find((key) => key !== "messageContextInfo" && message[key] != null && message[key] !== "")
}

function textOf(message) {
  return (
    message?.conversation ||
    message?.extendedTextMessage?.text ||
    message?.imageMessage?.caption ||
    message?.videoMessage?.caption ||
    message?.documentMessage?.caption ||
    message?.reactionMessage?.text ||
    message?.buttonsResponseMessage?.selectedButtonId ||
    message?.listResponseMessage?.singleSelectReply?.selectedRowId ||
    message?.templateButtonReplyMessage?.selectedId ||
    ""
  )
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
  if (!jid || !sock?.user) return false
  const target = cleanJid(jid)
  return [sock.user.id, sock.user.lid].some((id) => id && cleanJid(id) === target)
}

function isStrippedMedia(message) {
  const inner = unwrap(message)
  const type = typeOf(inner)
  return mediaTypes.has(type) && !inner[type]?.mediaKey
}

export function serialize(raw, sock, depth = 0) {
  const key = raw.key || {}
  const message = unwrap(raw.message)
  const context = findContext(message)
  const type = typeOf(message)
  const meId = sock?.user?.id ? cleanJid(sock.user.id) : undefined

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
    text: textOf(message),
    type,
    mimetype: message?.[type]?.mimetype,
    isMedia: mediaTypes.has(type),
    message,
    contextInfo: context,
    mentionedJid: context?.mentionedJid || [],
    time: Number(raw.messageTimestamp || 0) * 1000,
    react: (emoji) => sock.sendMessage(key.remoteJid, { react: { text: emoji, key } }),
    reply: (text, options = {}) => sock.sendMessage(key.remoteJid, { text }, { quoted: raw, ...options }),
    send: (content, options = {}) => sock.sendMessage(key.remoteJid, content, options)
  }

  if (context?.quotedMessage && depth < 3) {
    let quotedMessage = context.quotedMessage
    if (isStrippedMedia(quotedMessage)) {
      const stored = get(context.stanzaId)?.message
      if (stored && !isStrippedMedia(stored)) quotedMessage = stored
    }

    const quotedKey = {
      remoteJid: context.remoteJid || m.chat,
      fromMe: isMe(sock, context.participant),
      id: context.stanzaId,
      participant: context.participant
    }
    const quotedRaw = {
      key: quotedKey,
      message: quotedMessage,
      messageTimestamp: context.quotedTimestamp || context.timestamp || 0,
      pushName: context.pushName
    }

    const quoted = serialize(quotedRaw, sock, depth + 1)
    quoted.quoteInfo = context
    quoted.download = (kind = "buffer") => downloadMediaMessage(quotedRaw, kind, {}, { reuploadRequest: sock.updateMediaMessage })
    quoted.reply = (text, options = {}) => sock.sendMessage(m.chat, { text }, { quoted: quotedRaw, ...options })
    quoted.react = (emoji) => sock.sendMessage(m.chat, { react: { text: emoji, key: quotedKey } })
    m.quoted = quoted
  }

  return m
}
