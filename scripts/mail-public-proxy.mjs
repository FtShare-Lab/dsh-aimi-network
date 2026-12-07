import http from 'node:http'
import net from 'node:net'
import { isStatsRequestPath } from './aamp-stats-lib.mjs'
import { createRegistrationHandler } from './register-server.mjs'

const bindHost = process.env.AMI_PUBLIC_BIND_HOST || '0.0.0.0'
const stalwartHost = process.env.AMI_STALWART_HOST || '127.0.0.1'
const stalwartHttpPort = Number(process.env.AMI_STALWART_HTTP_PORT || 8100)
const stalwartSmtpPort = Number(process.env.AMI_STALWART_SMTP_PORT || 8101)
const publicHttpPort = Number(process.env.AMI_PUBLIC_HTTP_PORT || 8102)
const publicSmtpPort = Number(process.env.AMI_PUBLIC_SMTP_PORT || 8103)
const statsPort = Number(process.env.AAMP_STATS_PORT || 8115)

if (!process.env.AMI_STALWART_ADMIN_USER || !process.env.AMI_STALWART_ADMIN_PASSWORD) {
  throw new Error('AMI_STALWART_ADMIN_USER and AMI_STALWART_ADMIN_PASSWORD must be configured before starting the mail proxy')
}

function proxyHttp(request, response, host, port) {
  let upstreamFailed = false
  const upstream = http.request({
    host,
    port,
    method: request.method,
    path: request.url,
    headers: { ...request.headers, host: `${host}:${port}` },
  }, (reply) => {
    if (upstreamFailed || response.writableEnded) {
      reply.resume()
      return
    }
    response.writeHead(reply.statusCode || 502, reply.headers)
    reply.pipe(response)
  })
  upstream.on('error', error => {
    if (upstreamFailed || response.writableEnded) return
    upstreamFailed = true
    if (!response.headersSent) response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
    response.end(error.message)
  })
  request.on('aborted', () => upstream.destroy())
  request.pipe(upstream)
}

function startHttpProxy() {
  const registration = createRegistrationHandler({
    stalwartBaseUrl: `http://${stalwartHost}:${stalwartHttpPort}`,
  })
  const server = http.createServer(async (request, response) => {
    if (await registration(request, response)) return
    if (isStatsRequestPath(request.url)) {
      proxyHttp(request, response, '127.0.0.1', statsPort)
      return
    }
    proxyHttp(request, response, stalwartHost, stalwartHttpPort)
  })
  server.listen(publicHttpPort, bindHost, () => {
    console.log(`HTTP ${bindHost}:${publicHttpPort} -> ${stalwartHost}:${stalwartHttpPort}; registration enabled`)
  })
}

function startSmtpProxy() {
  const server = net.createServer(source => {
    const target = net.connect({ host: stalwartHost, port: stalwartSmtpPort })
    source.pipe(target)
    target.pipe(source)
    const close = () => { source.destroy(); target.destroy() }
    source.on('error', close)
    target.on('error', close)
    source.on('close', () => { target.destroy() })
    target.on('close', () => { source.destroy() })
  })
  server.listen(publicSmtpPort, bindHost, () => {
    console.log(`SMTP ${bindHost}:${publicSmtpPort} -> ${stalwartHost}:${stalwartSmtpPort}`)
  })
}

startHttpProxy()
startSmtpProxy()
