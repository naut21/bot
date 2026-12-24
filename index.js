import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useSqliteAuthState,
  useMultiFileAuthState,
  bytesToCrockford
} from "baileys"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import readline from "node:readline"
import QRCode from "qrcode"
import chalk from "chalk"
import boxen from "boxen"
import figlet from "figlet"
import gradient from "gradient-string"
import { fileURLToPath } from "node:url"
import { handle, load } from "./lib/handler.js"
import { serialize } from "./lib/serialize.js"
import { save, watch } from "./lib/cache.js"
import { logger } from "./lib/logger.js"
import { config } from "./config.js"

const root = path.dirname(fileURLToPath(import.meta.url))
const sessionDir = path.join(root, "data", "sesion", "session")
const seen = new Set()
const groups = new Map()
let sock
let starting = false
let method
let phone
let pairingRequested = false
let usingSavedSession = false
let savedSessionRetries = 0
let connectedOnce = false
const qrImage = path.join(root, "qr.png")
const qrImageTemp = path.join(root, "qr.png.tmp")

function silentLogger() {
  const sink = {
    level: "silent",
    info() {},
    warn() {},
    error() {},
    debug() {},
    trace() {},
    fatal() {},
    child() {
      return sink
    }
  }
  return sink
}

async function clearDir(target) {
  await fs.promises.rm(target, { recursive: true, force: true })
}

async function ensureSessionDir() {
  await fs.promises.mkdir(path.dirname(path.join(sessionDir, "auth.sqlite")), { recursive: true })
}

let sqliteAvailable

async function hasNodeSqlite() {
  if (sqliteAvailable === undefined) {
    try {
      const sqlite = await import("node:sqlite")
      sqliteAvailable = typeof (sqlite.DatabaseSync ?? sqlite.Database) === "function"
    } catch {
      sqliteAvailable = false
    }
  }
  return sqliteAvailable
}

async function openSession() {
  await ensureSessionDir()
  if (await hasNodeSqlite()) {
    try {
      return await useSqliteAuthState({
        dbPath: path.join(sessionDir, "auth.sqlite"),
        driver: "node:sqlite"
      })
    } catch {
      await clearDir(sessionDir)
      await ensureSessionDir()
      try {
        return await useSqliteAuthState({
          dbPath: path.join(sessionDir, "auth.sqlite"),
          driver: "node:sqlite"
        })
      } catch {}
    }
  }
  return await useMultiFileAuthState(path.join(sessionDir, "files"))
}

function hasStoredSession(creds) {
  return Boolean(creds?.registered || creds?.me?.id || creds?.account)
}

function printWelcome() {
  let header
  try {
    header = gradient.pastel.multiline(figlet.textSync(config.bot_name, { font: "Small" }).trimEnd())
  } catch {
    header = chalk.cyan.bold(config.bot_name)
  }
  console.log("")
    console.clear()
  console.log(boxen(
    `${header}\n${chalk.gray("WhatsApp bot")} ${chalk.dim("•")} ${chalk.cyan("Baileys")}`,
    {
      padding: { top: 0, bottom: 0, left: 1, right: 1 },
      margin: 0,
      borderStyle: "round",
      borderColor: "cyan",
      title: " 🤖 ",
      titleAlignment: "center"
    }
  ))
  console.log("")
}

function chooseLinkType() {
  if (!process.stdin.isTTY) return Promise.resolve("qr")
  console.log(boxen(
    `${chalk.bold("¿Cómo quieres vincular el bot?")}\n\n` +
    `${chalk.greenBright.bold("1.")} ${chalk.white("Código QR")}\n` +
    `${chalk.magentaBright.bold("2.")} ${chalk.white("Pairing code")}`,
    {
      padding: { top: 0, bottom: 0, left: 1, right: 1 },
      margin: 0,
      borderStyle: "round",
      borderColor: "cyan"
    }
  ))
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    const ask = () => new Promise((res) => rl.question(chalk.cyan("❯ "), res))
    const parse = (answer) => {
      const value = answer.trim().toLowerCase()
      if (value === "1" || value === "qr") {
        rl.close()
        resolve("qr")
      } else if (value === "2" || value === "code" || value === "pairing") {
        rl.close()
        resolve("pairing")
      } else {
        logger.warn("Opción no válida, intenta de nuevo")
        ask().then(parse)
      }
    }
    ask().then(parse)
  })
}

function askNumber() {
  logger.info("Ingresa el número de WhatsApp para vincular (solo dígitos).")
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    rl.question(chalk.cyan("❯ "), (answer) => {
      rl.close()
      resolve(answer.trim())
    })
  })
}

function genPairingCode() {
  return bytesToCrockford(randomBytes(5))
}

function cacheGroup(data) {
  if (data?.id) groups.set(data.id, { data, expire: Date.now() + 600000 })
}

async function group(jid) {
  const hit = groups.get(jid)
  if (hit && hit.expire > Date.now()) return hit.data
  try {
    const data = await sock.groupMetadata(jid)
    cacheGroup(data)
    return data
  } catch {
    groups.delete(jid)
    return undefined
  }
}

