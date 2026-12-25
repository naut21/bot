export default {
  command: ["groupinfo", "gp"],
  help: ["Groupinfo"],
  desc: ["Muestra la información del grupo."],
  group: true,
  run: async ({ m, msg, sock, groupMetadata, participants }) => {
    const admins = participants.filter((p) => p.admin)
    const owner = groupMetadata?.owner
    const created = groupMetadata?.creation
      ? new Date(groupMetadata.creation * 1000).toLocaleDateString("es-HN")
      : "Desconocida"
    const mentions = [owner, ...admins.map((a) => a.id)].filter(Boolean)
    const adminList = admins.length ? admins.map((a) => `- @${a.id.split("@")[0]}`).join("\n") : "- Ninguno"

    const caption = `\`乂 Group Info\` 🌳

- *Nombre ::* ${groupMetadata?.subject || "Grupo"}
- *Creador ::* ${owner ? `@${owner.split("@")[0]}` : "Desconocido"}
- *Creado ::* ${created}
- *Miembros ::* ${participants.length}
- *Admins ::* ${admins.length}
- *Solo admins ::* ${groupMetadata?.announce ? "Sí" : "No"}

*Administradores*
${adminList}${groupMetadata?.desc ? `\n\n*Descripción*\n> ${groupMetadata.desc.replace(/\n/g, "\n> ")}` : ""}

> ${cf.bot_name}`

    m.react("🪴").catch(() => {})
    const pp = await sock.profilePictureUrl(msg.chat, "image").catch(() => null)
    if (pp) {
      return sock.sendMessage(msg.chat, { image: { url: pp }, caption, mentions }, { quoted: msg.raw })
    }
    await sock.sendMessage(msg.chat, { text: caption, mentions }, { quoted: msg.raw })
  }
}
