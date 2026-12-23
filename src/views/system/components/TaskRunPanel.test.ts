import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'

const mocks = vi.hoisted(() => ({
    fetchList: vi.fn(),
    fetchDetail: vi.fn(),
    fetchEvents: vi.fn(),
    replace: vi.fn(),
    retry: vi.fn(),
    cancel: vi.fn(),
    checkPermission: vi.fn(),
}))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ checkPermission: mocks.checkPermission }) }))
vi.mock('@/modules/system/service', () => ({
    fetchTaskRunList: mocks.fetchList,
    fetchTaskRunDetail: mocks.fetchDetail,
    fetchTaskRunEvents: mocks.fetchEvents,
    retryTaskByRunId: mocks.retry,
    cancelTaskByRunId: mocks.cancel,
}))
vi.mock('@/composables/useDictOptions', () => ({ useDictOptions: () => ({ options: ref([]), tagMap: ref({}), load: vi.fn().mockResolvedValue(undefined) }) }))
vi.mock('@/components/actionButtons/index.vue', () => ({ default: { render: () => null } }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('vue-router', () => ({
    useRouter: () => ({ replace: mocks.replace }),
    useRoute: () => ({ query: { tab: 'run', task_code: 'report:export', status: '4', time_basis: '2', detail_start_time: '2026-09-10 00:00:00', detail_end_time: '2026-09-10 23:59:59' } }),
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn(), warn: vi.fn() } }))

import TaskRunPanel from './TaskRunPanel.vue'
import DateRangePicker from '@/components/dateRangePicker/index.vue'
import type { PaginationState } from '@/modules/shared/pagination'
import type { TaskRun, TaskRunEvent } from '@/types/system'

const polls = vi.hoisted(() => [] as Array<{ run: (ctx: { signal: AbortSignal }) => Promise<void>; options: { when?: () => boolean }; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }>)
vi.mock('@/composables/useIntervalPolling', () => ({
    useIntervalPolling: (run: (ctx: { signal: AbortSignal }) => Promise<void>, options: { when?: () => boolean }) => {
        const polling = { run, options, start: vi.fn(), stop: vi.fn(), pause: vi.fn(), resume: vi.fn() }
        polls.push(polling)
        return polling
    },
}))
const deferred = <T>() => {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((done) => {
        resolve = done
    })
    return { promise, resolve }
}
interface DetailVM {
    handleRetry: (row: TaskRun) => Promise<void>
    handleCancel: (row: TaskRun, resend?: boolean) => Promise<void>
    handleRunDetail: (row: TaskRun) => Promise<void>
    currentRunDetail: TaskRun | null
    runEvents: TaskRunEvent[]
    runEventsLoading: boolean
    showRunDetailDrawer: boolean
    runActionButtons: RunButton[]
    drawerRunActionButtons: RunButton[]
}
interface RunButton {
    permission: string
    text: string
    visible: (row: TaskRun) => boolean
    disabled: (row: TaskRun) => boolean
    tooltip: (row: TaskRun) => string
}
const run = (id: number) => ({ id, status: 2 }) as TaskRun
const event = (id: number) => ({ id }) as TaskRunEvent
const mountDetailPanel = (renderStatus = false) =>
    mount(TaskRunPanel, {
        props: { active: true },
        global: {
            plugins: [ElementPlus],
            stubs: {
                XlTableList: renderStatus
                    ? {
                          props: ['data'],
                          template: `<div class="runs"><slot v-for="row in data" name="td" :item="{prop:'status',tag:{5:{text:'已取消'}}}" :val="row.status" :row="row" /></div>`,
                      }
                    : true,
                XlActionButtons: true,
                ElDrawer: renderStatus ? { template: '<div class="detail"><slot /></div>' } : true,
                IEpArrowDown: true,
                IEpArrowUp: true,
            },
        },
    })

beforeEach(() => {
    vi.clearAllMocks()
    mocks.retry.mockResolvedValue(undefined)
    mocks.cancel.mockResolvedValue(undefined)
    mocks.checkPermission.mockImplementation((code, checkShow) => code === 'task:detail' && checkShow === true)
    polls.length = 0
    mocks.fetchList.mockReset().mockResolvedValue({ list: [], total: 0 })
    mocks.fetchDetail.mockReset().mockImplementation(async (id: number) => run(id))
    mocks.fetchEvents.mockResolvedValue([])
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
        callback(0)
        return 0
    })
})

