import { format, run, send } from "../../lib/code.js"

export default {
  command: ["eval", "ev"],
  noPrefix: ["> ", "=> "],
  desc: "Ejecuta código JavaScript.",
  creator: true,
  run: async (m, { sock, text }) => {
    if (!text) throw "🪴 Escribe el código."
    try {
      const { logs, result } = await run(text, { sock, m })
      const out = [...logs]
      if (result !== undefined) out.push(format(result))
      if (out.length) await send(m, out.join("\n"))
    } catch (error) {
      const out = [...(error.logs || [])]
      out.push(`❌ ${error?.stack || error?.message || error}`)
      await send(m, out.join("\n"))
    }
  }
}
