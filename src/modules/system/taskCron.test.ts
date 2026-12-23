import { describe, expect, it } from 'vitest'
import { buildCronSpec, parseCronSpecToConfig } from './taskCron'

describe('task Cron editor', () => {
    it.each([
        ['*/59 * * * * *', 'every_seconds'],
        ['0 */05 * * * *', 'every_minutes'],
        ['0 * * * * *', 'every_minutes'],
        ['0 0 * * * *', 'hourly'],
        ['0 00 00 * * *', 'daily'],
        ['0 30 5 * * 0', 'weekly'],
        ['0 59 23 31 * *', 'monthly'],
        ['0 */60 * * * *', 'advanced'],
        ['0/60 * * * * *', 'advanced'],
        ['0 */1.5 * * * *', 'advanced'],
        ['0 60 * * * *', 'advanced'],
        ['0 0 24 * * *', 'advanced'],
        ['0 0 0 * * 7', 'advanced'],
        ['0 0 0 32 * *', 'advanced'],
        ['0 0 0 3 * 2', 'advanced'],
        ['@daily', 'advanced'],
    ])('preserves %s in %s mode when saving other fields', (spec, mode) => {
        const form = parseCronSpecToConfig(spec)
        expect(form.mode).toBe(mode)
        expect(buildCronSpec(form, spec)).toBe(spec)
    })

    it('serializes edited values and accepts zero-valued calendar fields', () => {
        const original = '0 */5 * * * *'
        const form = parseCronSpecToConfig(original)
        form.minuteInterval = 15
        expect(buildCronSpec(form, original)).toBe('0 0/15 * * * *')
        form.mode = 'weekly'
        form.weekday = 0
        form.time = '00:00'
        expect(buildCronSpec(form, original)).toBe('0 0 0 * * 0')
    })

    it('rejects empty and invalid inputs instead of defaulting or truncating them', () => {
        const form = parseCronSpecToConfig('0 */5 * * * *')
        for (const minuteInterval of [undefined, null, 0, 1.5, 60]) expect(buildCronSpec({ ...form, minuteInterval })).toBe('')
        expect(buildCronSpec({ ...form, mode: 'every_seconds', secondInterval: null })).toBe('')
        expect(buildCronSpec({ ...form, mode: 'hourly', minute: null })).toBe('')
        expect(buildCronSpec({ ...form, mode: 'daily', time: null })).toBe('')
        expect(buildCronSpec({ ...form, mode: 'weekly', time: '24:00' })).toBe('')
        expect(buildCronSpec({ ...form, mode: 'monthly', dayOfMonth: null })).toBe('')
        expect(buildCronSpec({ ...form, mode: 'advanced', advancedSpec: '  ' })).toBe('')
    })
})
