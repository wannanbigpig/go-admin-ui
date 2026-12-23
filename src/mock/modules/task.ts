import dayjs from 'dayjs'
import { TaskKind, TaskSource, TaskEvent, TimeBasis, StatsWindow, RunState, SuccessMode, DetailMode, enumKey, isFailedRun } from '@/constants/businessEnums'
import type {
    TaskDefinition,
    TaskRun,
    TaskRunEvent,
    TaskRecordPolicyPayload,
    TaskOperationConfigPayload,
    TaskTriggerResult,
    CronTaskState,
    CronRecordIncidentResult,
    TaskRunStats,
    TaskRunTrendPoint,
} from '@/types/system'
import { mockPage, mockParams } from '../helpers'
import type { MockRoute } from '../index'

// 下钻结束时间包含整点前的最后一秒，执行时间也按本地秒精度记录。
const TASK_TIME_FORMAT = 'YYYY-MM-DD HH:mm:ss'
const taskNow = () => dayjs().format(TASK_TIME_FORMAT)

// 任务中心的演示数据仅在当前页面会话内生效，不启动队列或调度器。
const taskDefaults = {
    kind: TaskKind.cron,
    queue: '',
    status: 1,
    allow_manual: 1,
    allow_retry: 1,
    is_high_risk: 0,
    record_success_mode: SuccessMode.all,
    record_success_rate: 100,
    record_success_interval_seconds: 0,
    record_detail_on_manual: 1,
    record_detail_on_failure: 1,
    created_at: '2026-06-01 00:00:00',
    updated_at: '2026-06-01 00:00:00',
}
const taskDefinitions: TaskDefinition[] = [
    { ...taskDefaults, id: 1, code: 'cron:demo', name: '演示数据备份', handler: 'demoBackup', cron_spec: '0 0 2 * * *', cron_spec_description: '每天 02:00' },
    { ...taskDefaults, id: 2, code: 'cron:cleanup', name: '定期清理临时文件', handler: 'demoCleanup', cron_spec: '0 */30 * * * *', cron_spec_description: '每 30 分钟' },
    { ...taskDefaults, id: 3, code: 'async:report', name: '生成演示报表', kind: TaskKind.async, queue: 'default', allow_manual: 0 },
]

const scheduledRun = (id: number, task_code: string, source_id: string, at: string, error_message = ''): TaskRun => ({
    id,
    task_code,
    source_id,
    kind: TaskKind.cron,
    source: TaskSource.cron,
    queue: '',
    attempt: 0,
    max_retry: 0,
    status: error_message ? RunState.failed : RunState.success,
    error_message,
    duration_ms: 21.3433,
    detail_record_mode: DetailMode.all,
    created_at: at,
    started_at: at,
    finished_at: at,
    payload: '{}',
})
const taskRuns: TaskRun[] = [
    scheduledRun(3867, 'cron:demo', 'demo', '2026-06-10 02:00:00'),
    scheduledRun(3866, 'cron:cleanup', 'cleanup-2', '2026-06-10 01:30:00', '演示清理失败'),
    scheduledRun(3865, 'cron:demo', 'demo-1', '2026-06-09 02:00:00', '演示备份失败'),
    {
        id: 3864,
        task_code: 'async:report',
        source_id: 'report-1',
        queue: 'default',
        kind: TaskKind.async,
        source: TaskSource.queue,
        created_at: '2026-06-09 01:00:00',
        status: RunState.pending,
        dispatch_status: 'pending',
        can_cancel: true,
        attempt: 0,
        max_retry: 1,
        duration_ms: 0,
        detail_record_mode: DetailMode.undecided,
    },
]

function findTask(code: unknown) {
    const task = taskDefinitions.find((item) => item.code === code)
    if (!task) throw new Error('Mock task not found')
    return task
}

function findRun(id: unknown) {
    const run = taskRuns.find((item) => String(item.id) === String(id))
    if (!run) throw new Error('Mock task run not found')
    return run
}

function taskPage<T extends object>(rows: T[], params: Record<string, unknown>, sortKeys: (keyof T)[]) {
    const key = sortKeys.find((key) => key === params.sort_by)
    if (key) {
        const direction = Number(params.sort_order) === 2 ? -1 : 1
        rows.sort((a, b) => direction * String(a[key] ?? '').localeCompare(String(b[key] ?? ''), 'zh-CN', { numeric: true }))
    }
    return mockPage(rows, params)
}

