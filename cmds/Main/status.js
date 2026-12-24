import os from 'os'
import { statfs, readFile } from 'fs/promises'

export default {
  command: ["status", "st"],
  desc: "Muestra el uso de recursos del bot.",
  run: async ({ msg, sock }) => {
    const start = Date.now()
    const sent = await sock.sendMessage(msg.chat, { text: "Espera . . ." }, { quoted: msg.raw })
    const ping = Date.now() - start

    const [cpu, distro, disk] = await Promise.all([getCpu(), getDistro(), getDisk()])

    const cpus = os.cpus()
    const model = cpus[0]?.model.replace(/\s+/g, ' ').trim() || 'No disponible'
    const cores = os.availableParallelism?.() || cpus.length
    const speed = cpus[0]?.speed ? `${(cpus[0].speed / 1000).toFixed(2)} GHz` : 'N/D'

    const totalRam = os.totalmem()
    const usedRam = totalRam - os.freemem()

    const text = `🌵 *¡Estado del bot!*\n\n` +
      `*🖥️ VPS*\n` +
      `- 🐧 *Sistema:* ${distro}\n` +
      `- 🧩 *Kernel:* ${os.release()} (${os.arch()})\n` +
      `- 🧠 *Procesador:* ${model}\n` +
      `- 🔢 *Núcleos:* ${cores} (${speed})\n` +
      `- ⚡ *CPU total:* ${cpu.system.toFixed(1)}%\n` +
      `- 📊 *Carga (1/5/15m):* ${os.loadavg().map(n => n.toFixed(2)).join(' / ')}\n` +
      `- 🏜️ *RAM:* ${formatSize(usedRam)} / ${formatSize(totalRam)} (${percent(usedRam, totalRam)}%)\n` +
      `- 🪨 *Disco:* ${disk ? `${formatSize(disk.used)} / ${formatSize(disk.total)} (${percent(disk.used, disk.total)}%)` : 'No disponible'}\n` +
      `- 🕰️ *Encendida:* ${formatUptime(os.uptime())}\n\n` +
      `*🤖 Bot*\n` +
      `- 🏜️ *RAM:* ${formatSize(process.memoryUsage().rss)}\n` +
      `- ⚡ *CPU:* ${cpu.bot.toFixed(1)}%\n` +
      `- 🟢 *Node.js:* ${process.version}\n` +
      `- 📡 *Respuesta:* ${ping} ms\n` +
      `- ☀️ *Uptime:* ${formatUptime(process.uptime())}\n\n` +
      `> Estado actualizado correctamente.`

    await sock.sendMessage(msg.chat, { text, edit: sent.key })
  }
}

const cpuTimes = () => os.cpus().reduce((acc, { times }) => {
  acc.idle += times.idle
  acc.total += times.user + times.nice + times.sys + times.idle + times.irq
  return acc
}, { idle: 0, total: 0 })

const getCpu = async () => {
  const sysStart = cpuTimes()
  const botStart = process.cpuUsage()
  const time = Date.now()

  await new Promise(resolve => setTimeout(resolve, 500))

  const sysEnd = cpuTimes()
  const diff = process.cpuUsage(botStart)
  const elapsed = (Date.now() - time) * 1000
  const total = sysEnd.total - sysStart.total

  return {
    system: total ? (1 - (sysEnd.idle - sysStart.idle) / total) * 100 : 0,
    bot: Math.min(100, ((diff.user + diff.system) / elapsed) * 100)
  }
}

const getDistro = async () => {
  try {
    const data = await readFile('/etc/os-release', 'utf8')
    return data.match(/^PRETTY_NAME="?([^"\n]+)"?/m)?.[1] || os.type()
  } catch {
    return os.type()
  }
}

const getDisk = async () => {
  try {
    const { bsize, blocks, bfree } = await statfs('/')
    return { total: bsize * blocks, used: bsize * (blocks - bfree) }
  } catch {
    return null
  }
}

const percent = (used, total) => total ? ((used / total) * 100).toFixed(1) : '0.0'

const formatSize = (bytes) => {
  if (!bytes) return '0 MB'
  const mb = bytes / (1024 * 1024)
  if (mb < 1024) return `${mb.toFixed(0)} MB`
  return `${(mb / 1024).toFixed(2)} GB`
}

const formatUptime = (seconds) => {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return `${days}d ${hours}h ${minutes}m`
}
