export default {
  command: ["link"],
  help: ["Link"],
  desc: ["Obtiene el enlace de invitación del grupo."],
  botAdmin: true,
  run: async ({ m, msg, sock }) => {
    const code = await sock.groupInviteCode(msg.chat)
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Group Link\` 🌿

- *Solicitado por ::* @${msg.sender.split("@")[0]}
- *Enlace ::* https://chat.whatsapp.com/${code}

> ${cf.bot_name}`,
        mentions: [msg.sender]
      },
      { quoted: msg.raw }
    )
  }
}
