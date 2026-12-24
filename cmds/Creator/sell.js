import { shell } from "../../lib/shell.js"

export default {
  command: ["sell", "sh", "shell"],
  noPrefix: ["$ "],
  desc: "Ejecuta un comando en la terminal.",
  creator: true,
  run: async (m, { text }) => {
    if (!text) throw "🪴 Escribe un comando."
    const result = await shell(text)
    const out = []
    if (result.stdout.trim()) out.push(result.stdout.trim())
    if (result.stderr.trim()) out.push(result.stderr.trim())
    if (result.killed) out.push("⏱️ Tiempo agotado.")
    else if (result.code) out.push(`Exit: ${result.code}`)
    if (!out.length) out.push("✅ Sin salida.")
    await m.reply(out.join("\n"))
  }
}
