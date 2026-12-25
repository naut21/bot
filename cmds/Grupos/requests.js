export default {
  command: ["requests", "solicitudes"],
  help: ["Requests"],
  desc: ["Lista, aprueba o rechaza solicitudes de ingreso al grupo."],
  usage: "[approve|reject] [all|número]",
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock, args, usedPrefix = ".", command = "requests" }) => {
    const requests = await sock.groupMembershipRequests(msg.chat)
    if (!requests.length) {
      return sock.sendMessage(
        msg.chat,
        { text: "📭 *No hay solicitudes pendientes en este grupo.*" },
        { quoted: msg.raw }
      )
    }

    const actionRaw = (args[0] || "").toLowerCase()
    const action = ["approve", "aprobar", "aceptar"].includes(actionRaw)
      ? "approve"
      : ["reject", "rechazar"].includes(actionRaw)
        ? "reject"
        : null

    if (!action) {
      const list = requests.map((r, i) => `${i + 1}. @${r.jid.split("@")[0]}`).join("\n")
      return sock.sendMessage(
        msg.chat,
        {
          text: `📋 *Solicitudes pendientes (${requests.length}):*\n\n${list}\n\n> Usa \`${usedPrefix}${command} approve all\` o \`${usedPrefix}${command} reject 1\``,
          mentions: requests.map((r) => r.jid)
        },
        { quoted: msg.raw }
      )
    }

    const targetArg = (args[1] || "").toLowerCase()
    let targets = []
    if (targetArg === "all" || targetArg === "todos") {
      targets = requests.map((r) => r.jid)
    } else if (/^\d+$/.test(targetArg)) {
      const idx = parseInt(targetArg, 10) - 1
      if (requests[idx]) targets = [requests[idx].jid]
    }

    if (!targets.length) {
      return sock.sendMessage(
        msg.chat,
        {
          text: `🪵 *Indica \`all\` o el número de solicitud (1-${requests.length}).*`
        },
        { quoted: msg.raw }
      )
    }

    await sock.groupRequestParticipantsUpdate(msg.chat, targets, action)
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `🌿 *${targets.length}* solicitud${targets.length === 1 ? "" : "es"} ${action === "approve" ? "aprobada(s)" : "rechazada(s)"}.`
      },
      { quoted: msg.raw }
    )
  }
}
