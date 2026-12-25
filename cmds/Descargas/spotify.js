
const isUrl = (input) => /^https?:\/\/(?:open\.)?spotify\.com\/\S+|^https?:\/\/spotify\.link\/\S+/i.test(input)
const errorText = (e) => String(e?.message || "Fallo desconocido").split("\n")[0].replace(/\s+/g, " ").trim().slice(0, 160) || "Fallo desconocido"

export default {
  command: ["spotify", "sp"],
  help: ["Spotify"],
  desc: ["Descarga audio de Spotify por nombre o enlace."],
  run: async ({ m, msg, sock, text }) => {
    const input = text?.trim()
    if (!input) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: `🌿 *Ingresa el nombre de una canción o la URL de Spotify para realizar la descarga.*`
      }, { quoted: msg.raw })
    }

    m.react("⏳").catch(() => {})

    try {
      const url = isUrl(input) ? input : await searchTrack(input)
      const result = await api.dl.spotify(url)
      const info = `\`乂 Spotify Downloader\` 🪴

- *Title ::* ${result.title}
- *Duration ::* ${result.duration || "Desconocido"}
- *Artist ::* ${result.artist || "Desconocido"}
- *URL ::* ${result.spotifyUrl || url}

> ${cf.bot_name}`

      if (result.image) {
        await sock.sendMessage(msg.chat, {
          image: { url: result.image },
          caption: info
        }, { quoted: msg.raw })
      } else {
        await sock.sendMessage(msg.chat, { text: info }, { quoted: msg.raw })
      }

      const format = result.format || "m4a"
      await sock.sendMessage(msg.chat, {
        audio: { url: result.dl_url },
        mimetype: format === "mp3" ? "audio/mpeg" : "audio/mp4",
        fileName: `${result.title || "audio"}.${format}`
      }, { quoted: msg.raw })
      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      await sock.sendMessage(msg.chat, {
        text: `🌾 *Ocurrió un error al intentar descargar :* ${errorText(e)}`
      }, { quoted: msg.raw })
    }
  }
}

const searchTrack = async (query) => {
  const results = await api.search.spotify(query)
  const track = Array.isArray(results) ? results[0] : null
  if (!track?.url) throw new Error("No se encontraron resultados.")
  return track.url
}
