import { ExportState, RunState, StatsWindow, SuccessMode, TaskEvent, TaskKind, TaskSource, TimeBasis } from '@/constants/businessEnums'
import { describe, expect, it, vi } from 'vitest'
import { normalizeArrayData, normalizeListData } from '@/modules/shared/response'
import type { TaskDefinition, TaskRun, TaskRunEvent, TaskRunStats, TaskTriggerResult } from '@/types/system'
import { systemMock } from './system'
import type { ExportRecord, ExportSummary } from '@/types/exportCenter'

const handle = (path: string, params?: Record<string, unknown>) => systemMock.find((route) => route.method === 'GET' && route.pattern.test(path))!.handler(params)

describe('development task center contract', () => {
    const createClient = async () => {
        vi.resetModules()
        const { getMockFallback } = await import('../index')
        return (path: string, params?: object, method = 'GET') => {
            const result = getMockFallback('/admin/v1/task/' + path, method, params)
            if (!result.matched) throw new Error('Missing task Mock: ' + path)
            if ('error' in result) throw result.error
            return result.response.data
        }
    }

    it('按真实定义字段查询和分页，保存运营配置与记录策略后重新读取', async () => {
        const request = await createClient()
        const first = normalizeListData<TaskDefinition>(request('list', { code: 'cron:', kind: TaskKind.cron, is_high_risk: 0, page: 1, per_page: 1 }))
        expect(first).toMatchObject({ total: 2, page: 1, pageSize: 1, list: [{ code: 'cron:demo', name: '演示数据备份', queue: '', cron_spec: '0 0 2 * * *', allow_manual: 1, allow_retry: 1 }] })
        expect(request('list', { code: 'cron:', page: 2, per_page: 1 })).toMatchObject({ list: [{ code: 'cron:cleanup', cron_spec: '0 */30 * * * *' }] })
        expect(request('list', { allow_manual: 0, kind: TaskKind.async })).toMatchObject({ total: 1 })
        expect(request('list', { name: '不存在' })).toMatchObject({ total: 0, list: [] })
        const task_code = first.list[0].code
        const changes = { status: 0, allow_manual: 0, allow_retry: 0, cron_spec: '0 10 3 * * *' }
        request('operation-config', { task_code, ...changes, code: 'ignored' }, 'POST')
        const policy = { record_success_mode: SuccessMode.interval, record_success_rate: 100, record_success_interval_seconds: 90, record_detail_on_manual: 0, record_detail_on_failure: 1 }
        request('record-policy', { task_code, ...policy }, 'POST')
        expect(request('list', { status: 0, allow_retry: 0, name: '备份' })).toMatchObject({ list: [{ code: task_code, ...changes, ...policy }] })
        expect(first.list[0].status).toBe(1)
        expect(request('cron/state', { task_code })).toMatchObject({ list: [{ task_code, cron_spec: changes.cron_spec, last_run_id: 3867 }] })
        expect(() => request('trigger', { task_code }, 'POST')).toThrow()
        expect(() => request('operation-config', { task_code: 'missing', ...changes }, 'POST')).toThrow()
    })

    it('手动触发后分页、详情和事件关联同一执行记录，旧快照与定时状态不变', async () => {
        const request = await createClient()
        const task_code = 'cron:demo'
        const first = normalizeListData<TaskRun>(request('run/list'))
        expect(first.list[0]).toMatchObject({ id: 3867, task_code, source: TaskSource.cron, status: RunState.success })
        const result = request('trigger', { task_code, payload: { days: 7 } }, 'POST') as TaskTriggerResult
        expect(result).toMatchObject({ task_id: expect.any(String), queue: '', type: task_code })
        const runs = normalizeListData<TaskRun>(request('run/list', { source: TaskSource.manual, task_code, per_page: 1 }))
        expect(runs.list).toMatchObject([{ id: result.run_id, source_id: result.task_id, task_code, status: RunState.success }])
        expect(request('run/detail', { id: String(result.run_id) })).toMatchObject({ ...runs.list[0], payload: '{"days":7}' })
        const events = normalizeArrayData<TaskRunEvent>(request('run/events', { run_id: result.run_id }))
        expect(events.map((event) => event.event_type)).toEqual([TaskEvent.start, TaskEvent.success])
        expect(events.every((event) => event.run_id === result.run_id)).toBe(true)
        expect(request('cron/state', { task_code })).toMatchObject({ list: [{ last_run_id: first.list[0].id }] })
        expect(() => request('run/detail', { id: 999999 })).toThrow()
    })

    it('失败记录支持重试，取消待执行任务后更新详情并阻止重复操作', async () => {
        const request = await createClient()
        const failed = normalizeListData<TaskRun>(request('run/list', { status: RunState.failed })).list[0]
        expect(failed.can_retry).toBe(true)
        const retried = request('run/retry', { run_id: failed.id }, 'POST') as TaskTriggerResult
        expect(request('run/detail', { id: retried.run_id })).toMatchObject({ retry_of_run_id: failed.id, retry_seq: 1 })
        expect(request('run/detail', { id: failed.id })).toMatchObject({ latest_retry_run_id: retried.run_id, can_retry: false })
        expect(() => request('run/retry', { run_id: failed.id }, 'POST')).toThrow()
        const pending = normalizeListData<TaskRun>(request('run/list', { status: RunState.pending })).list[0]
        expect(pending.can_cancel).toBe(true)
        expect(request('run/cancel', { run_id: pending.id, reason: '停止演示' }, 'POST')).toMatchObject({ status: RunState.canceled, cancel_reason: '停止演示' })
        expect(request('run/detail', { id: pending.id })).toMatchObject({ status: RunState.canceled, can_cancel: false })
        expect(() => request('run/cancel', { run_id: pending.id }, 'POST')).toThrow()
    })

    it('越界的策略不能覆盖记录配置', async () => {
        const request = await createClient()
        const policy = { task_code: 'cron:demo', record_success_mode: SuccessMode.sample, record_success_rate: 50, record_success_interval_seconds: 0, record_detail_on_manual: 0, record_detail_on_failure: 1 }
        for (const patch of [{ record_success_rate: 101 }, { record_success_interval_seconds: -1 }, { record_success_interval_seconds: 4294967296 }, { record_detail_on_manual: 2 }]) {
            expect(() => request('record-policy', { ...policy, ...patch }, 'POST')).toThrow()
        }
        expect(normalizeListData<TaskDefinition>(request('list', { code: policy.task_code })).list[0]).toMatchObject({ record_success_mode: SuccessMode.all, record_success_rate: 100 })
    })

    it('汇总和趋势都按任务、来源和完成时间筛选，空窗口不能下钻', async () => {
        const request = await createClient()
        const filter = { task_code: 'demo', source: TaskSource.cron, kind: TaskKind.cron, start_time: '2026-06-09 01:30:00', end_time: '2026-06-09 02:45:00' }
        expect(request('run/stats', filter)).toMatchObject({
            task_code: 'demo', source: TaskSource.cron, kind: TaskKind.cron,
            total_count: 1, failed_count: 1, success_count: 0, success_rate: 0,
            detail_start_time: '2026-06-09 02:00:00', detail_end_time: '2026-06-09 02:59:59',
        })
        expect(normalizeArrayData(request('run/stats/trend', filter))).toMatchObject([
            { window_start: '2026-06-09 02:00:00', window_size: StatsWindow.hour, total_count: 1, failed_count: 1 },
        ])
        for (const patch of [{ source: TaskSource.manual }, { task_code: 'cleanup' }, { kind: TaskKind.async }]) {
            expect(request('run/stats', { ...filter, ...patch })).toMatchObject({ total_count: 0 })
            expect(normalizeArrayData(request('run/stats/trend', { ...filter, ...patch }))).toEqual([])
        }
        expect(request('run/stats', { ...filter, end_time: '2026-06-09 01:59:59' })).toMatchObject({ total_count: 0, detail_start_time: null, detail_end_time: null })
    })

    it('最近七日的统计范围对应同一窗口内已完成的明细，未开始的队列记录不计入', async () => {
        const request = await createClient()
        const start_time = '2026-06-04 00:00:00'
        const end_time = '2026-06-10 04:25:00'
        expect(request('run/stats', { start_time, end_time })).toMatchObject({
            detail_start_time: start_time, detail_end_time: '2026-06-10 04:59:59', total_count: 3, success_count: 1, failed_count: 2,
        })
        expect(request('run/stats/trend', { start_time, end_time })).toMatchObject([
            { window_start: '2026-06-09 00:00:00', window_size: StatsWindow.day, total_count: 1, failed_count: 1 },
            { window_start: '2026-06-10 00:00:00', window_size: StatsWindow.day, total_count: 2, failed_count: 1 },
        ])
        expect(request('run/list', { time_basis: TimeBasis.finished_at, start_time, end_time, per_page: 1 })).toMatchObject({ total: 3, page: 1, pageSize: 1, list: [{ id: 3867 }] })
    })

    it('整点前最后一秒触发和取消的任务都能从统计下钻，配置时间与明细保持同一精度', async () => {
        const request = await createClient()
        vi.useFakeTimers({ toFake: ['Date'] })
        try {
            vi.setSystemTime(new Date(2026, 5, 10, 6, 59, 59, 642))
            const task_code = 'cron:demo'
            const at = '2026-06-10 06:59:59'
            const pending = normalizeListData<TaskRun>(request('run/list', { status: RunState.pending })).list[0]
            request('run/cancel', { run_id: pending.id }, 'POST')
            const triggered = request('trigger', { task_code }, 'POST') as TaskTriggerResult
            const summary = request('run/stats', { start_time: '2026-06-10 06:00:00', end_time: at }) as TaskRunStats
            expect(summary).toMatchObject({ total_count: 2, canceled_count: 1, success_count: 1, detail_end_time: at })
            const range = { time_basis: summary.detail_time_basis, start_time: summary.detail_start_time, end_time: summary.detail_end_time }
            expect(request('run/list', { ...range, status: RunState.canceled })).toMatchObject({ total: 1, list: [{ id: pending.id, finished_at: at }] })
            expect(request('run/list', { ...range, status: RunState.success })).toMatchObject({ total: 1, list: [{ id: triggered.run_id, created_at: at, started_at: at, finished_at: at }] })
            const operation = { task_code, status: 1, allow_manual: 1, allow_retry: 1 }
            const policy = { task_code, record_success_mode: SuccessMode.all, record_success_rate: 100, record_success_interval_seconds: 0, record_detail_on_manual: 1, record_detail_on_failure: 1 }
            expect(request('operation-config', operation, 'POST')).toMatchObject({ updated_at: at })
            expect(request('record-policy', policy, 'POST')).toMatchObject({ updated_at: at })
        } finally {
            vi.useRealTimers()
        }
    })

    it('保留历史统计下钻窗口，记录列表按完成时间和状态过滤', async () => {
        const request = await createClient()
        const summary = request('run/stats')
        expect(summary).toMatchObject({ detail_time_basis: TimeBasis.finished_at, detail_start_time: '2026-06-09 00:00:00', detail_end_time: '2026-06-10 23:59:59', failed_count: 2 })
        expect(normalizeArrayData(request('run/stats/trend'))).toHaveLength(2)
        expect(request('run/list', { time_basis: TimeBasis.finished_at, start_time: '2026-06-09 00:00:00', end_time: '2026-06-10 23:59:59', status: RunState.failed })).toMatchObject({ total: 2 })
        expect(request('cron/incidents', { page: 2, per_page: 20 })).toMatchObject({ available: true, incidents: { page: 2, per_page: 20, items: [] } })
    })
})

