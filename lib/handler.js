import fs from "fs"
import path from "path"
import { fileURLToPath, pathToFileURL } from "url"
import { areJidsSameUser } from "baileys"
import { config } from "../config.js"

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
  const files = getJsFiles(commandsDir)
  const loaded = await Promise.all(
    files.map(async (file) => ({
      file,
      plugin: (await import(`${pathToFileURL(file).href}${bust}`).catch(() => null))?.default
    }))
  )

  for (const { file, plugin } of loaded) {
    if (!plugin || typeof plugin.run !== "function") continue

    const names = [...new Set([plugin.command].flat().filter(Boolean).map((n) => String(n).toLowerCase()))]
    const tokens = [plugin.noPrefix].flat().filter(Boolean)
    const folder = path.dirname(path.relative(commandsDir, file))
    const category = folder === "." ? "General" : folder.split(path.sep)[0]

    for (const name of names) byName.set(name, plugin)
    for (const token of tokens) byNoPrefix.set(token, plugin)

    const entry = {
      category,
      command: names[0] || "",
      commands: names,
      help: names,
      noPrefix: tokens,
      desc: plugin.desc || "",
      usage: plugin.usage || plugin.uso || "",
      creator: Boolean(plugin.creator)
    }

    commands.push(entry)
    if (!commandsByCategory[category]) commandsByCategory[category] = []
    commandsByCategory[category].push(entry)
  }

  for (const list of Object.values(commandsByCategory)) {
    list.sort((a, b) => a.command.localeCompare(b.command))
  }

  noPrefixList = [...byNoPrefix.keys()].sort((a, b) => b.length - a.length)
}

export function list() {
  return commands
}

function parseCommand(text) {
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
  if (!plugin) return null

  return { plugin, command: name, text: rest.slice(name.length).trim(), prefix }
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

export async function handle(m, sock) {
  const text = m.text?.trim()
  if (!text) return

  const data = parseCommand(text)
  if (!data) return

  if (m.key?.id && !m.fromMe) sock?.readMessages?.([m.key]).catch(() => {})
  sock?.sendPresenceUpdate?.("composing", m.chat).catch(() => {})

  if (data.plugin.creator && !(await isCreator(m, sock))) {
    sock?.sendPresenceUpdate?.("paused", m.chat).catch(() => {})
    return m.reply(config.messages.creator).catch(() => {})
  }

  const context = {
    m,
    msg: m,
    sock,
    command: data.command,
    text: data.text,
    args: data.text ? data.text.split(/\s+/) : [],
    usedPrefix: data.prefix
  }

  try {
    await data.plugin.run(context)
  } catch (error) {
    await m.reply(typeof error === "string" ? error : error?.message || "Error").catch(() => {})
  } finally {
    sock?.sendPresenceUpdate?.("paused", m.chat).catch(() => {})
  }
}
