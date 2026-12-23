import { expect, expectTypeOf, it, vi } from 'vitest'
import { commonStatusFallbackOptions, toCommonStatusOptions } from './dictOptions'

vi.mock('@/locales', () => ({ translate: (key: string) => key }))

it('状态筛选兼容数字和缓存字符串，保留禁用值 0 和原有字典展示信息', () => {
    const fallback = commonStatusFallbackOptions()
    const cached = fallback.map((option) => ({ ...option, value: String(option.value) }))
    const options = toCommonStatusOptions(cached)
    expectTypeOf(options[0].value).toEqualTypeOf<number>()
    expect(options).toEqual(fallback)
    expect(toCommonStatusOptions(fallback)).toEqual(fallback)
    expect(cached.map((item) => item.value)).toEqual(['1', '0'])
})

it('空值和无效编码不产生错误的状态筛选项', () => {
    const values = ['', ' ', '01', 'text', -1, 2, NaN]
    expect(toCommonStatusOptions(values.map((value) => ({ label: 'invalid', value })))).toEqual([])
})
