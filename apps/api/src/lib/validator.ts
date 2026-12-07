import { zValidator } from '@hono/zod-validator'
import type { ValidationTargets } from 'hono'
import type { z } from 'zod'
import { errorBody } from './errors'

/** 検証に失敗したら `{ error: { code: 'validation_error', ... } }` を 400 で返す zValidator */
export function validate<Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) {
      const issues = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
      const message = issues[0] ? `${issues[0].path ? `${issues[0].path}: ` : ''}${issues[0].message}` : '入力が不正です'
      return c.json(errorBody('validation_error', message, issues), 400)
    }
  })
}
