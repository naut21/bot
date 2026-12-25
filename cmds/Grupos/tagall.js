export default {
  command: ["tagall", "todos", "invocar"],
  help: ["Tagall"],
  desc: ["Menciona a todos los miembros del grupo en una lista."],
  usage: "[mensaje]",
  admin: true,
  run: async ({ msg, sock, text, participants }) => {
    const mentions = participants.map((p) => p.id).filter(Boolean)
    const list = mentions.map((id) => `› @${id.split("@")[0]}`).join("\n")
    const title = text?.trim() || "Revivan 🪴"

    await sock.sendMessage(
      msg.chat,
      {
        text: `🌿 *${title}*\n\n👥 *Miembros:* ${mentions.length}\n\n${list}`,
        mentions
      },
      { quoted: msg.raw }
    )
  }
}