describe('TaskRunPanel list polling', () => {
    const pollList = () => polls[0].run({ signal: new AbortController().signal })
    const canPoll = () => polls[0].options.when?.()

    it('翻页、轮询、排序和外部刷新保留已提交的下钻条件，查询后才应用草稿和本地日期', async () => {
        mocks.fetchList.mockResolvedValue({ list: [run(1)], total: 42 })
        const wrapper = mountDetailPanel()
        const vm = wrapper.vm as unknown as { runPagination: PaginationState; refresh: () => Promise<void> }
        const drilldown = { task_code: 'report:export', start_time: '2026-09-10 00:00:00', end_time: '2026-09-10 23:59:59', time_basis: 2 }
        const range: [string, string] = ['2026-10-11 01:02:03', '2026-10-12 04:05:06']
        try {
            await flushPromises()
            const code = wrapper.get<HTMLInputElement>('input[placeholder="system.task.codePlaceholder"]')
            await code.setValue('half')
            wrapper.getComponent(DateRangePicker).vm.$emit('update:modelValue', range)
            vm.runPagination.pageChange(2)
            await flushPromises()
            expect(mocks.fetchList).toHaveBeenLastCalledWith(expect.objectContaining({ ...drilldown, page: 2 }))
            expect(canPoll()).toBe(true)
            await pollList()
            expect(mocks.fetchList).toHaveBeenLastCalledWith(expect.objectContaining({ ...drilldown, page: 2 }))
            wrapper.getComponent({ name: 'XlTableList' }).vm.$emit('sort-change', { prop: 'id', order: 'ascending' })
            await flushPromises()
            expect(mocks.fetchList).toHaveBeenLastCalledWith(expect.objectContaining({ ...drilldown, page: 1, sort_by: 'id', sort_order: 1 }))
            await vm.refresh()
            expect(mocks.fetchList).toHaveBeenLastCalledWith(expect.objectContaining(drilldown))
            expect(code.element.value).toBe('half')
            await wrapper.get('form').trigger('submit')
            await flushPromises()
            const applied = { task_code: 'half', page: 1, sort_by: 'id', start_time: new Date(range[0]).toISOString(), end_time: new Date(range[1]).toISOString() }
            expect(mocks.fetchList).toHaveBeenLastCalledWith(expect.objectContaining(applied))
            await code.setValue('new draft')
            wrapper.getComponent(DateRangePicker).vm.$emit('update:modelValue', [])
            await pollList()
            expect(mocks.fetchList).toHaveBeenLastCalledWith(expect.objectContaining(applied))
            await wrapper.get('form').trigger('submit')
            await flushPromises()
            expect(mocks.fetchList).toHaveBeenLastCalledWith(expect.objectContaining({ task_code: 'new draft', start_time: null, end_time: null }))
        } finally {
            wrapper.unmount()
        }
    })

    it('首次事件请求失败后仍根据详情启动轮询，恢复事件并更新到终态', async () => {
        const active = run(1)
        const finished = { ...active, status: 3 } as TaskRun
        mocks.fetchDetail.mockResolvedValueOnce(active).mockResolvedValueOnce(finished)
        mocks.fetchEvents.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([event(2)])
        const wrapper = mountDetailPanel()
        const vm = wrapper.vm as unknown as DetailVM
        try {
            await vm.handleRunDetail({ ...active, status: 4 })
            expect(vm.currentRunDetail).toEqual(active)
            expect(vm.runEventsLoading).toBe(false)
            expect(polls[1].start).toHaveBeenCalledOnce()
            await polls[1].run({ signal: new AbortController().signal })
            expect(vm.currentRunDetail).toEqual(finished)
            expect(vm.runEvents).toEqual([event(2)])
            await polls[1].run({ signal: new AbortController().signal })
            expect(mocks.fetchEvents).toHaveBeenCalledTimes(2)
        } finally {
            wrapper.unmount()
        }
    })

    it.each(['sent', 'failed'] as const)('取消结果通知进入 %s 后结束轮询，任务始终保留已取消终态', async (result) => {
        const row: TaskRun = { ...run(1), status: 5, dispatch_status: 'stopped', cancel_sync_status: 'pending' }
        const synced = { ...row, cancel_sync_status: result }
        mocks.fetchList.mockResolvedValueOnce({ list: [row], total: 1 }).mockResolvedValueOnce({ list: [synced], total: 1 })
        mocks.fetchDetail.mockResolvedValueOnce(row).mockResolvedValueOnce(synced)
        const wrapper = mountDetailPanel(true)
        const vm = wrapper.vm as unknown as DetailVM
        try {
            await flushPromises()
            expect(canPoll()).toBe(true)
            expect(wrapper.get('.runs').text()).toContain('已取消')
            expect(wrapper.get('.runs').text()).toContain('system.task.cancelSyncLabels.pending')
            await vm.handleRunDetail(row)
            expect(polls[1].start).toHaveBeenCalledOnce()
            expect(vm.drawerRunActionButtons.some((button) => button.permission === 'task:cancel' && button.visible(row))).toBe(false)
            expect(wrapper.get('.detail').text()).toContain('system.task.dispatchLabels.stopped')
            await pollList()
            await polls[1].run({ signal: new AbortController().signal })
            await polls[1].run({ signal: new AbortController().signal })
            expect(mocks.fetchDetail).toHaveBeenCalledTimes(2)
            expect(canPoll()).toBe(false)
            expect(vm.currentRunDetail?.status).toBe(5)
            expect(wrapper.get('.detail').text()).toContain(`system.task.cancelSyncLabels.${result}`)
            expect(wrapper.get('.runs').text()).toContain('已取消')
            expect(wrapper.findAll('.run-status-note').map((note) => note.text())).toEqual(result === 'sent' ? [] : ['system.task.cancelSyncLabels.failed'])
        } finally {
            wrapper.unmount()
        }
    })

    it('列表只突出待投递和投递失败，已入队的任务仍按运行状态轮询', async () => {
        const rows = (['pending', 'failed', 'sent'] as const).map((dispatch_status, index) => ({ ...run(index + 1), dispatch_status }))
        mocks.fetchList.mockResolvedValueOnce({ list: rows, total: rows.length })
        const wrapper = mountDetailPanel(true)
        try {
            await flushPromises()
            expect(wrapper.findAll('.run-status-note').map((note) => note.text())).toEqual(['system.task.dispatchLabels.pending', 'system.task.dispatchLabels.failed'])
            expect(canPoll()).toBe(true)
        } finally {
            wrapper.unmount()
        }
    })

    it('retries a failed poll on the next active tick and stops on a successful empty page', async () => {
        mocks.fetchList.mockResolvedValueOnce({ list: [run(1)], total: 1 }).mockRejectedValueOnce(new Error('offline'))
        const wrapper = mountDetailPanel()
        try {
            await flushPromises()
            expect(canPoll()).toBe(true)
            await pollList()
            expect(canPoll()).toBe(true)
            await wrapper.setProps({ active: false })
            expect(canPoll()).toBe(false)
            await wrapper.setProps({ active: true })
            expect(canPoll()).toBe(true)
            await pollList()
            expect(mocks.fetchList).toHaveBeenCalledTimes(3)
            expect(canPoll()).toBe(false)
        } finally {
            wrapper.unmount()
        }
    })

    it('renews the polling budget after recovery but stops after three consecutive failures', async () => {
        const active = { list: [run(2)], total: 1 }
        const failure = new Error('offline')
        mocks.fetchList.mockResolvedValueOnce(active).mockRejectedValueOnce(failure).mockResolvedValueOnce(active).mockRejectedValue(failure)
        const wrapper = mountDetailPanel()
        try {
            await flushPromises()
            for (let i = 0; i < 5; i++) {
                expect(canPoll()).toBe(true)
                await pollList()
            }
            expect(canPoll()).toBe(false)
        } finally {
            wrapper.unmount()
        }
    })

    it('does not retry a failed manual search or accept a late poll over it', async () => {
        const previous = deferred<{ list: TaskRun[]; total: number }>()
        mocks.fetchList.mockResolvedValueOnce({ list: [run(1)], total: 1 }).mockReturnValueOnce(previous.promise).mockRejectedValueOnce(new Error('search failed'))
        const wrapper = mountDetailPanel()
        try {
            await flushPromises()
            const polling = pollList()
            await wrapper.get('form').trigger('submit')
            await flushPromises()
            expect(mocks.fetchList).toHaveBeenCalledTimes(3)
            expect(canPoll()).toBe(false)
            previous.resolve({ list: [run(1)], total: 1 })
            await polling
            expect(canPoll()).toBe(false)
        } finally {
            wrapper.unmount()
        }
    })

    it('does not start polling if the initial request finishes after unmount', async () => {
        const initial = deferred<{ list: TaskRun[]; total: number }>()
        mocks.fetchList.mockReturnValueOnce(initial.promise)
        const wrapper = mountDetailPanel()
        await flushPromises()
        wrapper.unmount()
        initial.resolve({ list: [run(1)], total: 1 })
        await flushPromises()
        expect(polls[0].start).not.toHaveBeenCalled()
    })
})

