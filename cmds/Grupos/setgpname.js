export default {
  command: ["setgpname"],
  help: ["Setgpname"],
  desc: ["Cambia el nombre del grupo."],
  usage: "<nombre>",
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock, text }) => {
    const name = text?.trim()
    if (!name) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Escribe el nuevo nombre del grupo.*" },
        { quoted: msg.raw }
      )
    }

    await sock.groupUpdateSubject(msg.chat, name)
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Nombre Actualizado\` 🌿

- *Nuevo nombre ::* ${name}
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
        mentions: [msg.sender]
      },
      { quoted: msg.raw }
    )
  }
}
