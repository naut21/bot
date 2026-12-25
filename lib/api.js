const BASE = 'https://sylphyy.xyz'

const getKey = () => globalThis.apiKey || globalThis.cf?.api_key || ''

const signature = (fn) => {
  const source = Function.prototype.toString.call(fn)
  const params = source.match(/\(([^)]*)\)/)?.[1] || ''
  const args = []
  let part = ''
  let depth = 0
  for (const char of params) {
    if ('{[('.includes(char)) depth++
    if ('}])'.includes(char)) depth--
    if (char === ',' && depth === 0) {
      args.push(part)
      part = ''
    } else {
      part += char
    }
  }
  args.push(part)
  const names = args
    .map(arg => arg.trim().split('=')[0].trim())
    .filter(Boolean)
    .map(arg => arg.startsWith('{') ? 'options' : arg)
  return `${fn.constructor?.name === 'AsyncFunction' ? 'async ' : ''}(${names.join(', ')})`
}

class Downloader {
  constructor(api) {
    this.api = api
  }

  async fdroid(url) {
    return this.api.request('/download/fdroid', { query: { url } })
  }

  async fb(url) {
    return this.api.request('/download/facebook', { query: { url } })
  }

  async instagram(url) {
    return this.api.request('/download/instagram', { query: { url } })
  }

  async mediafire(url) {
    return this.api.request('/download/mediafire', { query: { url } })
  }

  async mega(url) {
    return this.api.request('/download/mega', { query: { url } })
  }

  async spotify(url) {
    return this.api.request('/download/spotify', { query: { url } })
  }

  async stickerly(url) {
    return this.api.request('/download/stickerly', { query: { url } })
  }

  async tiktok(url) {
    return this.api.request('/download/tiktok', { query: { url } })
  }

  async x(url) {
    const result = await this.api.request('/download/x', { query: { url } })
    if (result?.status === 'error') throw new Error(result.shellResp || 'No se pudo descargar el contenido de X')
    return result
  }

  async xnxx(url) {
    return this.api.request('/download/xnxx', { query: { url } })
  }

  async xvideos(url) {
    return this.api.request('/download/xvideos', { query: { url } })
  }

  async ytdl(url, type = 'audio', quality) {
    const kind = String(type || 'audio').toLowerCase()
    const mode = kind === 'video' || kind === 'mp4' ? 'video' : 'audio'
    const q = quality || (mode === 'audio' ? '128kbps' : '360p')

    try {
      const result = await this.api.request('/download/ytdl', { query: { url, mode, q } })
      if (!result?.dl_url) throw new Error(result?.error || result?.message || 'Sin URL de descarga')
      return result
    } catch (primaryError) {
      const path = mode === 'audio' ? '/download/ytmp3' : '/download/ytmp4'
      const query = mode === 'audio' ? { url } : { url, quality: 480 }
      const result = await this.api.request(path, { query })
      if (!result?.dl_url) throw new Error(result?.error || result?.message || primaryError?.message || 'Sin URL de descarga')
      return result
    }
  }

  async ytmp3(url) {
    return this.api.request('/download/ytmp3', { query: { url } })
  }

  async ytmp4(url, quality) {
    return this.api.request('/download/ytmp4', { query: { url, quality } })
  }

  async ytmp4v2(url) {
    return this.api.request('/download/v2/ytmp4', { query: { url } })
  }
}

class Search {
  constructor(api) {
    this.api = api
  }

  async fdroid(q) {
    return this.api.request('/search/fdroid', { query: { q } })
  }

  async lyrics(title) {
    return this.api.request('/search/lyrics', { query: { title } })
  }

  async pinterest(q, type) {
    return this.api.request('/search/pinterest', { query: { q, type } })
  }

  async rule34(text) {
    return this.api.request('/search/rule34', { query: { text } })
  }

  async spotify(q) {
    return this.api.request('/search/spotify', { query: { q } })
  }

  async stickerly(q) {
    return this.api.request('/search/stickerly', { query: { q } })
  }

  async xnxx(text) {
    return this.api.request('/search/xnxx', { query: { text } })
  }

  async xvideos(text) {
    return this.api.request('/search/xvideos', { query: { text } })
  }
}

class Tools {
  constructor(api) {
    this.api = api
  }

  async brat(text, color, fondo, type) {
    return this.api.request('/tools/brat', { query: { text, color, fondo, type }, responseType: 'buffer' })
  }

  async qc(avatar, text, name, type = 'v1') {
    return this.api.request('/tools/qc', { query: { avatar, text, name, type }, responseType: 'buffer' })
  }

  async unblur(url) {
    return this.api.request('/tools/unblur', { query: { url } })
  }

  async upscale(url, scale = 2) {
    return this.api.request('/tools/upscale', { query: { url, scale } })
  }
}

class Reaction {
  constructor(api) {
    this.api = api
  }

  async kiss() {
    return this.api.request('/reaction/kiss', { responseType: 'buffer' })
  }

  async fuck() {
    return this.api.request('/reaction/fuck', { responseType: 'buffer' })
  }
}

class Api {
  constructor(base = BASE) {
    this.base = base
    this.dl = new Downloader(this)
    this.search = new Search(this)
    this.tools = new Tools(this)
    this.reaction = new Reaction(this)
  }

  get list() {
    const result = {}
    for (const name of ['dl', 'search', 'tools', 'reaction']) {
      const proto = Object.getPrototypeOf(this[name])
      result[name] = {}
      for (const key of Object.getOwnPropertyNames(proto)) {
        if (key === 'constructor') continue
        const fn = proto[key]
        if (typeof fn === 'function') result[name][key] = signature(fn)
      }
    }
    return result
  }

  endpoint(path, query = {}) {
    const url = new URL(path, this.base)
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue
      url.searchParams.set(key, String(value))
    }
    const key = getKey()
    if (key) url.searchParams.set('api_key', key)
    return url
  }

  async request(path, { query, method = 'GET', headers, body, timeout = 180000, responseType = 'json' } = {}) {
    const url = path instanceof URL ? path : this.endpoint(path, query)
    const key = getKey()
    const response = await fetch(url, {
      method,
      headers: {
        ...(key ? { 'X-API-Key': key } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout)
    })

    const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()

    if (responseType === 'buffer') {
      const buffer = Buffer.from(await response.arrayBuffer())
      if (!response.ok || mime.includes('json')) {
        let data = null
        try {
          data = JSON.parse(buffer.toString('utf8'))
        } catch {}
        throw new Error(data?.error || data?.message || `HTTP ${response.status}`)
      }
      return { buffer, mimetype: mime || 'application/octet-stream' }
    }

    const raw = await response.text()
    let data = null
    try {
      data = JSON.parse(raw)
    } catch {}

    if (!response.ok) throw new Error(data?.error || data?.message || `HTTP ${response.status}`)
    if (!data) throw new Error(`Respuesta inválida de la API (HTTP ${response.status})`)
    if (data.status === false) throw new Error(data.error || data.message || 'La API respondió con error')

    return data.result ?? data.data ?? data
  }
}

globalThis.api = new Api()

export default globalThis.api
