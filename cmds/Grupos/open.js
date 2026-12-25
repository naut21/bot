export default {
  command: ["open", "abrir"],
  help: ["Open"],
  desc: ["Abre el grupo para que todos puedan escribir."],
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock }) => {
    await sock.groupSettingUpdate(msg.chat, "not_announcement")
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Grupo Abierto\` 🌿

- *Estado ::* Abierto para todos
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
        mentions: [msg.sender]
      },
      { quoted: msg.raw }
    )
  }
}
