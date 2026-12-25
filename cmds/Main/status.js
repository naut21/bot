import os from 'os'
import { statfs, readFile } from 'fs/promises'

export default {
  command: ["status", "st"],
  help: ["Status"],
  desc: ["Muestra el uso de recursos del bot."],
  run: async ({ m, msg, sock }) => {
    m.react("⏳").catch(() => {})
    try {
      const start = Date.now()
      const sent = await sock.sendMessage(msg.chat, { text: "Espera . . ." }, { quoted: msg.raw })
      const ping = Date.now() - start

      const [cpu, distro, disk] = await Promise.all([getCpu(), getDistro(), getDisk()])

      const cpus = os.cpus()
      const model = cpus[0]?.model.replace(/\s+/g, " ").trim() || "No disponible"
      const cores = os.availableParallelism?.() || cpus.length
      const speed = cpus[0]?.speed ? `${(cpus[0].speed / 1000).toFixed(2)} GHz` : "N/D"

      const totalRam = os.totalmem()
      const usedRam = totalRam - os.freemem()

      const text = `\`乂 Bot Status\` 🍁

- *Sistema ::* ${distro}
- *Kernel ::* ${os.release()} (${os.arch()})
- *Procesador ::* ${model}
- *Núcleos ::* ${cores} (${speed})
- *CPU total ::* ${cpu.system.toFixed(1)}%
- *Carga ::* ${os.loadavg().map((n) => n.toFixed(2)).join(" / ")}
- *RAM sistema ::* ${formatSize(usedRam)} / ${formatSize(totalRam)} (${percent(usedRam, totalRam)}%)
- *Disco ::* ${disk ? `${formatSize(disk.used)} / ${formatSize(disk.total)} (${percent(disk.used, disk.total)}%)` : "No disponible"}
- *Encendida ::* ${formatUptime(os.uptime())}
- *RAM bot ::* ${formatSize(process.memoryUsage().rss)}
- *CPU bot ::* ${cpu.bot.toFixed(1)}%
- *Node.js ::* ${process.version}
- *Respuesta ::* ${ping} ms
- *Uptime ::* ${formatUptime(process.uptime())}

> ${cf.bot_name}`

      await sock.sendMessage(msg.chat, { text, edit: sent.key })
      m.react("✅").catch(() => {})
    } catch (e) {
      m.react("🍂").catch(() => {})
      throw e
    }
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

  await new Promise(resolve => setTimeout(resolve, 200))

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
