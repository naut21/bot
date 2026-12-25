export default {
  command: ["gpstatus", "estadogp"],
  help: ["Gpstatus"],
  desc: ["Publica un estado del grupo con texto, imagen o video."],
  usage: "[texto / responde a media]",
  admin: true,
  run: async ({ m, msg, sock, text }) => {
    const src = msg.quoted || msg
    const caption = (text || (msg.quoted ? src.text : "") || "").trim()

    if (src.type === "imageMessage" || src.type === "videoMessage") {
      m.react("⏳").catch(() => {})
      const media = await src.download()
      const isVideo = src.type === "videoMessage"
      await sock.sendMessage(
        msg.chat,
        {
          [isVideo ? "video" : "image"]: media,
          ...(isVideo ? { mimetype: "video/mp4" } : {}),
          ...(caption ? { caption } : {})
        },
        { groupStatus: true }
      )
      m.react("✅").catch(() => {})
      return
    }

    if (!caption) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Escribe un texto o responde a una imagen/video para publicar el estado del grupo.*" },
        { quoted: msg.raw }
      )
    }

    await sock.sendMessage(msg.chat, { text: caption }, { groupStatus: true })
    m.react("✅").catch(() => {})
  }
}
