
const isUrl = (input) => /^https?:\/\//i.test(input)
const errorText = (e) => String(e?.message || "Fallo desconocido").split("\n")[0].replace(/\s+/g, " ").trim().slice(0, 160) || "Fallo desconocido"

export default {
  command: ["mediafire", "mf"],
  help: ["MediaFire"],
  desc: ["Descarga archivos de MediaFire."],
  run: async ({ m, msg, sock, text }) => {
    const input = text?.trim()
    if (!input || !isUrl(input)) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: `🍁 *Ingresa la URL de MediaFire para realizar la descarga.*`
      }, { quoted: msg.raw })
    }

    m.react("⏳").catch(() => {})

    try {
      const result = await api.dl.mediafire(input)
      if (!result?.dl_url) throw new Error("No se encontró el archivo.")
      const info = `\`乂 MediaFire Downloader\` 🌳

- *Title ::* ${result.file_name}
- *Size ::* ${result.size}
- *Type ::* ${result.extension || result.file_type || result.mimetype}
- *URL ::* ${input}

> ${cf.bot_name}`
      await sock.sendMessage(msg.chat, {
        document: { url: result.dl_url },
        mimetype: result.mimetype || "application/octet-stream",
        fileName: result.file_name,
        caption: info
      }, { quoted: msg.raw })
      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      await sock.sendMessage(msg.chat, {
        text: `🍂 *Ocurrió un error al intentar descargar :* ${errorText(e)}`
      }, { quoted: msg.raw })
    }
  }
}
