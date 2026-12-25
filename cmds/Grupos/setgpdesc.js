export default {
  command: ["setgpdesc"],
  help: ["Setgpdesc"],
  desc: ["Cambia la descripción del grupo."],
  usage: "<descripción>",
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock, text }) => {
    const desc = text?.trim()
    if (!desc) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Escribe la nueva descripción del grupo.*" },
        { quoted: msg.raw }
      )
    }

    await sock.groupUpdateDescription(msg.chat, desc)
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Descripción Actualizada\` 🌱

- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
        mentions: [msg.sender]
      },
      { quoted: msg.raw }
    )
  }
}
