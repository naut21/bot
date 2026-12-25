import { areJidsSameUser } from "baileys"

export default {
  command: ["promote", "daradmin"],
  help: ["Promote"],
  desc: ["Asciende a un miembro a administrador."],
  usage: "@usuario",
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock, participants }) => {
    const target = msg.mentionedJid?.[0] || msg.quoted?.sender
    if (!target) {
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Menciona o responde al usuario que deseas ascender.*" },
        { quoted: msg.raw }
      )
    }

    const user = participants.find((p) =>
      [p.id, p.lid, p.phoneNumber].filter(Boolean).some((id) => areJidsSameUser(id, target))
    )
    if (!user)
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Ese usuario no está en el grupo.*" },
        { quoted: msg.raw }
      )
    if (user.admin) {
      return sock.sendMessage(
        msg.chat,
        {
          text: `🪵 *@${user.id.split("@")[0]}* ya es administrador.`,
          mentions: [user.id]
        },
        { quoted: msg.raw }
      )
    }

    await sock.groupParticipantsUpdate(msg.chat, [user.id], "promote")
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `🌿 *@${user.id.split("@")[0]}* ahora es administrador del grupo.`,
        mentions: [user.id]
      },
      { quoted: msg.raw }
    )
  }
}