const matchesTaskText = (value: string, query: unknown) =>
    value.toLowerCase().includes(
        String(query ?? '')
            .trim()
            .toLowerCase()
    )
const matchesTaskValue = (value: number | undefined, query: unknown) => query == null || query === '' || value === Number(query)

function listTasks(params: unknown) {
    const p = mockParams(params)
    const rows = taskDefinitions.filter(
        (task) =>
            matchesTaskText(task.code, p.code) &&
            matchesTaskText(task.name, p.name) &&
            matchesTaskValue(task.kind, p.kind) &&
            matchesTaskValue(task.status, p.status) &&
            matchesTaskValue(task.allow_manual, p.allow_manual) &&
            matchesTaskValue(task.allow_retry, p.allow_retry) &&
            matchesTaskValue(task.is_high_risk, p.is_high_risk)
    )
    return taskPage(rows, p, ['id', 'code', 'name', 'updated_at'])
}

function updateTaskOperation(params: unknown): TaskDefinition {
    const p = mockParams(params)
    const task = findTask(p.task_code)
    const status = Number(p.status)
    const allow_manual = Number(p.allow_manual)
    const allow_retry = Number(p.allow_retry)
    const cron_spec = task.kind === TaskKind.cron ? String(p.cron_spec ?? '').trim() || task.cron_spec : ''
    if (![status, allow_manual, allow_retry].every((value) => value === 0 || value === 1) || (task.kind === TaskKind.cron && !cron_spec)) throw new Error('Invalid task configuration')
    if (task.cron_spec !== cron_spec) delete task.cron_spec_description
    const fields: Omit<TaskOperationConfigPayload, 'task_code'> = { status, allow_manual, allow_retry, cron_spec }
    Object.assign(task, fields, { updated_at: taskNow() })
    return { ...task }
}

function updateTaskPolicy(params: unknown): TaskDefinition {
    const p = mockParams(params)
    const task = findTask(p.task_code)
    const mode = enumKey(SuccessMode, Number(p.record_success_mode))
    if (!mode || p.record_detail_on_failure !== 1) throw new Error('Invalid task record policy')
    const fields: Omit<TaskRecordPolicyPayload, 'task_code'> = {
        record_success_mode: SuccessMode[mode],
        record_success_rate: Number(p.record_success_rate),
        record_success_interval_seconds: Number(p.record_success_interval_seconds),
        record_detail_on_manual: Number(p.record_detail_on_manual),
        record_detail_on_failure: 1,
    }
    const { record_success_rate: rate, record_success_interval_seconds: interval, record_detail_on_manual: manual } = fields
    if (!Number.isInteger(rate) || rate < 0 || rate > 100 || !Number.isInteger(interval) || interval < 0 || interval > 4_294_967_295 || ![0, 1].includes(manual)) {
        throw new Error('Invalid task record policy')
    }
    Object.assign(task, fields, { updated_at: taskNow() })
    return { ...task }
}

function cronStates(params: unknown) {
    const p = mockParams(params)
    const states: CronTaskState[] = []
    for (const task of taskDefinitions) {
        if (!task.cron_spec || !matchesTaskText(task.code, p.task_code)) continue
        const run = taskRuns.find((item) => item.task_code === task.code && item.source === TaskSource.cron)
        const last_status = run?.status === RunState.canceling ? 0 : (run?.status ?? 0)
        if (!matchesTaskValue(last_status, p.last_status)) continue
        states.push({
            id: task.id,
            task_code: task.code,
            cron_spec: task.cron_spec,
            cron_spec_description: task.cron_spec_description,
            last_status,
            last_run_id: run?.id,
            last_started_at: run?.started_at,
            last_finished_at: run?.finished_at,
            last_error: run?.error_message,
            updated_at: task.updated_at,
        })
    }
    return taskPage(states, p, ['id', 'task_code', 'next_run_at', 'updated_at'])
}

const canRetry = (run: TaskRun) => {
    const task = findTask(run.task_code)
    return isFailedRun(run.status) && !run.latest_retry_run_id && task.status === 1 && task.allow_retry === 1
}
const runDetail = (run: TaskRun): TaskRun => ({
    retry_count: 0,
    retry_seq: 0,
    retry_of_run_id: 0,
    retry_root_run_id: 0,
    latest_retry_run_id: 0,
    latest_retry_status: 0,
    trigger_user_id: 0,
    trigger_account: '',
    ...run,
    can_retry: canRetry(run),
    retry_block_reason: isFailedRun(run.status) ? '' : '仅失败、超时或中断任务允许重试',
})

