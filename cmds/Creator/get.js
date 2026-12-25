import { createWriteStream } from "fs"
import { unlink } from "fs/promises"
import { tmpdir } from "os"
import { join, extname } from "path"
import { randomUUID } from "crypto"

const MAX_DOWNLOAD_BYTES = 250 * 1024 * 1024
const MAX_MEDIA_INLINE_BYTES = 100 * 1024 * 1024
const MAX_TEXT_LEN = 65000
const DEFAULT_TIMEOUT = 300000
const botName = globalThis.cf?.bot_name || "𝚃𝙲 // 𝙰𝚃𝙻𝙰𝚂"

export default {
  command: ["get", "fetch"],
  help: ["Get"],
  desc: ["Hace fetch a una URL (JSON, texto, media o info)."],
  usage: "<url> [-info] [-H Header: Valor]",
  creator: true,
  run: async ({ m, msg, sock, text, usedPrefix = ".", command = "get" }) => {
    const raw = String(text || "").trim()
    if (!raw) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: [
          `\`乂 URL Fetch 🪴\``,
          "",
          `- *Uso ::* ${usedPrefix}${command} <url>`,
          `- *Info ::* ${usedPrefix}${command} <url> -info`,
          `- *Header ::* ${usedPrefix}${command} <url> -H "Authorization: Bearer token"`,
          "",
          `> ${botName}`
        ].join("\n")
      }, { quoted: msg.raw })
    }

    const { url, headers, info } = parseInput(raw)
    if (!url || !/^https?:\/\//i.test(url)) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: [
          `\`乂 URL Fetch 🪴\``,
          "",
          `- *Estado ::* URL inválida`,
          `- *Detalle ::* Debe empezar con http:// o https://`,
          "",
          `> ${botName}`
        ].join("\n")
      }, { quoted: msg.raw })
    }

    m.react("⏳").catch(() => {})
    try {
      if (info) {
        await sendInfo({ msg, sock, url, headers })
        return m.react("✅").catch(() => {})
      }

      const res = await fetch(url, {
        headers,
        redirect: "follow",
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT)
      })

      const contentType = getContentType(res)
      const fileName = getFileName(res, url, contentType)
      const size = getContentLength(res)

      if (!res.ok && !isTextLike(contentType)) {
        m.react("🍂").catch(() => {})
        return sock.sendMessage(msg.chat, {
          text: [
            `\`乂 URL Fetch 🪴\``,
            "",
            `- *Estado ::* Error HTTP`,
            `- *URL ::* ${url}`,
            res.url && res.url !== url ? `- *Final ::* ${res.url}` : null,
            `- *Status ::* ${res.status} ${res.statusText || ""}`.trim(),
            `- *Tipo ::* ${contentType || "desconocido"}`,
            size ? `- *Tamaño ::* ${formatBytes(size)}` : null,
            "",
            `> ${botName}`
          ].filter(Boolean).join("\n")
        }, { quoted: msg.raw })
      }

      if (size && size > MAX_DOWNLOAD_BYTES) {
        m.react("🍂").catch(() => {})
        return sock.sendMessage(msg.chat, {
          text: formatTooLarge({ url, res, contentType, fileName, size })
        }, { quoted: msg.raw })
      }

      if (isTextLike(contentType)) {
        const body = await readTextLimited(res, MAX_DOWNLOAD_BYTES)
        let out = body

        if (contentType.includes("json")) {
          try { out = JSON.stringify(JSON.parse(body), null, 2) } catch {}
        }

        const header = !res.ok
          ? [
              `\`乂 URL Fetch 🪴\``,
              "",
              `- *Status ::* ${res.status} ${res.statusText || ""}`.trim(),
              res.url && res.url !== url ? `- *Final ::* ${res.url}` : null,
              "",
              ""
            ].filter(Boolean).join("\n")
          : ""

        const finalText = header ? `${header}${out || "(vacío)"}` : (out || "(vacío)")

        if (finalText.length > MAX_TEXT_LEN) {
          await sock.sendMessage(msg.chat, {
            document: Buffer.from(finalText),
            mimetype: contentType.includes("json") ? "application/json" : (contentType || "text/plain"),
            fileName: ensureExt(fileName, contentType)
          }, { quoted: msg.raw })
        } else {
          await sock.sendMessage(msg.chat, { text: finalText }, { quoted: msg.raw })
        }
        return m.react("✅").catch(() => {})
      }

      const tmpPath = join(tmpdir(), `get-${randomUUID()}${extFromNameOrType(fileName, contentType)}`)
      let downloaded = 0
      try {
        downloaded = await downloadToFile(res, tmpPath, MAX_DOWNLOAD_BYTES)
      } catch (e) {
        await unlink(tmpPath).catch(() => {})
        throw e
      }

      const finalName = ensureExt(fileName, contentType)
      const asDocument = downloaded > MAX_MEDIA_INLINE_BYTES
      const fileRef = { url: tmpPath }
      const caption = [
        `\`乂 URL Fetch 🪴\``,
        "",
        `- *Nombre ::* ${finalName}`,
        `- *Tipo ::* ${contentType || "application/octet-stream"}`,
        `- *Tamaño ::* ${formatBytes(downloaded)}`,
        "",
        `> ${botName}`
      ].join("\n")

      try {
        if (!asDocument && contentType.startsWith("image/")) {
          await sock.sendMessage(msg.chat, { image: fileRef, mimetype: contentType, caption }, { quoted: msg.raw })
        } else if (!asDocument && contentType.startsWith("video/")) {
          await sock.sendMessage(msg.chat, { video: fileRef, mimetype: contentType, caption }, { quoted: msg.raw })
        } else if (!asDocument && contentType.startsWith("audio/")) {
          await sock.sendMessage(msg.chat, { audio: fileRef, mimetype: contentType, fileName: finalName, ptt: false }, { quoted: msg.raw })
        } else {
          await sock.sendMessage(msg.chat, { document: fileRef, mimetype: contentType || "application/octet-stream", fileName: finalName, caption }, { quoted: msg.raw })
        }
      } finally {
        await unlink(tmpPath).catch(() => {})
      }

      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      await sock.sendMessage(msg.chat, {
        text: [
          `\`乂 URL Fetch 🪴\``,
          "",
          `- *Estado ::* Error al hacer fetch`,
          `- *Detalle ::* ${e?.name === "TimeoutError" ? "La descarga tardó demasiado (timeout)." : (e?.message || "Fallo desconocido")}`,
          "",
          `> ${botName}`
        ].join("\n")
      }, { quoted: msg.raw })
    }
  }
}

