import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { ref } from 'vue'

const mocks = vi.hoisted(() => ({
    fetchStats: vi.fn(),
    fetchTrend: vi.fn(),
    fetchIncidents: vi.fn(),
    routerPush: vi.fn(),
    chartDispose: vi.fn(),
}))

vi.mock('@/modules/system/service', () => ({
    fetchTaskRunStats: mocks.fetchStats,
    fetchTaskRunStatsTrend: mocks.fetchTrend,
    fetchCronRecordIncidents: mocks.fetchIncidents,
}))
vi.mock('@/composables/useDictOptions', () => ({ useDictOptions: () => ({ options: ref([]), load: vi.fn().mockResolvedValue(undefined) }) }))
vi.mock('@/modules/system/dictOptions', () => ({
    SYSTEM_DICT_TYPES: { taskKind: 'task_kind', taskSource: 'task_source' },
    taskKindFallbackOptions: [],
    taskSourceFallbackOptions: [],
}))
vi.mock('@/modules/dashboard/echarts', () => ({ initDashboardChart: () => ({ setOption: vi.fn(), resize: vi.fn(), dispose: mocks.chartDispose }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.routerPush }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn() } }))

import TaskStatsPanel from './TaskStatsPanel.vue'

const initialStats = {
    task_code: 'report:export',
    kind: 1,
    source: 1,
    detail_time_basis: 2,
    detail_start_time: '2026-09-10 09:00:00',
    detail_end_time: '2026-09-10 10:59:59',
    total_count: 12,
    success_count: 7,
    failed_count: 2,
    canceled_count: 1,
    timeout_count: 1,
    interrupted_count: 1,
    sampled_success_count: 3,
    duration_total_ms: 3600,
    duration_max_ms: 1500,
    duration_avg_ms: 300,
    success_rate: 58.3,
}

describe('TaskStatsPanel drilldown', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.fetchStats.mockResolvedValue(initialStats)
        mocks.fetchTrend.mockResolvedValue([])
        mocks.fetchIncidents.mockResolvedValue({ available: false })
    })

    it('drills a failed total into execution records with the exact detail window', async () => {
        const wrapper = shallowMount(TaskStatsPanel)
        await flushPromises()

        await wrapper.find('[data-testid="task-stats-failed"]').trigger('click')

        expect(mocks.routerPush).toHaveBeenCalledWith({
            path: '/task/center',
            query: {
                tab: 'run',
                task_code: 'report:export',
                kind: '1',
                source: '1',
                status: '4',
                time_basis: '2',
                detail_start_time: '2026-09-10 09:00:00',
                detail_end_time: '2026-09-10 10:59:59',
            },
        })
        wrapper.unmount()
    })

    it('does not open unfiltered records when no hourly window is selected', async () => {
        mocks.fetchStats.mockResolvedValueOnce({ ...initialStats, detail_start_time: null, detail_end_time: null, total_count: 0, failed_count: 0 })
        const wrapper = shallowMount(TaskStatsPanel)
        await flushPromises()
        const card = wrapper.get('.metric-card.is-danger')
        await card.trigger('click')
        expect(mocks.routerPush).not.toHaveBeenCalled()
        expect(card.attributes('role')).toBeUndefined()
        wrapper.unmount()
    })

    it('keeps the latest statistics and detail window when an earlier search completes late', async () => {
        const wrapper = shallowMount(TaskStatsPanel)
        try {
            await flushPromises()
            let completeOld!: (value: typeof initialStats) => void
            mocks.fetchStats.mockReturnValueOnce(new Promise((resolve) => { completeOld = resolve }))
            await wrapper.get('.xl-search-form').trigger('submit')
            mocks.fetchStats.mockResolvedValueOnce({ ...initialStats, task_code: 'latest', failed_count: 5 })
            await wrapper.get('.xl-search-form').trigger('submit')
            await flushPromises()

            completeOld({ ...initialStats, task_code: 'stale', failed_count: 3 })
            await flushPromises()
            const failed = wrapper.get('[data-testid="task-stats-failed"]')
            expect(failed.get('.outcome-item__value').text()).toBe('5')
            await failed.trigger('click')
            expect(mocks.routerPush).toHaveBeenLastCalledWith(expect.objectContaining({ query: expect.objectContaining({ task_code: 'latest' }) }))
        } finally {
            wrapper.unmount()
        }
    })

    it('does not show the previous statistics as current or allow their drilldown after a failed search', async () => {
        const wrapper = shallowMount(TaskStatsPanel)
        try {
            await flushPromises()
            mocks.fetchStats.mockRejectedValueOnce(new Error('network unavailable'))
            await wrapper.get('.xl-search-form').trigger('submit')
            await flushPromises()

            expect(wrapper.find('[data-testid="task-stats-failed"]').exists()).toBe(false)
            expect(wrapper.get('.stats-load-error').attributes('title')).toBe('system.task.statsLoadFailed')
            expect(mocks.routerPush).not.toHaveBeenCalled()
        } finally {
            wrapper.unmount()
        }
    })
})
