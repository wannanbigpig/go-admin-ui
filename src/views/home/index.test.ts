import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, shallowMount } from '@vue/test-utils'
import Home from './index.vue'
import RecentActivityPanel from './components/RecentActivityPanel.vue'
import TodoCard from './components/TodoCard.vue'
const mocks = vi.hoisted(() => ({
    getChartInitializer: vi.fn(),
    initChart: vi.fn(),
    setOption: vi.fn(),
    dispose: vi.fn(),
    monitor: vi.fn(),
    personal: vi.fn(),
    overview: vi.fn(),
    statistics: vi.fn(),
    routerPush: vi.fn(),
    permissions: new Set<string>(),
    shortcutLabels: {
        'home.dashboard.shortcut.logs': '我的操作日志',
        'home.dashboard.shortcut.profile': '个人资料及偏好设置',
    } as Record<string, string>,
}))
vi.mock('@/api/dashboard', () => ({ getDashboardMonitor: mocks.monitor }))
vi.mock('@/modules/dashboard/service', () => ({ fetchDashboardPersonal: mocks.personal, fetchDashboardOverview: mocks.overview, fetchDashboardStatistics: mocks.statistics }))
function mockChartModule() {
    return {
        get initDashboardChart() {
            mocks.getChartInitializer()
            return mocks.initChart
        },
    }
}
vi.mock('@/modules/dashboard/echarts', () => mockChartModule())
vi.mock('./components/TodoCard.vue', () => ({ default: { name: 'TodoCard', template: '<div data-testid="todo-card" />' } }))
vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string, count?: number) => key === 'home.dashboard.errorCodes.count' ? `${count} 次` : (mocks.shortcutLabels[key] ?? key) }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.routerPush }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ userInfo: {} }) }))
vi.mock('@/stores/setting', () => ({ useSettingStore: () => ({ locale: 'zh-CN', welcomeClockMode: 'digital' }) }))
vi.mock('@/utils/auth', () => ({ hasPermission: (permission: string) => mocks.permissions.has(permission) }))
vi.mock('@/utils/helper', () => ({ formatFileSize: () => '0 B' }))
vi.mock('@/utils/logger', () => ({ Logger: { warn: vi.fn() } }))

