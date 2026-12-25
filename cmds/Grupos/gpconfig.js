const EPHEMERAL = { off: 0, 0: 0, "24h": 86400, "7d": 604800, "90d": 7776000 }

export default {
  command: ["gpconfig", "gpcfg"],
  help: ["Gpconfig"],
  desc: ["Configura permisos y funciones nativas del grupo."],
  usage: "<opción> <valor>",
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock, args, usedPrefix = ".", command = "gpconfig" }) => {
    const opt = (args[0] || "").toLowerCase()
    const val = (args[1] || "").toLowerCase()

    const done = (label, state) => {
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `\`乂 Group Config\` 🌿

- *Ajuste ::* ${label}
- *Estado ::* ${state}
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
          mentions: [msg.sender]
        },
        { quoted: msg.raw }
      )
    }

    if (opt === "editar" && ["on", "off"].includes(val)) {
      await sock.groupSettingUpdate(msg.chat, val === "on" ? "locked" : "unlocked")
      return done("Editar info del grupo", val === "on" ? "Solo admins" : "Todos")
    }

    if (opt === "aprobar" && ["on", "off"].includes(val)) {
      await sock.groupJoinApprovalMode(msg.chat, val)
      return done("Aprobar ingresos", val === "on" ? "Activado" : "Desactivado")
    }

    if (opt === "agregar" && ["admins", "todos"].includes(val)) {
      await sock.groupMemberAddMode(msg.chat, val === "admins" ? "admin_add" : "all_member_add")
      return done("Agregar miembros", val === "admins" ? "Solo admins" : "Todos")
    }

    if (opt === "link" && ["admins", "todos"].includes(val)) {
      await sock.groupMemberLinkMode(msg.chat, val === "admins" ? "admin_link" : "all_member_link")
      return done("Compartir enlace", val === "admins" ? "Solo admins" : "Todos")
    }

    if (opt === "reenvios" && ["on", "off"].includes(val)) {
      await sock.groupRestrictForwarded(msg.chat, val === "on")
      return done("Restringir muy reenviados", val === "on" ? "Activado" : "Desactivado")
    }

    if (opt === "historial" && ["admins", "todos"].includes(val)) {
      await sock.groupMemberShareHistoryMode(msg.chat, val === "admins" ? "admin_share" : "all_member_share")
      return done("Compartir historial", val === "admins" ? "Solo admins" : "Todos")
    }

    if (opt === "temporal" && val in EPHEMERAL) {
      await sock.groupToggleEphemeral(msg.chat, EPHEMERAL[val])
      return done("Mensajes temporales", val === "off" || val === "0" ? "Desactivado" : val)
    }

    m.react("🍂").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Group Config\` 🌵

- *Editar info ::* \`${usedPrefix}${command} editar on|off\`
- *Aprobar ingresos ::* \`${usedPrefix}${command} aprobar on|off\`
- *Agregar miembros ::* \`${usedPrefix}${command} agregar admins|todos\`
- *Compartir enlace ::* \`${usedPrefix}${command} link admins|todos\`
- *Muy reenviados ::* \`${usedPrefix}${command} reenvios on|off\`
- *Compartir historial ::* \`${usedPrefix}${command} historial admins|todos\`
- *Temporales ::* \`${usedPrefix}${command} temporal off|24h|7d|90d\`

> ${cf.bot_name}`
      },
      { quoted: msg.raw }
    )
  }
}
