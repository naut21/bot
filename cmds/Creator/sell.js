import { shell } from "../../lib/shell.js"

export default {
  command: ["sell", "sh", "shell"],
  help: ["$"],
  noPrefix: ["$ "],
  desc: ["Ejecuta un comando en la terminal."],
  creator: true,
  run: async ({ m, msg, sock, text }) => {
    if (!text) {
      m.react("🍂").catch(() => {})
      throw "🪴 Escribe un comando."
    }
    m.react("⏳").catch(() => {})
    try {
      const res = await shell(text)
      const parts = [res.stdout.trim(), res.stderr.trim()].filter(Boolean)
      if (res.killed) parts.push("⏱️ Tiempo agotado.")
      else if (res.code) parts.push(`Exit: ${res.code}`)
      await sock.sendMessage(msg.chat, { text: parts.join("\n") || "✅ Sin salida." }, { quoted: msg.raw })
      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      throw e
    }
  }
}
