export default {
  command: ["ping", "p"],
  desc: "Mide la velocidad de respuesta del bot.",
  run: async ({ msg, sock }) => {
    const start = Date.now()
    const sent = await sock.sendMessage(msg.chat, { text: "Espera . . ." })
    await sock.sendMessage(msg.chat, {
      text: `🍃 *Ping:* ${Date.now() - start}ms`,
      edit: sent.key
    }, { quoted: msg.raw })
  }
}
