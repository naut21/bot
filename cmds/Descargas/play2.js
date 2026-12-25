import yts from "yt-search"

const idRe = /(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|embed\/|v\/|shorts\/|live\/))([a-zA-Z0-9_-]{11})/
const errorText = (e) => String(e?.message || "Fallo desconocido").split("\n")[0].replace(/\s+/g, " ").trim().slice(0, 160) || "Fallo desconocido"

export default {
  command: ["play2", "playvideo"],
  help: ["Play2"],
  desc: ["Descarga video de YouTube por nombre o enlace."],
  run: async ({ m, msg, sock, text }) => {
    const input = text?.trim()
    if (!input) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(msg.chat, {
        text: `🍃 *Ingresa el nombre de un vídeo o la URL de YouTube para realizar la descarga.*`
      }, { quoted: msg.raw })
    }

    m.react("⏳").catch(() => {})

    try {
      const video = await resolve(input)
      const info = `\`乂 YouTube Video\` 🌾

- *Title ::* ${video.title}
- *Duration ::* ${video.timestamp || "Desconocido"}
- *Artist ::* ${video.author?.name || "Desconocido"}
- *URL ::* ${video.url}

> ${cf.bot_name}`

      await sock.sendMessage(msg.chat, {
        image: { url: video.thumbnail || video.image },
        caption: info
      }, { quoted: msg.raw })

      const result = await api.dl.ytdl(video.url, "video", "360p")

      await sock.sendMessage(msg.chat, {
        video: { url: result.dl_url },
        mimetype: "video/mp4"
      }, { quoted: msg.raw })
      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      await sock.sendMessage(msg.chat, {
        text: `🌱 *Ocurrió un error al intentar descargar :* ${errorText(e)}`
      }, { quoted: msg.raw })
    }
  }
}

const resolve = async (input) => {
  const id = /^[a-zA-Z0-9_-]{11}$/.test(input) ? input : input.match(idRe)?.[1]

  if (id) {
    const video = await yts({ videoId: id }).catch(() => null)
    if (!video?.videoId) throw new Error("No se encontró el vídeo.")
    return video
  }

  const { videos } = await yts(input)
  if (!videos?.length) throw new Error("No se encontraron resultados.")
  return videos[0]
}
