import { isActiveRun } from '@/constants/businessEnums'
import type { ExportRecord, ExportRecordQuery, ExportRecordStatus, ExportTaskSubmitResult } from '@/types/exportCenter'
import type { ExportProgressRealtimeEvent } from '@/types/notification'

export function createExportRecordQuery(): ExportRecordQuery {
    return {
        page: 1,
        per_page: 10,
        public_id: null,
        scene: null,
        status: null,
        sort_by: null,
        sort_order: null,
    }
}

export function resolveExportRecordSort(prop: string, order: 'ascending' | 'descending' | null) {
    if (!order) return { sort_by: null, sort_order: null }
    if (prop !== 'created_at' && prop !== 'finished_at' && prop !== 'file_size') return null
    const fields = { created_at: 1, finished_at: 2, file_size: 3 } as const
    return { sort_by: fields[prop], sort_order: order === 'ascending' ? 1 as const : 2 as const }
}

export function isActiveExportRecordStatus(status?: number | null) {
    return isActiveRun(status)
}

export function hasActiveExportRecords(list: Array<Pick<ExportRecord, 'status'>>) {
    return list.some((item) => isActiveExportRecordStatus(item.status))
}

export function getExportRecordProgress(record: Pick<ExportRecord, 'progress'>) {
    const progress = Number(record.progress)
    if (!Number.isFinite(progress)) return null
    return Math.max(0, Math.min(100, Math.round(progress)))
}

export function getExportRecordProgressText(record: Pick<ExportRecord, 'processed_count' | 'total_count'>) {
    const totalCount = Number(record.total_count)
    const processedCount = Number(record.processed_count)
    if (!Number.isFinite(totalCount) || totalCount <= 0) return ''
    const normalizedProcessed = Number.isFinite(processedCount) ? Math.max(0, Math.min(totalCount, Math.round(processedCount))) : 0
    return `${normalizedProcessed}/${Math.round(totalCount)}`
}

export function isExportRecordExpired(record: Pick<ExportRecord, 'file_expired' | 'file_expires_at'>, now = Date.now()) {
    if (typeof record.file_expired === 'boolean') return record.file_expired
    if (!record.file_expires_at) return false
    const expiresAt = new Date(record.file_expires_at.replace(' ', 'T')).getTime()
    return Number.isFinite(expiresAt) && expiresAt <= now
}

export function canDownloadExportRecord(record: Pick<ExportRecord, 'file_uuid' | 'download_ready' | 'file_expired' | 'file_expires_at'>) {
    if (isExportRecordExpired(record)) return false
    if (record.download_ready === false) return false
    return Boolean(record.file_uuid && record.download_ready)
}

export function applyExportProgressEvent(records: ExportRecord[], event: ExportProgressRealtimeEvent) {
    return records.map((record) => {
        // 实时进度属于一次执行，数据库已确认的终态只能由重新查询后的记录替换。
        if (record.public_id !== event.public_id || (record.status && !isActiveRun(record.status))) return record
        return {
            ...record,
            status: (event.status || record.status) as ExportRecordStatus,
            progress: event.progress ?? record.progress,
            processed_count: event.processed_count ?? record.processed_count,
            total_count: event.total_count ?? record.total_count,
            stage: event.stage || record.stage,
        }
    })
}

export function normalizeExportTaskSubmitResult(result: Partial<ExportTaskSubmitResult> | null | undefined): ExportTaskSubmitResult {
    return {
        public_id: result?.public_id ?? '',
        status: result?.status,
    }
}