describe('home monitor lifecycle', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date(2026, 8, 17, 12, 0, 0))
        vi.clearAllMocks()
        mocks.permissions.clear()
        mocks.initChart.mockImplementation((el: HTMLElement) => ({ getDom: () => el, setOption: mocks.setOption, dispose: mocks.dispose, resize: vi.fn() }))
        mocks.permissions.add('dashboard:overview')
        mocks.permissions.add('dashboard:statistics')
        mocks.permissions.add('dashboard:monitor')
        mocks.personal.mockResolvedValue({ activities: [], user_login: {}, summary: { today_operations: 3, today_failures: 1, today_changes: 2, unread_notifications: 4 } })
        mocks.overview.mockResolvedValue(null)
        mocks.statistics.mockResolvedValue(null)
    })
    afterEach(() => {
        vi.restoreAllMocks()
        vi.useRealTimers()
    })
    it('loads dashboard data and polls while a needed chart module is still pending', async () => {
        let finishChartLoad!: () => void
        const chartLoad = new Promise<void>((resolve) => {
            finishChartLoad = resolve
        })
        const loadChartModule = vi.fn(async () => {
            await chartLoad
            return mockChartModule()
        })
        vi.doMock('@/modules/dashboard/echarts', loadChartModule)
        mocks.monitor.mockResolvedValue(null)
        mocks.statistics.mockResolvedValue({
            trend: { days: [{ date: '2026-09-16', request_count: 0, error_count: 0, login_count: 0 }, { date: '2026-09-17', request_count: 1, error_count: 0, login_count: 1 }] },
            errors: { status_codes: [] },
        })
        const wrapper = mount(Home, {
            global: { config: { warnHandler: vi.fn() }, stubs: { RecentActivityPanel: true, TodoCard: true, WelcomeClock: true } },
        })
        try {
            await vi.waitFor(() => expect(loadChartModule).toHaveBeenCalledTimes(1))
            expect([mocks.personal, mocks.overview, mocks.statistics, mocks.monitor].map((request) => request.mock.calls.length)).toEqual([1, 1, 1, 1])
            expect(mocks.initChart).not.toHaveBeenCalled()
            await vi.advanceTimersByTimeAsync(15000)
            expect(mocks.monitor).toHaveBeenCalledTimes(2)

            wrapper.unmount()
            finishChartLoad()
            await vi.dynamicImportSettled()
            await flushPromises()
            expect(mocks.initChart).not.toHaveBeenCalled()
            expect(vi.getTimerCount()).toBe(0)
        } finally {
            if (wrapper.exists()) wrapper.unmount()
            finishChartLoad()
            await vi.dynamicImportSettled()
        }
    })

    it('does not install polling after unmount during initial API requests', async () => {
        let resolve!: (value: unknown) => void
        mocks.monitor.mockReturnValue(
            new Promise((r) => {
                resolve = r
            })
        )
        const wrapper = shallowMount(Home, { global: { config: { warnHandler: vi.fn() } } })
        await flushPromises()
        expect(mocks.monitor).toHaveBeenCalledTimes(1)
        wrapper.unmount()
        resolve({})
        await flushPromises()
        await vi.advanceTimersByTimeAsync(90000)
        expect(mocks.monitor).toHaveBeenCalledTimes(1)
        expect(vi.getTimerCount()).toBe(0)
    })
    it('does not start initial API work if the page was unmounted first', async () => {
        const wrapper = shallowMount(Home, { global: { config: { warnHandler: vi.fn() } } })
        wrapper.unmount()
        await flushPromises()
        await vi.advanceTimersByTimeAsync(90000)
        expect(mocks.monitor).not.toHaveBeenCalled()
        expect(mocks.personal).not.toHaveBeenCalled()
        expect(vi.getTimerCount()).toBe(0)
    })

    it('polls while mounted and clears the interval on unmount', async () => {
        mocks.monitor.mockResolvedValue(null)
        const wrapper = shallowMount(Home, { global: { config: { warnHandler: vi.fn() } } })
        await flushPromises()
        await vi.advanceTimersByTimeAsync(15000)
        expect(mocks.monitor).toHaveBeenCalledTimes(2)
        wrapper.unmount()
        await vi.advanceTimersByTimeAsync(90000)
        expect(mocks.monitor).toHaveBeenCalledTimes(2)
        expect(vi.getTimerCount()).toBe(0)
    })

    it('pauses monitor polling while the page is hidden and refreshes when visible again', async () => {
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
        mocks.monitor.mockResolvedValue(null)
        const wrapper = shallowMount(Home, { global: { config: { warnHandler: vi.fn() } } })
        await flushPromises()
        expect(mocks.monitor).toHaveBeenCalledTimes(1)

        hidden.mockReturnValue(true)
        document.dispatchEvent(new Event('visibilitychange'))
        await vi.advanceTimersByTimeAsync(45000)
        expect(mocks.monitor).toHaveBeenCalledTimes(1)

        hidden.mockReturnValue(false)
        document.dispatchEvent(new Event('visibilitychange'))
        await flushPromises()
        expect(mocks.monitor).toHaveBeenCalledTimes(2)

        wrapper.unmount()
    })

    it('loads personal data but skips every protected dashboard request without permissions', async () => {
        mocks.permissions.clear()
        mocks.monitor.mockResolvedValue(null)
        const wrapper = shallowMount(Home, { global: { config: { warnHandler: vi.fn() } } })
        await flushPromises()
        await vi.advanceTimersByTimeAsync(90000)

        expect(mocks.personal).toHaveBeenCalledTimes(1)
        expect(mocks.overview).not.toHaveBeenCalled()
        expect(mocks.statistics).not.toHaveBeenCalled()
        expect(mocks.monitor).not.toHaveBeenCalled()
        expect(mocks.getChartInitializer).not.toHaveBeenCalled()
        expect(wrapper.text()).not.toContain('home.dashboard.personal.operations')
        expect(wrapper.text()).not.toContain('home.dashboard.globalTitle')
        expect(wrapper.findComponent(TodoCard).exists()).toBe(true)
        expect(wrapper.find('.dashboard-layout > .shortcut-card:first-child').exists()).toBe(true)
        expect(wrapper.find('.workspace-board > .personal-panel:only-child').exists()).toBe(true)
        expect(vi.getTimerCount()).toBe(0)
        wrapper.unmount()
    })

    it.each(['overview', 'statistics', 'monitor'])('keeps %s independent of the other dashboard permissions', async (section) => {
        mocks.permissions.clear()
        mocks.permissions.add('dashboard:' + section)
        mocks.monitor.mockResolvedValue(null)
        const wrapper = shallowMount(Home, { global: { config: { warnHandler: vi.fn() } } })
        await flushPromises()

        expect(wrapper.find('.overview-metrics').exists()).toBe(section === 'overview')
        expect(wrapper.find('.workspace-overview > header .chart-toolbar').exists()).toBe(section === 'statistics')
        expect(wrapper.find('#dashboard-diagnostics-title').exists()).toBe(section === 'statistics')
        expect(wrapper.find('#dashboard-storage-title').exists()).toBe(section === 'statistics')
        expect(wrapper.find('#dashboard-monitor-title').exists()).toBe(section === 'monitor')
        expect(mocks.overview).toHaveBeenCalledTimes(Number(section === 'overview'))
        expect(mocks.statistics).toHaveBeenCalledTimes(Number(section === 'statistics'))
        expect(mocks.monitor).toHaveBeenCalledTimes(Number(section === 'monitor'))
        wrapper.unmount()
    })

    it('shows independent retry states when protected dashboard data fails', async () => {
        mocks.monitor.mockRejectedValueOnce(new Error('monitor unavailable'))
        mocks.overview.mockRejectedValueOnce(new Error('overview unavailable'))
        mocks.statistics.mockRejectedValueOnce(new Error('statistics unavailable'))
        const wrapper = shallowMount(Home, { global: { config: { warnHandler: vi.fn() } } })
        await flushPromises()

        expect(wrapper.html()).toContain('home.dashboard.overviewLoadFailed')
        expect(wrapper.html()).toContain('home.dashboard.statisticsLoadFailed')
        expect(wrapper.html()).toContain('home.dashboard.monitorLoadFailed')
        expect(wrapper.find('.workspace-board > .personal-panel').exists()).toBe(true)
        wrapper.unmount()
    })

    it('labels numeric storage categories with the file manager translations', async () => {
        mocks.monitor.mockResolvedValue(null)
        mocks.statistics.mockResolvedValue({
            trend: { days: [] },
            errors: { status_codes: [] },
            storage: {
                total_count: 3,
                total_size_bytes: 60,
                by_type: [2, 3, 10].map((file_type, index) => ({ file_type, count: 1, size_bytes: (index + 1) * 10 })),
            },
        })
        const wrapper = mount(Home, {
            global: { config: { warnHandler: vi.fn() }, stubs: { RecentActivityPanel: true, TodoCard: true } },
        })
        await flushPromises()
        expect(mocks.getChartInitializer).not.toHaveBeenCalled()
        expect(wrapper.findAll('.storage-bytype-name').map((item) => item.text())).toEqual(['system.file.fileTypes.pdf', 'system.file.fileTypes.word', 'system.file.fileTypes.other'])
        wrapper.unmount()
    })

    it('loads the default seven-day statistics range and supports thirty-day and custom ranges', async () => {
        mocks.monitor.mockResolvedValue(null)
        const wrapper = mount(Home, {
            global: {
                config: { warnHandler: vi.fn() },
                stubs: {
                    RecentActivityPanel: true,
                    TodoCard: true,
                    ElCard: { template: '<section><slot name="header" /><slot /></section>' },
                    ElDatePicker: { name: 'ElDatePicker', emits: ['update:modelValue', 'change'], template: '<div><slot /></div>' },
                },
            },
        })
        await flushPromises()

        expect(wrapper.find('.workspace-overview > header [data-testid="dashboard-range-7d"]').exists()).toBe(true)
        expect(mocks.statistics).toHaveBeenLastCalledWith({ start_date: '2026-09-11', end_date: '2026-09-17' })

        await wrapper.find('[data-testid="dashboard-range-30d"]').trigger('click')
        await flushPromises()
        expect(mocks.statistics).toHaveBeenLastCalledWith({ start_date: '2026-08-19', end_date: '2026-09-17' })

        await wrapper.find('[data-testid="dashboard-range-custom"]').trigger('click')
        const picker = wrapper.findComponent({ name: 'ElDatePicker' })
        picker.vm.$emit('update:modelValue', ['2026-09-01', '2026-09-10'])
        picker.vm.$emit('change', ['2026-09-01', '2026-09-10'])
        await flushPromises()

        expect(mocks.statistics).toHaveBeenLastCalledWith({ start_date: '2026-09-01', end_date: '2026-09-10' })
        await wrapper.get('[data-testid="dashboard-range-7d"]').trigger('click')
        await flushPromises()
        await wrapper.get('[data-testid="dashboard-range-custom"]').trigger('click')
        await flushPromises()
        expect(mocks.statistics).toHaveBeenCalledTimes(5)
        expect(mocks.statistics).toHaveBeenLastCalledWith({ start_date: '2026-09-01', end_date: '2026-09-10' })
        expect(mocks.overview).toHaveBeenCalledTimes(1)
        wrapper.unmount()
    })

    it('keeps the latest selected range and updates the existing chart instance', async () => {
        const stats = (date: string) => ({ trend: { days: [{ date: 'previous', request_count: 0, error_count: 0, login_count: 0 }, { date, request_count: 1, error_count: 0, login_count: 1 }] }, errors: { status_codes: [] } })
        mocks.monitor.mockResolvedValue(null)
        mocks.statistics.mockResolvedValueOnce(stats('initial'))
        const wrapper = mount(Home, {
            global: {
                config: { warnHandler: vi.fn() },
                stubs: { RecentActivityPanel: true, TodoCard: true, ElCard: { template: '<section><slot name="header" /><slot /></section>' } },
            },
        })
        await flushPromises()
        await vi.dynamicImportSettled()
        expect(mocks.initChart).toHaveBeenCalledTimes(1)
        let finishOlder!: (value: unknown) => void
        mocks.statistics.mockImplementationOnce(() => new Promise(resolve => { finishOlder = resolve }))
        await wrapper.get('[data-testid="dashboard-range-30d"]').trigger('click')
        mocks.statistics.mockResolvedValueOnce(stats('latest'))
        await wrapper.get('[data-testid="dashboard-range-7d"]').trigger('click')
        await flushPromises()
        finishOlder(stats('stale'))
        await flushPromises()
        expect(mocks.setOption.mock.lastCall?.[0].xAxis.data).toEqual(['previous', 'latest'])
        expect(mocks.initChart).toHaveBeenCalledTimes(1)
        expect(mocks.dispose).not.toHaveBeenCalled()
        wrapper.unmount()
        expect(mocks.dispose).toHaveBeenCalledTimes(1)
    })

    it('shows all three single-day values and keeps a valid empty HTTP result separate from today', async () => {
        mocks.monitor.mockResolvedValue(null)
        mocks.overview.mockResolvedValue({ metrics: [], error_codes: [{ status_code: 400, count: 10 }] })
        mocks.statistics.mockResolvedValue({
            trend: { days: [{ date: '09-10', request_count: 180, error_count: 0, login_count: 25 }] },
            errors: { total: 0, status_codes: [] },
        })
        const wrapper = mount(Home, { global: { config: { warnHandler: vi.fn() }, stubs: { RecentActivityPanel: true, TodoCard: true, WelcomeClock: true } } })
        await flushPromises()
        expect(wrapper.findAll('.trend-single strong').map((n) => n.text())).toEqual(['180', '0', '25'])
        expect(wrapper.find('.dashboard-chart--trend').exists()).toBe(false)
        expect(wrapper.find('.error-codes-legend').exists()).toBe(false)
        expect(wrapper.get('.http-failures strong').text()).toBe('0')
        expect(wrapper.text()).toContain('home.dashboard.errorCodes.empty')
        expect(mocks.initChart).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('scales the selected series independently, preserves comparison and computes shares from timed requests', async () => {
        mocks.monitor.mockResolvedValue(null)
        mocks.statistics.mockResolvedValue({
            trend: { days: [{ date: '09-16', request_count: 180, error_count: 1, login_count: 9 }, { date: '09-17', request_count: 210, error_count: 3, login_count: 4 }] },
            response_time: { buckets: [{ label: 'lt_100ms', count: 3 }, { label: 'gt_3s', count: 1 }], avg_ms: 105 },
            errors: { total: 4, status_codes: [] },
        })
        const wrapper = mount(Home, { global: { config: { warnHandler: vi.fn() }, stubs: { RecentActivityPanel: true, TodoCard: true, WelcomeClock: true } } })
        await flushPromises()
        await vi.dynamicImportSettled()
        const lines = () => mocks.setOption.mock.calls.filter(([option]) => option.series[0].type === 'line').at(-1)?.[0].series
        const latency = mocks.setOption.mock.calls.find(([option]) => option.series[0].type === 'bar')![0]
        expect(latency.yAxis.splitLine.show).toBe(false)
        expect(wrapper.get('.latency-share').text()).toContain('75%')
        expect(lines().map((s: { data: number[] }) => s.data)).toEqual([[180, 210]])
        await wrapper.get('[data-testid="dashboard-trend-errors"]').trigger('click')
        await flushPromises()
        expect(lines().map((s: { data: number[] }) => s.data)).toEqual([[1, 3]])
        await wrapper.get('[data-testid="dashboard-trend-all"]').trigger('click')
        await flushPromises()
        expect(lines().map((s: { data: number[] }) => s.data)).toEqual([[180, 210], [1, 3], [9, 4]])
        expect(mocks.statistics).toHaveBeenCalledTimes(1)
        wrapper.unmount()
    })

    it('ranks HTTP bars and restores shares without changing the failure count for the period', async () => {
        mocks.monitor.mockResolvedValue(null)
        mocks.statistics.mockResolvedValue({
            trend: { days: [] },
            errors: { total: 15, status_codes: [{ status_code: 500, count: 4 }, { status_code: 400, count: 8 }] },
        })
        const wrapper = mount(Home, { global: { config: { warnHandler: vi.fn() }, stubs: { RecentActivityPanel: true, TodoCard: true } } })
        try {
            await flushPromises()
            await vi.dynamicImportSettled()
            const code = (value: string) => wrapper.findAll('.error-codes-legend button').find((button) => button.attributes('aria-label')?.startsWith(value + ' ·'))!
            const bars = () => wrapper.findAll('.error-codes-legend button[aria-pressed="true"] .http-bar__fill').map((bar) => bar.attributes('style'))
            const failureTotal = () => wrapper.get('.http-failures strong').text()
            const visibleTotal = () => wrapper.get('.error-codes-total strong').text()
            const share = (value: string) => code(value).get('.error-codes-legend__share').text()
            expect(code('400').attributes('aria-pressed')).toBe('true')
            expect(code('400').get('.error-codes-legend__count').text()).toBe('8 次')
            expect(share('400')).toBe('66.7%')
            expect(code('400').attributes('aria-label')).toBe('400 · 8 次 · 66.7%')
            expect(bars()).toEqual(['width: 100%;', 'width: 50%;'])
            expect(visibleTotal()).toBe('12')
            expect(failureTotal()).toBe('15')

            await code('400').trigger('click')
            expect(code('400').attributes('aria-pressed')).toBe('false')
            expect(code('400').get('.error-codes-legend__count').text()).toBe('8 次')
            expect(share('400')).toBe('0%')
            expect(share('500')).toBe('100%')
            expect(bars()).toEqual(['width: 100%;'])
            expect(failureTotal()).toBe('15')
            expect(visibleTotal()).toBe('4')

            await code('500').trigger('click')
            expect(bars()).toEqual([])
            expect(failureTotal()).toBe('15')
            expect(visibleTotal()).toBe('0')
            expect(code('500').attributes('aria-pressed')).toBe('false')
            expect(share('500')).toBe('0%')

            await code('400').trigger('click')
            expect(code('400').attributes('aria-pressed')).toBe('true')
            expect(bars()).toEqual(['width: 100%;'])
            expect(visibleTotal()).toBe('8')
            expect(share('400')).toBe('100%')
            expect(mocks.statistics).toHaveBeenCalledTimes(1)

            mocks.statistics.mockResolvedValueOnce({
                trend: { days: [] },
                errors: { total: 25, status_codes: [{ status_code: 500, count: 20 }, { status_code: 404, count: 3 }, { status_code: 429, count: 0 }] },
            })
            await wrapper.get('[data-testid="dashboard-range-30d"]').trigger('click')
            await flushPromises()
            expect(code('500').attributes('aria-pressed')).toBe('false')
            expect(code('404').attributes('aria-pressed')).toBe('true')
            expect(code('429').get('.error-codes-legend__count').text()).toBe('0 次')
            expect(share('429')).toBe('0%')
            expect(bars()).toEqual(['width: 100%;', 'width: 0%;'])
            expect(failureTotal()).toBe('25')
            expect(visibleTotal()).toBe('3')
            expect(mocks.statistics).toHaveBeenCalledTimes(2)
        } finally {
            wrapper.unmount()
        }
    })

    it('keeps only permission-backed shortcuts and opens the personal activity list for every user', async () => {
        mocks.permissions.clear()
        mocks.personal.mockResolvedValue({ activities: [], user_login: {} })
        const wrapper = shallowMount(Home, { global: { config: { warnHandler: vi.fn() } } })
        await flushPromises()

        const shortcuts = wrapper.findAll('.shortcut-btn')
        expect(shortcuts.map((button) => button.attributes('aria-label'))).toEqual(['我的操作日志', '个人资料及偏好设置'])
        expect(shortcuts.map((button) => button.get('.shortcut-label').text())).toEqual(['我的操作日志', '个人资料及偏…'])
        expect(shortcuts[1].attributes('title')).toBe('个人资料及偏好设置')

        wrapper.findComponent(RecentActivityPanel).vm.$emit('view-all')
        expect(mocks.routerPush).toHaveBeenCalledWith('/my-request-log')
        wrapper.unmount()
    })

    it('shows the configuration shortcut for any configuration sub-capability', async () => {
        mocks.permissions.clear()
        mocks.permissions.add('sms:config')
        const wrapper = shallowMount(Home, { global: { config: { warnHandler: vi.fn() } } })
        await flushPromises()

        expect(wrapper.find('.shortcut-btn[aria-label="home.dashboard.shortcut.config"]').exists()).toBe(true)
        wrapper.unmount()
    })

    it('opens a structured activity in the matching request-log detail', async () => {
        const activity = {
            key: '27',
            request_log_id: 27,
            request_id: 'request-27',
            title: '更新角色权限',
            desc: 'admin',
            time: '10:00',
            type: 'success' as const,
        }
        mocks.personal.mockResolvedValue({ activities: [activity], user_login: {} })
        mocks.monitor.mockResolvedValue(null)
        const wrapper = shallowMount(Home, { global: { config: { warnHandler: vi.fn() } } })
        await flushPromises()

        wrapper.findComponent(RecentActivityPanel).vm.$emit('view', activity)

        expect(mocks.routerPush).toHaveBeenCalledWith({ path: '/my-request-log', query: { detail: '27' } })
        wrapper.unmount()
    })
})
