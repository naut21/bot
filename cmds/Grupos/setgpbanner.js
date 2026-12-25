export default {
  command: ["setgpbanner"],
  help: ["Setgpbanner"],
  desc: ["Cambia la foto de perfil del grupo."],
  usage: "(responde a una imagen)",
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock }) => {
    const src = msg.type === "imageMessage" ? msg : msg.quoted?.type === "imageMessage" ? msg.quoted : null
    if (!src) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Envía o responde a una imagen para cambiar la foto del grupo.*" },
        { quoted: msg.raw }
      )
    }

    m.react("⏳").catch(() => {})
    const img = await src.download()
    if (!img?.length) throw "No se pudo descargar la imagen."

    await sock.updateProfilePicture(msg.chat, img)
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Foto Actualizada\` 🌿

- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
        mentions: [msg.sender]
      },
      { quoted: msg.raw }
    )
  }
}
