import type { PageParams, WithTimestamp } from './common'

export type ExportRecordStatus = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
export type ExportRecordSortBy = 1 | 2 | 3
export type ExportRecordSortOrder = 1 | 2

export interface ExportSummary {
    total: number
    pending: number
    running: number
    timeout: number
    interrupted: number
    retrying: number
    success: number
    failed: number
    canceled: number
}

export type ExportScene = 1 | 2

export interface ExportTaskSubmitResult {
    public_id: string
    status?: ExportRecordStatus
}

export interface ExportRecord extends WithTimestamp {
    public_id: string
    export_name?: string
    scene?: ExportScene
    status?: ExportRecordStatus
    /** 排队中投递重试已耗尽，任务是否入队仍未确认。 */
    dispatch_status?: 'failed'
    stage?: number
    progress?: number
    total_count?: number
    processed_count?: number
    file_name?: string
    file_size?: number
    file_expires_at?: string | null
    file_expired?: boolean
    format?: number
    download_ready?: boolean
    file_uuid?: string
    finished_at?: string
}

export interface ExportRecordQuery extends PageParams {
    public_id?: string | null
    scene?: ExportScene | null
    status?: ExportRecordStatus | null
    sort_by?: ExportRecordSortBy | null
    sort_order?: ExportRecordSortOrder | null
}
