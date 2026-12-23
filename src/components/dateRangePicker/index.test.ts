import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ElDatePicker, ElMessage } from 'element-plus'
import DateRangePicker from './index.vue'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

describe('DateRangePicker', () => {
    it('跨闰年二月的快捷范围包含今天，首尾都是完整本地日', () => {
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(new Date(2024, 2, 1, 12, 34, 56))
        const wrapper = mount(DateRangePicker, { global: { components: { ElDatePicker } } })
        try {
            const shortcuts = wrapper.getComponent(ElDatePicker).props('shortcuts') ?? []
            const ranges = new Map<unknown, unknown>()
            for (const item of shortcuts) {
                if (item && typeof item === 'object' && 'text' in item && 'value' in item && typeof item.value === 'function') {
                    ranges.set(item.text, item.value())
                }
            }
            expect(ranges.get('common.date.today')).toEqual(['2024-03-01 00:00:00', '2024-03-01 23:59:59'])
            expect(ranges.get('common.date.last7Days')).toEqual(['2024-02-24 00:00:00', '2024-03-01 23:59:59'])
            expect(ranges.get('common.date.last30Days')).toEqual(['2024-02-01 00:00:00', '2024-03-01 23:59:59'])
        } finally {
            wrapper.unmount()
            vi.useRealTimers()
        }
    })

    it('接收日期数组回填，完整区间输出时间字符串，清空和超过 31 天均输出空数组', () => {
        const warning = vi.spyOn(ElMessage, 'warning').mockReturnValue({ close: vi.fn() })
        const dates = [new Date(2026, 0, 1), new Date(2026, 0, 2)]
        const wrapper = mount(DateRangePicker, { props: { modelValue: dates }, global: { components: { ElDatePicker } } })
        try {
            expect(wrapper.getComponent(ElDatePicker).props('modelValue')).toEqual(dates)
            const picker = wrapper.getComponent({ name: 'Picker' })
            const range = ['2026-01-01 00:00:00', '2026-02-01 00:00:00']
            picker.vm.$emit('update:modelValue', range)
            picker.vm.$emit('change', range)
            expect(warning).not.toHaveBeenCalled()
            picker.vm.$emit('update:modelValue', null)
            picker.vm.$emit('change', ['2026-01-01', '2026-03-01'])
            expect(warning).toHaveBeenCalledExactlyOnceWith('common.date.rangeLimitOneMonth')
            expect(wrapper.emitted('update:modelValue')).toEqual([[range], [[]], [[]]])
        } finally {
            wrapper.unmount()
            warning.mockRestore()
        }
    })

    it('只选起始日时限制可选范围，关闭面板后恢复', () => {
        const wrapper = mount(DateRangePicker, { global: { components: { ElDatePicker } } })
        try {
            const picker = wrapper.getComponent({ name: 'Picker' })
            const disabledDate = wrapper.getComponent(ElDatePicker).props('disabledDate')
            const today = new Date()
            const start = new Date(today)
            start.setMonth(start.getMonth() - 3)
            picker.vm.$emit('calendar-change', [start, null])
            expect(disabledDate?.(today)).toBe(true)
            picker.vm.$emit('visible-change', false)
            expect(disabledDate?.(today)).toBe(false)
            expect(wrapper.emitted('update:modelValue')).toBeUndefined()
        } finally {
            wrapper.unmount()
        }
    })
})
