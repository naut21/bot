import { areJidsSameUser } from "baileys"
import { config } from "../../config.js"

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const digitsOf = (p) =>
  String(p.phoneNumber || p.id || "")
    .split("@")[0]
    .replace(/\D/g, "")

export default {
  command: ["kick", "ban"],
  help: ["Kick"],
  desc: ["Expulsa a un miembro o a usuarios por prefijo de país."],
  usage: "@usuario | num +XX | listnum +XX",
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock, args, usedPrefix = ".", command = "kick", groupMetadata, participants }) => {
    const creators = [config.creator]
      .flat()
      .filter(Boolean)
      .map((n) => `${n}@s.whatsapp.net`)
    const protectedJids = [sock.user?.id, sock.user?.lid, groupMetadata?.owner, ...creators].filter(Boolean)
    const isProtected = (p) =>
      p.admin === "superadmin" ||
      [p.id, p.lid, p.phoneNumber]
        .filter(Boolean)
        .some((id) => protectedJids.some((j) => areJidsSameUser(id, j)))

    const mode = args[0]?.toLowerCase()
    if (mode === "num" || mode === "listnum") {
      const prefix = String(args[1] || "").replace(/\D/g, "")
      if (!prefix) {
        m.react("🍂").catch(() => {})
        return sock.sendMessage(
          msg.chat,
          { text: `🪵 *Ingresa un prefijo de país.*\n> _Ejemplo:_ \`${usedPrefix}${command} ${mode} +504\`` },
          { quoted: msg.raw }
        )
      }

      const matched = participants.filter((p) => !isProtected(p) && digitsOf(p).startsWith(prefix))
      if (!matched.length) {
        m.react("🍂").catch(() => {})
        return sock.sendMessage(
          msg.chat,
          { text: `🪵 *No hay miembros con el prefijo* \`+${prefix}\`.` },
          { quoted: msg.raw }
        )
      }

      if (mode === "listnum") {
        const list = matched.map((p) => `- @${p.id.split("@")[0]}`).join("\n")
        return sock.sendMessage(
          msg.chat,
          {
            text: `\`乂 Lista +${prefix}\` 🌾

- *Total ::* ${matched.length}

${list}

> ${cf.bot_name}`,
            mentions: matched.map((p) => p.id)
          },
          { quoted: msg.raw }
        )
      }

      const victims = matched.filter((p) => !p.admin)
      if (!victims.length) {
        m.react("🍂").catch(() => {})
        return sock.sendMessage(
          msg.chat,
          { text: `🪵 *Todos los usuarios con* \`+${prefix}\` *son administradores.*` },
          { quoted: msg.raw }
        )
      }

      m.react("⏳").catch(() => {})
      let removed = 0
      for (const p of victims) {
        try {
          await sock.groupParticipantsUpdate(msg.chat, [p.id], "remove")
          removed++
          await sleep(2500)
        } catch {}
      }
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `\`乂 Limpieza +${prefix}\` 🌵

- *Expulsados ::* ${removed} / ${victims.length}
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
          mentions: [msg.sender]
        },
        { quoted: msg.raw }
      )
    }

    const target = msg.mentionedJid?.[0] || msg.quoted?.sender
    if (!target) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        { text: "🪵 *Menciona o responde al usuario que deseas expulsar.*" },
        { quoted: msg.raw }
      )
    }

    const user = participants.find((p) =>
      [p.id, p.lid, p.phoneNumber].filter(Boolean).some((id) => areJidsSameUser(id, target))
    )
    if (!user || isProtected(user)) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        { text: user ? "🪵 *No puedes expulsar a ese usuario.*" : "🪵 *Ese usuario no está en el grupo.*" },
        { quoted: msg.raw }
      )
    }

    await sock.groupParticipantsUpdate(msg.chat, [user.id], "remove")
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Usuario Expulsado\` 🌵

- *Usuario ::* @${user.id.split("@")[0]}
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
        mentions: [user.id, msg.sender]
      },
      { quoted: msg.raw }
    )
  }
}
