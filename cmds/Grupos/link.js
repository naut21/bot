export default {
  command: ["link"],
  help: ["Link"],
  desc: ["Obtiene el enlace de invitación del grupo."],
  botAdmin: true,
  run: async ({ m, msg, sock }) => {
    const code = await sock.groupInviteCode(msg.chat)
    m.react("🔗").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `🔗 *Enlace del grupo*\n\nhttps://chat.whatsapp.com/${code}`
      },
      { quoted: msg.raw }
    )
  }
}
