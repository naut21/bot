
const isUrl = (input) => /^https?:\/\//i.test(input)
const errorText = (e) => String(e?.message || "Fallo desconocido").split("\n")[0].replace(/\s+/g, " ").trim().slice(0, 160) || "Fallo desconocido"
const formatDuration = (seconds) => {
  const total = Math.floor(Number(seconds) || 0)
  if (!total) return "Desconocido"
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const p = (n) => String(n).padStart(2, "0")
  return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`
}

export default {
  command: ["tt", "tiktok"],
  help: ["TikTok"],
  desc: ["Descarga videos de TikTok."],
  run: async ({ m, msg, sock, text }) => {
    const input = text?.trim()
    if (!input || !isUrl(input)) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: `🪵 *Ingresa la URL de TikTok para realizar la descarga.*`
      }, { quoted: msg.raw })
    }

    m.react("⏳").catch(() => {})

    try {
      const result = await api.dl.tiktok(input)
      const videoUrl = result.hdplay || result.play || result.wmplay
      if (!videoUrl) throw new Error("No se encontró el video.")

      const info = `\`乂 TikTok Downloader\` 🌵

- *Title ::* ${result.title || "Sin título"}
- *Duration ::* ${formatDuration(result.duration)}
- *Artist ::* ${result.author?.nickname || result.author?.unique_id || "Desconocido"}
- *URL ::* ${input}

> ${cf.bot_name}`

      await sock.sendMessage(msg.chat, {
        video: { url: videoUrl },
        mimetype: "video/mp4",
        caption: info
      }, { quoted: msg.raw })
      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      await sock.sendMessage(msg.chat, {
        text: `🌳 *Ocurrió un error al intentar descargar :* ${errorText(e)}`
      }, { quoted: msg.raw })
    }
  }
}
