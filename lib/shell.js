import { exec } from "node:child_process"
import { promisify } from "node:util"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const run = promisify(exec)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const project = ["index.js", "package.json", "lib", "cmds", "data", "session", "node_modules"]
  .map((name) => path.join(root, name))
const locked = [
  path.join(root, "session"),
  path.join(root, "data", "sesion"),
  path.join(root, "data", "messages.sqlite"),
  path.join(root, "node_modules")
]
const critical = [
  "/etc", "/usr", "/bin", "/sbin", "/lib", "/lib64", "/boot", "/dev",
  "/proc", "/sys", "/var", "/opt", "/srv", "/home", "/mnt", "/media",
  "/run", "/data", "/root/.pm2", "/root/.ssh", "/root/.nvm", "/root/.local"
]
const blocked = [
  [/\b(mkfs|wipefs|fdisk|parted|mkswap)\b/, "formatear discos"],
  [/\bdd\b[^;&|]*\bof=\/dev\//, "escribir en un dispositivo"],
  [/\b(shutdown|reboot|poweroff|halt)\b/, "apagar o reiniciar la VPS"],
  [/\bsystemctl\s+(poweroff|reboot|halt)\b/, "apagar o reiniciar la VPS"],
  [/\binit\s+[06]\b/, "apagar o reiniciar la VPS"],
  [/\bkill\s+-9\s+-1\b/, "matar todos los procesos"],
  [/\bkillall5\b/, "matar todos los procesos"],
  [/:\(\)\s*\{\s*:\|:&\s*\};:/, "fork bomb"],
  [/\bpm2\s+(kill|delete\s+all)\b/, "destruir PM2"],
  [/\b(pkill|killall)\s+(-9\s+)?(-f\s+)?(node|sylphy)\b/, "matar el bot"],
  [/\brm\s+(-[a-zA-Z]*[rf][a-zA-Z]*\s+)+(\/|\/\*|~|~\/\*|\$HOME)(\s|$)/, "borrar la raíz"],
  [/\brm\s+(-[a-zA-Z]*[rf][a-zA-Z]*\s+)+\/root(\s|$|\/\*)/, "borrar /root"],
  [/\brm\s+(-[a-zA-Z]*[rf][a-zA-Z]*\s+)+(\/etc|\/usr|\/bin|\/sbin|\/lib|\/lib64|\/boot|\/proc|\/sys|\/var|\/opt|\/srv|\/home|\/mnt|\/media|\/run|\/data)(\s|$|\/)/, "borrar archivos del sistema"],
  [/\bfind\s+\/\s+[^;&|]*(?:-delete|-exec\s+rm)\b/, "borrar archivos del sistema"],
  [/>\s*\/(etc|usr|bin|sbin|lib|lib64|boot|proc|sys|var|opt|srv|home|mnt|media|run|data)(\s|\/|$)/, "sobrescribir archivos del sistema"]
]

function expand(value) {
  let target = String(value)
  if (target === "~" || target.startsWith("~/")) target = "/root" + target.slice(1)
  return target
    .replace(/^\$\{HOME\}(?=\/|$)/, "/root")
    .replace(/^\$HOME(?=\/|$)/, "/root")
}

function real(value) {
  try {
    return fs.realpathSync(value)
  } catch {
    return value
  }
}

function isBlocked(value) {
  const target = expand(value)
  const glob = /[*?[]/.test(target)
  const abs = path.resolve(root, target)
  const resolved = glob ? abs : real(abs)
  const base = glob ? path.dirname(resolved) : resolved

  if (resolved === "/" || resolved === "/root") return true
  if (resolved === root || root.startsWith(resolved + path.sep)) return true
  if (project.some((entry) => resolved === entry)) return true
  if (locked.some((entry) => resolved === entry || resolved.startsWith(entry + path.sep))) return true
  if (critical.some((entry) => resolved === entry || resolved.startsWith(entry + path.sep))) return true

  if (glob) {
    if (base === root || root.startsWith(base + path.sep)) return true
    if (project.some((entry) => base === entry)) return true
    if (locked.some((entry) => base === entry || base.startsWith(entry + path.sep))) return true
    if (critical.some((entry) => base === entry || base.startsWith(entry + path.sep))) return true
  }

  return false
}

function tokens(input) {
  const out = []
  let cur = ""
  let quote = null

  for (const char of input) {
    if (quote) {
      if (char === quote) quote = null
      else cur += char
    } else if (char === "'" || char === '"') {
      quote = char
    } else if (/\s/.test(char)) {
      if (cur) {
        out.push(cur)
        cur = ""
      }
    } else if (char === ";" || char === "|" || char === "&") {
      if (cur) {
        out.push(cur)
        cur = ""
      }
      out.push(char)
    } else {
      cur += char
    }
  }

  if (cur) out.push(cur)
  return out
}

function split(list) {
  const out = []
  let cur = []

  for (const token of list) {
    if (token === ";" || token === "|" || token === "&") {
      if (cur.length) out.push(cur)
      cur = []
    } else {
      cur.push(token)
    }
  }

  if (cur.length) out.push(cur)
  return out
}

function indexOfCommand(parts) {
  let index = 0
  const wrappers = new Set(["sudo", "env", "command", "builtin", "nohup", "time", "exec", "nice"])

  while (index < parts.length) {
    if (wrappers.has(parts[index]) || /^[A-Za-z_][A-Za-z0-9_]*=/.test(parts[index])) index++
    else break
  }

  return index
}

function targets(args) {
  let end = false

  for (const arg of args) {
    if (!end && arg === "--") {
      end = true
      continue
    }
    if (!end && arg.startsWith("-") && arg !== "-") continue
    if (arg && isBlocked(arg)) throw new Error(`No puedo borrar o modificar ${arg}: está protegido.`)
  }
}

function find(args) {
  const target = args.find((arg) => !arg.startsWith("-") && arg !== "!" && arg !== "(" && arg !== ")")
  if (!target) return

  const del = args.includes("-delete") ||
    (args.includes("-exec") && args[args.indexOf("-exec") + 1] === "rm")

  if (del && isBlocked(target)) throw new Error(`No puedo borrar ${target}: está protegido.`)
}

function inspect(parts) {
  const index = indexOfCommand(parts)
  const name = parts[index]?.split("/").pop()
  if (!name) return

  if (["bash", "sh", "zsh", "dash"].includes(name)) {
    const at = parts.indexOf("-c", index + 1)
    if (at !== -1 && parts[at + 1]) check(parts[at + 1])
    return
  }

  if (name === "eval" && parts[index + 1]) {
    check(parts[index + 1])
    return
  }

  if (["rm", "rmdir", "shred", "truncate"].includes(name)) {
    targets(parts.slice(index + 1))
    return
  }

  if (name === "mv") {
    targets(parts.slice(index + 1, -1))
    return
  }

  if (name === "find") {
    find(parts.slice(index + 1))
    return
  }

  if (name === "xargs") {
    const at = parts.indexOf("rm", index + 1)
    if (at !== -1) targets(parts.slice(at + 1))
    return
  }

  if (["chmod", "chown"].includes(name) && parts.slice(index + 1).some((part) => /^-[a-zA-Z]*R/.test(part))) {
    targets(parts.slice(index + 1).filter((part) => !part.startsWith("-")))
  }
}

export function check(command) {
  const raw = String(command || "").trim()
  if (!raw) throw new Error("Escribe un comando.")
  if (raw.includes("\0")) throw new Error("Comando inválido.")

  for (const [pattern, reason] of blocked) {
    if (pattern.test(raw)) throw new Error(`Bloqueado por seguridad: ${reason}.`)
  }

  for (const parts of split(tokens(raw))) inspect(parts)
  return raw
}

export async function shell(command) {
  const raw = check(command)

  try {
    const { stdout, stderr } = await run(raw, {
      cwd: root,
      timeout: 30000,
      maxBuffer: 4 * 1024 * 1024,
      shell: "/bin/bash"
    })
    return { code: 0, stdout, stderr }
  } catch (error) {
    return {
      code: error.code ?? 1,
      stdout: error.stdout || "",
      stderr: error.stderr || error.message,
      killed: error.killed,
      signal: error.signal
    }
  }
}
