
const isUrl = (input) => /^https?:\/\//i.test(input)
const errorText = (e) => {
  const raw = String(e?.message || e || "Fallo desconocido").split("\n")[0].replace(/\s+/g, " ").trim()
  if (/gallery-dl|command failed|unsupported url/i.test(raw)) return "No se pudo descargar el contenido de ese enlace."
  return raw.slice(0, 160) || "Fallo desconocido"
}

export default {
  command: ["ig", "instagram"],
  help: ["Instagram"],
  desc: ["Descarga fotos o videos de Instagram."],
  run: async ({ m, msg, sock, text }) => {
    const input = text?.trim()
    if (!input || !isUrl(input)) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: `🌵 *Ingresa la URL de Instagram para realizar la descarga.*`
      }, { quoted: msg.raw })
    }

    m.react("⏳").catch(() => {})

    try {
      const result = await api.dl.instagram(input)
      if (!result?.dl_url) throw new Error("No se encontró el archivo.")
      const media = await inspectMedia(result.dl_url, result.title || "instagram")
      const info = `\`乂 Instagram Downloader\` 🌱

- *Title ::* ${result.title || "Sin título"}
- *Type ::* ${media.kind}
- *URL ::* ${input}

> ${cf.bot_name}`
      await sendMedia(sock, msg, result.dl_url, media, info)
      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      await sock.sendMessage(msg.chat, {
        text: `🪵 *Ocurrió un error al intentar descargar :* ${errorText(e)}`
      }, { quoted: msg.raw })
    }
  }
}

const inspectMedia = async (url, fallbackName = "archivo") => {
  let mimetype = ""
  let fileName = fallbackName

  try {
    const res = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(15000) })
    mimetype = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase()
    const disposition = res.headers.get("content-disposition") || ""
    const name = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)/i)?.[1]
    if (name) fileName = decodeURIComponent(name)
  } catch {}

  let kind = mimetype.startsWith("video/") ? "Video" : mimetype.startsWith("image/") ? "Imagen" : "Archivo"
  const lower = String(url || "").toLowerCase()

  if (kind === "Archivo") {
    if (/video|\.mp4|_mp4/.test(lower)) {
      kind = "Video"
      mimetype ||= "video/mp4"
    } else if (/image|\.jpg|\.jpeg|\.png|_jpg|_png/.test(lower)) {
      kind = "Imagen"
      mimetype ||= "image/jpeg"
    }
  }

  return { mimetype, fileName, kind }
}

const sendMedia = async (sock, msg, url, media, caption) => {
  if (media.kind === "Video") {
    return sock.sendMessage(msg.chat, {
      video: { url },
      mimetype: media.mimetype || "video/mp4",
      caption
    }, { quoted: msg.raw })
  }

  if (media.kind === "Imagen") {
    return sock.sendMessage(msg.chat, {
      image: { url },
      mimetype: media.mimetype || "image/jpeg",
      caption
    }, { quoted: msg.raw })
  }

  return sock.sendMessage(msg.chat, {
    document: { url },
    mimetype: media.mimetype || "application/octet-stream",
    fileName: media.fileName,
    caption
  }, { quoted: msg.raw })
}