async function removeQrImage() {
  await Promise.all([
    fs.promises.rm(qrImage, { force: true }).catch(() => {}),
    fs.promises.rm(qrImageTemp, { force: true }).catch(() => {})
  ])
}

async function saveQrImage(qr) {
  const png = await QRCode.toBuffer(qr, {
    type: "png",
    errorCorrectionLevel: "L",
    margin: 2,
    width: 640
  })
  await fs.promises.writeFile(qrImageTemp, png)
  await fs.promises.rename(qrImageTemp, qrImage)
}

async function showQr(qr) {
  logger.info("Generando código QR.")
  try {
    const text = await QRCode.toString(qr, {
      type: "terminal",
      small: true,
      errorCorrectionLevel: "L",
      margin: 1
    })
    console.log(text)
  } catch (error) {
    logger.error(error?.message || String(error))
  }
  try {
    await saveQrImage(qr)
  } catch (error) {
    logger.error(`No se pudo guardar qr.png: ${error?.message || String(error)}`)
  }
  logger.info('Si no se puede escanear el código QR descarga la imagen "qr.png" y escanea desde ahí')
 /* logger.info("Pasos para vincular :")
  logger.info("1.- Abre WhatsApp")
  logger.info("2.- Toca los tres puntos de la esquina superior derecha.")
  logger.info("3.- Selecciona vincular dispositivo")
  logger.info("4.- Escanea el código QR")
  */
}

async function requestPairing() {
  if (pairingRequested) return
  pairingRequested = true
  try {
    const code = await sock.requestPairingCode(phone, genPairingCode())
    logger.info("Generando código de vinculación . . .")
      console.clear()
    console.log(boxen(
      `${chalk.gray("Ingresa este código en WhatsApp")}\n\n${chalk.bold.greenBright(`${code.slice(0, 4)}-${code.slice(4)}`)}`,
      {
        padding: { top: 0, bottom: 0, left: 1, right: 1 },
        margin: 0,
        borderStyle: "round",
        borderColor: "magenta",
        title: " 🔑 ",
        titleAlignment: "center",
        textAlignment: "center"
      }
    ))
    console.log("")
    /*logger.info("Pasos para vincular :")
    logger.info("1.- Abre WhatsApp")
    logger.info("2.- Toca los tres puntos de la esquina superior derecha.")
    logger.info("3.- Selecciona vincular dispositivo")
    logger.info("4.- Introduce el código en tu teléfono")*/
  } catch (error) {
    logger.error(error?.message || String(error))
  }
}

function phoneOf(jid) {
  const match = String(jid || "").match(/(\d{8,15})/)
  return match ? match[1] : ""
}

function formatPhone(value) {
  const digits = String(value || "").replace(/\D/g, "")
  if (digits.length < 8) return digits
  const rest = digits.startsWith("52") ? digits.slice(2) : digits
  const parts = rest.match(/.{3}/g) || []
  return `+${digits.startsWith("52") ? "52" : ""} ${parts.join(" ")}`.trim()
}

function printConnectBanner(sock) {
  const user = sock.user?.name || sock.user?.id || ""
 // console.clear()
  console.log(boxen(
    `${chalk.green.bold("● Conectado correctamente")}\n` +
    `${chalk.gray("Usuario:")} ${chalk.white(`@${user}`)}\n` +
    `${chalk.gray("Número:")} ${chalk.white(formatPhone(phoneOf(sock.user?.id)))}`,
    {
      padding: { top: 0, bottom: 0, left: 1, right: 1 },
      margin: 0,
      borderStyle: "round",
      borderColor: "green",
      title: " WhatsApp ",
      titleAlignment: "left"
    }
  ))
}

function participantJid(entry) {
  if (typeof entry === "string") return entry
  return entry?.phoneNumber || entry?.jid || entry?.id || entry?.lid || ""
}

function mentionTag(jid) {
  return String(jid || "").split("@")[0].split(":")[0]
}

function buildGroupText(template, jid, meta, groupJid) {
  const name = meta?.subject || meta?.name || groupJid || ""
  const desc = meta?.description || ""
  return template.replace(/@(user|group|desc)/g, (_, key) => {
    if (key === "user") return `@${mentionTag(jid)}`
    if (key === "group") return name
    return desc
  })
}

async function sendJoin(jid, groupJid) {
  let meta
  try {
    meta = await group(groupJid)
  } catch {}
  const text = buildGroupText(config.messages.welcome, jid, meta, groupJid)
  const mention = String(jid).replace(/:\d+@/, "@")
  await sock.sendMessage(groupJid, { text, mentions: [mention] })
}

async function sendLeave(jid, groupJid) {
  let meta
  try {
    meta = await group(groupJid)
  } catch {}
  const text = buildGroupText(config.messages.bye, jid, meta, groupJid)
  const mention = String(jid).replace(/:\d+@/, "@")
  await sock.sendMessage(groupJid, { text, mentions: [mention] })
}