async function sendInfo({ msg, sock, url, headers }) {
  let res = null
  try {
    res = await fetch(url, {
      method: "HEAD",
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(30000)
    })
  } catch {}

  const needsFallback = !res || !res.ok || (!res.headers.get("content-length") && !res.headers.get("content-type"))
  if (needsFallback) {
    try {
      const getRes = await fetch(url, {
        method: "GET",
        headers: { ...headers, Range: "bytes=0-0" },
        redirect: "follow",
        signal: AbortSignal.timeout(30000)
      })
      try { getRes.body?.cancel() } catch {}
      if (!res || !res.ok || getRes.ok) res = getRes
    } catch {}
  }

  if (!res) {
    return sock.sendMessage(msg.chat, {
      text: [
        `\`乂 URL Info 🪴\``,
        "",
        `- *Estado ::* No se pudo obtener info`,
        `- *URL ::* ${url}`,
        "",
        `> ${botName}`
      ].join("\n")
    }, { quoted: msg.raw })
  }

  const contentType = getContentType(res) || "desconocido"
  const size = getContentLength(res)
  const fileName = getFileName(res, res.url || url, contentType)

  await sock.sendMessage(msg.chat, {
    text: [
      `\`乂 URL Info 🪴\``,
      "",
      `- *URL ::* ${url}`,
      res.url && res.url !== url ? `- *Final ::* ${res.url}` : null,
      `- *Status ::* ${res.status} ${res.statusText || ""}`.trim(),
      `- *OK ::* ${res.ok ? "Sí" : "No"}`,
      `- *Tipo ::* ${contentType}`,
      `- *Nombre ::* ${fileName}`,
      `- *Tamaño ::* ${size ? `${formatBytes(size)} (${size.toLocaleString("es")} bytes)` : "desconocido"}`,
      res.headers.get("accept-ranges") ? `- *Ranges ::* ${res.headers.get("accept-ranges")}` : null,
      res.headers.get("last-modified") ? `- *Modificado ::* ${res.headers.get("last-modified")}` : null,
      res.headers.get("server") ? `- *Server ::* ${res.headers.get("server")}` : null,
      "",
      `> ${botName}`
    ].filter(Boolean).join("\n")
  }, { quoted: msg.raw })
}

