import { randomInt } from "crypto"
import sharp from "sharp"

const MAX_STICKERS = 60
const MAX_STICKER_BYTES = 1024 * 1024
const isPackUrl = (input) => /^https?:\/\/(?:www\.)?sticker\.ly\/\S+/i.test(input)
const errorText = (e) => String(e?.message || "Fallo desconocido").split("\n")[0].replace(/\s+/g, " ").trim().slice(0, 160) || "Fallo desconocido"

export default {
  command: ["stickers", "spack", "stickerly"],
  help: ["Stickers"],
  desc: ["Busca y envía paquetes de stickers."],
  run: async ({ m, msg, sock, text }) => {
    const input = text?.trim()
    if (!input) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: "🪴 *Ingresa el nombre del paquete de stickers para realizar la búsqueda.*"
      }, { quoted: msg.raw })
    }

    m.react("⏳").catch(() => {})

    try {
      const found = await getPack(input)
      const { pack, info } = found
      const url = info?.url || input
      const stickers = await prepareStickers(pack.stickers)
      if (!stickers.length) throw new Error("El paquete no tiene stickers disponibles.")
      const cover = await prepareCover(pack.thumbnailUrl || info?.thumbnailUrl)
      const name = String(pack.name || info?.name || "Sticker Pack").trim()
      const author = String(pack.author?.username || pack.author?.name || info?.author || "Desconocido").trim()
      const total = Number(pack.stickerCount || stickers.length)
      const card = `\`乂 Sticker Pack\` 🍂

- *Name ::* ${name}
- *Author ::* ${author}
- *Stickers ::* ${total}
- *URL ::* ${url}

> ${cf.bot_name}`

      await sock.sendMessage(msg.chat, { text: card }, { quoted: msg.raw })
      await sock.sendMessage(msg.chat, {
        stickerPack: {
          name: `${name} - ${author}`,
          publisher: cf.bot_name,
          cover,
          stickers
        }
      }, { quoted: msg.raw })
      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      await sock.sendMessage(msg.chat, {
        text: `🌿 *Ocurrió un error al intentar descargar :* ${errorText(e)}`
      }, { quoted: msg.raw })
    }
  }
}

const getPack = async (input) => {
  if (isPackUrl(input)) {
    return { pack: await api.dl.stickerly(input), info: { url: input } }
  }

  const result = await api.search.stickerly(input)
  const results = Array.isArray(result) ? result : []
  const valid = results.filter((item) => item?.url && Number(item.stickerCount || 0) > 0 && Number(item.stickerCount || 0) <= MAX_STICKERS)
  const free = valid.filter((item) => !item.isPaid)
  const candidates = free.length ? [...free] : [...valid]
  if (!candidates.length) throw new Error("No se encontraron resultados.")

  let lastError = null
  for (let attempt = 0; attempt < Math.min(3, candidates.length); attempt++) {
    const info = candidates.splice(randomInt(candidates.length), 1)[0]
    try {
      const pack = await api.dl.stickerly(info.url)
      if (Array.isArray(pack?.stickers) && pack.stickers.length) return { pack, info }
    } catch (e) {
      lastError = e
    }
  }

  throw lastError || new Error("No se encontró un paquete disponible.")
}

const prepareStickers = async (list) => {
  const items = (Array.isArray(list) ? list : []).filter((item) => item?.imageUrl).slice(0, MAX_STICKERS)
  const checked = await Promise.all(items.map(async (item) => {
    try {
      const res = await fetch(item.imageUrl, { method: "HEAD", signal: AbortSignal.timeout(15000) })
      if (!res.ok) return null
      const size = Number(res.headers.get("content-length") || 0)
      const type = (res.headers.get("content-type") || "").toLowerCase()
      if (size && size > MAX_STICKER_BYTES) return null
      if (type && !type.startsWith("image/")) return null
    } catch {}
    return { data: { url: item.imageUrl } }
  }))
  return checked.filter(Boolean)
}

const prepareCover = async (url) => {
  if (!url) throw new Error("No se encontró la portada del paquete.")
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const buffer = Buffer.from(await res.arrayBuffer())
  return sharp(buffer, { animated: false })
    .resize(252, 252, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
}
