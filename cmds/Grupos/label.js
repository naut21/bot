export default {
  command: ["label", "etiqueta"],
  help: ["Label"],
  desc: ["Cambia o quita la etiqueta del bot en el grupo (máx. 30 caracteres)."],
  usage: "<texto | off>",
  admin: true,
  run: async ({ m, msg, sock, text, usedPrefix = ".", command = "label" }) => {
    const raw = text?.trim()
    if (!raw) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `\`乂 Etiqueta de Grupo\` 🪴

- *Cambiar ::* \`${usedPrefix}${command} Mi etiqueta\`
- *Quitar ::* \`${usedPrefix}${command} off\`

> ${cf.bot_name}`
        },
        { quoted: msg.raw }
      )
    }

    const clear = raw.toLowerCase() === "off"
    const value = clear ? "" : raw.slice(0, 30)
    await sock.updateMemberLabel(msg.chat, value)
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Etiqueta Actualizada\` 🌿

- *Etiqueta ::* ${clear ? "_Eliminada_" : value}
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
        mentions: [msg.sender]
      },
      { quoted: msg.raw }
    )
  }
}
