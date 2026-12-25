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
      { text: "🌿 *El grupo fue abierto.* Todos pueden enviar mensajes." },
      { quoted: msg.raw }
    )
  }
}
