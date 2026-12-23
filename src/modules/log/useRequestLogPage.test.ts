import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
    adminList: vi.fn(),
    adminDetail: vi.fn(),
    selfList: vi.fn(),
    selfDetail: vi.fn(),
    loginDetail: vi.fn(),
}))

vi.mock('vue-router', async (importOriginal) => ({
    ...(await importOriginal<typeof import('vue-router')>()),
    useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('vue-i18n', async (importOriginal) => ({
    ...(await importOriginal<typeof import('vue-i18n')>()),
    useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/modules/log/service', () => ({
    fetchRequestLogList: mocks.adminList,
    fetchRequestLogDetail: mocks.adminDetail,
    fetchSelfRequestLogList: mocks.selfList,
    fetchSelfRequestLogDetail: mocks.selfDetail,
    fetchLoginLogDetail: mocks.loginDetail,
}))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn() } }))
vi.mock('@/modules/exportCenter/useExportTaskSubmitter', () => ({ useExportTaskSubmitter: () => ({ submitExportTask: vi.fn() }) }))

import { createRequestLogQuery } from '@/modules/log/model'
import { useAdminLoginLogPage } from '@/modules/log/useAdminLoginLogPage'
import { buildRequestLogQueryParams, useRequestLogPage } from '@/modules/log/useRequestLogPage'

