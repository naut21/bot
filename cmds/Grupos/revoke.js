export default {
  command: ["revoke", "restablecer"],
  help: ["Revoke"],
  desc: ["Restablece el enlace de invitación del grupo."],
  admin: true,
  botAdmin: true,
  run: async ({ m, msg, sock }) => {
    const code = await sock.groupRevokeInvite(msg.chat)
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `🔗 *Enlace restablecido*\n\nhttps://chat.whatsapp.com/${code}`
      },
      { quoted: msg.raw }
    )
  }
}