function parseInput(raw) {
  const headers = {}
  let info = false
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let firstLine = lines.shift() || ""

  if (/(?:^|\s)--?info(?:\s|$)/i.test(firstLine)) {
    info = true
    firstLine = firstLine.replace(/(?:^|\s)--?info(?:\s|$)/ig, " ").trim()
  }

  const url = (firstLine.split(/\s+/)[0] || "").trim()
  const inline = firstLine.slice(url.length)

  for (const match of inline.matchAll(/-H\s+(?:"([^"]+)"|'([^']+)'|(\S+))/gi)) {
    addHeader(headers, match[1] || match[2] || match[3])
  }

  for (const line of lines) {
    if (/^--?info$/i.test(line)) {
      info = true
      continue
    }
    addHeader(headers, line.replace(/^-H\s+/i, "").replace(/^["']|["']$/g, ""))
  }

  return { url, headers, info }
}

function addHeader(headers, raw) {
  const idx = String(raw || "").indexOf(":")
  if (idx === -1) return
  const key = raw.slice(0, idx).trim()
  const value = raw.slice(idx + 1).trim()
  if (key) headers[key] = value
}

function getContentType(res) {
  return (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase()
}

function getContentLength(res) {
  const raw = res.headers.get("content-length")
  if (!raw) return 0
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function isTextLike(contentType = "") {
  return contentType.includes("json") ||
    contentType.startsWith("text/") ||
    contentType.includes("xml") ||
    contentType.includes("javascript") ||
    contentType.includes("graphql") ||
    contentType.includes("x-www-form-urlencoded") ||
    contentType.includes("yaml")
}

function getFileName(res, url, contentType) {
  const disp = res.headers.get("content-disposition") || ""
  const match = disp.match(/filename\*?=(?:UTF-8''|")?([^"';\n]+)/i)
  if (match?.[1]) {
    const raw = match[1].trim().replace(/"/g, "")
    try { return decodeURIComponent(raw) } catch { return raw }
  }
  try {
    const u = new URL(url)
    const base = u.pathname.split("/").filter(Boolean).pop()
    if (base) return decodeURIComponent(base)
  } catch {}
  return `archivo${extFromType(contentType) || ""}`
}

function extFromType(contentType = "") {
  const map = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
    "audio/mpeg": ".mp3",
    "audio/ogg": ".ogg",
    "audio/wav": ".wav",
    "application/pdf": ".pdf",
    "application/json": ".json",
    "application/zip": ".zip",
    "application/gzip": ".gz",
    "text/plain": ".txt",
    "text/html": ".html",
    "text/css": ".css",
    "text/csv": ".csv"
  }
  return map[contentType] || ""
}

function extFromNameOrType(name, contentType) {
  const ext = extname(name || "")
  if (ext) return ext
  return extFromType(contentType) || ""
}

function ensureExt(name, contentType) {
  if (!name) return `archivo${extFromType(contentType) || ""}`
  if (extname(name)) return name
  const ext = extFromType(contentType)
  return ext ? `${name}${ext}` : name
}

async function downloadToFile(res, filePath, maxBytes) {
  if (!res.body) throw new Error("La respuesta no tiene cuerpo descargable")

  let downloaded = 0
  const ws = createWriteStream(filePath)
  const reader = res.body.getReader()

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      const chunk = Buffer.from(value)
      downloaded += chunk.length

      if (downloaded > maxBytes) {
        try { await reader.cancel() } catch {}
        throw new Error(`El archivo supera el límite de ${formatBytes(maxBytes)} (${formatBytes(downloaded)} descargados)`)
      }

      if (!ws.write(chunk)) {
        await new Promise((resolve, reject) => {
          ws.once("drain", resolve)
          ws.once("error", reject)
        })
      }
    }

    await new Promise((resolve, reject) => {
      ws.end(resolve)
      ws.on("error", reject)
    })
  } catch (e) {
    try { ws.destroy() } catch {}
    try { await reader.cancel() } catch {}
    throw e
  }

  return downloaded
}

async function readTextLimited(res, maxBytes) {
  const len = getContentLength(res)
  if (len && len > maxBytes) {
    throw new Error(`La respuesta de texto supera el límite de ${formatBytes(maxBytes)}`)
  }

  if (!res.body) return await res.text()

  const reader = res.body.getReader()
  const chunks = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      if (total > maxBytes) {
        try { await reader.cancel() } catch {}
        throw new Error(`La respuesta de texto supera el límite de ${formatBytes(maxBytes)}`)
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    try { reader.releaseLock() } catch {}
  }

  return Buffer.concat(chunks).toString("utf8")
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / Math.pow(1024, i)
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`
}

function formatTooLarge({ url, res, contentType, fileName, size }) {
  return [
    `\`乂 URL Fetch 🪴\``,
    "",
    `- *Estado ::* Archivo demasiado grande`,
    `- *URL ::* ${url}`,
    res.url && res.url !== url ? `- *Final ::* ${res.url}` : null,
    `- *Status ::* ${res.status} ${res.statusText || ""}`.trim(),
    `- *Tipo ::* ${contentType || "desconocido"}`,
    `- *Nombre ::* ${fileName}`,
    `- *Tamaño ::* ${formatBytes(size)} (${size.toLocaleString("es")} bytes)`,
    `- *Límite ::* ${formatBytes(MAX_DOWNLOAD_BYTES)}`,
    "",
    `> ${botName}`
  ].filter(Boolean).join("\n")
}
