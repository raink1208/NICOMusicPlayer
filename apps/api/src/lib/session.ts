import { and, eq, lt } from 'drizzle-orm'
import type { Context, MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { SESSION_COOKIE, SESSION_TTL_SEC } from '@nico/shared'
import { sessions, users } from '../db/schema'
import type { AppEnv } from '../env'
import { randomToken, sha256Hex } from './crypto'
import { unauthorized } from './errors'

export function isSecureOrigin(c: Context<AppEnv>): boolean {
  return c.env.APP_ORIGIN.startsWith('https://')
}

function setSessionCookie(c: Context<AppEnv>, token: string, expiresAt: Date) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isSecureOrigin(c),
    sameSite: 'Lax',
    path: '/',
    expires: expiresAt,
  })
}

export async function createSession(c: Context<AppEnv>, userId: number): Promise<void> {
  const token = randomToken(32)
  const expiresAt = new Date(Date.now() + SESSION_TTL_SEC * 1000)
  await c.var.db.insert(sessions).values({
    id: await sha256Hex(token),
    userId,
    expiresAt: expiresAt.toISOString(),
  })
  setSessionCookie(c, token, expiresAt)
}

export async function destroySession(c: Context<AppEnv>): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE)
  if (token) {
    await c.var.db.delete(sessions).where(eq(sessions.id, await sha256Hex(token)))
  }
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: isSecureOrigin(c) })
}

/**
 * セッション Cookie からユーザーを読み込む（未ログインなら user = null）。
 * 有効期限の残りが半分を切っていれば延長する。
 */
export const loadUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('user', null)
  const token = getCookie(c, SESSION_COOKIE)
  if (token) {
    const db = c.var.db
    const id = await sha256Hex(token)
    const row = await db
      .select({ session: sessions, user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.id, id))
      .get()

    const now = Date.now()
    if (row && Date.parse(row.session.expiresAt) > now) {
      c.set('user', row.user)
      const remaining = Date.parse(row.session.expiresAt) - now
      if (remaining < (SESSION_TTL_SEC * 1000) / 2) {
        const expiresAt = new Date(now + SESSION_TTL_SEC * 1000)
        await db.update(sessions).set({ expiresAt: expiresAt.toISOString() }).where(eq(sessions.id, id))
        setSessionCookie(c, token, expiresAt)
      }
    } else {
      if (row) await db.delete(sessions).where(eq(sessions.id, id))
      deleteCookie(c, SESSION_COOKIE, { path: '/', secure: isSecureOrigin(c) })
    }
  }
  await next()
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.var.user) throw unauthorized()
  await next()
}

/** 期限切れのセッションを削除する（定期実行から呼ぶ） */
export async function purgeExpiredSessions(db: AppEnv['Variables']['db']): Promise<void> {
  await db.delete(sessions).where(and(lt(sessions.expiresAt, new Date().toISOString())))
}
