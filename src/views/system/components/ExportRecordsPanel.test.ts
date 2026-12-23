import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'
import ElementPlus from 'element-plus'

const mocks = vi.hoisted(() => ({ exports: vi.fn(), detail: vi.fn().mockResolvedValue(null), notifications: vi.fn() }))
vi.mock('@/modules/exportCenter/service', () => ({ fetchExportRecordListWithSummary: mocks.exports, fetchExportRecordDetail: mocks.detail }))
vi.mock('@/modules/system/service', () => ({ downloadSystemFileBlob: vi.fn() }))
vi.mock('@/api/system', () => ({ getNotificationList: mocks.notifications }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('vue-i18n', async (original) => ({ ...(await original<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/router', () => ({ default: { push: vi.fn() } }))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ checkPermission: () => true }) }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn(), warn: vi.fn() } }))
const auth = reactive({ sessionVersion: 1 })
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/notification', () => {
    const state = reactive({ exportFinishedTime: 0, exportProgressEvent: null })
    return { useNotificationStore: () => state, normalizeNotification: (item: unknown) => item }
})
import { useNotificationStore } from '@/stores/notification'
import ExportPanel from '@/views/system/components/ExportRecordsPanel.vue'

const summary = { total: 8, pending: 2, running: 1, retrying: 1, success: 0, failed: 0, canceled: 1, timeout: 2, interrupted: 1 }
const row = { public_id: 'cf70a3fa-bd64-4ce8-8b9f-ffdc1b3b53a9', scene: 1, status: 2, progress: 10, total_count: 10 }
const options = {
    global: {
        plugins: [ElementPlus],
        stubs: { teleport: true, ElSelect: true, ElOption: true, IEpArrowDown: true, IEpArrowUp: true },
        directives: {
            permission: () => {
                /* Fixture permissions are granted. */
            },
        },
    },
}
afterEach(() => {
    mocks.exports.mockReset()
    mocks.detail.mockReset().mockResolvedValue(null)
    vi.useRealTimers()
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
})

const mountActivePanel = () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
        cb(0)
        return 0
    })
    return mount(ExportPanel, { ...options, props: { active: true } })
}

describe('export record workflow', () => {
    it('快捷筛选仅应用状态，保留已查询条件和未提交草稿，重置后翻页不再带旧筛选', async () => {
        mocks.exports.mockResolvedValue({ list: [row], total: 12, summary })
        const wrapper = mountActivePanel()
        try {
            await flushPromises()
            const form = wrapper.get('.xl-search-form')
            const input = form.get<HTMLInputElement>('input')
            const [scene, status] = wrapper.findAllComponents({ name: 'ElSelect' })
            const running = wrapper.findAll('.export-metric-card')[1]
            scene.vm.$emit('update:modelValue', 1)
            await input.setValue('applied')
            await form.trigger('submit')
            await flushPromises()
            const applied = { scene: 1, public_id: 'applied', status: 2 }
            await running.trigger('click')
            await flushPromises()
            expect(mocks.exports).toHaveBeenLastCalledWith(expect.objectContaining({ ...applied, page: 1 }))
            expect(input.element.value).toBe('applied')
            expect(scene.props('modelValue')).toBe(1)
            expect(status.props('modelValue')).toBe(2)

            scene.vm.$emit('update:modelValue', 2)
            await input.setValue('draft')
            await wrapper.get('.el-pagination .btn-next').trigger('click')
            await flushPromises()
            expect(mocks.exports).toHaveBeenLastCalledWith(expect.objectContaining({ ...applied, page: 2 }))
            await running.trigger('click')
            await flushPromises()
            expect(mocks.exports).toHaveBeenLastCalledWith(expect.objectContaining({ ...applied, page: 1, status: null }))
            expect(input.element.value).toBe('draft')
            expect(scene.props('modelValue')).toBe(2)
            expect(status.props('modelValue')).toBe('')

            await form.trigger('submit')
            await flushPromises()
            expect(mocks.exports).toHaveBeenLastCalledWith(expect.objectContaining({ scene: 2, public_id: 'draft', status: null }))
            await form.findAll('.xl-search-btn button')[1].trigger('click')
            await flushPromises()
            expect(input.element.value).toBe('')
            expect(scene.props('modelValue')).toBe('')
            await wrapper.get('.el-pagination .btn-next').trigger('click')
            await flushPromises()
            expect(mocks.exports).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, scene: null, public_id: null, status: null }))
        } finally {
            wrapper.unmount()
        }
    })

    it('通过表格单元格值展示创建时间，完成时间为空时保留占位符', async () => {
        const created = '2026-08-20 09:30:15'
        mocks.exports.mockResolvedValueOnce({ list: [{ ...row, created_at: created, finished_at: '' }], total: 1, summary })
        const wrapper = mountActivePanel()
        try {
            await flushPromises()
            const cells = wrapper.findAll('.el-table__body-wrapper td').map((cell) => cell.text())
            const index = cells.indexOf(created)
            expect(index).toBeGreaterThanOrEqual(0)
            expect(cells[index + 1]).toBe('-')
        } finally {
            wrapper.unmount()
        }
    })

    it('关闭推送后轮询遇到单次失败仍保留活动记录，并自动刷新到终态', async () => {
        mocks.exports
            .mockResolvedValueOnce({ list: [row], total: 1, summary })
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce({ list: [{ ...row, status: 3, file_name: 'ready.csv' }], total: 1, summary })
        const wrapper = mountActivePanel()
        try {
            await flushPromises()
            await vi.advanceTimersByTimeAsync(15000)
            expect(mocks.exports).toHaveBeenCalledTimes(2)
            expect(wrapper.get('.export-id-tag').attributes('title')).toBe(row.public_id)
            expect(wrapper.get('.export-metric-card strong').text()).toBe('8')
            await vi.advanceTimersByTimeAsync(15000)
            expect(wrapper.text()).toContain('ready.csv')
            await vi.advanceTimersByTimeAsync(30000)
            expect(mocks.exports).toHaveBeenCalledTimes(3)
        } finally {
            wrapper.unmount()
        }
    })

    it('连续三次失败后停止自动请求，新筛选失败不能展示旧记录', async () => {
        mocks.exports.mockResolvedValueOnce({ list: [row], total: 1, summary }).mockRejectedValue(new Error('offline'))
        const wrapper = mountActivePanel()
        try {
            await flushPromises()
            await vi.advanceTimersByTimeAsync(90000)
            expect(mocks.exports).toHaveBeenCalledTimes(4)
            await wrapper.findAll('.export-metric-card')[2].trigger('click')
            await flushPromises()
            expect(wrapper.find('.export-id-tag').exists()).toBe(false)
            await vi.advanceTimersByTimeAsync(30000)
            expect(mocks.exports).toHaveBeenCalledTimes(5)
        } finally {
            wrapper.unmount()
        }
    })

    it('手动翻页失败不展示或轮询上一页的活动记录', async () => {
        mocks.exports.mockResolvedValueOnce({ list: [row], total: 12, summary }).mockRejectedValue(new Error('offline'))
        const wrapper = mountActivePanel()
        try {
            await flushPromises()
            await wrapper.get('.el-pagination .btn-next').trigger('click')
            await flushPromises()
            expect(mocks.exports).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }))
            expect(wrapper.find('.export-id-tag').exists()).toBe(false)
            const calls = mocks.exports.mock.calls.length
            await vi.advanceTimersByTimeAsync(30000)
            expect(mocks.exports).toHaveBeenCalledTimes(calls)
        } finally {
            wrapper.unmount()
        }
    })

    it('切换账号后清除原有活动导出，迟到的刷新也不能恢复旧记录', async () => {
        let finish!: (value: unknown) => void
        const previous = { list: [row], total: 1, summary }
        mocks.exports.mockResolvedValueOnce(previous).mockReturnValueOnce(
            new Promise((resolve) => {
                finish = resolve
            })
        )
        const wrapper = mountActivePanel()
        try {
            await flushPromises()
            await vi.advanceTimersByTimeAsync(15000)
            expect(mocks.exports).toHaveBeenCalledTimes(2)
            auth.sessionVersion++
            await flushPromises()
            expect(wrapper.find('.export-id-tag').exists()).toBe(false)
            finish(previous)
            await flushPromises()
            expect(wrapper.find('.export-id-tag').exists()).toBe(false)
            await vi.advanceTimersByTimeAsync(30000)
            expect(mocks.exports).toHaveBeenCalledTimes(2)
        } finally {
            wrapper.unmount()
        }
    })

    it('排队中投递未确认时展示核对提示，保留公共编号并轮询到投递完成', async () => {
        const pending = { ...row, status: 1, dispatch_status: 'failed' }
        mocks.exports.mockResolvedValueOnce({ list: [pending], total: 1, summary }).mockResolvedValueOnce({ list: [row], total: 1, summary })
        mocks.detail.mockResolvedValueOnce(pending)
        const wrapper = mountActivePanel()
        try {
            await flushPromises()
            expect(wrapper.get('.el-table__body-wrapper .export-status-progress-cell').text()).toContain('system.task.exportDispatchUnconfirmed')
            await wrapper.findAll('button').find((button) => button.text() === 'system.task.detail')!.trigger('click')
            await flushPromises()
            const drawer = wrapper.get('.export-detail-drawer')
            expect(drawer.text()).toContain(row.public_id)
            expect(drawer.text()).toContain('system.task.exportDispatchUnconfirmedHint')
            expect(drawer.text()).not.toContain('system.task.exportFailedHint')
            await vi.advanceTimersByTimeAsync(15000)
            expect(wrapper.text()).not.toContain('system.task.exportDispatchUnconfirmed')
            expect(drawer.text()).toContain('system.task.exportStatusOptions.running')
        } finally {
            wrapper.unmount()
        }
    })

    it('已取消且无文件时明确提示已取消', async () => {
        mocks.exports.mockResolvedValueOnce({ list: [{ ...row, status: 5 }], total: 1, summary })
        const wrapper = mountActivePanel()
        try {
            await flushPromises()
            await wrapper.findAll('button').find((button) => button.text() === 'system.task.detail')!.trigger('click')
            await flushPromises()
            expect(wrapper.get('.export-detail-drawer .el-empty').text()).toContain('system.task.exportStatusOptions.canceled')
            expect(wrapper.text()).not.toContain('system.task.filePending')
        } finally {
            wrapper.unmount()
        }
    })

    it('keeps each card count consistent with its exact status filter', async () => {
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
            cb(0)
            return 0
        })
        mocks.exports.mockResolvedValue({ list: [row], total: 1, summary })
        const wrapper = mount(ExportPanel, { ...options, props: { active: false } })
        try {
            await flushPromises()
            const cards = wrapper.findAll('.export-metric-card')
            expect(cards[1].get('strong').text()).toBe('1')
            expect(cards[3].get('strong').text()).toBe('0')
            await cards[1].trigger('click')
            await flushPromises()
            expect(mocks.exports).toHaveBeenLastCalledWith(expect.objectContaining({ status: 2 }))
            await cards[3].trigger('click')
            await flushPromises()
            expect(mocks.exports).toHaveBeenLastCalledWith(expect.objectContaining({ status: 4 }))
            for (const [label, status, count] of [
                ['system.task.exportStatusOptions.retrying', 6, 1],
                ['system.task.options.status.timeout', 7, 2],
                ['system.task.options.status.interrupted', 8, 1],
            ] as const) {
                const filter = wrapper.findAll('.export-status-filters button').find((button) => button.text().includes(label))!
                expect(filter.text()).toContain(String(count))
                await filter.trigger('click')
                await flushPromises()
                expect(mocks.exports).toHaveBeenLastCalledWith(expect.objectContaining({ status }))
            }
        } finally {
            wrapper.unmount()
        }
    })
    it('重试等待时收到运行进度，以服务端确认的执行状态为准', async () => {
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
            cb(0)
            return 0
        })
        mocks.exports.mockResolvedValue({ list: [{ ...row, status: 6, stage: 6 }], total: 1, summary })
        const wrapper = mount(ExportPanel, { ...options, props: { active: false } })
        try {
            await flushPromises()
            mocks.exports.mockClear()
            useNotificationStore().exportProgressEvent = { public_id: row.public_id, status: 2, stage: 2, progress: 40, received_at: Date.now() }
            await flushPromises()
            expect(mocks.exports).toHaveBeenCalledOnce()
            expect(wrapper.find('.el-table__body-wrapper').text()).toContain('system.task.exportStatusOptions.retrying')
        } finally {
            wrapper.unmount()
        }
    })
    it('终态实时事件刷新列表和打开的详情，并取得最终文件', async () => {
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
            cb(0)
            return 0
        })
        mocks.exports.mockResolvedValue({ list: [{ ...row }], total: 1, summary })
        const wrapper = mount(ExportPanel, { ...options, props: { active: false } })
        try {
            await flushPromises()
            await wrapper
                .findAll('button')
                .find((b) => b.text() === 'system.task.detail')!
                .trigger('click')
            await flushPromises()
            expect(wrapper.find('.export-detail-drawer').exists()).toBe(true)
            mocks.exports.mockResolvedValue({ list: [{ ...row, status: 3, progress: 100, file_uuid: 'ready-file', file_name: 'ready.csv', download_ready: true }], total: 1, summary: { ...summary, success: 1 } })
            useNotificationStore().exportProgressEvent = { public_id: row.public_id, status: 3, stage: 10, received_at: Date.now() }
            await flushPromises()
            expect(wrapper.text()).toContain('100%')
            expect(wrapper.get('.export-detail-drawer').text()).toContain('system.task.exportStatusOptions.success')
            expect(wrapper.get('.export-detail-drawer').text()).toContain('ready.csv')
            expect(wrapper.get('.export-detail-drawer').text()).toContain('system.task.download')
        } finally {
            wrapper.unmount()
        }
    })
    it('完成后记录离开筛选列表，仍按公共编号更新打开的详情', async () => {
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
            cb(0)
            return 0
        })
        mocks.exports.mockResolvedValue({ list: [{ ...row }], total: 1, summary })
        mocks.detail.mockResolvedValue({ ...row })
        const wrapper = mount(ExportPanel, { ...options, props: { active: false } })
        try {
            await flushPromises()
            await wrapper.findAll('.export-metric-card')[1].trigger('click')
            await flushPromises()
            await wrapper
                .findAll('button')
                .find((button) => button.text() === 'system.task.detail')!
                .trigger('click')
            await flushPromises()
            mocks.exports.mockResolvedValue({ list: [], total: 0, summary: { ...summary, success: 1 } })
            mocks.detail.mockResolvedValue({ ...row, status: 3, progress: 100, file_uuid: 'ready-file', file_name: 'completed.csv', download_ready: true })
            useNotificationStore().exportFinishedTime++
            await flushPromises()
            expect(mocks.detail).toHaveBeenLastCalledWith(row.public_id)
            expect(wrapper.get('.export-detail-drawer').text()).toContain('completed.csv')
            expect(wrapper.get('.export-detail-drawer').text()).toContain('system.task.download')
        } finally {
            wrapper.unmount()
            mocks.detail.mockResolvedValue(null)
        }
    })
    it('关闭详情后忽略迟到的响应，重新打开其他编号保持正确文件', async () => {
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
            cb(0)
            return 0
        })
        const second = { ...row, public_id: 'different-public-id', status: 3, file_uuid: 'second-file', file_name: 'second.csv', download_ready: true }
        mocks.exports.mockResolvedValue({ list: [{ ...row }, second], total: 2, summary })
        let resolveOld!: (value: unknown) => void
        mocks.detail
            .mockImplementationOnce(
                () =>
                    new Promise((resolve) => {
                        resolveOld = resolve
                    })
            )
            .mockResolvedValueOnce(second)
        const wrapper = mount(ExportPanel, { ...options, props: { active: false } })
        try {
            await flushPromises()
            const details = wrapper.findAll('button').filter((button) => button.text() === 'system.task.detail')
            await details[0].trigger('click')
            await flushPromises()
            await wrapper.get('.el-drawer__close-btn').trigger('click')
            await flushPromises()
            await details[1].trigger('click')
            await flushPromises()
            resolveOld({ ...row, file_name: 'stale.csv' })
            await flushPromises()
            expect(wrapper.get('.export-detail-drawer').text()).toContain('second.csv')
            expect(wrapper.get('.export-detail-drawer').text()).not.toContain('stale.csv')
        } finally {
            wrapper.unmount()
            mocks.detail.mockResolvedValue(null)
        }
    })
    it('uses native buttons so Enter and Space share pointer activation', async () => {
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
            cb(0)
            return 0
        })
        mocks.exports.mockResolvedValue({ list: [{ ...row }], total: 1, summary })
        const wrapper = mount(ExportPanel, { ...options, props: { active: false } })
        try {
            await flushPromises()
            const card = wrapper.findAll('.export-metric-card')[1]
            expect(card.element.tagName).toBe('BUTTON')
            expect(card.attributes('type')).toBe('button')
            expect(card.attributes('aria-pressed')).toBe('false')
            await card.trigger('click')
            await flushPromises()
            expect(card.attributes('aria-pressed')).toBe('true')
        } finally {
            wrapper.unmount()
        }
    })
})
