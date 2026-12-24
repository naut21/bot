import { execFile } from "node:child_process"
import { promisify } from "node:util"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const exec = promisify(execFile)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const labels = {
  A: "Added",
  M: "Updated",
  D: "Deleted",
  R: "Renamed",
  C: "Copied",
  T: "Updated",
  U: "Updated"
}

async function command(file, args, timeout = 60000) {
  try {
    const { stdout, stderr } = await exec(file, args, {
      cwd: root,
      timeout,
      maxBuffer: 10 * 1024 * 1024,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        LC_ALL: "C",
        LANG: "C"
      }
    })
    return { stdout: String(stdout).trim(), stderr: String(stderr).trim() }
  } catch (error) {
    const detail = String(
      error?.stderr || error?.stdout || error?.message || "Error desconocido"
    ).trim()
    throw new Error(detail)
  }
}

async function optional(file, args) {
  try {
    return await command(file, args)
  } catch {
    return { stdout: "", stderr: "" }
  }
}

function parseChanges(output) {
  return output
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [code, ...names] = line.split("\t")
      const status = labels[code?.[0]] || "Updated"
      return { status, file: names.join(" → ") }
    })
    .filter((entry) => entry.file)
}

export default {
  command: ["update", "up"],
  desc: "Actualiza el bot desde el repositorio de Git.",
  creator: true,
  run: async (m) => {
    if (!fs.existsSync(path.join(root, ".git"))) {
      throw "🌵 Este servidor no está vinculado a un repositorio Git."
    }

    const remotes = (await optional("git", ["remote"])).stdout
      .split(/\s+/)
      .filter(Boolean)
    if (!remotes.includes("origin")) {
      throw "🌵 No encontré el remoto 'origin' de Git en este servidor."
    }

    const branch = (await optional("git", ["rev-parse", "--abbrev-ref", "HEAD"])).stdout
    let upstream
    if (branch && branch !== "HEAD") {
      upstream =
        (await optional("git", ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])).stdout ||
        `origin/${branch}`
    } else {
      upstream =
        (await optional("git", ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])).stdout ||
        "origin/main"
    }

    let before
    try {
      before = (await command("git", ["rev-parse", "HEAD"])).stdout
    } catch (error) {
      throw `🌵 Este directorio no es un repositorio Git válido.\n\n${error.message}`
    }

    try {
      await command("git", ["fetch", "--prune", "origin"], 60000)
    } catch (error) {
      throw `🌵 No se pudo buscar actualizaciones en GitHub.\n\n${error.message}`
    }

    let target
    try {
      target = (await command("git", ["rev-parse", "--verify", upstream])).stdout
    } catch {
      const fallback = branch && branch !== "HEAD" ? `origin/${branch}` : "origin/main"
      try {
        target = (await command("git", ["rev-parse", "--verify", fallback])).stdout
        upstream = fallback
      } catch {
        throw `🌵 No encontré la rama remota '${upstream}'.`
      }
    }

    if (before === target) {
      await m.reply("🍃 ¡El bot ya está actualizado!")
      return
    }

    try {
      await command("git", ["merge", "--ff-only", upstream], 60000)
    } catch (error) {
      throw `🌵 No se pudo actualizar el bot.\n\n${error.message}`
    }

    const after = (await command("git", ["rev-parse", "HEAD"])).stdout
    if (after === before) {
      await m.reply("🍃 ¡El bot ya está actualizado!")
      return
    }

    const changes = parseChanges(
      (await command("git", ["diff", "--name-status", "--no-renames", before, after])).stdout
    )

    const lines = changes.slice(0, 60).map((entry) => `- ${entry.status} : ${entry.file}`)
    if (changes.length > 60) lines.push(`- ... y ${changes.length - 60} archivo(s) más`)
    if (!lines.length) lines.push("- Updated : repositorio")

    let message = `🌵 ¡Bot actualizado!\n\n${lines.join("\n")}`

    const files = changes.map((entry) => entry.file)
    const depsChanged = files.some((file) =>
      ["package.json", "package-lock.json", "npm-shrinkwrap.json"].includes(file)
    )
    if (depsChanged) {
      try {
        await command(
          process.platform === "win32" ? "npm.cmd" : "npm",
          ["install", "--no-audit", "--no-fund"],
          180000
        )
      } catch (error) {
        message += `\n\n⚠️ No se pudieron instalar las dependencias:\n${error.message}`
      }
    }

    if (process.env.P_SERVER_UUID || process.env.P_SERVER_LOCATION) {
      message += "\n\n♻️ Reiniciando para aplicar los cambios..."
      await m.reply(message)
      setTimeout(() => process.exit(0), 1500)
      return
    }

    message += "\n\n♻️ Reinicia el bot para aplicar los cambios."
    await m.reply(message)
  }
}
