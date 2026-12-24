import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { config } from "../config.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const dir = path.join(root, "cmds")
const prefixes = new Set([".", "#", "/"])

const plugins = new Map()
const noPrefix = new Map()

function walk(folder) {
  const files = []
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name)
    if (entry.isDirectory()) files.push(...walk(full))
    else if (entry.isFile() && entry.name.endsWith(".js")) files.push(full)
  }
  return files
}

async function scan() {
  for (const file of walk(dir)) {
    let mod
    try {
      mod = await import(pathToFileURL(file).href)
    } catch {
      continue
    }
    const plugin = mod.default
    if (!plugin || typeof plugin.run !== "function") continue
    const names = Array.isArray(plugin.command) ? plugin.command : [plugin.command]
    for (const name of names) if (name) plugins.set(String(name).toLowerCase(), plugin)
    if (Array.isArray(plugin.noPrefix)) {
      for (const token of plugin.noPrefix) if (token) noPrefix.set(token, plugin)
    } else if (typeof plugin.noPrefix === "string" && plugin.noPrefix) {
      noPrefix.set(plugin.noPrefix, plugin)
    }
  }
}

function parse(text) {
  for (const token of [...noPrefix.keys()].sort((a, b) => b.length - a.length)) {
    if (text.startsWith(token)) {
      return { plugin: noPrefix.get(token), command: token, text: text.slice(token.length).trim() }
    }
  }
  if (prefixes.has(text[0])) {
    const rest = text.slice(1).trim()
    if (!rest) return
    const name = rest.split(/\s+/, 1)[0].toLowerCase()
    const plugin = plugins.get(name)
    if (!plugin) return
    return { plugin, command: name, text: rest.slice(name.length).trim() }
  }
  return
}

async function isFromCreator(m, sock) {
  const sender = String(m?.sender || "")
  if (sender === `${config.creator}@s.whatsapp.net` || sender.includes(config.creator)) return true
  try {
    const jid = `${config.creator}@s.whatsapp.net`
    const lid = await sock?.signalRepository?.lidMapping?.getLIDForPN(jid)
    if (lid && sender.includes(lid)) return true
  } catch {}
  return false
}

export async function handle(m, sock) {
  const text = m.text?.trim()
  if (!text) return
  const data = parse(text)
  if (!data) return
  if (data.plugin.creator && !(await isFromCreator(m, sock))) {
    await m.reply(config.messages.creator).catch(() => {})
    return
  }
  const args = data.text ? data.text.split(/\s+/) : []
  try {
    await data.plugin.run(m, { sock, command: data.command, text: data.text, args })
  } catch (error) {
    const message = typeof error === "string" ? error : error?.message || "Error"
    await m.reply(message).catch(() => {})
  }
}

export async function load() {
  await scan()
}
