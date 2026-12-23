import { get, request } from '@/utils/request'

export interface DashboardMetric {
    key: number
    value: number
    suffix?: string
    compare?: string
    change?: string
    type?: 'success' | 'warning' | 'info' | 'primary' | 'danger'
}

export interface DashboardActivityItem {
    key: string
    title: string
    desc: string
    time: string
    type: 'success' | 'warning' | 'info' | 'primary' | 'danger'
    request_log_id?: number | string
    request_id?: string
    operation_name?: string
    method?: string
    base_url?: string
    operator_id?: number | string
    operator_account?: string
    operator_name?: string
    operation_status?: number
    is_high_risk?: number
    has_change_diff?: boolean
    created_at?: string
}

export interface TrendData {
    dates: string[]
    requests: number[]
    errors: number[]
    logins: number[]
}

export interface ResponseTimeBucket {
    label: string
    lower_ms: number
    upper_ms?: number
    count: number
}

export interface ResponseTimeStats {
    buckets: ResponseTimeBucket[]
    avg_ms: number
}

export interface ErrorCodeStat {
    status_code: number
    count: number
}

export interface StorageTypeStat {
    file_type: number
    count: number
    size_bytes: number
}

export interface StorageStats {
    total_count: number
    total_size_bytes: number
    by_type: StorageTypeStat[]
}

export interface DashboardStatisticsSummary {
    total_requests: number
    total_errors: number
    total_logins: number
    avg_response_ms: number
    storage_total_count: number
    storage_total_size_bytes: number
}

export interface DashboardStatisticsTrendDay {
    date: string
    request_count: number
    error_count: number
    login_count: number
}

export interface DashboardStatisticsTrend {
    days: DashboardStatisticsTrendDay[]
}

export interface ErrorCategoryBucket {
    key: number
    title: string
    count: number
}

export interface ErrorDistribution {
    total: number
    categories: ErrorCategoryBucket[]
    status_codes: ErrorCodeStat[]
    biz_status_codes?: ErrorCodeStat[]
}

export interface DashboardOverview {
    metrics: DashboardMetric[]
    trend?: TrendData
    response_time?: ResponseTimeStats
    error_codes?: ErrorCodeStat[]
    storage?: StorageStats
}

export interface DashboardPersonal {
    activities: DashboardActivityItem[]
    summary?: {
        today_operations: number
        today_failures: number
        today_changes: number
        unread_notifications: number
    }
    user_login?: {
        last_login?: string
        last_ip?: string
    }
}

export interface DashboardStatistics {
    window_days: number
    window_start: string
    window_end: string
    generated_at: string
    summary: DashboardStatisticsSummary
    trend: DashboardStatisticsTrend
    response_time?: ResponseTimeStats
    errors: ErrorDistribution
    storage?: StorageStats
}

export interface DashboardStatisticsQuery extends Record<string, unknown> {
    start_date: string
    end_date: string
}

export interface CPUInfo {
    usage_percent: number
    cores: number
}

export interface MemoryInfo {
    total: number
    used: number
    available: number
    usage_percent: number
}

export interface DiskInfo {
    total: number
    used: number
    free: number
    usage_percent: number
}

export interface LoadInfo {
    load1: number
    load5: number
    load15: number
}

export interface HostInfo {
    cpu: CPUInfo
    memory: MemoryInfo
    disk: DiskInfo
    load: LoadInfo
    uptime: number
    hostname: string
    os: string
    platform: string
    updated_at: string
}

export interface RuntimeInfo {
    goroutines: number
    heap_alloc: number
    heap_inuse: number
    heap_sys: number
    heap_released: number
    gc_cycles: number
    gc_pause_total_ns: number
    go_version: string
}

export interface AppInfo {
    online_sessions: number
    ws_online: number
    queue_pending: number
    queue_retrying: number
    queue_running: number
}

export interface DashboardMonitor {
    host: HostInfo
    runtime: RuntimeInfo
    app: AppInfo
}

export function getDashboardOverview() {
    return get<DashboardOverview>('/v1/dashboard/overview')
}

export function getDashboardPersonal() {
    return get<DashboardPersonal>('/v1/dashboard/personal')
}

export function getDashboardStatistics(params?: DashboardStatisticsQuery) {
    return get<DashboardStatistics>('/v1/dashboard/statistics', params)
}

export function getDashboardMonitor(signal?: AbortSignal) {
    return request<DashboardMonitor>('/v1/dashboard/monitor', 'GET', { signal })
}
