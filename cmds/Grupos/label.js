export default {
  command: ["label", "etiqueta"],
  help: ["Label"],
  desc: ["Cambia o quita la etiqueta del bot en el grupo (máx. 30 caracteres)."],
  usage: "<texto | off>",
  admin: true,
  run: async ({ m, msg, sock, text, usedPrefix = ".", command = "label" }) => {
    const raw = text?.trim()
    if (!raw) {
      return sock.sendMessage(
        msg.chat,
        {
          text: `🏷️ *Uso:* \`${usedPrefix}${command} <texto>\` o \`${usedPrefix}${command} off\``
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
        text: clear ? "🏷️ *Etiqueta eliminada.*" : `🏷️ *Etiqueta actualizada a:* ${value}`
      },
      { quoted: msg.raw }
    )
  }
}
