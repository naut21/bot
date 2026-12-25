export default {
  command: ["setgpdesc"],
  help: ["Setgpdesc"],
  desc: ["Cambia la descripción del grupo."],
  usage: "<descripción>",
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock, text }) => {
    const desc = text?.trim()
    if (!desc)
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Escribe la nueva descripción del grupo.*" },
        { quoted: msg.raw }
      )

    await sock.groupUpdateDescription(msg.chat, desc)
    m.react("✅").catch(() => {})
    await sock.sendMessage(msg.chat, { text: "🌿 *Descripción del grupo actualizada.*" }, { quoted: msg.raw })
  }
}
