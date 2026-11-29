import { describe, expect, it } from 'vitest'
import { Route } from '@/routes/_authenticated/route'

describe('authenticated layout', () => {
  it('has no login redirect guard', () => {
    expect(Route.options.beforeLoad).toBeUndefined()
  })
})
