import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"
import { fileURLToPath } from "node:url"
import { proto, prepareWAMessageMedia, generateMessageIDV2 } from "baileys"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const stickersDir = path.join(root, "data", "reactsch")
const GAP_MS = 500
const TIMEOUT_MS = 15000
const MAX_COUNT = 20

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  sleep(ms).then(() => { throw new Error(`${label} timeout`) })
])

const cleanName = (raw) => String(raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "")
const stickerPath = (name) => path.join(stickersDir, `${name}.webp`)

function listSaved() {
  if (!fs.existsSync(stickersDir)) return []
  return fs.readdirSync(stickersDir).filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -5))
}

async function resolveChannel(sock, raw) {
  const link = String(raw || "").match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i)
  if (link) {
    const meta = await withTimeout(sock.newsletterMetadata("invite", link[1]), 30000, "resolve canal")
    return meta?.id || null
  }
  if (/^\d{10,25}@newsletter$/i.test(raw)) return raw
  if (/^\d{15,25}$/.test(raw)) return `${raw}@newsletter`
  return null
}

async function fetchPosts(sock, channelJid, count = 50) {
  const res = await withTimeout(sock.query({
    tag: "iq",
    attrs: { id: sock.generateMessageTag(), type: "get", xmlns: "newsletter", to: "s.whatsapp.net" },
    content: [{ tag: "messages", attrs: { type: "jid", jid: channelJid, count: String(count) } }]
  }), 30000, "mensajes del canal")

  const kids = (node, tag) => (node?.content || []).filter((c) => c?.tag === tag)
  const messages = kids(res, "messages")[0] || kids(kids(res, "message_updates")[0], "messages")[0]
  if (!messages) return []

  return kids(messages, "message").map(({ attrs = {} }) => ({
    serverId: attrs.server_id || "",
    id: attrs.id || "",
    timestamp: parseInt(attrs.t || "0", 10) || 0,
    isSender: attrs.is_sender === "true"
  }))
}

async function uploadChannelSticker(sock, channelJid, buf) {
  let handle = null
  const upload = async (...args) => {
    const result = await sock.waUploadToServer(...args)
    if (result?.handle) handle = result.handle
    return result
  }

  const prepared = await withTimeout(
    prepareWAMessageMedia({ sticker: buf }, { upload, jid: channelJid }),
    TIMEOUT_MS,
    "subida de sticker"
  )

  const node = prepared.stickerMessage
  node.height = 512
  node.width = 512
  node.mimetype = "image/webp"
  node.isAnimated = Boolean(node.isAnimated)
  node.isAvatar = false
  node.isAiSticker = false
  node.isLottie = Boolean(node.isLottie)
  node.contextInfo = node.contextInfo || {}
  node.stickerSentTs = Date.now()
  if (!node.url && node.directPath) node.url = `https://mmg.whatsapp.net${node.directPath}`

  return { node, handle }
}

