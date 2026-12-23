import { ref, shallowRef, type Ref } from 'vue'
import { applyPaginationResult, createPaginationState, syncQueryPagination, type PaginationState } from '@/modules/shared/pagination'
import { Logger } from '@/utils/logger'
import type { FormInstance } from 'element-plus'

interface PaginationQuery {
    page?: number
    per_page?: number
}

interface ListPageResult<T> {
    list: T[]
    total: number
    page?: number
    pageSize?: number
}

interface UseListPageOptions<T, Q extends Record<string, unknown> & PaginationQuery> {
    query: Q
    fetcher: (params: Q) => Promise<ListPageResult<T>>
    /** 手动查询使用的请求，缺省时沿用 fetcher。 */
    searchFetcher?: (params: Q) => Promise<ListPageResult<T>>
    /** 旧式参数转换，仍保留向后兼容。优先级高于 extraParams。 */
    transformParams?: (query: Q) => Q
    /**
     * 业务侧追加的查询参数（最常见用法：把 dateRange 拆成 start/end）。
     * 返回值会与 query 合并后传给 fetcher。
     */
    extraParams?: () => Record<string, unknown>
    queryFormRef?: Ref<FormInstance | undefined>
    defaultQuery?: Partial<Q>
    /** 允许由表头触发的服务端排序字段，字段名须与接口白名单一致。 */
    sortFields?: readonly string[]
    /**
     * fetcher 抛错时的回调。composable 内部已统一兜底返回空页结果并打印日志，
     * 业务层无需再写 try/catch。仅当需要额外提示/上报时使用。
     */
    onError?: (err: unknown) => void
    /** 同一查询的后台刷新失败时可保留上次结果及分页，默认仍清空。 */
    keepPreviousOnError?: () => boolean
    /** 仅在当前请求结果被接收时执行，用于网格分页累积等状态更新。 */
    onSuccess?: (result: ListPageResult<T>, params: Q) => void
    /**
     * 是否在首次加载时避让路由切换渲染帧，默认为 true。
     * 开启后首次请求会等待两个 animation frame，避免接口缓存同步 resolved 抢占首屏渲染。
     */
    delayFirstFetch?: boolean
}

interface ResetOptions {
    /** 重置后是否立即重新拉取，默认 true（保持向后兼容）。 */
    refetch?: boolean
}

export const emptyListPage = <T>(query: PaginationQuery): ListPageResult<T> => ({
    list: [],
    total: 0,
    page: query.page ?? 1,
    pageSize: query.per_page ?? 10,
})

/**
 * 通用列表页组合式函数，统一处理加载状态、分页、查询与重置逻辑。
 *
 * 错误处理：fetcher 抛出时返回空页结果并通过 Logger.error 打印，业务层无需 try/catch；
 * 如需上报或 Toast，请传入 onError。
 *
 * @param options 列表页配置项
 * @returns 列表数据、加载态、分页状态与列表操作方法
 */
export function useListPage<T = unknown, Q extends Record<string, unknown> & PaginationQuery = Record<string, unknown> & PaginationQuery>({
    query,
    fetcher,
    searchFetcher,
    transformParams,
    extraParams,
    queryFormRef,
    defaultQuery,
    sortFields,
    onError,
    keepPreviousOnError,
    onSuccess,
    delayFirstFetch = true,
}: UseListPageOptions<T, Q>) {
    const initialQuery = JSON.stringify(query)
    // JSON 会省略 undefined 字段，重置时需要显式清除这些筛选条件。
    const unsetFields = Object.fromEntries(Object.entries(query).filter(([, value]) => value === undefined))
    const loading = ref(false)
    const items = shallowRef<T[]>([])
    const isFirstFetch = ref(true)
    let requestVersion = 0
    let sortBy = ''
    let sortOrder: 1 | 2 | null = null

    const buildParams = (): Q => {
        let base = query
        if (typeof transformParams === 'function') {
            base = transformParams(query)
        }
        const params = typeof extraParams === 'function' ? { ...base, ...extraParams() } : { ...base }
        if (sortBy && sortOrder) {
            return { ...params, sort_by: sortBy, sort_order: sortOrder } as Q
        }
        return params as Q
    }

    const runFetch = async (load = fetcher): Promise<ListPageResult<T>> => {
        const currentVersion = ++requestVersion
        loading.value = true
        try {
            syncQueryPagination(query, pagination)
            const params = buildParams()

            // 首次请求且启用了动画避让，则等待浏览器完成首屏渲染帧。
            if (delayFirstFetch && isFirstFetch.value) {
                isFirstFetch.value = false
                await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
            } else {
                isFirstFetch.value = false
            }

            if (currentVersion !== requestVersion) {
                return emptyListPage<T>(params)
            }

            const result = await load(params)
            if (currentVersion !== requestVersion) {
                return result
            }
            items.value = result.list
            applyPaginationResult(pagination, result)
            onSuccess?.(result, params)
            return result
        } catch (error) {
            if (currentVersion !== requestVersion) {
                return emptyListPage<T>(query)
            }
            Logger.error('useListPage fetcher 失败:', error)
            if (typeof onError === 'function') {
                try {
                    onError(error)
                } catch (callbackError) {
                    Logger.error('useListPage onError 回调失败:', callbackError)
                }
            }
            const fallback = emptyListPage<T>(query)
            if (!keepPreviousOnError?.()) {
                items.value = fallback.list
                applyPaginationResult(pagination, fallback)
            }
            return fallback
        } finally {
            if (currentVersion === requestVersion) {
                loading.value = false
            }
        }
    }

    // 查询范围已改变，下一次请求可能仍在等待输入防抖。
    const clearList = () => {
        requestVersion++
        loading.value = false
        items.value = []
        pagination.page = 1
        pagination.total = 0
    }

    const getList = async () => {
        await runFetch()
    }

    const pagination: PaginationState = createPaginationState(runFetch, {
        page: query.page,
        pageSize: query.per_page,
    })

    const fetchFirstPage = async (load = fetcher) => {
        pagination.page = 1
        await runFetch(load)
    }

    const handleSortChange = async ({ prop, order }: { prop: string | null; order: 'ascending' | 'descending' | null }) => {
        sortBy = prop && order && sortFields?.includes(prop) ? prop : ''
        sortOrder = sortBy ? (order === 'ascending' ? 1 : 2) : null
        await fetchFirstPage()
    }

    const handleReset = async (options: ResetOptions = {}) => {
        const { refetch = true } = options

        // 先重置表单字段到挂载时的初始值（Element Plus resetFields 语义），
        // 再用 initialQuery/defaultQuery 覆盖，确保最终状态正确。
        if (queryFormRef?.value) {
            queryFormRef.value.resetFields()
        }

        Object.assign(query, unsetFields, JSON.parse(initialQuery))

        if (defaultQuery) {
            Object.assign(query, JSON.parse(JSON.stringify(defaultQuery)))
        }

        if (refetch) {
            await fetchFirstPage()
        }
    }

    return {
        loading,
        items,
        pagination,
        clearList,
        getList,
        handleSearch: () => fetchFirstPage(searchFetcher),
        handleSortChange,
        handleReset,
    }
}