function listRuns(params: unknown) {
    const p = mockParams(params)
    const rows = taskRuns.filter((run) => {
        const time = Number(p.time_basis) === TimeBasis.finished_at ? run.finished_at : run.created_at
        if (p.start_time && (!time || dayjs(time).isBefore(dayjs(String(p.start_time))))) return false
        if (p.end_time && (!time || dayjs(time).isAfter(dayjs(String(p.end_time))))) return false
        return (
            matchesTaskText(run.task_code, p.task_code) &&
            matchesTaskText(run.source_id, p.source_id) &&
            matchesTaskValue(run.kind, p.kind) &&
            matchesTaskValue(run.status, p.status) &&
            matchesTaskValue(run.source, p.source) &&
            matchesTaskValue(run.detail_record_mode, p.detail_record_mode)
        )
    })
    return taskPage(rows.map(runDetail), p, ['id', 'task_code', 'duration_ms', 'started_at', 'finished_at'])
}

function runCounts(rows: TaskRun[]) {
    const count = (status: TaskRun['status']) => rows.filter((run) => run.status === status).length
    return {
        total_count: rows.length,
        success_count: count(RunState.success),
        failed_count: count(RunState.failed),
        canceled_count: count(RunState.canceled),
        timeout_count: count(RunState.timeout),
        interrupted_count: count(RunState.interrupted),
        sampled_success_count: rows.filter((run) => run.status === RunState.success && run.detail_record_mode !== DetailMode.none).length,
        duration_total_ms: rows.reduce((sum, run) => sum + run.duration_ms, 0),
        duration_max_ms: rows.reduce((max, run) => Math.max(max, run.duration_ms), 0),
    }
}

// 按完成时间所在的整点窗口查询。趋势、汇总与下钻使用相同的记录范围。
function runStats(params: unknown) {
    const p = mockParams(params)
    const start = dayjs(String(p.start_time || '2026-06-09 00:00:00'))
    const end = dayjs(String(p.end_time || '2026-06-10 23:59:59'))
    const firstHour = start.startOf('hour').add(start.isSame(start.startOf('hour')) ? 0 : 1, 'hour')
    const hasWindow = !firstHour.isAfter(end)
    const rows = taskRuns.filter((run) => {
        if (!run.finished_at || !matchesTaskText(run.task_code, p.task_code) || !matchesTaskValue(run.kind, p.kind) || !matchesTaskValue(run.source, p.source)) return false
        const hour = dayjs(run.finished_at).startOf('hour')
        return !hour.isBefore(firstHour) && !hour.isAfter(end)
    })
    const counts = runCounts(rows)
    const summary: TaskRunStats = {
        task_code: String(p.task_code ?? '').trim(),
        kind: Number(p.kind ?? 0),
        source: Number(p.source ?? 0),
        detail_time_basis: TimeBasis.finished_at,
        detail_start_time: hasWindow ? firstHour.format(TASK_TIME_FORMAT) : null,
        detail_end_time: hasWindow ? end.endOf('hour').format(TASK_TIME_FORMAT) : null,
        ...counts,
        duration_avg_ms: rows.length ? counts.duration_total_ms / rows.length : 0,
        success_rate: rows.length ? (counts.success_count * 100) / rows.length : 0,
    }
    const unit = end.diff(start, 'hour', true) > 24 ? 'day' : 'hour'
    const windows = new Map<string, TaskRun[]>()
    for (const run of rows) {
        const key = dayjs(run.finished_at).startOf(unit).format(TASK_TIME_FORMAT)
        const bucket = windows.get(key) ?? []
        bucket.push(run)
        windows.set(key, bucket)
    }
    const trend: TaskRunTrendPoint[] = Array.from(windows, ([window_start, runs]) => ({ window_start, window_size: StatsWindow[unit], ...runCounts(runs) }))
    return { summary, trend: trend.sort((a, b) => a.window_start.localeCompare(b.window_start)) }
}

