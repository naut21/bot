import os from 'os'
import { statfs } from 'fs/promises'

export default {
  command: ["status", "st"],
  desc: "Muestra el uso de recursos del bot.",
  run: async ({ msg, sock }) => {
    const sent = await sock.sendMessage(msg.chat, { text: "Espera . . ." }, { quoted: msg.raw })

    const mem = process.memoryUsage()
    const usedMem = mem.rss
    const cpuUsage = await getBotCpu()

    let disk = null
    try {
      const stats = await statfs('/')
      const total = stats.bsize * stats.blocks
      const free = stats.bsize * stats.bfree
      const used = total - free
      disk = { total, used, percent: ((used / total) * 100).toFixed(1) }
    } catch {}

    const text = `🌵 *¡Estado del bot!*\n\n` +
      `- 🏜️ *RAM:* ${formatSize(usedMem)}\n` +
      `- ⚡ *CPU:* ${cpuUsage.toFixed(1)}%\n` +
      `- 🪨 *Disco:* ${disk ? `${formatSize(disk.used)} / ${formatSize(disk.total)} (${disk.percent}%)` : 'No disponible'}\n` +
      `- ☀️ *Uptime:* ${formatUptime(process.uptime())}\n\n` +
      `> Estado actualizado correctamente.`

    await sock.sendMessage(msg.chat, {
      text,
      edit: sent.key
    })
  }
}

const getBotCpu = () => {
  return new Promise((resolve) => {
    const start = process.cpuUsage()
    const startTime = Date.now()
    setTimeout(() => {
      const elapsed = (Date.now() - startTime) * 1000
      const diff = process.cpuUsage(start)
      const total = diff.user + diff.system
      resolve(Math.min(100, (total / elapsed) * 100))
    }, 200)
  })
}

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