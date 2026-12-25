
const isUrl = (input) => /^https?:\/\//i.test(input)
const errorText = (e) => String(e?.message || "Fallo desconocido").split("\n")[0].replace(/\s+/g, " ").trim().slice(0, 160) || "Fallo desconocido"

export default {
  command: ["mega"],
  help: ["Mega"],
  desc: ["Descarga archivos de Mega."],
  run: async ({ m, msg, sock, text }) => {
    const input = text?.trim()
    if (!input || !isUrl(input)) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: `🌳 *Ingresa la URL de Mega para realizar la descarga.*`
      }, { quoted: msg.raw })
    }

    m.react("⏳").catch(() => {})

    try {
      const result = await api.dl.mega(input)
      if (!result?.dl_url) throw new Error("No se encontró el archivo.")
      const info = `\`乂 Mega Downloader\` 🪵

- *Title ::* ${result.file_name}
- *Size ::* ${result.size}
- *Type ::* ${result.extension || result.mimetype}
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
        text: `🍁 *Ocurrió un error al intentar descargar :* ${errorText(e)}`
      }, { quoted: msg.raw })
    }
  }
}
