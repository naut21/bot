import { areJidsSameUser } from "baileys"

export default {
  command: ["demote", "quitaradmin"],
  help: ["Demote"],
  desc: ["Quita el rango de administrador a un miembro."],
  usage: "@usuario",
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock, groupMetadata, participants }) => {
    const target = msg.mentionedJid?.[0] || msg.quoted?.sender
    if (!target) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Menciona o responde al administrador que deseas degradar.*" },
        { quoted: msg.raw }
      )
    }

    const user = participants.find((p) =>
      [p.id, p.lid, p.phoneNumber].filter(Boolean).some((id) => areJidsSameUser(id, target))
    )
    if (!user?.admin) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        { text: `🪵 *@${target.split("@")[0]} no es administrador.*`, mentions: [target] },
        { quoted: msg.raw }
      )
    }

    const isGroupOwner =
      user.admin === "superadmin" || (groupMetadata?.owner && areJidsSameUser(user.id, groupMetadata.owner))
    const isBot = [sock.user?.id, sock.user?.lid].filter(Boolean).some((id) => areJidsSameUser(user.id, id))
    if (isGroupOwner || isBot) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        { text: `🪵 *No puedes degradar al ${isGroupOwner ? "creador del grupo" : "bot"}.*` },
        { quoted: msg.raw }
      )
    }

    await sock.groupParticipantsUpdate(msg.chat, [user.id], "demote")
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Admin Removido\` 🍁

- *Usuario ::* @${user.id.split("@")[0]}
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
        mentions: [user.id, msg.sender]
      },
      { quoted: msg.raw }
    )
  }
}
