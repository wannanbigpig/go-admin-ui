import { AuditScope } from '@/constants/businessEnums'
import { reactive, ref, unref, type MaybeRef } from 'vue'
import { type FormInstance } from 'element-plus'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Logger } from '@/utils/logger'
import { useListPage } from '@/composables/useListPage'
import { fetchRequestLogList, fetchRequestLogDetail, fetchSelfRequestLogList, fetchSelfRequestLogDetail } from '@/modules/log/service'
import { submitRequestLogExportTask } from '@/modules/exportCenter/service'
import { useExportTaskSubmitter } from '@/modules/exportCenter/useExportTaskSubmitter'
import { createRequestLogQuery, DEFAULT_REQUEST_LOG_ORDER_BY, EXECUTION_TIME_SCOPE_OPTIONS, REQUEST_KIND_OPTIONS } from '@/modules/log/model'
import { applyDateRangeToQuery, formatIpAddress, formatJson } from '@/modules/log/helpers'
import type { ExecutionTimeScope, RequestKind, RequestLog, RequestLogQuery, RequestLogSelfDetail } from '@/types/log'

type SortOrder = 'ascending' | 'descending' | null

export function buildRequestLogQueryParams(query: RequestLogQuery, dateRange: [string, string] | [] | null) {
    const params = { ...query }
    applyDateRangeToQuery(params, dateRange?.length === 2 ? dateRange : null)
    return params
}

export type RequestLogPageMode = 'admin' | 'self'

export function useRequestLogPage({ mode = 'admin' }: { mode?: MaybeRef<RequestLogPageMode> } = {}) {
    const router = useRouter()
    const { t } = useI18n()
    const { submitExportTask } = useExportTaskSubmitter()
    const queryFormRef = ref<FormInstance>()
    const queryWhere = reactive<RequestLogQuery>(createRequestLogQuery())
    const dateRange = ref<[string, string] | []>([])

    const showDetailDrawer = ref(false)
    const currentDetail = ref<RequestLog | RequestLogSelfDetail | null>(null)
    const detailLoading = ref(false)
    const activeCollapse = ref(['requestBody', 'responseBody'])

    const exporting = ref(false)

    const buildQueryParams = (query: typeof queryWhere) => {
        const params = buildRequestLogQueryParams(query, dateRange.value)
        if (unref(mode) !== 'self') return params

        const { page, per_page, order_by, operation_name, operation_status, ip, scope, start_time, end_time } = params
        return { page, per_page, order_by, operation_name, operation_status, ip, scope: scope || AuditScope.regular, start_time, end_time }
    }

    const buildOrderBy = (prop: string, order: SortOrder) => {
        if (!order) return null
        const direction = order === 'ascending' ? 'asc' : 'desc'
        return `${prop} ${direction}`
    }

    const {
        loading,
        items: logList,
        pagination,
        getList,
        handleSearch,
        handleReset: rawHandleReset,
    } = useListPage<RequestLog, typeof queryWhere>({
        query: queryWhere,
        queryFormRef,
        transformParams: buildQueryParams,
        fetcher: async (params) => {
            try {
                return await (unref(mode) === 'self' ? fetchSelfRequestLogList(params) : fetchRequestLogList(params))
            } catch (error) {
                Logger.error('获取请求日志失败:', error)
                return {
                    list: [],
                    total: 0,
                    page: params.page ?? 1,
                    pageSize: params.per_page ?? 10,
                }
            }
        },
    })

    const handleReset = async () => {
        dateRange.value = []
        await rawHandleReset()
    }

    const openDetailDrawer = async (row: RequestLog) => {
        showDetailDrawer.value = true
        detailLoading.value = true
        try {
            currentDetail.value = await (unref(mode) === 'self' ? fetchSelfRequestLogDetail(row.id) : fetchRequestLogDetail(row.id))
        } catch (error) {
            Logger.error('获取详情失败:', error)
        } finally {
            detailLoading.value = false
        }
    }

    const openMaskConfigDialog = async () => {
        await router.push({ path: '/system/config', query: { tab: 'audit_mask' } })
    }

    const handleSortChange = async ({ prop, order }: { prop: string; order: SortOrder }) => {
        queryWhere.order_by = buildOrderBy(prop, order) ?? DEFAULT_REQUEST_LOG_ORDER_BY
        pagination.page = 1
        queryWhere.page = 1
        queryWhere.per_page = pagination.pageSize
        await getList()
    }

    const exportCsv = async () => {
        const params = buildQueryParams(queryWhere)
        const exportParams = Object.fromEntries(Object.entries(params).filter(([key]) => key !== 'page' && key !== 'per_page'))
        await submitExportTask({
            loading: exporting,
            submitter: () => submitRequestLogExportTask(exportParams),
            successMessage: t('system.task.exportSubmitSuccess'),
            onError: (error) => {
                Logger.error('导出请求日志失败:', error)
            },
        })
    }

    const getMethodTagType = (method: string) => {
        const types: Record<string, 'success' | 'primary' | 'warning' | 'danger' | 'info'> = {
            GET: 'success',
            POST: 'primary',
            PUT: 'warning',
            DELETE: 'danger',
            PATCH: 'info',
        }
        return types[method] || 'info'
    }

    const getResponseStatusTagType = (status: number) => {
        if (status >= 200 && status < 300) return 'success'
        if (status >= 400 && status < 500) return 'warning'
        if (status >= 500) return 'danger'
        return 'info'
    }

    const getRequestKindTagType = (kind?: RequestKind) => REQUEST_KIND_OPTIONS.find((item) => item.value === kind)?.type || 'info'
    const getExecutionTimeScopeTagType = (scope?: ExecutionTimeScope) => EXECUTION_TIME_SCOPE_OPTIONS.find((item) => item.value === scope)?.type || 'info'
    const formatExecutionTimeDisplay = (row?: Pick<RequestLog, 'execution_time_us'> | null) => {
        if (!row || row.execution_time_us === null || row.execution_time_us === undefined) return '-'
        const us = Number(row.execution_time_us)
        if (Number.isNaN(us)) return '-'
        // < 1ms 显示微秒，< 1s 显示毫秒，< 60s 显示秒（保留两位小数）
        if (us < 1_000) return `${us} μs`
        if (us < 1_000_000) return `${(us / 1_000).toFixed(2)} ms`
        if (us < 60_000_000) return `${(us / 1_000_000).toFixed(2)} s`
        // ≥ 60s 按时分秒展示：不足 1 小时显示 Xm Ys，超过 1 小时显示 Xh Ym Zs
        const totalSeconds = Math.floor(us / 1_000_000)
        const h = Math.floor(totalSeconds / 3600)
        const m = Math.floor((totalSeconds % 3600) / 60)
        const s = totalSeconds % 60
        return h > 0 ? `${h}h${m}m${s}s` : `${m}m${s}s`
    }

    return {
        loading,
        logList,
        queryFormRef,
        queryWhere,
        dateRange,
        pagination,
        getList,
        handleSearch,
        handleReset,
        showDetailDrawer,
        currentDetail,
        detailLoading,
        activeCollapse,
        exporting,
        formatJson,
        formatIpAddress,
        getMethodTagType,
        getRequestKindTagType,
        getExecutionTimeScopeTagType,
        getResponseStatusTagType,
        formatExecutionTimeDisplay,
        handleSortChange,
        openDetailDrawer,
        openMaskConfigDialog,
        exportCsv,
    }
}
