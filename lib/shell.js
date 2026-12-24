import { exec } from "child_process"
import { promisify } from "util"
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"

const runExec = promisify(exec)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

const projectPaths = ["index.js", "package.json", "lib", "cmds", "data", "session", "node_modules"]
  .map((name) => path.join(root, name))

const lockedPaths = [
  path.join(root, "session"),
  path.join(root, "data", "sesion"),
  path.join(root, "data", "messages.sqlite"),
  path.join(root, "node_modules")
]

const systemPaths = [
  "/etc", "/usr", "/bin", "/sbin", "/lib", "/lib64", "/boot", "/dev",
  "/proc", "/sys", "/var", "/opt", "/srv", "/home", "/mnt", "/media",
  "/run", "/data", "/root/.pm2", "/root/.ssh", "/root/.nvm", "/root/.local"
]

const blockedCommands = [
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

function matchesProtected(target) {
  return (
    target === "/" ||
    target === "/root" ||
    target === root ||
    root.startsWith(target + path.sep) ||
    projectPaths.includes(target) ||
    lockedPaths.some((p) => target === p || target.startsWith(p + path.sep)) ||
    systemPaths.some((p) => target === p || target.startsWith(p + path.sep))
  )
}

function isBlockedPath(value) {
  const expanded = String(value)
    .replace(/^~(?=\/|$)/, "/root")
    .replace(/^\$\{HOME\}(?=\/|$)/, "/root")
    .replace(/^\$HOME(?=\/|$)/, "/root")
  const isGlob = /[*?[]/.test(expanded)
  const abs = path.resolve(root, expanded)
  let resolved = abs
  if (!isGlob) {
    try { resolved = fs.realpathSync(abs) } catch {}
  }
  return matchesProtected(resolved) || (isGlob && matchesProtected(path.dirname(resolved)))
}

function splitCommands(input) {
  const commands = []
  let current = []
  let token = ""
  let quote = null

  const flushToken = () => {
    if (token) { current.push(token); token = "" }
  }
  const flushCmd = () => {
    flushToken()
    if (current.length) { commands.push(current); current = [] }
  }

  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = null
      else token += ch
    } else if (ch === "'" || ch === '"') {
      quote = ch
    } else if (/\s/.test(ch)) {
      flushToken()
    } else if (ch === ";" || ch === "|" || ch === "&") {
      flushCmd()
    } else {
      token += ch
    }
  }
  flushCmd()
  return commands
}

function checkTargets(args) {
  let stopFlags = false
  for (const arg of args) {
    if (!stopFlags && arg === "--") { stopFlags = true; continue }
    if (!stopFlags && arg.startsWith("-") && arg !== "-") continue
    if (arg && isBlockedPath(arg)) throw new Error(`No puedo borrar o modificar ${arg}: está protegido.`)
  }
}

function inspectCommand(parts) {
  const wrappers = new Set(["sudo", "env", "command", "builtin", "nohup", "time", "exec", "nice"])
  let i = 0
  while (i < parts.length && (wrappers.has(parts[i]) || /^[A-Za-z_][A-Za-z0-9_]*=/.test(parts[i]))) i++

  const name = parts[i]?.split("/").pop()
  const args = parts.slice(i + 1)
  if (!name) return

  if (["bash", "sh", "zsh", "dash"].includes(name)) {
    const at = args.indexOf("-c")
    if (at !== -1 && args[at + 1]) check(args[at + 1])
  } else if (name === "eval" && args[0]) {
    check(args[0])
  } else if (["rm", "rmdir", "shred", "truncate"].includes(name)) {
    checkTargets(args)
  } else if (name === "mv") {
    checkTargets(args.slice(0, -1))
  } else if (name === "find") {
    const target = args.find((a) => !a.startsWith("-") && !["!", "(", ")"].includes(a))
    const deletes = args.includes("-delete") || (args.includes("-exec") && args[args.indexOf("-exec") + 1] === "rm")
    if (target && deletes && isBlockedPath(target)) throw new Error(`No puedo borrar ${target}: está protegido.`)
  } else if (name === "xargs") {
    const at = args.indexOf("rm")
    if (at !== -1) checkTargets(args.slice(at + 1))
  } else if (["chmod", "chown"].includes(name) && args.some((a) => /^-[a-zA-Z]*R/.test(a))) {
    checkTargets(args.filter((a) => !a.startsWith("-")))
  }
}

export function check(command) {
  const raw = String(command || "").trim()
  if (!raw) throw new Error("Escribe un comando.")
  if (raw.includes("\0")) throw new Error("Comando inválido.")

  for (const [pattern, reason] of blockedCommands) {
    if (pattern.test(raw)) throw new Error(`Bloqueado por seguridad: ${reason}.`)
  }
  for (const parts of splitCommands(raw)) inspectCommand(parts)
  return raw
}

export async function shell(command) {
  const raw = check(command)
  try {
    const { stdout, stderr } = await runExec(raw, {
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
