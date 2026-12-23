import { getDashboardOverview, getDashboardPersonal, getDashboardStatistics, type DashboardStatisticsQuery, type DashboardOverview, type DashboardPersonal, type DashboardStatistics } from '@/api/dashboard'
import { normalizeDetailData } from '@/modules/shared/response'

export type { DashboardMetric, DashboardActivityItem, TrendData, ResponseTimeBucket, ResponseTimeStats, ErrorCodeStat, StorageTypeStat, StorageStats, DashboardStatisticsSummary, DashboardStatisticsTrendDay, DashboardStatisticsTrend, ErrorCategoryBucket, ErrorDistribution, DashboardOverview, DashboardPersonal, DashboardStatistics } from '@/api/dashboard'

export async function fetchDashboardOverview() {
    const response = await getDashboardOverview()
    return normalizeDetailData<DashboardOverview>(response, {
        metrics: [],
    })
}

export async function fetchDashboardPersonal() {
    const response = await getDashboardPersonal()
    return normalizeDetailData<DashboardPersonal>(response, {
        activities: [],
        summary: {
            today_operations: 0,
            today_failures: 0,
            today_changes: 0,
            unread_notifications: 0,
        },
    })
}

export async function fetchDashboardStatistics(params?: DashboardStatisticsQuery) {
    const response = await getDashboardStatistics(params)
    return normalizeDetailData<DashboardStatistics>(response, {
        window_days: 0,
        window_start: '',
        window_end: '',
        generated_at: '',
        summary: {
            total_requests: 0,
            total_errors: 0,
            total_logins: 0,
            avg_response_ms: 0,
            storage_total_count: 0,
            storage_total_size_bytes: 0,
        },
        trend: {
            days: [],
        },
        errors: {
            total: 0,
            categories: [],
            status_codes: [],
        },
    })
}
