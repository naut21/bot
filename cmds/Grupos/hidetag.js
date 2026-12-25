const mediaSendKey = {
  imageMessage: "image",
  videoMessage: "video",
  audioMessage: "audio",
  stickerMessage: "sticker"
}

export default {
  command: ["hidetag", "tag"],
  help: ["Hidetag"],
  desc: ["Menciona a todos los miembros sin mostrar la lista."],
  usage: "[texto]",
  admin: true,
  run: async ({ msg, sock, text, participants }) => {
    const mentions = participants.map((p) => p.id).filter(Boolean)
    const src = msg.quoted || msg
    const kind = mediaSendKey[src.type]

    if (kind) {
      const media = await src.download()
      const caption = (text || (msg.quoted ? src.text : "") || "").trim()
      const payload = { [kind]: media, mentions }
      if (kind === "video") payload.mimetype = "video/mp4"
      if (kind === "audio") payload.mimetype = "audio/mp4"
      if ((kind === "image" || kind === "video") && caption) payload.caption = caption
      return sock.sendMessage(msg.chat, payload)
    }

    const body = (text || (msg.quoted ? src.text : "") || "").trim()
    if (!body)
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Escribe un mensaje o responde a uno.*" },
        { quoted: msg.raw }
      )

    await sock.sendMessage(msg.chat, { text: body, mentions })
  }
}
