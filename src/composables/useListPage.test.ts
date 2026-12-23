import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { emptyListPage, useListPage } from '@/composables/useListPage'

vi.mock('@/utils/logger', () => ({
    Logger: {
        error: vi.fn(),
        warn: vi.fn(),
        info: vi.fn(),
    },
}))

interface TestItem {
    id: number
    name: string
}

describe('composables/useListPage.ts', () => {
    it('clearing a scope immediately discards late data before the next search', async () => {
        const pending = Promise.withResolvers<{ list: number[]; total: number }>()
        const onSuccess = vi.fn()
        const list = useListPage({ query: { page: 3 }, delayFirstFetch: false, fetcher: () => pending.promise, onSuccess })
        const request = list.getList()
        list.clearList()
        pending.resolve({ list: [1], total: 1 })
        await request
        expect(list.items.value).toEqual([])
        expect(list.pagination).toMatchObject({ page: 1, total: 0 })
        expect(onSuccess).not.toHaveBeenCalled()
        expect(list.loading.value).toBe(false)
    })

    it('业务空页保留请求分页，缺省值与首次请求一致', async () => {
        const fetcher = vi.fn(async (params: { page?: number; per_page?: number }) => emptyListPage(params))
        const page = useListPage({ query: reactive({}), fetcher, delayFirstFetch: false })
        await page.getList()
        expect(fetcher).toHaveBeenCalledWith({ page: 1, per_page: 10 })
        expect(emptyListPage({})).toEqual({ list: [], total: 0, page: 1, pageSize: 10 })
        expect(emptyListPage({ page: 3, per_page: 20 })).toEqual({ list: [], total: 0, page: 3, pageSize: 20 })
    })

    it('getList 应写入 items 与分页信息', async () => {
        const query = reactive({
            page: 1,
            per_page: 10,
            keyword: '',
        })

        const fetcher = vi.fn(async (params: typeof query) => {
            return {
                list: [{ id: 1, name: 'item-1' }],
                total: 20,
                page: params.page,
                pageSize: params.per_page,
            }
        })

        const { items, pagination, getList } = useListPage<TestItem, typeof query>({
            query,
            fetcher,
            delayFirstFetch: false,
        })

        await getList()

        expect(fetcher).toHaveBeenCalledTimes(1)
        expect(items.value).toEqual([{ id: 1, name: 'item-1' }])
        expect(pagination.total).toBe(20)
        expect(pagination.page).toBe(1)
        expect(pagination.pageSize).toBe(10)
    })

    it('handleSearch 应重置页码并触发请求', async () => {
        const query = reactive({
            page: 3,
            per_page: 20,
            keyword: 'abc',
        })

        const fetcher = vi.fn(async (params: typeof query) => {
            return {
                list: [],
                total: 0,
                page: params.page,
                pageSize: params.per_page,
            }
        })

        const { pagination, handleSearch } = useListPage<TestItem, typeof query>({
            query,
            fetcher,
            delayFirstFetch: false,
        })

        await handleSearch()

        expect(pagination.page).toBe(1)
        expect(query.page).toBe(1)
        expect(fetcher).toHaveBeenCalledWith(
            expect.objectContaining({
                page: 1,
                per_page: 20,
            })
        )
    })

    it('表头排序应从第一页向服务端请求，重置筛选时保留排序，清除表头后恢复默认顺序', async () => {
        const query = reactive({ page: 3, per_page: 10, keyword: 'abc' })
        const fetcher = vi.fn(async (_params: typeof query) => ({ list: [], total: 0, page: 1, pageSize: 10 }))
        const { handleSortChange, handleReset } = useListPage<TestItem, typeof query>({
            query,
            fetcher,
            sortFields: ['created_at'],
            delayFirstFetch: false,
        })

        await handleSortChange({ prop: 'created_at', order: 'ascending' })
        expect(query.page).toBe(1)
        expect(fetcher).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, sort_by: 'created_at', sort_order: 1 }))

        await handleReset()
        expect(fetcher).toHaveBeenLastCalledWith(expect.objectContaining({ sort_by: 'created_at', sort_order: 1 }))

        await handleSortChange({ prop: 'created_at', order: null })
        expect(fetcher.mock.lastCall?.[0]).not.toHaveProperty('sort_by')
        await handleSortChange({ prop: null, order: null })
        expect(fetcher.mock.lastCall?.[0]).not.toHaveProperty('sort_by')
        await handleSortChange({ prop: 'unsafe_column', order: 'descending' })
        expect(fetcher.mock.lastCall?.[0]).not.toHaveProperty('sort_by')
    })

    it('仅手动查询使用 searchFetcher，分页、排序和重置继续使用默认请求', async () => {
        const query = reactive({ page: 2, per_page: 10, keyword: ' old ' })
        const fetcher = vi.fn(async (params: typeof query) => ({ list: [], total: 0, page: params.page }))
        const searchFetcher = vi.fn(async (params: typeof query) => ({ list: [{ id: 1, name: 'updated' }], total: 1, page: params.page }))
        const listPage = useListPage({
            query,
            fetcher,
            searchFetcher,
            sortFields: ['created_at'],
            transformParams: (params) => ({ ...params, keyword: params.keyword.trim() }),
            delayFirstFetch: false,
        })

        await listPage.getList()
        expect(fetcher).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }))
        listPage.pagination.pageChange(3)
        expect(fetcher).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3 }))
        await listPage.handleSortChange({ prop: 'created_at', order: 'descending' })
        expect(fetcher).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, sort_order: 2 }))
        await listPage.handleReset()
        expect(fetcher).toHaveBeenCalledTimes(4)
        expect(searchFetcher).not.toHaveBeenCalled()

        await listPage.handleSearch()
        expect(searchFetcher).toHaveBeenCalledExactlyOnceWith({ page: 1, per_page: 10, keyword: 'old', sort_by: 'created_at', sort_order: 2 })
        expect(listPage.items.value).toEqual([{ id: 1, name: 'updated' }])
    })

    it('应支持 transformParams 与 handleReset', async () => {
        const query = reactive({
            page: 2,
            per_page: 10,
            keyword: '  test  ',
        })

        const fetcher = vi.fn(async (params: typeof query) => {
            return {
                list: [],
                total: 1,
                page: params.page,
                pageSize: params.per_page,
            }
        })

        const { handleReset } = useListPage<TestItem, typeof query>({
            query,
            fetcher,
            defaultQuery: {
                page: 1,
                per_page: 10,
                keyword: '',
            },
            transformParams: (currentQuery) => ({
                ...currentQuery,
                keyword: currentQuery.keyword.trim(),
            }),
            delayFirstFetch: false,
        })

        await handleReset()

        expect(query.keyword).toBe('')
        expect(fetcher).toHaveBeenCalledWith(
            expect.objectContaining({
                keyword: '',
            })
        )
    })

    it.each([0, 3])('重置仅按状态 %i 筛选的列表时，应恢复初始的 undefined 状态', async (status) => {
        const query = reactive({ page: 1, per_page: 15, keyword: '', status: undefined as number | undefined })
        const fetcher = vi.fn(async (_params: typeof query) => ({ list: [], total: 0 }))
        const page = useListPage({ query, fetcher, delayFirstFetch: false })
        query.status = status
        await page.handleSearch()
        expect(fetcher.mock.lastCall?.[0].status).toBe(status)
        await page.handleReset()
        expect(query.status).toBeUndefined()
        expect(fetcher.mock.lastCall?.[0]).toEqual({ page: 1, per_page: 15, keyword: '', status: undefined })
    })

    it('仅显式允许保留的刷新失败沿用原列表和总数，仍然通知 onError', async () => {
        const query = reactive({ page: 2, per_page: 10 })
        const row = { id: 11, name: 'item-11' }
        const fetcher = vi.fn().mockResolvedValueOnce({ list: [row], total: 12 }).mockRejectedValue(new Error('offline'))
        const onError = vi.fn()
        const page = useListPage<TestItem, typeof query>({ query, fetcher, onError, keepPreviousOnError: () => query.page === 2, delayFirstFetch: false })
        await page.getList()
        await page.getList()
        expect(page.items.value).toEqual([row])
        expect(page.pagination.total).toBe(12)
        expect(page.pagination.page).toBe(2)
        expect(onError).toHaveBeenCalledOnce()
        await page.handleSearch()
        expect(page.items.value).toEqual([])
        expect(page.pagination.total).toBe(0)
    })

    it('fetcher 抛错时应回退到空页结果，并触发 onError', async () => {
        const query = reactive({ page: 1, per_page: 10 })
        const fetcher = vi.fn(async () => {
            throw new Error('boom')
        })
        const onError = vi.fn()

        const { items, pagination, getList } = useListPage<TestItem, typeof query>({
            query,
            fetcher,
            onError,
            delayFirstFetch: false,
        })

        await getList()

        expect(items.value).toEqual([])
        expect(pagination.total).toBe(0)
        expect(onError).toHaveBeenCalledTimes(1)
        expect(onError.mock.calls[0][0]).toBeInstanceOf(Error)
    })

    it('extraParams 应与 query 合并后传给 fetcher', async () => {
        const query = reactive({ page: 1, per_page: 10, keyword: 'k' })
        const fetcher = vi.fn(async () => ({ list: [], total: 0, page: 1, pageSize: 10 }))

        const { getList } = useListPage<TestItem, typeof query>({
            query,
            fetcher,
            extraParams: () => ({ start_at: '2026-01-01', end_at: '2026-12-31' }),
            delayFirstFetch: false,
        })

        await getList()

        expect(fetcher).toHaveBeenCalledWith(
            expect.objectContaining({
                keyword: 'k',
                start_at: '2026-01-01',
                end_at: '2026-12-31',
            })
        )
    })

    it('handleReset 支持 refetch:false 跳过重新加载', async () => {
        const query = reactive({ page: 1, per_page: 10, keyword: 'k' })
        const fetcher = vi.fn(async () => ({ list: [], total: 0, page: 1, pageSize: 10 }))

        const { handleReset } = useListPage<TestItem, typeof query>({
            query,
            fetcher,
            defaultQuery: { page: 1, per_page: 10, keyword: '' },
            delayFirstFetch: false,
        })

        await handleReset({ refetch: false })

        expect(query.keyword).toBe('')
        expect(fetcher).not.toHaveBeenCalled()
    })

    it('当 fetcher 返回数据缺少 page 和 pageSize 字段时，分页交互后状态应正确保留且不被重置', async () => {
        const query = reactive({ page: 1, per_page: 10 })
        // 模拟接口响应只有 list 和 total，不提供 page 和 pageSize
        const fetcher = vi.fn(async () => ({
            list: [],
            total: 20,
        }))

        const { pagination } = useListPage<TestItem, typeof query>({
            query,
            fetcher,
            delayFirstFetch: false,
        })

        // 默认第一页
        expect(pagination.page).toBe(1)
        expect(pagination.pageSize).toBe(10)

        // 触发下一页点击
        await pagination.pageChange(2)

        // 校验请求发送了 page=2 的参数
        expect(fetcher).toHaveBeenCalledWith(
            expect.objectContaining({
                page: 2,
                per_page: 10,
            })
        )

        // 校验在 fetch 成功后，因后端无 page 返回，前端状态应当保留为刚才点击设定的 2，不被重置为 1
        expect(pagination.page).toBe(2)
        expect(pagination.pageSize).toBe(10)

        // 触发每页条数改变为 20（应重置页码为 1）
        await pagination.pageSizeChange(20)

        // 校验请求发送了 per_page=20, page=1 的参数
        expect(fetcher).toHaveBeenCalledWith(
            expect.objectContaining({
                page: 1,
                per_page: 20,
            })
        )

        // 校验在 fetch 成功后，前端状态应当保留为 1 和 20
        expect(pagination.page).toBe(1)
        expect(pagination.pageSize).toBe(20)
    })

    it('旧请求晚于新请求返回时不应覆盖最新列表结果', async () => {
        const query = reactive({ page: 1, per_page: 10 })
        let resolveFirst: (value: { list: TestItem[]; total: number; page: number; pageSize: number }) => void = () => undefined
        let resolveSecond: (value: { list: TestItem[]; total: number; page: number; pageSize: number }) => void = () => undefined
        const firstPromise = new Promise<{ list: TestItem[]; total: number; page: number; pageSize: number }>((resolve) => {
            resolveFirst = resolve
        })
        const secondPromise = new Promise<{ list: TestItem[]; total: number; page: number; pageSize: number }>((resolve) => {
            resolveSecond = resolve
        })
        const fetcher = vi.fn().mockReturnValueOnce(firstPromise).mockReturnValueOnce(secondPromise)

        const { items, getList } = useListPage<TestItem, typeof query>({
            query,
            fetcher,
            delayFirstFetch: false,
        })

        const firstFetch = getList()
        const secondFetch = getList()
        resolveSecond({ list: [{ id: 2, name: 'new' }], total: 1, page: 1, pageSize: 10 })
        await secondFetch

        expect(items.value).toEqual([{ id: 2, name: 'new' }])

        resolveFirst({ list: [{ id: 1, name: 'old' }], total: 1, page: 1, pageSize: 10 })
        await firstFetch

        expect(items.value).toEqual([{ id: 2, name: 'new' }])
    })
    it('ignores stale folder results and accumulates current pages', async () => {
        const query = reactive({ page: 1, per_page: 10, folder_id: 1 })
        const pending: ((value: { list: TestItem[]; total: number }) => void)[] = []
        const grid: TestItem[] = []
        const page = useListPage<TestItem, typeof query>({
            query,
            delayFirstFetch: false,
            fetcher: () => new Promise((resolve) => pending.push(resolve)),
            onSuccess: (result, params) => {
                if (params.page === 1) grid.length = 0
                grid.push(...result.list)
            },
        })
        const oldRequest = page.getList()
        query.folder_id = 2
        const newRequest = page.handleSearch()
        pending[1]({ list: [{ id: 2, name: 'new folder' }], total: 2 })
        await newRequest
        pending[0]({ list: [{ id: 1, name: 'old folder' }], total: 1 })
        await oldRequest
        expect(grid.map((item) => item.id)).toEqual([2])
        page.pagination.page = 2
        const more = page.getList()
        pending[2]({ list: [{ id: 3, name: 'next page' }], total: 2 })
        await more
        expect(grid.map((item) => item.id)).toEqual([2, 3])
    })
})
