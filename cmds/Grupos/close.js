export default {
  command: ["close", "cerrar"],
  help: ["Close"],
  desc: ["Cierra el grupo para que solo escriban administradores."],
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock }) => {
    await sock.groupSettingUpdate(msg.chat, "announcement")
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Grupo Cerrado\` 🌵

- *Estado ::* Solo administradores
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
        mentions: [msg.sender]
      },
      { quoted: msg.raw }
    )
  }
}
