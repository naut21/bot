import {
  areJidsSameUser,
  downloadMediaMessage,
  getContentType,
  isJidGroup,
  isPnUser,
  jidNormalizedUser,
  normalizeMessageContent,
  toNumber
} from "baileys"
import { get } from "./cache.js"

const mediaTypes = new Set(["imageMessage", "videoMessage", "audioMessage", "documentMessage", "stickerMessage"])

export function extractText(message, type = getContentType(message)) {
  if (!message) return ""
  return (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    message.reactionMessage?.text ||
    message.buttonsResponseMessage?.selectedButtonId ||
    message.listResponseMessage?.singleSelectReply?.selectedRowId ||
    message.templateButtonReplyMessage?.selectedId ||
    message[type]?.caption ||
    message[type]?.text ||
    ""
  )
}

function isMe(sock, jid) {
  return Boolean(jid && sock?.user && [sock.user.id, sock.user.lid].some((id) => id && areJidsSameUser(id, jid)))
}

function isStrippedMedia(message) {
  const inner = normalizeMessageContent(message)
  const type = getContentType(inner)
  return mediaTypes.has(type) && !inner?.[type]?.mediaKey
}

export function serialize(raw, sock, depth = 0, preNormalized) {
  const key = raw.key || {}
  const message = preNormalized ?? normalizeMessageContent(raw.message)
  const type = getContentType(message)
  const context = message?.[type]?.contextInfo || message?.contextInfo
  const meId = sock?.user?.id ? jidNormalizedUser(sock.user.id) : undefined
  const senderRaw = key.participant || (key.fromMe ? meId : key.remoteJid)
  const sender = senderRaw ? jidNormalizedUser(senderRaw) : ""
  const senderAltRaw = key.participantAlt || key.remoteJidAlt
  const senderAlt = senderAltRaw ? jidNormalizedUser(senderAltRaw) : undefined

  let quotedCache
  let quotedLoaded = false

  const m = {
    raw,
    key,
    id: key.id,
    chat: key.remoteJid,
    sender,
    senderRaw: key.participant || key.remoteJid,
    senderAlt,
    senderPn: isPnUser(sender) ? sender : (isPnUser(senderAlt) ? senderAlt : undefined),
    fromMe: key.fromMe === true,
    isGroup: isJidGroup(key.remoteJid),
    pushName: raw.pushName,
    text: extractText(message, type),
    type,
    mimetype: message?.[type]?.mimetype,
    isMedia: mediaTypes.has(type),
    message,
    contextInfo: context,
    mentionedJid: context?.mentionedJid || [],
    time: toNumber(raw.messageTimestamp) * 1000,
    download: (kind = "buffer") => downloadMediaMessage({ key, message }, kind, {}, { reuploadRequest: sock.updateMediaMessage }),
    react: (emoji) => sock.sendMessage(key.remoteJid, { react: { text: emoji, key } }),
    reply: (text, options = {}) => sock.sendMessage(key.remoteJid, { text }, { quoted: raw, ...options }),
    send: (content, options = {}) => sock.sendMessage(key.remoteJid, content, options),
    get quoted() {
      if (quotedLoaded) return quotedCache
      quotedLoaded = true
      if (!context?.quotedMessage || depth >= 3) return undefined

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
      quoted.reply = (text, options = {}) => sock.sendMessage(m.chat, { text }, { quoted: quotedRaw, ...options })
      quoted.react = (emoji) => sock.sendMessage(m.chat, { react: { text: emoji, key: quotedKey } })
      return (quotedCache = quoted)
    }
  }

  return m
}
