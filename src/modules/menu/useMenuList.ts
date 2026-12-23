import { nextTick, onScopeDispose, shallowRef } from 'vue'
import { Logger } from '@/utils/logger'
import { getMenuList } from '@/api/permission'
import { extractListData } from '@/modules/shared/response'
import type { Menu } from '@/types/menu'

const PROGRESSIVE_CHUNK_SIZE = 30

export function useMenuList() {
    const loading = shallowRef(false)
    const menuList = shallowRef<Menu[]>([])
    let requestVersion = 0
    let appliedParams: Record<string, unknown> | undefined
    onScopeDispose(() => { requestVersion++ }, true)

    const setListProgressively = async (list: Menu[], version: number) => {
        menuList.value = list.slice(0, PROGRESSIVE_CHUNK_SIZE)
        if (list.length <= PROGRESSIVE_CHUNK_SIZE) return
        await nextTick()
        let cursor = PROGRESSIVE_CHUNK_SIZE
        while (cursor < list.length && version === requestVersion) {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
            if (version !== requestVersion) return
            cursor += PROGRESSIVE_CHUNK_SIZE
            menuList.value = list.slice(0, cursor)
        }
    }

    const getList = async (params?: Record<string, unknown>, refresh = false) => {
        const version = ++requestVersion
        appliedParams = params && { ...params }
        loading.value = true
        try {
            const response = await getMenuList(appliedParams, refresh)
            if (version !== requestVersion) return
            await setListProgressively(extractListData<Menu>(response), version)
        } catch (error) {
            if (version !== requestVersion) return
            menuList.value = []
            Logger.error('获取菜单列表失败:', error)
        } finally {
            if (version === requestVersion) loading.value = false
        }
    }

    // 保留首屏的渲染避让，等待期间已发起查询时不再覆盖该查询。
    const loadInitialList = async () => {
        if (requestVersion) return
        loading.value = true
        await nextTick()
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        if (!requestVersion) await getList()
    }

    return {
        loading,
        menuList,
        getList,
        loadInitialList,
        refreshList: () => getList(appliedParams),
    }
}