describe('TaskRunPanel detail ownership', () => {
    const retryField = (wrapper: ReturnType<typeof mountDetailPanel>) =>
        wrapper.findAll('.detail .detail-item').find((item) => item.get('dt').text() === 'system.task.latestRetryRunId')!.get('dd')

    it.each(['export:request-log', 'export:file-list'])('%s 的历史运行可在当前抽屉查看最新重试及其事件', async (task_code) => {
        const original: TaskRun = { ...run(1), task_code, status: 4, can_retry: false, latest_retry_run_id: '22' }
        const latest: TaskRun = { ...original, id: 22, status: 2 }
        mocks.fetchDetail.mockResolvedValueOnce(original).mockResolvedValueOnce(latest)
        mocks.fetchEvents.mockResolvedValueOnce([event(101)]).mockResolvedValueOnce([event(202)])
        const wrapper = mountDetailPanel(true)
        const vm = wrapper.vm as unknown as DetailVM
        try {
            await vm.handleRunDetail(original)
            await retryField(wrapper).get('button').trigger('click')
            await flushPromises()
            expect(mocks.fetchDetail.mock.calls).toEqual([[1], ['22']])
            expect(mocks.fetchEvents.mock.calls).toEqual([[1], ['22']])
            expect(vm.currentRunDetail).toEqual(latest)
            expect(vm.runEvents).toEqual([event(202)])
            expect(retryField(wrapper).find('button').exists()).toBe(false)
            expect(mocks.retry).not.toHaveBeenCalled()
        } finally {
            wrapper.unmount()
        }
    })

    it.each([
        { task_code: 'test:ordinary', latest_retry_run_id: 22, allowed: true },
        { task_code: 'export:request-log', latest_retry_run_id: 22, allowed: false },
        { task_code: 'export:file-list', latest_retry_run_id: 0, allowed: true },
        { task_code: 'export:file-list', latest_retry_run_id: undefined, allowed: true },
    ])('非导出、无权限或无最新重试时保持只读 $task_code / $latest_retry_run_id / $allowed', async ({ task_code, latest_retry_run_id, allowed }) => {
        const original: TaskRun = { ...run(1), task_code, status: 4, latest_retry_run_id }
        mocks.fetchDetail.mockResolvedValueOnce(original)
        if (!allowed) mocks.checkPermission.mockReturnValue(false)
        const wrapper = mountDetailPanel(true)
        try {
            await (wrapper.vm as unknown as DetailVM).handleRunDetail(original)
            const field = retryField(wrapper)
            expect(field.text()).toBe(String(latest_retry_run_id || '-'))
            expect(field.find('button').exists()).toBe(false)
        } finally {
            wrapper.unmount()
        }
    })

    it.each([2, 9] as const)('状态 %i 的取消和重发遵守服务端策略，缺省时兼容旧接口', async (status) => {
        const row = { ...run(1), status }
        const blocked = { ...row, can_cancel: false, cancel_block_reason: '请在业务页面取消' }
        mocks.fetchDetail.mockResolvedValueOnce(blocked)
        const wrapper = mountDetailPanel(true)
        const vm = wrapper.vm as unknown as DetailVM
        try {
            await vm.handleRunDetail(blocked)
            for (const buttons of [vm.runActionButtons, vm.drawerRunActionButtons]) {
                const actions = buttons.filter((button) => button.permission === 'task:cancel' && button.visible(blocked))
                expect(actions).toHaveLength(1)
                expect(actions[0].text).toBe(status === 9 ? 'system.task.resendCancel' : 'system.task.cancel')
                expect(actions[0].disabled(blocked)).toBe(true)
                expect(actions[0].tooltip(blocked)).toBe(blocked.cancel_block_reason)
                expect(actions[0].disabled(row)).toBe(false)
                expect(actions[0].disabled({ ...row, can_cancel: true })).toBe(false)
            }
            expect(wrapper.get('.detail').text()).toContain(blocked.cancel_block_reason)
            await vm.handleCancel(blocked, status === 9)
            expect(mocks.cancel).not.toHaveBeenCalled()
        } finally {
            wrapper.unmount()
        }
    })

    it('运行中的任务只发送一次取消请求，并继续轮询取消中的任务', async () => {
        const prompt = vi.spyOn(ElMessageBox, 'prompt').mockResolvedValue({ action: 'confirm', value: 'reason' } as unknown as Awaited<ReturnType<typeof ElMessageBox.prompt>>)
        const success = vi.spyOn(ElMessage, 'success')
        const result = deferred<{ status: number }>()
        mocks.cancel.mockReturnValueOnce(result.promise)
        const row = run(1)
        const canceling = { ...row, status: 9 } as TaskRun
        mocks.fetchList.mockResolvedValue({ list: [row], total: 1 })
        const wrapper = mountDetailPanel()
        const vm = wrapper.vm as unknown as DetailVM
        try {
            await flushPromises()
            await vm.handleRunDetail(row)
            const action = vm.handleCancel(row)
            const duplicate = vm.handleCancel({ ...row, id: '1' })
            await flushPromises()
            mocks.fetchDetail.mockResolvedValue(canceling)
            mocks.fetchList.mockResolvedValue({ list: [canceling], total: 1 })
            result.resolve({ status: 9 })
            await Promise.all([action, duplicate])
            await vm.handleCancel(canceling)

            expect(prompt).toHaveBeenCalledTimes(1)
            expect(mocks.cancel).toHaveBeenCalledExactlyOnceWith(row.id, 'reason')
            expect(vm.currentRunDetail?.status).toBe(9)
            expect(polls[0].options.when?.()).toBe(true)
            expect(success).toHaveBeenCalledWith('system.task.cancelRequested')
        } finally {
            wrapper.unmount()
            prompt.mockRestore()
            success.mockRestore()
        }
    })

    it('取消信号投递失败后刷新状态，并允许显式重发且只保留一次在途请求', async () => {
        const prompt = vi.spyOn(ElMessageBox, 'prompt').mockResolvedValue({ action: 'confirm', value: 'original reason' } as unknown as Awaited<ReturnType<typeof ElMessageBox.prompt>>)
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue({ action: 'confirm' } as unknown as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        const info = vi.spyOn(ElMessage, 'info')
        const row = run(1)
        const canceling: TaskRun = { ...row, status: 9 }
        const finished: TaskRun = { ...row, status: 3 }
        const resend = deferred<{ status: number }>()
        mocks.cancel.mockRejectedValueOnce(new Error('queue signal unavailable')).mockReturnValueOnce(resend.promise)
        const wrapper = mountDetailPanel()
        const vm = wrapper.vm as unknown as DetailVM
        try {
            await vm.handleRunDetail(row)
            mocks.fetchDetail.mockResolvedValue(canceling)
            mocks.fetchList.mockResolvedValue({ list: [canceling], total: 1 })
            await vm.handleCancel(row)
            expect(vm.currentRunDetail?.status).toBe(9)
            expect(polls[0].options.when?.()).toBe(true)

            const action = vm.handleCancel(canceling, true)
            const duplicate = vm.handleCancel(canceling, true)
            await flushPromises()
            mocks.fetchDetail.mockResolvedValue(finished)
            mocks.fetchList.mockResolvedValue({ list: [finished], total: 1 })
            resend.resolve({ status: 3 })
            await Promise.all([action, duplicate])

            expect(confirm).toHaveBeenCalledOnce()
            expect(prompt).toHaveBeenCalledOnce()
            expect(mocks.cancel.mock.calls).toEqual([[row.id, 'original reason'], [row.id, '']])
            expect(vm.currentRunDetail?.status).toBe(3)
            expect(info).toHaveBeenCalledWith('system.task.cancelAlreadyFinished')
        } finally {
            wrapper.unmount()
            prompt.mockRestore()
            confirm.mockRestore()
            info.mockRestore()
        }
    })

    it('取消另一行重试不会解锁正在重试的记录，列表和详情共用同一个锁', async () => {
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValueOnce('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>).mockRejectedValueOnce('cancel')
        const pending = deferred<void>()
        mocks.retry.mockReturnValueOnce(pending.promise)
        const row: TaskRun = { ...run(1), status: 4, can_retry: true }
        const wrapper = mountDetailPanel()
        const vm = wrapper.vm as unknown as DetailVM
        try {
            const retry = vm.handleRetry(row)
            await vm.handleRetry(row)
            await vm.handleRetry({ ...row, id: 2 })
            const button = vm.runActionButtons.find((item) => item.permission === 'task:retry')!
            expect(button.disabled(row)).toBe(true)
            expect(button.disabled({ ...row, id: 2 })).toBe(false)
            await vm.handleRetry({ ...row, id: '1' })
            expect(confirm).toHaveBeenCalledTimes(2)
            expect(mocks.retry).toHaveBeenCalledTimes(1)
            pending.resolve(undefined)
            await retry
            expect(button.disabled(row)).toBe(false)
        } finally {
            pending.resolve(undefined)
            confirm.mockRestore()
            wrapper.unmount()
        }
    })

    it.each(['retry', 'cancel'] as const)('refreshes the open run after %s without leaving stale action state', async (action) => {
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue({ action: 'confirm', value: '' } as unknown as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        const prompt = vi.spyOn(ElMessageBox, 'prompt').mockResolvedValue({ action: 'confirm', value: '' } as unknown as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        const row: TaskRun = { ...run(1), status: action === 'retry' ? 4 : 2, can_retry: true }
        mocks.fetchDetail.mockResolvedValue(row)
        const wrapper = mountDetailPanel()
        const vm = wrapper.vm as unknown as DetailVM
        try {
            await vm.handleRunDetail(row)
            const refreshed = {
                ...row,
                can_retry: false,
                status: action === 'cancel' ? 5 : 4,
                latest_retry_status: 1,
            }
            mocks.fetchDetail.mockResolvedValue(refreshed)
            await (action === 'retry' ? vm.handleRetry(row) : vm.handleCancel(row))
            expect(mocks[action]).toHaveBeenCalledOnce()
            expect(vm.currentRunDetail).toEqual(refreshed)
            expect(mocks.fetchDetail).toHaveBeenCalledTimes(2)
        } finally {
            wrapper.unmount()
            confirm.mockRestore()
            prompt.mockRestore()
        }
    })

    it('does not reopen or replace another detail when an action finishes late', async () => {
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue({ action: 'confirm', value: '' } as unknown as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        const retry = deferred<void>()
        mocks.retry.mockReturnValue(retry.promise)
        const row: TaskRun = { ...run(1), status: 4, can_retry: true }
        const wrapper = mountDetailPanel()
        const vm = wrapper.vm as unknown as DetailVM
        try {
            await vm.handleRunDetail(row)
            const action = vm.handleRetry(row)
            await flushPromises()
            await vm.handleRunDetail(run(2))
            retry.resolve(undefined)
            await action
            expect(vm.currentRunDetail?.id).toBe(2)
            expect(mocks.fetchDetail).toHaveBeenCalledTimes(2)
        } finally {
            wrapper.unmount()
            confirm.mockRestore()
        }
    })

    it('does not let an older detail response replace the newly opened run', async () => {
        const older = deferred<TaskRun>()
        mocks.fetchDetail.mockImplementation((id: number) => (id === 1 ? older.promise : Promise.resolve(run(id))))
        const wrapper = mountDetailPanel()
        const vm = wrapper.vm as unknown as DetailVM
        const a = vm.handleRunDetail(run(1))
        await vm.handleRunDetail(run(2))
        older.resolve(run(1))
        await a
        expect(vm.currentRunDetail?.id).toBe(2)
        expect(mocks.fetchEvents).not.toHaveBeenCalledWith(1)
        wrapper.unmount()
    })

    it('keeps events and loading owned by the latest detail request', async () => {
        const older = deferred<TaskRunEvent[]>()
        const latest = deferred<TaskRunEvent[]>()
        mocks.fetchEvents.mockImplementation((id: number) => (id === 1 ? older.promise : latest.promise))
        const wrapper = mountDetailPanel()
        const vm = wrapper.vm as unknown as DetailVM
        const a = vm.handleRunDetail(run(1))
        await flushPromises()
        const b = vm.handleRunDetail(run(2))
        await flushPromises()
        older.resolve([event(101)])
        await a
        expect(vm.runEvents).toEqual([])
        expect(vm.runEventsLoading).toBe(true)
        latest.resolve([event(202)])
        await b
        expect(vm.runEvents).toEqual([event(202)])
        expect(vm.runEventsLoading).toBe(false)
        wrapper.unmount()
    })

    it('invalidates pending details on close and ignores polls belonging to another run', async () => {
        const wrapper = mountDetailPanel()
        const vm = wrapper.vm as unknown as DetailVM
        await vm.handleRunDetail(run(1))
        const oldPoll = deferred<TaskRun>()
        mocks.fetchDetail.mockImplementation((id: number) => (id === 1 ? oldPoll.promise : Promise.resolve(run(id))))
        const polling = polls[1].run({ signal: new AbortController().signal })
        await vm.handleRunDetail(run(2))
        oldPoll.resolve(run(1))
        await polling
        expect(vm.currentRunDetail?.id).toBe(2)
        const pending = deferred<TaskRun>()
        mocks.fetchDetail.mockReturnValueOnce(pending.promise)
        const opening = vm.handleRunDetail(run(3))
        vm.showRunDetailDrawer = false
        await flushPromises()
        pending.resolve(run(3))
        await opening
        expect(vm.showRunDetailDrawer).toBe(false)
        expect(vm.runEventsLoading).toBe(false)
        expect(mocks.fetchEvents).not.toHaveBeenCalledWith(3)
        await wrapper.setProps({ active: false })
        expect(polls[1].options.when?.()).toBe(false)
        wrapper.unmount()
    })
})

describe('TaskRunPanel reset after statistics drilldown', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('clears drilldown filters in the URL, visible form, and list request', async () => {
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            callback(0)
            return 0
        })
        mocks.fetchList.mockResolvedValue({ list: [], total: 0 })
        mocks.replace.mockResolvedValue(undefined)
        const wrapper = mount(TaskRunPanel, {
            props: { active: false },
            global: { plugins: [ElementPlus], stubs: { XlTableList: true, XlActionButtons: true, IEpArrowDown: true, IEpArrowUp: true } },
        })
        try {
            await flushPromises()
            expect(mocks.fetchList).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    task_code: 'report:export',
                    status: 4,
                    time_basis: 2,
                    start_time: '2026-09-10 00:00:00',
                    end_time: '2026-09-10 23:59:59',
                })
            )
            await wrapper
                .findAll('button')
                .find((button) => button.text() === 'common.actions.reset')!
                .trigger('click')
            await flushPromises()
            expect(mocks.replace).toHaveBeenCalledWith({ query: { tab: 'run' } })
            expect(mocks.fetchList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, task_code: null, status: null, time_basis: null, start_time: null, end_time: null }))
            expect(wrapper.get<HTMLInputElement>('input[placeholder="system.task.codePlaceholder"]').element.value).toBe('')
        } finally {
            wrapper.unmount()
        }
    })
})