export default {
  command: ["reactsch"],
  desc: "Reacciona con stickers a un mensaje de un canal.",
  usage: "<save|eliminate|list|link> [nombre] [cantidad]",
  creator: true,
  run: async ({ msg, sock, args, usedPrefix = "." }) => {
    const sub = (args[0] || "").toLowerCase()

    if (sub === "save") {
      const name = cleanName(args[1])
      if (!name) throw `🪴 Usa: ${usedPrefix}reactsch save <nombre> (respondiendo a un sticker).`
      if (msg.quoted?.type !== "stickerMessage") throw "🪴 Responde a un sticker para guardarlo."

      fs.mkdirSync(stickersDir, { recursive: true })
      const buf = await msg.quoted.download()
      if (!buf?.length) throw "❌ No se pudo descargar el sticker."
      fs.writeFileSync(stickerPath(name), buf)

      return sock.sendMessage(msg.chat, {
        text: `✅ Sticker *${name}* guardado.`
      }, { quoted: msg.raw })
    }

    if (sub === "eliminate") {
      const name = cleanName(args[1])
      if (!name) throw `🪴 Usa: ${usedPrefix}reactsch eliminate <nombre>`
      const file = stickerPath(name)
      if (!fs.existsSync(file)) throw `❌ No existe el sticker *${name}*.`
      fs.unlinkSync(file)

      return sock.sendMessage(msg.chat, {
        text: `🗑️ Sticker *${name}* eliminado.`
      }, { quoted: msg.raw })
    }

    if (sub === "list") {
      const saved = listSaved()
      if (!saved.length) throw `📭 No hay stickers guardados.\nUsa: ${usedPrefix}reactsch save <nombre>`
      return sock.sendMessage(msg.chat, {
        text: `📦 *Stickers guardados (${saved.length}):*\n${saved.map((n) => `› ${n}`).join("\n")}`
      }, { quoted: msg.raw })
    }

    const first = args[0] || ""
    const isChannelArg = /whatsapp\.com\/channel\//i.test(first) || /^\d{10,25}@newsletter$/i.test(first) || /^\d{15,25}$/.test(first)
    const quotedChannel = !isChannelArg && String(msg.quoted?.key?.remoteJid || "").endsWith("@newsletter")
      ? msg.quoted.key.remoteJid
      : null

    if (!isChannelArg && !quotedChannel) {
      return sock.sendMessage(msg.chat, {
        text: `🖼️ *Reacción con stickers en canal*

› ${usedPrefix}reactsch save <nombre> _(responde a un sticker)_
› ${usedPrefix}reactsch eliminate <nombre>
› ${usedPrefix}reactsch list
› ${usedPrefix}reactsch <link_canal> [nombre] [cantidad]`
      }, { quoted: msg.raw })
    }

    const rest = isChannelArg ? args.slice(1) : args
    const countToken = rest.find((a) => /^\d{1,2}$/.test(a))
    const nameToken = rest.find((a) => a !== countToken)
    const count = countToken ? Math.max(1, Math.min(parseInt(countToken, 10), MAX_COUNT)) : 1
    const postId = isChannelArg ? first.match(/whatsapp\.com\/channel\/[A-Za-z0-9_-]+\/(\d{1,10})/i)?.[1] : null

    let buf
    if (nameToken) {
      const file = stickerPath(cleanName(nameToken))
      if (!fs.existsSync(file)) throw `❌ No existe el sticker *${nameToken}*.`
      buf = fs.readFileSync(file)
    } else if (msg.quoted?.type === "stickerMessage") {
      buf = await msg.quoted.download()
    } else {
      const saved = listSaved()
      if (!saved.length) throw `📭 No hay stickers guardados. Usa: ${usedPrefix}reactsch save <nombre>`
      buf = fs.readFileSync(stickerPath(saved[0]))
    }

    const channelJid = quotedChannel || await resolveChannel(sock, first)
    if (!channelJid) throw "❌ No se pudo resolver el enlace del canal."

    const posts = await fetchPosts(sock, channelJid, 50)
    const post = postId
      ? posts.find((p) => String(p.serverId) === String(postId))
      : posts.reduce((a, b) => (!a || b.timestamp > a.timestamp ? b : a), null)
    if (!post?.serverId) {
      throw postId
        ? `❌ No encontré el post #${postId} entre los últimos 50 mensajes.`
        : "❌ No hay publicaciones en el canal."
    }

    const { node, handle } = await uploadChannelSticker(sock, channelJid, buf)
    const parentMessageKey = { remoteJid: channelJid, fromMe: post.isSender, id: post.id || String(post.serverId) }

    let sent = 0
    for (let i = 0; i < count; i++) {
      const payload = proto.Message.fromObject({
        messageContextInfo: {
          messageSecret: crypto.randomBytes(32),
          messageAssociation: { associationType: 11, parentMessageKey }
        },
        associatedChildMessage: { message: { stickerMessage: node } }
      })

      const ack = await withTimeout(sock.query({
        tag: "message",
        attrs: {
          to: channelJid,
          id: generateMessageIDV2(sock.user?.id),
          type: "media",
          ...(handle ? { media_id: handle } : {})
        },
        content: [
          { tag: "meta", attrs: { message_association_type: "sticker_annotation" } },
          { tag: "plaintext", attrs: { mediatype: "sticker" }, content: proto.Message.encode(payload).finish() }
        ]
      }), TIMEOUT_MS, "envío de sticker al canal")

      if (ack?.attrs?.error) {
        throw `❌ El servidor rechazó el sticker ${sent + 1}/${count} (error ${ack.attrs.error}).`
      }
      sent++
      if (i < count - 1) await sleep(GAP_MS)
    }

    await sock.sendMessage(msg.chat, {
      text: `✅ *${sent}* sticker${sent === 1 ? "" : "s"} enviado${sent === 1 ? "" : "s"} al post #${post.serverId}.`
    }, { quoted: msg.raw })
  }
}
