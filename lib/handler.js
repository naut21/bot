import fs from "fs"
import path from "path"
import { fileURLToPath, pathToFileURL } from "url"
import { areJidsSameUser } from "baileys"
import { config } from "../config.js"
import "./api.js"

const commandsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../cmds")
const prefixes = new Set([".", "#", "/"])
const byName = new Map()
const byNoPrefix = new Map()
const creatorLids = new Map()
let noPrefixList = []

export const commands = []
export const commandsByCategory = {}
globalThis.cmdsByCategory = commandsByCategory
global.cmds = commandsByCategory

function getJsFiles(dir) {
  const files = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...getJsFiles(full))
    else if (entry.isFile() && entry.name.endsWith(".js")) files.push(full)
  }
  return files
}

export async function load(reload = false) {
  byName.clear()
  byNoPrefix.clear()
  commands.length = 0
  for (const key of Object.keys(commandsByCategory)) delete commandsByCategory[key]

  const bust = reload ? `?t=${Date.now()}` : ""
  const loaded = await Promise.all(
    getJsFiles(commandsDir).map(async (file) => ({
      file,
      plugin: (await import(`${pathToFileURL(file).href}${bust}`).catch(() => null))?.default
    }))
  )

  for (const { file, plugin } of loaded) {
    if (!plugin || typeof plugin.run !== "function") continue

    const names = [...new Set([plugin.command].flat().filter(Boolean).map((n) => String(n).toLowerCase()))]
    const help = plugin.help === undefined
      ? [names[0]].filter(Boolean)
      : [plugin.help].flat().filter(Boolean).map((h) => String(h))
    const desc = [plugin.desc].flat().filter((d) => d !== undefined && d !== null).map((d) => String(d))
    const usage = [plugin.usage ?? plugin.uso].flat().filter(Boolean).map((u) => String(u))
    const tokens = [plugin.noPrefix].flat().filter(Boolean)
    const folder = path.dirname(path.relative(commandsDir, file))
    const category = folder === "." ? "General" : folder.split(path.sep)[0]

    for (const name of names) byName.set(name, plugin)
    for (const token of tokens) byNoPrefix.set(token, plugin)

    const entry = {
      category,
      command: names[0] || "",
      commands: names,
      help,
      noPrefix: tokens,
      desc,
      usage,
      creator: Boolean(plugin.creator)
    }

    commands.push(entry)
    ;(commandsByCategory[category] ??= []).push(entry)
  }

  for (const group of Object.values(commandsByCategory)) group.sort((a, b) => a.command.localeCompare(b.command))
  noPrefixList = [...byNoPrefix.keys()].sort((a, b) => b.length - a.length)
}

export function list() {
  return commands
}

export function matchCommand(rawText) {
  const text = rawText?.trim()
  if (!text) return null

  for (const token of noPrefixList) {
    if (text.startsWith(token)) {
      return { plugin: byNoPrefix.get(token), command: token, text: text.slice(token.length).trim(), prefix: token }
    }
  }

  const prefix = text[0]
  if (!prefixes.has(prefix)) return null

  const rest = text.slice(1).trim()
  const name = rest.split(/\s+/, 1)[0]?.toLowerCase()
  const plugin = name ? byName.get(name) : null
  return plugin ? { plugin, command: name, text: rest.slice(name.length).trim(), prefix } : null
}

async function isCreator(m, sock) {
  const candidates = [m?.sender, m?.senderAlt, m?.senderPn].filter(Boolean)
  const creators = [config.creator].flat().filter(Boolean)

  for (const num of creators) {
    const jid = `${num}@s.whatsapp.net`
    if (candidates.some((c) => areJidsSameUser(c, jid) || String(c).includes(num))) return true
  }

  for (const num of creators) {
    const jid = `${num}@s.whatsapp.net`
    let lid = creatorLids.get(num)
    if (lid === undefined) {
      lid = await sock?.signalRepository?.lidMapping?.getLIDForPN(jid).catch(() => null)
      if (lid) creatorLids.set(num, lid)
    }
    if (lid && candidates.some((c) => areJidsSameUser(c, lid) || String(c).includes(lid))) return true
  }
  return false
}

function findParticipant(participants, jids) {
  const list = jids.filter(Boolean)
  return participants.find((p) =>
    [p.id, p.lid, p.phoneNumber].filter(Boolean).some((id) => list.some((j) => areJidsSameUser(id, j)))
  )
}

export async function handle(m, sock, matched) {
  const data = matched ?? matchCommand(m.text)
  if (!data) return

  if (m.key?.id && !m.fromMe) sock?.readMessages?.([m.key]).catch(() => {})
  sock?.sendPresenceUpdate?.("composing", m.chat).catch(() => {})

  const plugin = data.plugin
  const needsAdmin = Boolean(plugin.admin || plugin.isAdmin)
  const needsBotAdmin = Boolean(plugin.botAdmin)
  const needsGroup = Boolean(plugin.group || needsAdmin || needsBotAdmin)
  const creator = plugin.creator || needsAdmin ? await isCreator(m, sock) : false

  if (plugin.creator && !creator) {
    sock?.sendPresenceUpdate?.("paused", m.chat).catch(() => {})
    return m.reply(config.messages.creator).catch(() => {})
  }

  let groupMetadata
  let participants = []
  if (needsGroup) {
    if (!m.isGroup) {
      sock?.sendPresenceUpdate?.("paused", m.chat).catch(() => {})
      return m.reply("🪵 *Este comando solo se puede usar en grupos.*").catch(() => {})
    }
    groupMetadata = await sock.groupMetadata(m.chat).catch(() => null)
    participants = groupMetadata?.participants || []

    if (needsAdmin && !creator) {
      const user = findParticipant(participants, [m.sender, m.senderAlt, m.senderPn])
      if (!user?.admin) {
        sock?.sendPresenceUpdate?.("paused", m.chat).catch(() => {})
        return m.reply("🪵 *Solo los administradores del grupo pueden usar este comando.*").catch(() => {})
      }
    }

    if (needsBotAdmin) {
      const bot = findParticipant(participants, [sock.user?.id, sock.user?.lid])
      if (!bot?.admin) {
        sock?.sendPresenceUpdate?.("paused", m.chat).catch(() => {})
        return m.reply("🪵 *Necesito ser administrador del grupo para ejecutar este comando.*").catch(() => {})
      }
    }
  }

  const context = {
    m,
    msg: m,
    sock,
    command: data.command,
    text: data.text,
    args: data.text ? data.text.split(/\s+/) : [],
    usedPrefix: data.prefix,
    groupMetadata,
    participants
  }

  try {
    await plugin.run(context)
  } catch (error) {
    await m.reply(typeof error === "string" ? error : error?.message || "Error").catch(() => {})
  } finally {
    sock?.sendPresenceUpdate?.("paused", m.chat).catch(() => {})
  }
}
