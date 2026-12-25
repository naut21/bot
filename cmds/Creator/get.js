const MAX_MEDIA_BYTES = 100 * 1024 * 1024
const MAX_TEXT_LEN = 65000

export default {
  command: ["get", "fetch"],
  help: ["Get"],
  desc: ["Hace fetch a una URL (JSON, texto o media)."],
  usage: "<url> [-H Header: Valor]",
  creator: true,
  run: async ({ m, msg, sock, text, usedPrefix = ".", command = "get" }) => {
    const raw = String(text || "").trim()
    if (!raw) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: `🌵 *¡Falta la URL!*\n\n- 🌐 *Uso:* ${usedPrefix}${command} <url>\n\n> Headers opcionales:\n${usedPrefix}${command} https://ejemplo.com -H "Authorization: Bearer token"\nO en líneas separadas:\nHeader: Valor`
      }, { quoted: msg.raw })
    }

    const { url, headers } = parseInput(raw)
    if (!url || !/^https?:\/\//i.test(url)) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: "🌵 *¡URL inválida!*\n\n- ⚠️ Debe empezar con `http://` o `https://`."
      }, { quoted: msg.raw })
    }

    m.react("⏳").catch(() => {})
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(120000)
      })
      const contentType = (res.headers.get("content-type") || "application/octet-stream").split(";")[0].trim().toLowerCase()
      const fileName = getFileName(res, url)

      if (contentType.includes("json")) {
        const body = await res.text()
        let formatted = body
        try { formatted = JSON.stringify(JSON.parse(body), null, 2) } catch {}

        if (formatted.length > MAX_TEXT_LEN) {
          await sock.sendMessage(msg.chat, {
            document: Buffer.from(formatted),
            mimetype: "application/json",
            fileName: fileName.endsWith(".json") ? fileName : `${fileName}.json`
          }, { quoted: msg.raw })
        } else {
          await sock.sendMessage(msg.chat, { text: formatted || "{}" }, { quoted: msg.raw })
        }
        return m.react("✅").catch(() => {})
      }

      if (contentType.startsWith("text/") || contentType.includes("xml") || contentType.includes("javascript")) {
        const body = await res.text()
        if (body.length > MAX_TEXT_LEN) {
          await sock.sendMessage(msg.chat, {
            document: Buffer.from(body),
            mimetype: contentType,
            fileName
          }, { quoted: msg.raw })
        } else {
          await sock.sendMessage(msg.chat, { text: body || "(vacío)" }, { quoted: msg.raw })
        }
        return m.react("✅").catch(() => {})
      }

      const buffer = Buffer.from(await res.arrayBuffer())
      const asDoc = buffer.length > MAX_MEDIA_BYTES

      if (!asDoc && contentType.startsWith("image/")) {
        await sock.sendMessage(msg.chat, { image: buffer, mimetype: contentType }, { quoted: msg.raw })
      } else if (!asDoc && contentType.startsWith("video/")) {
        await sock.sendMessage(msg.chat, { video: buffer, mimetype: contentType }, { quoted: msg.raw })
      } else if (!asDoc && contentType.startsWith("audio/")) {
        await sock.sendMessage(msg.chat, { audio: buffer, mimetype: contentType, fileName }, { quoted: msg.raw })
      } else {
        await sock.sendMessage(msg.chat, { document: buffer, mimetype: contentType, fileName }, { quoted: msg.raw })
      }

      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      await sock.sendMessage(msg.chat, {
        text: `🌵 *¡Error al hacer fetch!*\n\n- ⚠️ ${e?.message || "Fallo desconocido"}`
      }, { quoted: msg.raw })
    }
  }
}

function parseInput(raw) {
  const headers = {}
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let firstLine = lines.shift() || ""

  const url = firstLine.split(/\s+/)[0]
  const inline = firstLine.slice(url.length)

  for (const match of inline.matchAll(/-H\s+(?:"([^"]+)"|'([^']+)'|(\S+))/gi)) {
    addHeader(headers, match[1] || match[2] || match[3])
  }
  for (const line of lines) {
    addHeader(headers, line.replace(/^-H\s+/i, "").replace(/^["']|["']$/g, ""))
  }

  return { url, headers }
}

function addHeader(headers, raw) {
  const idx = String(raw || "").indexOf(":")
  if (idx === -1) return
  const key = raw.slice(0, idx).trim()
  const value = raw.slice(idx + 1).trim()
  if (key) headers[key] = value
}

function getFileName(res, url) {
  const disp = res.headers.get("content-disposition") || ""
  const match = disp.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i)
  if (match?.[1]) return decodeURIComponent(match[1])
  try {
    const base = new URL(url).pathname.split("/").pop()
    if (base) return decodeURIComponent(base)
  } catch {}
  return "archivo"
}
