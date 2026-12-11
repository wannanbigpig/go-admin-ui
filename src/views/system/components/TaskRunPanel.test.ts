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
}))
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
}
const run = (id: number) => ({ id, status: 2 }) as TaskRun
const event = (id: number) => ({ id }) as TaskRunEvent
const mountDetailPanel = () =>
    mount(TaskRunPanel, {
        props: { active: true },
        global: {
            plugins: [ElementPlus],
            stubs: { XlTableList: true, XlActionButtons: true, ElDrawer: true, IEpArrowDown: true, IEpArrowUp: true },
        },
    })

beforeEach(() => {
    vi.clearAllMocks()
    mocks.retry.mockResolvedValue(undefined)
    mocks.cancel.mockResolvedValue(undefined)
    polls.length = 0
    mocks.fetchList.mockResolvedValue({ list: [], total: 0 })
    mocks.fetchDetail.mockImplementation(async (id: number) => run(id))
    mocks.fetchEvents.mockResolvedValue([])
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
        callback(0)
        return 0
    })
})

describe('TaskRunPanel detail ownership', () => {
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
            const duplicate = vm.handleCancel(row)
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
