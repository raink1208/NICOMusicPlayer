import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { users } from '../db/schema'
import type { AppEnv } from '../env'
import { randomToken, sha256Base64url } from '../lib/crypto'
import { ApiError } from '../lib/errors'
import { createSession, destroySession, isSecureOrigin } from '../lib/session'

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const OAUTH_COOKIE = 'nmp_oauth'

interface OAuthState {
  state: string
  verifier: string
  nonce: string
  returnTo: string
}

/** オープンリダイレクトを防ぐため、サイト内のパスだけを許可する */
function safeReturnTo(value: string | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/'
  return value
}

function redirectUri(origin: string) {
  return `${origin}/api/auth/google/callback`
}

export const authRoutes = new Hono<AppEnv>()
  /** state と PKCE を作り、短命の Cookie に保存して Google へリダイレクト */
  .get('/google', async (c) => {
    const clientId = c.env.GOOGLE_CLIENT_ID
    if (!clientId) throw new ApiError(500, 'oauth_not_configured', 'Google ログインが設定されていません')

    const data: OAuthState = {
      state: randomToken(16),
      verifier: randomToken(32),
      nonce: randomToken(16),
      returnTo: safeReturnTo(c.req.query('returnTo')),
    }
    setCookie(c, OAUTH_COOKIE, btoa(JSON.stringify(data)), {
      httpOnly: true,
      secure: isSecureOrigin(c),
      sameSite: 'Lax',
      path: '/api/auth',
      maxAge: 600,
    })

    const url = new URL(GOOGLE_AUTH_URL)
    url.searchParams.set('client_id', clientId)
    url.searchParams.set('redirect_uri', redirectUri(c.env.APP_ORIGIN))
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('scope', 'openid profile')
    url.searchParams.set('state', data.state)
    url.searchParams.set('nonce', data.nonce)
    url.searchParams.set('code_challenge', await sha256Base64url(data.verifier))
    url.searchParams.set('code_challenge_method', 'S256')
    url.searchParams.set('prompt', 'select_account')
    c.header('Cache-Control', 'no-store')
    return c.redirect(url.toString(), 302)
  })

  /** ID トークンを検証してユーザーを作成または更新し、セッションを発行 */
  .get('/google/callback', async (c) => {
    const origin = c.env.APP_ORIGIN
    const fail = (reason: string) => {
      console.warn('Google login failed:', reason)
      return c.redirect(`${origin}/?login=failed`, 302)
    }

    const raw = getCookie(c, OAUTH_COOKIE)
    deleteCookie(c, OAUTH_COOKIE, { path: '/api/auth', secure: isSecureOrigin(c) })
    if (!raw) return fail('missing state cookie')
    let saved: OAuthState
    try {
      saved = JSON.parse(atob(raw)) as OAuthState
    } catch {
      return fail('broken state cookie')
    }

    if (c.req.query('error')) return fail(`provider error: ${c.req.query('error')}`)
    const code = c.req.query('code')
    if (!code || c.req.query('state') !== saved.state) return fail('state mismatch')

    const clientId = c.env.GOOGLE_CLIENT_ID
    const clientSecret = c.env.GOOGLE_CLIENT_SECRET
    if (!clientId || !clientSecret) return fail('not configured')

    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri(origin),
        grant_type: 'authorization_code',
        code_verifier: saved.verifier,
      }),
    })
    if (!tokenRes.ok) return fail(`token endpoint ${tokenRes.status}`)
    const token = (await tokenRes.json()) as { id_token?: string }
    if (!token.id_token) return fail('no id_token')

    let claims: { sub?: string; name?: unknown; picture?: unknown; nonce?: unknown }
    try {
      const { payload } = await jwtVerify(token.id_token, GOOGLE_JWKS, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: clientId,
      })
      claims = payload
    } catch (err) {
      return fail(`invalid id_token: ${String(err)}`)
    }
    if (claims.nonce !== saved.nonce || !claims.sub) return fail('nonce mismatch')

    // メールアドレスは保存しない（sub・表示名・アイコン URL のみ）
    const displayName = typeof claims.name === 'string' ? claims.name.slice(0, 100) : null
    const avatarUrl = typeof claims.picture === 'string' ? claims.picture.slice(0, 500) : null
    const [user] = await c.var.db
      .insert(users)
      .values({ googleSub: claims.sub, displayName, avatarUrl })
      .onConflictDoUpdate({
        target: users.googleSub,
        set: { displayName, avatarUrl, updatedAt: new Date().toISOString() },
      })
      .returning()
    if (!user) return fail('user upsert failed')

    await createSession(c, user.id)
    return c.redirect(`${origin}${safeReturnTo(saved.returnTo)}`, 302)
  })

  /** セッションを削除 */
  .post('/logout', async (c) => {
    await destroySession(c)
    return c.json({ ok: true as const })
  })
