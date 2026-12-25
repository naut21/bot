const COLORS = {
  negro: "#0b141a",
  oscuro: "#1e1e2e",
  azul: "#1d4ed8",
  morado: "#6d28d9",
  verde: "#15803d",
  rojo: "#b91c1c",
  rosa: "#db2777",
  dorado: "#b45309",
  blanco: "#f8fafc"
}

export default {
  command: ["settheme", "tema"],
  help: ["Settheme"],
  desc: ["Cambia o quita el tema/fondo del grupo (Baileys 7.3)."],
  usage: "<#hex | color | off | imagen>",
  admin: true,
  run: async ({ m, msg, sock, args, usedPrefix = ".", command = "settheme" }) => {
    const arg = (args[0] || "").toLowerCase()
    const imgSrc = msg.type === "imageMessage" ? msg : msg.quoted?.type === "imageMessage" ? msg.quoted : null

    if (arg === "off" || arg === "reset" || arg === "quitar") {
      await sock.sendMessage(msg.chat, { chatTheme: false })
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `\`乂 Tema Restablecido\` 🌿

- *Estado ::* Fondo por defecto
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
          mentions: [msg.sender]
        },
        { quoted: msg.raw }
      )
    }

    if (imgSrc) {
      m.react("⏳").catch(() => {})
      const dimArg = Number(args[0])
      const dim = Number.isFinite(dimArg) && dimArg >= 0 && dimArg <= 1 ? dimArg : undefined
      const image = await imgSrc.download()
      if (!image?.length) throw "No se pudo descargar la imagen."

      await sock.sendMessage(msg.chat, {
        chatTheme: { wallpaper: { type: "custom", image, ...(dim !== undefined ? { dim } : {}) } }
      })
      m.react("✅").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `\`乂 Tema Personalizado\` 🌱

- *Fondo ::* Imagen aplicada${dim !== undefined ? `\n- *Oscuridad ::* ${Math.round(dim * 100)}%` : ""}
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
          mentions: [msg.sender]
        },
        { quoted: msg.raw }
      )
    }

    const hex = COLORS[arg] || (/^#[\da-f]{6}([\da-f]{2})?$/i.test(arg) ? arg : null)
    if (!hex) {
      m.react("🍂").catch(() => {})
      return sock.sendMessage(
        msg.chat,
        {
          text: `\`乂 Tema del Grupo\` 🪴

- *Color hex ::* \`${usedPrefix}${command} #1e1e2e\`
- *Predefinidos ::* \`${Object.keys(COLORS).join("`, `")}\`
- *Imagen ::* _Responde a una imagen_ \`${usedPrefix}${command} [0-1]\`
- *Quitar ::* \`${usedPrefix}${command} off\`

> ${cf.bot_name}`
        },
        { quoted: msg.raw }
      )
    }

    await sock.sendMessage(msg.chat, {
      chatTheme: { wallpaper: { type: "solid", color: hex, doodle: true } }
    })
    m.react("✅").catch(() => {})
    await sock.sendMessage(
      msg.chat,
      {
        text: `\`乂 Tema Actualizado\` 🌿

- *Color ::* \`${hex}\`
- *Por ::* @${msg.sender.split("@")[0]}

> ${cf.bot_name}`,
        mentions: [msg.sender]
      },
      { quoted: msg.raw }
    )
  }
}
