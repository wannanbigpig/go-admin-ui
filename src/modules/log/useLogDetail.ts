import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { WithId } from '@/types/common'
import { Logger } from '@/utils/logger'

export function useLogDetail<T extends WithId>(fetchDetail: (id: WithId['id']) => Promise<T>) {
    const showDetailDrawer = ref(false)
    const currentDetail = shallowRef<T | null>(null)
    const detailLoading = ref(false)
    const failedId = ref<WithId['id'] | null>(null)
    let version = 0

    const resetDetail = () => {
        version++
        currentDetail.value = null
        failedId.value = null
        detailLoading.value = false
    }
    watch(showDetailDrawer, (visible) => {
        if (!visible) resetDetail()
    }, { flush: 'sync' })
    onScopeDispose(resetDetail, true)

    const openDetailDrawer = async ({ id }: WithId) => {
        resetDetail()
        const request = version
        showDetailDrawer.value = true
        detailLoading.value = true
        try {
            const detail = await fetchDetail(id)
            if (request !== version) return
            if (String(detail.id) !== String(id)) throw new Error('Unexpected log detail ID')
            currentDetail.value = detail
        } catch (error) {
            if (request !== version) return
            failedId.value = id
            Logger.error('获取日志详情失败:', error)
        } finally {
            if (request === version) detailLoading.value = false
        }
    }

    const retryDetail = async () => {
        if (failedId.value !== null) await openDetailDrawer({ id: failedId.value })
    }

    return {
        showDetailDrawer,
        currentDetail,
        detailLoading,
        detailFailed: computed(() => failedId.value !== null),
        openDetailDrawer,
        retryDetail,
    }
}
