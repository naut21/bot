export default {
  command: ["ping", "p"],
  desc: "Mide la velocidad de respuesta del bot.",
  run: async (m, { sock }) => {
    const start = Date.now()
    const sent = await sock.sendMessage(m.chat, { text: "Espera . . ." })
    const ping = Date.now() - start
    await sock.sendMessage(m.chat, {
      text: `🍃 Ping: ${ping}ms`,
      edit: sent.key
    }, { quoted: m })
  }
}
