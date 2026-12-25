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

    if (opt === "editar" && ["on", "off"].includes(val)) {
      await sock.groupSettingUpdate(msg.chat, val === "on" ? "locked" : "unlocked")
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `🌿 *Editar info del grupo:* ${val === "on" ? "solo admins" : "todos"}.`
        },
        { quoted: msg.raw }
      )
    }

    if (opt === "aprobar" && ["on", "off"].includes(val)) {
      await sock.groupJoinApprovalMode(msg.chat, val)
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `🌿 *Aprobación de nuevos miembros:* ${val === "on" ? "activada" : "desactivada"}.`
        },
        { quoted: msg.raw }
      )
    }

    if (opt === "agregar" && ["admins", "todos"].includes(val)) {
      await sock.groupMemberAddMode(msg.chat, val === "admins" ? "admin_add" : "all_member_add")
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `🌿 *Agregar miembros:* ${val === "admins" ? "solo admins" : "todos"}.`
        },
        { quoted: msg.raw }
      )
    }

    if (opt === "link" && ["admins", "todos"].includes(val)) {
      await sock.groupMemberLinkMode(msg.chat, val === "admins" ? "admin_link" : "all_member_link")
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `🌿 *Compartir enlace:* ${val === "admins" ? "solo admins" : "todos"}.`
        },
        { quoted: msg.raw }
      )
    }

    if (opt === "reenvios" && ["on", "off"].includes(val)) {
      await sock.groupRestrictForwarded(msg.chat, val === "on")
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `🌿 *Restringir mensajes muy reenviados:* ${val === "on" ? "activado" : "desactivado"}.`
        },
        { quoted: msg.raw }
      )
    }

    if (opt === "historial" && ["admins", "todos"].includes(val)) {
      await sock.groupMemberShareHistoryMode(msg.chat, val === "admins" ? "admin_share" : "all_member_share")
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `🌿 *Compartir historial a nuevos:* ${val === "admins" ? "solo admins" : "todos"}.`
        },
        { quoted: msg.raw }
      )
    }

    if (opt === "temporal" && val in EPHEMERAL) {
      await sock.groupToggleEphemeral(msg.chat, EPHEMERAL[val])
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `🌿 *Mensajes temporales:* ${val === "off" || val === "0" ? "desactivados" : val}.`
        },
        { quoted: msg.raw }
      )
    }

    await sock.sendMessage(
      msg.chat,
      {
        text: `⚙️ *Configuración del grupo*

› ${usedPrefix}${command} editar on|off _(solo admins editan info)_
› ${usedPrefix}${command} aprobar on|off _(aprobar ingresos)_
› ${usedPrefix}${command} agregar admins|todos
› ${usedPrefix}${command} link admins|todos
› ${usedPrefix}${command} reenvios on|off _(bloquear muy reenviados)_
› ${usedPrefix}${command} historial admins|todos
› ${usedPrefix}${command} temporal off|24h|7d|90d`
      },
      { quoted: msg.raw }
    )
  }
}
