import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { downloadMediaMessage } from "baileys"

const types = new Set(["imageMessage", "videoMessage", "stickerMessage"])
const MAX_ANIM_BYTES = 480_000
const MAX_SOUND_BYTES = 950_000
const tmp = (ext) => join(tmpdir(), `${randomBytes(6).toString("hex")}.${ext}`)

export default {
  command: ["sticker", "s"],
  desc: "Convierte imágenes, videos, gifs o stickers a sticker (conserva audio).",
  run: async ({ m, msg, sock, text, usedPrefix = ".", command = "s" }) => {
    const target = types.has(msg.type) ? msg : (types.has(msg.quoted?.type) ? msg.quoted : null)
    if (!target) {
      return sock.sendMessage(msg.chat, {
        text: `🌵 *¡Falta la imagen o video!*\n\n- 🎭 *Uso:* Responde a una imagen, video, gif o sticker con ${usedPrefix}${command} [pack | autor]\n\n> Ejemplo: ${usedPrefix}${command} Mi pack | Mi nombre`
      }, { quoted: msg.raw })
    }

    const mediaMsg = target.message?.[target.type]
    if (target.type === "videoMessage" && (mediaMsg?.seconds || 0) > 20) {
      return sock.sendMessage(msg.chat, {
        text: "🌵 *¡Video muy largo!*\n\n- ⏱️ El video no puede durar más de *20 segundos*."
      }, { quoted: msg.raw })
    }

    const [packRaw, authorRaw] = String(text || "").split("|").map((x) => x.trim())
    const pack = packRaw || botName || "Sticker Pack"
    const author = authorRaw || (packRaw ? "" : msg.pushName || "")

    m.react("🕒").catch(() => {})
    try {
      const buffer = await downloadMediaMessage(target.raw || target, "buffer", {}, { reuploadRequest: sock.updateMediaMessage })
      const isVideoWithAudio = target.type === "videoMessage" && !/gif/i.test(mediaMsg?.mimetype || "")

      const [rawSticker, sound] = await Promise.all([
        target.type === "stickerMessage" ? buffer : toWebp(buffer, mediaMsg?.mimetype || ""),
        isVideoWithAudio ? toSound(buffer, 20).catch(() => null) : null
      ])

      const sticker = addExif(rawSticker, pack, author)
      await sock.sendMessage(msg.chat, {
        sticker,
        ...(sound ? { sound } : {})
      }, { quoted: msg.raw })
      m.react("✅").catch(() => {})
    } catch (e) {
      await sock.sendMessage(msg.chat, {
        text: `🌵 *¡Error al crear el sticker!*\n\n- ⚠️ ${e?.message || "Fallo desconocido"}\n\n> Intenta de nuevo.`
      }, { quoted: msg.raw })
    }
  }
}

function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", ["-y", ...args])
    let log = ""
    proc.stderr.on("data", (chunk) => { log += chunk })
    proc.on("error", reject)
    proc.on("close", (code) => {
      if (code === 0) return resolve()
      reject(new Error(log.trim().split("\n").filter(Boolean).slice(-4).join("\n") || `ffmpeg exit ${code}`))
    })
  })
}

async function toWebp(buffer, mimetype) {
  const animated = /video|gif/i.test(mimetype)
  const input = tmp(/gif/i.test(mimetype) ? "gif" : animated ? "mp4" : "png")
  const output = tmp("webp")
  writeFileSync(input, buffer)

  try {
    if (!animated) {
      await ffmpeg([
        "-i", input,
        "-vcodec", "libwebp",
        "-vf", "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:-1:-1:color=0x00000000",
        "-lossless", "0", "-q:v", "75", "-compression_level", "4",
        output
      ])
      return readFileSync(output)
    }

    const presets = [
      { size: 512, fps: 15, q: 65, t: 6 },
      { size: 400, fps: 13, q: 52, t: 6 },
      { size: 320, fps: 12, q: 42, t: 5 }
    ]

    let out
    for (const p of presets) {
      await ffmpeg([
        "-i", input, "-t", String(p.t),
        "-vcodec", "libwebp",
        "-vf", `scale=${p.size}:${p.size}:force_original_aspect_ratio=decrease:flags=lanczos,fps=${p.fps},pad=${p.size}:${p.size}:-1:-1:color=0x00000000`,
        "-lossless", "0", "-q:v", String(p.q), "-compression_level", "3",
        "-preset", "default", "-loop", "0", "-an", "-vsync", "0",
        output
      ])
      out = readFileSync(output)
      if (out.length <= MAX_ANIM_BYTES) break
    }
    return out
  } finally {
    rmSync(input, { force: true })
    rmSync(output, { force: true })
  }
}

async function toSound(buffer, maxSec = 20) {
  const input = tmp("mp4")
  const output = tmp("m4a")
  writeFileSync(input, buffer)

  try {
    await ffmpeg([
      "-i", input, "-vn", "-t", String(maxSec),
      "-c:a", "aac", "-b:a", "64k", "-ar", "44100", "-ac", "1",
      "-movflags", "+faststart", "-f", "ipod",
      output
    ])
    const out = readFileSync(output)
    return out.length && out.length <= MAX_SOUND_BYTES ? out : null
  } finally {
    rmSync(input, { force: true })
    rmSync(output, { force: true })
  }
}

function addExif(webp, pack, author) {
  try {
    if (webp.length < 12 || webp.toString("ascii", 0, 4) !== "RIFF" || webp.toString("ascii", 8, 12) !== "WEBP") {
      return webp
    }
    const json = Buffer.from(JSON.stringify({
      "sticker-pack-id": "tusum-bot",
      "sticker-pack-name": pack || "",
      "sticker-pack-publisher": author || "",
      emojis: [""]
    }))
    const exifHeader = Buffer.from([
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
      0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x16, 0x00, 0x00, 0x00
    ])
    const payload = Buffer.concat([exifHeader, json])
    payload.writeUIntLE(json.length, 14, 4)

    const chunks = []
    let offset = 12
    while (offset + 8 <= webp.length) {
      const id = webp.toString("ascii", offset, offset + 4)
      const size = webp.readUInt32LE(offset + 4)
      const next = offset + 8 + size + (size % 2)
      if (id === "VP8X" && offset + 9 <= webp.length) {
        const copy = Buffer.from(webp.subarray(offset, next))
        copy[8] |= 0x08
        chunks.push(copy)
      } else if (id !== "EXIF") {
        chunks.push(webp.subarray(offset, next))
      }
      offset = next
    }

    const exifChunk = Buffer.alloc(8 + payload.length + (payload.length % 2))
    exifChunk.write("EXIF", 0, "ascii")
    exifChunk.writeUInt32LE(payload.length, 4)
    payload.copy(exifChunk, 8)
    chunks.push(exifChunk)

    const body = Buffer.concat(chunks)
    const riff = Buffer.alloc(12)
    riff.write("RIFF", 0, "ascii")
    riff.writeUInt32LE(body.length + 4, 4)
    riff.write("WEBP", 8, "ascii")
    return Buffer.concat([riff, body])
  } catch {
    return webp
  }
}
