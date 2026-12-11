import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import homeEn from '@/locales/en-US/home'
import homeZh from '@/locales/zh-CN/home'
import WelcomeClock from './WelcomeClock.vue'

async function mountClock() {
    const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': { home: homeZh }, 'en-US': { home: homeEn } } })
    const wrapper = mount(WelcomeClock, { props: { locale: 'zh-CN', modelValue: 'digital' }, global: { plugins: [i18n] } })
    await vi.dynamicImportSettled()
    await flushPromises()
    return { i18n, wrapper }
}

describe('WelcomeClock', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date(2026, 11, 5, 23, 59, 58, 250))
    })

    afterEach(() => {
        vi.restoreAllMocks()
        vi.useRealTimers()
    })

    it('updates seconds and rolls both calendars over at local midnight', async () => {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
        const { i18n, wrapper } = await mountClock()
        try {
            const rows = wrapper.get<HTMLTimeElement>('time').element.children
            expect(Array.from(rows, (row) => row.className)).toEqual(['welcome-clock__toggle', 'welcome-clock__date', 'welcome-clock__lunar', 'welcome-clock__ganzhi'])
            expect(wrapper.get('.welcome-clock__time').text()).toBe('23:59:58')
            expect(wrapper.get('.welcome-clock__date').text()).toBe('2026年12月5日 星期六')
            expect(wrapper.get('.welcome-clock__lunar-date').text()).toBe('农历 十月廿七')
            expect(wrapper.get('.welcome-clock__ganzhi').text()).toBe('丙午马年 己亥月 癸丑日 甲子时')

            await vi.advanceTimersByTimeAsync(749)
            expect(wrapper.get('.welcome-clock__time').text()).toBe('23:59:58')

            await vi.advanceTimersByTimeAsync(1)
            expect(wrapper.get('.welcome-clock__time').text()).toBe('23:59:59')

            await vi.advanceTimersByTimeAsync(1000)
            expect(wrapper.get('.welcome-clock__time').text()).toBe('00:00:00')
            expect(wrapper.get('.welcome-clock__date').text()).toBe('2026年12月6日 星期日')
            expect(wrapper.get('.welcome-clock__lunar-date').text()).toBe('农历 十月廿八')
            expect(wrapper.get('.welcome-clock__ganzhi').text()).toBe('丙午马年 己亥月 甲寅日 甲子时')
            expect(wrapper.get('time').attributes('datetime')).toBe(new Date(2026, 11, 6).toISOString())

            i18n.global.locale.value = 'en-US'
            await wrapper.setProps({ locale: 'en-US' })
            expect(wrapper.get('.welcome-clock__date').text()).toBe('December 6, 2026 Sunday')
            expect(wrapper.get('.welcome-clock__lunar-date').text()).toBe('Lunar 10/28')
            expect(wrapper.get('.welcome-clock__ganzhi').attributes('lang')).toBe('zh-CN')
        } finally {
            wrapper.unmount()
        }
        expect(vi.getTimerCount()).toBe(0)
    })

    it('shows the solar term beside the lunar date for its full local day', async () => {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
        vi.setSystemTime(new Date(2026, 11, 6, 23, 59, 59))
        const { wrapper } = await mountClock()
        const lunarRow = wrapper.get('.welcome-clock__lunar')
        try {
            expect(lunarRow.find('.welcome-clock__solar-term').exists()).toBe(false)

            await vi.advanceTimersByTimeAsync(1000)
            expect(lunarRow.get('.welcome-clock__lunar-date').text()).toBe('农历 十月廿九')
            expect(lunarRow.get('.welcome-clock__solar-term').text()).toBe('大雪')
            expect(lunarRow.element.nextElementSibling).toBe(wrapper.get('.welcome-clock__ganzhi').element)

            vi.setSystemTime(new Date(2026, 11, 7, 23, 59, 58))
            await vi.advanceTimersByTimeAsync(1000)
            expect(lunarRow.get('.welcome-clock__solar-term').text()).toBe('大雪')

            await vi.advanceTimersByTimeAsync(1000)
            expect(lunarRow.find('.welcome-clock__solar-term').exists()).toBe(false)
        } finally {
            wrapper.unmount()
        }
    })

    it('refreshes on returning to a visible tab and clears its timer and listener on unmount', async () => {
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
        const { wrapper } = await mountClock()
        try {
            hidden.mockReturnValue(true)
            document.dispatchEvent(new Event('visibilitychange'))
            expect(vi.getTimerCount()).toBe(0)
            vi.setSystemTime(new Date(2026, 11, 6, 0, 7, 23))

            hidden.mockReturnValue(false)
            document.dispatchEvent(new Event('visibilitychange'))
            await flushPromises()
            expect(wrapper.get('.welcome-clock__time').text()).toBe('00:07:23')
            expect(wrapper.get('.welcome-clock__date').text()).toBe('2026年12月6日 星期日')
        } finally {
            wrapper.unmount()
        }
        document.dispatchEvent(new Event('visibilitychange'))
        expect(vi.getTimerCount()).toBe(0)
    })

    it('retains the leap month when formatting a Chinese lunar date', async () => {
        vi.setSystemTime(new Date(2025, 6, 25, 12))
        const { wrapper } = await mountClock()
        try {
            expect(wrapper.get('.welcome-clock__lunar-date').text()).toBe('农历 闰六月初一')
            expect(wrapper.get('.welcome-clock__ganzhi').text()).toBe('乙巳蛇年 癸未月 乙未日 壬午时')
        } finally {
            wrapper.unmount()
        }
    })

    it.each([
        [new Date(2026, 11, 8, 23, 59, 59), '农历 十月三十', '农历 十一月初一', '丙午马年 己亥月 丙辰日 庚子时', '丙午马年 庚子月 丁巳日 庚子时'],
        [new Date(2027, 1, 5, 23, 59, 59), '农历 腊月廿九', '农历 正月初一', '丙午马年 辛丑月 乙卯日 戊子时', '丁未羊年 壬寅月 丙辰日 戊子时'],
    ])('follows the lunar month and zodiac boundary on %s', async (beforeMidnight, beforeDate, afterDate, before, after) => {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
        vi.setSystemTime(beforeMidnight)
        const { wrapper } = await mountClock()
        try {
            expect(wrapper.get('.welcome-clock__lunar-date').text()).toBe(beforeDate)
            expect(wrapper.get('.welcome-clock__ganzhi').text()).toBe(before)
            await vi.advanceTimersByTimeAsync(1000)
            expect(wrapper.get('.welcome-clock__lunar-date').text()).toBe(afterDate)
            expect(wrapper.get('.welcome-clock__ganzhi').text()).toBe(after)
        } finally {
            wrapper.unmount()
        }
    })

    it('changes the sexagenary hour at 23:00 and keeps the calendar day until midnight', async () => {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
        vi.setSystemTime(new Date(2026, 11, 5, 22, 59, 59))
        const { wrapper } = await mountClock()
        try {
            expect(wrapper.get('.welcome-clock__ganzhi').text()).toBe('丙午马年 己亥月 癸丑日 癸亥时')
            await vi.advanceTimersByTimeAsync(1000)
            expect(wrapper.get('.welcome-clock__ganzhi').text()).toBe('丙午马年 己亥月 癸丑日 甲子时')
        } finally {
            wrapper.unmount()
        }
    })

    it('switches clock styles while keeping the current time and dates', async () => {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
        const { wrapper } = await mountClock()
        try {
            const toggle = wrapper.get('button')
            expect(toggle.attributes('aria-label')).toContain('切换为圆钟')
            await toggle.trigger('click')
            expect(wrapper.emitted('update:modelValue')).toEqual([['analog']])

            const face = wrapper.get<HTMLElement>('.welcome-clock__face')
            expect(face.element.style.getPropertyValue('--clock-second-angle')).toBe('348deg')
            expect(toggle.attributes('aria-label')).toContain('切换为数字时钟')

            await vi.advanceTimersByTimeAsync(750)
            expect(face.element.style.getPropertyValue('--clock-second-angle')).toBe('354deg')
            expect(wrapper.get('.welcome-clock__date').text()).toBe('2026年12月5日 星期六')
            expect(wrapper.get('.welcome-clock__lunar-date').text()).toBe('农历 十月廿七')

            await toggle.trigger('click')
            expect(wrapper.emitted('update:modelValue')).toEqual([['analog'], ['digital']])
            expect(wrapper.get('.welcome-clock__time').text()).toBe('23:59:59')
        } finally {
            wrapper.unmount()
        }
    })
})
