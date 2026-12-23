import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMenuList } from './useMenuList'

const fetchList = vi.hoisted(() => vi.fn())
vi.mock('@/api/permission', () => ({ getMenuList: fetchList }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn() } }))

describe('菜单树查询', () => {
    beforeEach(() => { fetchList.mockReset() })
    afterEach(() => { vi.unstubAllGlobals() })

    it('首屏延迟期间主动查询时不再发起无条件请求', async () => {
        const page = useMenuList()
        const frames: FrameRequestCallback[] = []
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
        const initial = page.loadInitialList()
        await flushPromises()
        fetchList.mockResolvedValue([{ id: 3 }])
        await page.getList({ status: 0 }, true)
        frames.shift()!(0)
        frames.shift()!(1)
        await initial
        expect(fetchList).toHaveBeenCalledOnce()
        expect(fetchList).toHaveBeenCalledWith({ status: 0 }, true)
        expect(page.loading.value).toBe(false)
    })

    it('保存、删除、权限刷新复用上次查询的禁用状态，重置后刷新全部', async () => {
        const page = useMenuList()
        fetchList.mockResolvedValue([])
        const query = { status: 0 }
        await page.getList(query, true)
        query.status = 1
        await page.refreshList()
        expect(fetchList.mock.calls).toEqual([[{ status: 0 }, true], [{ status: 0 }, false]])
        await page.getList()
        await page.refreshList()
        expect(fetchList).toHaveBeenLastCalledWith(undefined, false)
    })

    it('过期查询不能写回结果、结束新查询的加载或清掉更新的菜单', async () => {
        const page = useMenuList()
        const first = Promise.withResolvers<unknown>()
        const second = Promise.withResolvers<unknown>()
        const last = Promise.withResolvers<unknown>()
        fetchList.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockReturnValueOnce(last.promise)
        const older = page.getList()
        const obsolete = page.getList({ status: 1 }, true)
        const current = page.getList({ status: 0 }, true)
        first.resolve([{ id: 1 }])
        await older
        expect(page.menuList.value).toEqual([])
        expect(page.loading.value).toBe(true)
        last.resolve([{ id: 3 }])
        await current
        second.reject(new Error('obsolete'))
        await obsolete
        expect(page.menuList.value).toEqual([{ id: 3 }])
        expect(page.loading.value).toBe(false)

        fetchList.mockRejectedValueOnce(new Error('latest'))
        await page.getList()
        expect(page.menuList.value).toEqual([])
        expect(page.loading.value).toBe(false)
    })

    it('旧查询已排队的帧不能继续追加或覆盖新菜单，当前查询仍可渲染全部分块', async () => {
        const page = useMenuList()
        const frames: FrameRequestCallback[] = []
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
        const oldRows = Array.from({ length: 62 }, (_, id) => ({ id }))
        const newRows = Array.from({ length: 31 }, (_, i) => ({ id: 100 + i }))
        fetchList.mockResolvedValueOnce(oldRows).mockResolvedValueOnce(newRows)
        const older = page.getList({ status: 1 })
        await flushPromises()
        expect(page.menuList.value).toEqual(oldRows.slice(0, 30))
        const current = page.getList({ status: 0 })
        await flushPromises()
        frames.shift()!(0)
        await flushPromises()
        expect(page.menuList.value).toEqual(newRows.slice(0, 30))
        expect(page.loading.value).toBe(true)
        expect(frames).toHaveLength(1)
        frames.shift()!(1)
        await Promise.all([older, current])
        expect(page.menuList.value).toEqual(newRows)
        expect(page.loading.value).toBe(false)
    })
})
