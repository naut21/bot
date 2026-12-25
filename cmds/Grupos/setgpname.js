export default {
  command: ["setgpname"],
  help: ["Setgpname"],
  desc: ["Cambia el nombre del grupo."],
  usage: "<nombre>",
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock, text }) => {
    const name = text?.trim()
    if (!name)
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Escribe el nuevo nombre del grupo.*" },
        { quoted: msg.raw }
      )

    await sock.groupUpdateSubject(msg.chat, name)
    m.react("✅").catch(() => {})
    await sock.sendMessage(msg.chat, { text: `🌿 *Nombre actualizado a:* ${name}` }, { quoted: msg.raw })
  }
}
