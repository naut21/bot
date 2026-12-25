import { execFile } from "child_process"
import { promisify } from "util"
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { load } from "../../lib/handler.js"

const exec = promisify(execFile)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const labels = { A: "Agregado", M: "Actualizado", D: "Eliminado", R: "Renombrado", C: "Copiado" }

async function run(cmd, args, timeout = 60000) {
  const { stdout } = await exec(cmd, args, {
    cwd: root,
    timeout,
    maxBuffer: 10 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C", LANG: "C" }
  }).catch((e) => {
    throw new Error(String(e?.stderr || e?.stdout || e?.message || "Error").trim())
  })
  return String(stdout).trim()
}

export default {
  command: ["update", "up"],
  help: ["Update"],
  desc: ["Actualiza el bot desde el repositorio de Git."],
  creator: true,
  run: async ({ m, msg, sock }) => {
    m.react("⏳").catch(() => {})
    try {
      if (!fs.existsSync(path.join(root, ".git"))) throw "🌵 Este servidor no tiene un repositorio Git."
      const remotes = await run("git", ["remote"]).catch(() => "")
      if (!remotes.split(/\s+/).includes("origin")) throw "🌵 No encontré el remoto 'origin'."

      const branch = await run("git", ["rev-parse", "--abbrev-ref", "HEAD"]).catch(() => "")
      const fallback = branch && branch !== "HEAD" ? `origin/${branch}` : "origin/main"
      let upstream = await run("git", ["rev-parse", "--abbrev-ref", "@{u}"]).catch(() => fallback)

      const before = await run("git", ["rev-parse", "HEAD"])
      await run("git", ["fetch", "--prune", "origin"])
      const target = await run("git", ["rev-parse", "--verify", upstream]).catch(async () => {
        upstream = fallback
        return run("git", ["rev-parse", "--verify", fallback])
      })

      if (before === target) {
        await sock.sendMessage(msg.chat, { text: "🍃 ¡El bot ya está actualizado!" }, { quoted: msg.raw })
        m.react("✅").catch(() => {})
        return
      }

      await run("git", ["merge", "--ff-only", upstream])
      const after = await run("git", ["rev-parse", "HEAD"])
      const diff = await run("git", ["diff", "--name-status", "--no-renames", before, after])
      const changes = diff.split("\n").filter(Boolean).map((line) => {
        const [code, ...files] = line.split("\t")
        return { status: labels[code[0]] || "Actualizado", file: files.join(" → ") }
      })

      const shown = changes.slice(0, 60).map((c) => `- ${c.status}: ${c.file}`).join("\n") || "- Actualizado: repositorio"
      const extra = changes.length > 60 ? `\n- ... y ${changes.length - 60} archivo(s) más` : ""
      let notes = ""

      if (changes.some((c) => ["package.json", "package-lock.json", "npm-shrinkwrap.json"].includes(c.file))) {
        const npm = process.platform === "win32" ? "npm.cmd" : "npm"
        await run(npm, ["install", "--no-audit", "--no-fund"], 180000).catch((e) => {
          notes = `\n\n> No se pudieron instalar las dependencias:\n${e.message}`
        })
      }

      await load(true)
      const coreChanged = changes.some((c) => !c.file.startsWith("cmds/"))
      const restart = coreChanged && Boolean(process.env.P_SERVER_UUID || process.env.P_SERVER_LOCATION)

      if (!coreChanged) {
        notes += "\n\n> Plugins recargados en vivo."
      } else if (restart) {
        notes += "\n\n> Plugins recargados. Reiniciando para aplicar cambios base..."
      } else {
        notes += "\n\n> Plugins recargados. Reinicia el bot para aplicar cambios base."
      }

      await sock.sendMessage(msg.chat, { text: `🌵 *¡Bot actualizado!*\n\n${shown}${extra}${notes}` }, { quoted: msg.raw })
      m.react("✅").catch(() => {})
      if (restart) setTimeout(() => process.exit(0), 1500)
    } catch (e) {
      m.react("🍂").catch(() => {})
      throw e
    }
  }
}