describe('log queries and detail drawers', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.adminList.mockResolvedValue({ list: [], total: 0, page: 1, pageSize: 10 })
        mocks.selfList.mockResolvedValue({ list: [], total: 0, page: 1, pageSize: 10 })
        mocks.adminDetail.mockImplementation(async (id) => ({ id }))
        mocks.selfDetail.mockImplementation(async (id) => ({ id }))
    })

    it('keeps the data-change-only filter in the shared list/export query', () => {
        const query = {
            ...createRequestLogQuery(),
            has_change_diff: 1,
        }

        const params = buildRequestLogQueryParams(query, ['2026-09-01 00:00:00', '2026-09-16 23:59:59'])

        expect(params).toEqual(
            expect.objectContaining({
                has_change_diff: 1,
                start_time: new Date('2026-09-01 00:00:00').toISOString(),
                end_time: new Date('2026-09-16 23:59:59').toISOString(),
            })
        )
        expect(query.start_time).toBeNull()
    })

    it('clears custom sorting when the table clears the column or order', async () => {
        const page = useRequestLogPage()
        page.pagination.page = 3
        await page.handleSortChange({ prop: 'created_at', order: 'ascending' })
        expect(page.pagination.page).toBe(1)
        expect(mocks.adminList).toHaveBeenLastCalledWith(expect.objectContaining({ order_by: 'created_at asc' }))
        await page.handleSortChange({ prop: null, order: 'descending' })
        expect(mocks.adminList).toHaveBeenLastCalledWith(expect.objectContaining({ order_by: null }))
        await page.handleSortChange({ prop: 'created_at', order: null })
        expect(mocks.adminList).toHaveBeenLastCalledWith(expect.objectContaining({ order_by: null }))
    })

    it.each([
        { mode: 'admin', prop: 'execution_time_us', order: 'descending', expected: 'execution_time_us desc' },
        { mode: 'self', prop: 'created_at', order: 'ascending', expected: 'created_at asc' },
    ] as const)('$mode 重置筛选时保留表头排序，仅请求一次首页', async ({ mode, prop, order, expected }) => {
        const page = useRequestLogPage({ mode })
        const fetch = mode === 'admin' ? mocks.adminList : mocks.selfList
        await page.handleSortChange({ prop, order })
        page.queryWhere.operation_name = '筛选'
        page.dateRange.value = ['2026-09-01 00:00:00', '2026-09-16 23:59:59']
        page.pagination.page = 4
        fetch.mockClear()
        await page.handleReset()
        expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            page: 1, operation_name: null, start_time: null, end_time: null, order_by: expected,
        }))
        expect(page.queryWhere.order_by).toBe(expected)
        expect(page.dateRange.value).toEqual([])
        await page.handleSortChange({ prop, order: null })
        await page.handleReset()
        expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ order_by: null }))
    })

    it('切换到个人日志时清除管理员表头排序', async () => {
        const mode = ref<'admin' | 'self'>('admin')
        const page = useRequestLogPage({ mode })
        await page.handleSortChange({ prop: 'id', order: 'ascending' })
        const previousReset = page.handleReset()
        mode.value = 'self'
        await previousReset
        await page.handleReset()
        expect(mocks.selfList).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ order_by: null }))
    })

    it('uses the self-scoped list and detail services in self mode', async () => {
        const page = useRequestLogPage({ mode: 'self' })

        await page.getList()
        await page.openDetailDrawer({ id: 12 })

        expect(mocks.selfList).toHaveBeenCalledTimes(1)
        expect(mocks.selfDetail).toHaveBeenCalledWith(12)
        expect(mocks.adminList).not.toHaveBeenCalled()
        expect(mocks.adminDetail).not.toHaveBeenCalled()
    })

    it('switches list and detail services when the reactive mode changes', async () => {
        const mode = ref<'admin' | 'self'>('admin')
        const page = useRequestLogPage({ mode })

        await page.getList()
        await page.openDetailDrawer({ id: 12 })

        expect(mocks.adminList).toHaveBeenCalledTimes(1)
        expect(mocks.adminDetail).toHaveBeenCalledWith(12)

        mode.value = 'self'
        await page.getList()
        await page.openDetailDrawer({ id: 13 })

        expect(mocks.selfList).toHaveBeenCalledTimes(1)
        expect(mocks.selfDetail).toHaveBeenCalledWith(13)
    })

    it('discards pending admin details when switching to personal logs and retries only in the active scope', async () => {
        const mode = ref<'admin' | 'self'>('admin')
        const page = useRequestLogPage({ mode })
        const pending = Promise.withResolvers<object>()
        mocks.adminDetail.mockReturnValueOnce(pending.promise)
        const loading = page.openDetailDrawer({ id: 1 })
        mode.value = 'self'
        expect(page.showDetailDrawer.value).toBe(false)
        expect(page.detailLoading.value).toBe(false)
        pending.resolve({ id: 1, request_body: 'admin only' })
        await loading
        expect(page.currentDetail.value).toBeNull()

        mocks.selfDetail.mockRejectedValueOnce(new Error('try again'))
        await page.openDetailDrawer({ id: 2 })
        expect(page.detailFailed.value).toBe(true)
        await page.retryDetail()
        expect(mocks.selfDetail.mock.calls).toEqual([[2], [2]])
        expect(mocks.adminDetail).toHaveBeenCalledTimes(1)
        expect(page.currentDetail.value).toEqual({ id: 2 })
        mode.value = 'admin'
        expect(page.currentDetail.value).toBeNull()
        expect(page.detailFailed.value).toBe(false)
    })

    it('does not let an older error replace the current request or stop its spinner', async () => {
        const page = useRequestLogPage()
        const first = Promise.withResolvers<object>()
        const second = Promise.withResolvers<object>()
        mocks.adminDetail.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
        const earlier = page.openDetailDrawer({ id: 1 })
        const current = page.openDetailDrawer({ id: 2 })
        first.reject(new Error('stale failure'))
        await earlier
        expect(page.detailLoading.value).toBe(true)
        expect(page.detailFailed.value).toBe(false)
        second.resolve({ id: 2 })
        await current
        expect(page.currentDetail.value).toEqual({ id: 2 })
        expect(page.detailLoading.value).toBe(false)
    })

    it('clears login detail on reopen, retries the failed ID and ignores results from a closed drawer', async () => {
        const page = useAdminLoginLogPage()
        mocks.loginDetail.mockResolvedValueOnce({ id: 1, username: 'previous' })
        await page.openDetailDrawer({ id: 1 })
        expect(page.currentDetail.value?.username).toBe('previous')
        const late = Promise.withResolvers<object>()
        mocks.loginDetail.mockReturnValueOnce(late.promise)
        const loading = page.openDetailDrawer({ id: 2 })
        expect(page.currentDetail.value).toBeNull()
        page.showDetailDrawer.value = false
        expect(page.detailLoading.value).toBe(false)
        mocks.loginDetail.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ id: 3, username: 'current' })
        await page.openDetailDrawer({ id: '3' })
        expect(page.currentDetail.value).toBeNull()
        expect(page.detailFailed.value).toBe(true)
        await page.retryDetail()
        late.resolve({ id: 2, username: 'late' })
        await loading
        expect(mocks.loginDetail.mock.calls).toEqual([[1], [2], ['3'], ['3']])
        expect(page.currentDetail.value?.username).toBe('current')
        expect(page.detailFailed.value).toBe(false)
    })

    it.each([{}, { id: 99 }])('rejects empty or unrelated detail %j and forgets the retry target on close', async (response) => {
        const page = useRequestLogPage()
        mocks.adminDetail.mockResolvedValueOnce(response)
        await page.openDetailDrawer({ id: 1 })
        expect(page.currentDetail.value).toBeNull()
        expect(page.detailFailed.value).toBe(true)
        page.showDetailDrawer.value = false
        await page.retryDetail()
        expect(mocks.adminDetail).toHaveBeenCalledTimes(1)
        expect(page.detailFailed.value).toBe(false)
    })

    it('sends only personal filters with the default regular scope to the self-scoped list', async () => {
        const page = useRequestLogPage({ mode: 'self' })
        Object.assign(page.queryWhere, {
            request_id: 'request-1',
            base_url: '/admin/v1/users',
            operator_account: 'admin',
            ip: '127.0.0.1',
            is_high_risk: 1,
            has_change_diff: 1,
            method: 'POST',
            request_kind: 1,
            execution_time_scope: 1,
            operation_name: '更新用户',
            operation_status: 0,
            scope: null,
        })

        await page.getList()

        expect(mocks.selfList).toHaveBeenCalledWith({
            page: 1,
            per_page: 10,
            order_by: null,
            operation_name: '更新用户',
            operation_status: 0,
            ip: '127.0.0.1',
            scope: 1,
            start_time: null,
            end_time: null,
        })
    })
})
