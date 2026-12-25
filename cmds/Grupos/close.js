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
      { text: "🔒 *El grupo fue cerrado.* Solo los administradores pueden escribir." },
      { quoted: msg.raw }
    )
  }
}
