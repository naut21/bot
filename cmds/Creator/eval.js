import { format, run, send } from "../../lib/code.js"

export default {
  command: ["eval", "ev"],
  noPrefix: ["> ", "=> "],
  desc: "Ejecuta código JavaScript.",
  creator: true,
  run: async ({ msg, sock, text }) => {
    if (!text) throw "🪴 Escribe el código."
    try {
      const { logs, result } = await run(text, { sock, m: msg })
      const out = [...logs, ...(result === undefined ? [] : [format(result)])].join("\n")
      if (out) await send(msg, out)
    } catch (error) {
      await send(msg, [...(error.logs || []), `❌ ${error?.stack || error?.message || error}`].join("\n"))
    }
  }
}
