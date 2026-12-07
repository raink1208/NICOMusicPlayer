import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { MiddlewareHandler } from 'hono'
import type { AppEnv } from '../env'
import { ApiError, forbidden } from './errors'

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

function jwksFor(teamDomain: string) {
  let jwks = jwksCache.get(teamDomain)
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`))
    jwksCache.set(teamDomain, jwks)
  }
  return jwks
}

function isLocalRequest(url: string): boolean {
  const host = new URL(url).hostname
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
}

/**
 * 管理 API の保護。Cloudflare Access がエッジで認証したうえで、
 * Worker 側でも `Cf-Access-Jwt-Assertion` を検証する（二重チェック）。
 */
export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.env.ADMIN_DEV_BYPASS === 'true' && isLocalRequest(c.req.url)) {
    c.set('adminEmail', 'dev@localhost')
    return next()
  }

  const team = c.env.ACCESS_TEAM_DOMAIN
  const aud = c.env.ACCESS_AUD
  if (!team || !aud) {
    throw new ApiError(500, 'access_not_configured', 'Cloudflare Access の設定がありません')
  }

  const token = c.req.header('Cf-Access-Jwt-Assertion')
  if (!token) throw forbidden('Cloudflare Access のトークンがありません')

  try {
    const { payload } = await jwtVerify(token, jwksFor(team), {
      issuer: `https://${team}`,
      audience: aud,
    })
    c.set('adminEmail', typeof payload.email === 'string' ? payload.email : null)
  } catch (err) {
    console.warn('Access JWT verification failed', err)
    throw forbidden('Cloudflare Access のトークンが無効です')
  }
  await next()
}
