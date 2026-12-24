import os from 'os'
import { statfs } from 'fs/promises'

export default {
  command: ["status", "st"],
  desc: "Muestra el estado del sistema (RAM, CPU, disco y uptime).",
  run: async ({ msg, sock }) => {
    const sent = await sock.sendMessage(msg.chat, { text: "Espera . . ." })

    const totalMem = os.totalmem()
    const freeMem = os.freemem()
    const usedMem = totalMem - freeMem
    const memPercent = ((usedMem / totalMem) * 100).toFixed(1)

    const cpuUsage = await getCpuUsage()

    let disk = null
    try {
      const stats = await statfs('/')
      const total = stats.bsize * stats.blocks
      const free = stats.bsize * stats.bfree
      const used = total - free
      disk = { total, used, percent: ((used / total) * 100).toFixed(1) }
    } catch {}

    const text = `🌵 *¡Estado del sistema!*\n\n` +
      `- 🏜️ *RAM:* ${toMB(usedMem)} MB / ${toMB(totalMem)} MB (${memPercent}%)\n` +
      `- ⚡ *CPU:* ${cpuUsage.toFixed(1)}%\n` +
      `- 🪨 *Disco (/):* ${disk ? `${toMB(disk.used)} MB / ${toMB(disk.total)} MB (${disk.percent}%)` : 'No disponible'}\n` +
      `- ☀️ *Uptime:* ${formatUptime(os.uptime())}\n\n` +
      `> Estado actualizado correctamente.`

    await sock.sendMessage(msg.chat, {
      text,
      edit: sent.key
    }, { quoted: msg.raw })
  }
}

const getCpuUsage = () => {
  return new Promise((resolve) => {
    const start = os.cpus()
    setTimeout(() => {
      const end = os.cpus()
      let idle = 0
      let total = 0
      for (let i = 0; i < start.length; i++) {
        const s = start[i].times
        const e = end[i].times
        const sTotal = s.user + s.nice + s.sys + s.idle + s.irq
        const eTotal = e.user + e.nice + e.sys + e.idle + e.irq
        idle += e.idle - s.idle
        total += eTotal - sTotal
      }
      resolve(total === 0 ? 0 : ((total - idle) / total) * 100)
    }, 200)
  })
}

const toMB = (bytes) => (bytes / (1024 * 1024)).toFixed(0)

const formatUptime = (seconds) => {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return `${days}d ${hours}h ${minutes}m`
}