function triggerTask(params: unknown, retry?: TaskRun): TaskTriggerResult {
    const p = mockParams(params)
    const task = findTask(retry?.task_code ?? p.task_code)
    if (!task.status || (retry ? !canRetry(retry) : !task.allow_manual)) throw new Error('Mock task cannot run')
    const id = Number(taskRuns[0].id) + 1
    const source_id = String(p.task_id || 'manual:' + id)
    const now = taskNow()
    const queued = task.kind === TaskKind.async
    const run: TaskRun = {
        id,
        task_code: task.code,
        source: TaskSource.manual,
        source_id,
        trigger_user_id: 1,
        trigger_account: 'super_admin',
        kind: task.kind,
        queue: queued ? String(p.queue || task.queue) : '',
        created_at: now,
        status: queued ? RunState.pending : RunState.success,
        attempt: 1,
        max_retry: 0,
        duration_ms: 0,
        payload: retry?.payload ?? JSON.stringify(p.payload ?? {}),
        detail_record_mode: task.record_detail_on_manual ? DetailMode.forced : DetailMode.all,
        ...(queued ? { can_cancel: true, dispatch_status: 'pending' } : { started_at: now, finished_at: now }),
    }
    if (retry) {
        run.retry_of_run_id = retry.id
        run.retry_root_run_id = retry.retry_root_run_id || retry.id
        run.retry_seq = (retry.retry_seq ?? 0) + 1
        retry.retry_count = run.retry_seq
        retry.latest_retry_run_id = id
        retry.latest_retry_status = run.status
    }
    taskRuns.unshift(run)
    return { run_id: id, task_id: source_id, queue: run.queue, type: run.task_code, retry_from_run: run.retry_of_run_id, retry_root_run: run.retry_root_run_id, retry_seq: run.retry_seq }
}

function cancelRun(params: unknown): TaskTriggerResult {
    const p = mockParams(params)
    const run = findRun(p.run_id)
    if (!run.can_cancel) throw new Error('Mock task run cannot be canceled')
    run.status = RunState.canceled
    run.dispatch_status = 'stopped'
    run.can_cancel = false
    run.finished_at = taskNow()
    return { run_id: run.id, task_id: run.source_id, type: run.task_code, queue: run.queue, status: run.status, cancel_reason: String(p.reason ?? '') }
}

function runEvents(params: unknown): TaskRunEvent[] {
    const run = findRun(mockParams(params).run_id)
    const events: TaskRunEvent[] = [{ id: 1, run_id: run.id, event_type: run.started_at ? TaskEvent.start : TaskEvent.enqueue, created_at: run.started_at ?? run.created_at ?? '' }]
    if (run.finished_at) {
        const event_type = run.status === RunState.canceled ? TaskEvent.cancel : isFailedRun(run.status) ? TaskEvent.fail : TaskEvent.success
        events.push({ id: 2, run_id: run.id, event_type, created_at: run.finished_at })
    }
    return events
}

export const taskMock: MockRoute[] = [
    { pattern: /^\/v1\/task\/list$/, method: 'GET', handler: listTasks },
    { pattern: /^\/v1\/task\/operation-config$/, method: 'POST', handler: updateTaskOperation },
    { pattern: /^\/v1\/task\/record-policy$/, method: 'POST', handler: updateTaskPolicy },
    { pattern: /^\/v1\/task\/trigger$/, method: 'POST', handler: (params) => triggerTask(params) },
    { pattern: /^\/v1\/task\/cron\/state$/, method: 'GET', handler: cronStates },
    {
        pattern: /^\/v1\/task\/cron\/incidents$/,
        method: 'GET',
        handler: (params): CronRecordIncidentResult => {
            const p = mockParams(params)
            return { available: true, incidents: { start_count: 0, finish_count: 0, total: 0, page: Number(p.page) || 1, per_page: Number(p.per_page) || 10, items: [] } }
        },
    },
    { pattern: /^\/v1\/task\/run\/list$/, method: 'GET', handler: listRuns },
    { pattern: /^\/v1\/task\/run\/detail$/, method: 'GET', handler: (params) => runDetail(findRun(mockParams(params).id)) },
    { pattern: /^\/v1\/task\/run\/events$/, method: 'GET', handler: runEvents },
    { pattern: /^\/v1\/task\/run\/retry$/, method: 'POST', handler: (params) => triggerTask({}, findRun(mockParams(params).run_id)) },
    { pattern: /^\/v1\/task\/run\/cancel$/, method: 'POST', handler: cancelRun },
    { pattern: /^\/v1\/task\/run\/stats$/, method: 'GET', handler: (params) => runStats(params).summary },
    { pattern: /^\/v1\/task\/run\/stats\/trend$/, method: 'GET', handler: (params) => runStats(params).trend },
]
