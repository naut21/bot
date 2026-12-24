import { config } from "../../config.js"
import { commands } from "../../lib/handler.js"

const menuImage = "https://patiu.giize.com/l.jpeg"

export default {
  command: ["menu", "help", "allmenu"],
  desc: "Muestra todos los comandos disponibles.",
  usage: "[categoría]",
  run: async ({ msg, sock, args, usedPrefix = "." }) => {
    const taguser = `@${String(msg.sender || "").split("@")[0].split(":")[0]}`
    const uptime = clockString(process.uptime() * 1000)
    const total = commands.filter((c) => c.commands.length).length
    const creators = [config.creator].flat().join(", ")
    const filter = args[0]?.toLowerCase()

    const sections = {
      main: `𓂂𓏸  𐅹੭੭   *\`іᥒ𝖿᥆\`*   🍵🍃
ර ׄ 🍵˚ ${usedPrefix}menu *[categoría]*
ර ׄ 🍵˚ ${usedPrefix}ping`,
      creator: `𓂂𓏸  𐅹੭੭   *\`᥆աᥒᥱr\`*   🍃🎴✦
ර ׄ 🍃˚ ${usedPrefix}eval *<código>*
ර ׄ 🍃˚ ${usedPrefix}sell *<comando>*
ර ׄ 🍃˚ ${usedPrefix}update`
    }

    if (filter && !sections[filter]) {
      return sock.sendMessage(msg.chat, {
        text: `*[ ℹ️ ] La categoría \`${args[0]}\` no existe.*\n\nර ׄ 🍵˚ ${usedPrefix}menu main\nර ׄ 🍃˚ ${usedPrefix}menu creator`
      }, { quoted: msg.raw })
    }

    if (filter) {
      return sock.sendMessage(msg.chat, {
        image: { url: menuImage },
        caption: `𓂂𓏸  𐅹੭੭  🍃 💎 🌟  ੭੭𐅹  𓏸𓂂\n\n${sections[filter]}`
      }, { quoted: msg.raw })
    }

    const menu = `
𓂂𓏸  𐅹੭੭  🍃 💎 🌟  ੭੭𐅹  𓏸𓂂

¡Hola, ${taguser}! Soy *${config.bot_name}* 🌿
> › *Saludo:* ${getGreeting()}
> › *Activo:* ${uptime}
> › *Creadores:* ${creators}
> › *Comandos:* ${total}
${readMore}
乂 ᴄᴏᴍᴀɴᴅᴏs 乂

${sections.main}

${sections.creator}`.trim()

    await sock.sendMessage(msg.chat, {
      image: { url: menuImage },
      caption: menu,
      mentions: [msg.sender]
    }, { quoted: msg.raw })
  }
}

const readMore = String.fromCharCode(8206).repeat(600)

function getGreeting() {
  const h = new Date().getHours()
  if (h >= 5 && h < 12) return "Buenos días"
  if (h >= 12 && h < 19) return "Buenas tardes"
  return "Buenas noches"
}

function clockString(ms) {
  const h = Math.floor(ms / 3600000)
  const m = Math.floor(ms / 60000) % 60
  const s = Math.floor(ms / 1000) % 60
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":")
}