async function onGroupParticipants(update) {
  const id = update?.id
  const action = update?.action
  if (!id || !["add", "remove", "leave"].includes(action)) return
  groups.delete(id)
  try {
    for (const entry of Array.isArray(update.participants) ? update.participants : []) {
      const jid = participantJid(entry)
      if (!jid) continue
      if (action === "add") await sendJoin(jid, id)
      else await sendLeave(jid, id)
    }
  } catch (error) {
    logger.error(`Error en bienvenida/despedida: ${error?.message || error}`)
  }
}

async function onMessage(raw) {
  if (!raw.message) return
  const age = Date.now() - Number(raw.messageTimestamp) * 1000
  if (age > 60000) return
  const id = raw.key.id
  if (!id || seen.has(id)) return
  seen.add(id)
  if (seen.size > 100) seen.delete(seen.values().next().value)
  const m = serialize(raw, sock)
  await handle(m, sock)
}

function registerSocketEvents() {
  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (method === "qr") {
        showQr(qr).catch((error) => logger.error(error?.message || String(error)))
      } else {
        requestPairing()
      }
    }
    if (connection === "open") {
      connectedOnce = true
      usingSavedSession = false
      savedSessionRetries = 0
      removeQrImage()
      printConnectBanner(sock)
      sock.groupFetchAllParticipating().catch(() => {})
    }
    if (connection === "close") {
      removeQrImage()
      const code = lastDisconnect?.error?.output?.statusCode
      console.clear()
      logger.warn(`Conexión cerrada (código: ${code ?? "desconocido"}): ${lastDisconnect?.error?.message || "sin detalle"}`)
      if (code === DisconnectReason.loggedOut) {
        logger.warn("Sesión cerrada.")
        method = undefined
        usingSavedSession = false
        savedSessionRetries = 0
        clearDir(sessionDir).then(() => setTimeout(start, 2000))
        return
      }
      if (usingSavedSession) {
        savedSessionRetries += 1
        if (savedSessionRetries >= 3) {
          logger.warn("La sesión guardada no es válida, se borrará para vincular de nuevo.")
          method = undefined
          usingSavedSession = false
          savedSessionRetries = 0
          clearDir(sessionDir).then(() => setTimeout(start, 1500))
          return
        }
        logger.warn(`No se pudo conectar con la sesión guardada, reintentando (${savedSessionRetries}/3)...`)
        setTimeout(start, 2000)
        return
      }
      setTimeout(start, 2000)
    }
  })

  sock.ev.on("messages.upsert", ({ messages }) => {
    for (const message of messages) {
      save(message)
      onMessage(message).catch((error) => logger.error(error?.message || String(error)))
    }
  })

  sock.ev.on("groups.update", (updates) => {
    for (const update of Array.isArray(updates) ? updates : [updates]) {
      if (update.participants) cacheGroup(update)
      else if (update.id) groups.delete(update.id)
    }
  })

  sock.ev.on("group-participants.update", onGroupParticipants)
}

async function start() {
  if (starting) return
  starting = true
  try {
      //console.clear()
      console.info("")
    //logger.info(`Iniciando el bot ${config.bot_name} . . .`)
    logger.rule()
    await load()
    let session = await openSession()
    const storedSession = hasStoredSession(session.state.creds)
    if (storedSession && !connectedOnce && !usingSavedSession && !method) {
      usingSavedSession = true
      savedSessionRetries = 0
     // logger.info("Sesión encontrada, intentando conectar...")
    }
    if (!storedSession && !method) {
      usingSavedSession = false
      savedSessionRetries = 0
      method = await chooseLinkType()
      if (method === "pairing") {
        if (process.stdin.isTTY) {
          phone = await askNumber()
          while (!/^\d{8,15}$/.test(phone)) {
            logger.warn("Número inválido")
            phone = await askNumber()
          }
        } else {
          phone = config.creator
        }
      }
      session = await openSession()
    }
    const latest = await fetchLatestBaileysVersion().catch(() => null)
    const version = Array.isArray(latest?.version) && latest.version.length === 3 && latest.version.every((part) => Number.isInteger(part))
      ? latest.version
      : undefined
    const browser = method === "pairing"
      ? (typeof Browsers.safari === "function" ? Browsers.safari("MacOS") : Browsers.macOS("Safari"))
      : Browsers.android("13")
    pairingRequested = false
    sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: {
        creds: session.state.creds,
        keys: makeCacheableSignalKeyStore(session.state.keys, silentLogger())
      },
      logger: silentLogger(),
      browser,
      syncFullHistory: false,
      markOnlineOnConnect: false,
      emitOwnEvents: false,
      enableRecentMessageCache: false,
      generateHighQualityLinkPreview: false,
      qrTimeout: 120000,
      cachedGroupMetadata: group
    })
    sock.ev.on("creds.update", session.saveCreds)
    watch(sock)
    registerSocketEvents()
  } catch (error) {
    logger.error(error?.message || String(error))
    setTimeout(start, 3000)
  } finally {
    starting = false
  }
}

await removeQrImage()
printWelcome()
await start()
