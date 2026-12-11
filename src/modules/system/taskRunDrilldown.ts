import { RunState, TaskKind, TaskSource, TimeBasis } from '@/constants/businessEnums'
import type { TaskRunQuery, TaskRunStats } from '@/types/system'

export type TaskRunDrilldownStatus = 4 | 5 | 7 | 8

type DrilldownStats = Pick<TaskRunStats, 'task_code' | 'kind' | 'source' | 'detail_time_basis' | 'detail_start_time' | 'detail_end_time' | 'detail_start_at' | 'detail_end_at'>
type ParsedDrilldownFilters = Pick<TaskRunQuery, 'task_code' | 'kind' | 'source' | 'status' | 'time_basis'>

const TASK_KINDS = new Set<number>(Object.values(TaskKind))
const TASK_SOURCES = new Set<number>(Object.values(TaskSource))
const TASK_RUN_STATUSES = new Set<number>(Object.values(RunState))
const TASK_RUN_TIME_BASES = new Set<number>(Object.values(TimeBasis))

const queryString = (value: unknown) => {
    if (Array.isArray(value)) return queryString(value[0])
    return typeof value === 'string' && value.trim() ? value.trim() : ''
}

export function buildTaskRunDrilldownQuery(stats: DrilldownStats, status: TaskRunDrilldownStatus): Record<string, string> {
    const query: Record<string, string> = {
        tab: 'run',
        status: String(status),
        time_basis: String(stats.detail_time_basis),
    }
    if (stats.task_code) query.task_code = stats.task_code
    if (stats.kind) query.kind = String(stats.kind)
    if (stats.source) query.source = String(stats.source)
    if (stats.detail_start_at && stats.detail_end_at) {
        query.detail_start_at = stats.detail_start_at
        query.detail_end_at = stats.detail_end_at
    } else if (stats.detail_start_time && stats.detail_end_time) {
        query.detail_start_time = stats.detail_start_time
        query.detail_end_time = stats.detail_end_time
    }
    return query
}

export function parseTaskRunDrilldownQuery(query: Record<string, unknown>): { filters: ParsedDrilldownFilters; dateRange: [string, string] | null } {
    const taskCode = queryString(query.task_code)
    const kind = Number(queryString(query.kind))
    const source = Number(queryString(query.source))
    const status = Number(queryString(query.status))
    const timeBasis = Number(queryString(query.time_basis))
    const startAt = queryString(query.detail_start_at)
    const endAt = queryString(query.detail_end_at)
    const [startTime, endTime] = startAt && endAt ? [startAt, endAt] : [queryString(query.detail_start_time), queryString(query.detail_end_time)]
    const filters: ParsedDrilldownFilters = {}

    if (taskCode) filters.task_code = taskCode
    if (TASK_KINDS.has(kind)) filters.kind = kind
    if (TASK_SOURCES.has(source)) filters.source = source
    if (TASK_RUN_STATUSES.has(status)) filters.status = status
    if (TASK_RUN_TIME_BASES.has(timeBasis)) filters.time_basis = timeBasis as NonNullable<TaskRunQuery['time_basis']>

    return {
        filters,
        dateRange: startTime && endTime ? [startTime, endTime] : null,
    }
}
