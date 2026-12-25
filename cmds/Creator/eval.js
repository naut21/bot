import { format, run, send } from "../../lib/code.js"

export default {
  command: ["eval", "ev"],
  help: ["> / =>"],
  noPrefix: ["> ", "=> "],
  desc: ["Ejecuta código JavaScript."],
  creator: true,
  run: async ({ m, msg, sock, text }) => {
    if (!text) {
      m.react("🍂").catch(() => {})
      throw "🪴 Escribe el código."
    }
    m.react("⏳").catch(() => {})
    try {
      const { logs, result } = await run(text, { sock, m: msg })
      const out = [...logs, ...(result === undefined ? [] : [format(result)])].join("\n")
      if (out) await send(msg, out)
      m.react("✅").catch(() => {})
    } catch (error) {
      m.react("🍂").catch(() => {})
      await send(msg, [...(error.logs || []), `❌ ${error?.stack || error?.message || error}`].join("\n"))
    }
  }
}