describe('development export contract', () => {
    it('返回真实形状的分页和全量汇总，八种状态均可精确筛选', async () => {
        const all = (await handle('/v1/system/export/list')) as { data: ExportRecord[]; total: number; summary: ExportSummary }
        expect(all.summary.total).toBe(all.total)
        expect(await handle('/v1/system/export/summary')).toEqual(all.summary)
        for (const [key, status] of Object.entries(ExportState)) {
            const filtered = (await handle('/v1/system/export/list', { status })) as typeof all
            expect(filtered.total).toBeGreaterThan(0)
            expect(filtered.total).toBe(all.summary[key as keyof typeof ExportState])
            expect(filtered.data.every((row) => row.status === status)).toBe(true)
            expect(filtered.summary).toEqual(all.summary)
        }
        const page = (await handle('/v1/system/export/list', { page: 2, per_page: 1 })) as typeof all
        expect(page.data).toHaveLength(1)
        expect(page.total).toBe(all.total)
        expect(await handle('/v1/system/export/detail', { public_id: page.data[0].public_id })).toEqual(page.data[0])
    })
})

describe('development file filters', () => {
    it('uses numeric categories and storage states for active and deleted files', async () => {
        for (const path of ['/v1/system/file/list', '/v1/system/file/trash/list']) {
            const result = (await handle(path, { file_type: '2,3', storage_status: 3 })) as { list: { file_type: number; storage_status: number }[] }
            expect(result.list.length).toBeGreaterThan(0)
            expect(result.list.every((row) => [2, 3].includes(row.file_type) && row.storage_status === 3)).toBe(true)
            expect(await handle(path, { file_type: '2,3', storage_status: 4 })).toMatchObject({ list: [], total: 0 })
        }
    })
})
