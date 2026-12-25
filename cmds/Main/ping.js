export default {
  command: ["ping", "p"],
  help: ["Ping"],
  desc: ["Mide la velocidad de respuesta del bot."],
  run: async ({ m, msg, sock }) => {
    m.react("⏳").catch(() => {})
    try {
      const start = Date.now()
      const sent = await sock.sendMessage(msg.chat, { text: "Espera . . ." })
      await sock.sendMessage(msg.chat, {
        text: `🍃 *Ping:* ${Date.now() - start}ms`,
        edit: sent.key
      }, { quoted: msg.raw })
      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      throw e
    }
  }
}
