import { defineStore } from 'pinia'
import { ref } from 'vue'

type RefreshGuard = () => boolean | Promise<boolean>

export const useRefreshStore = defineStore('refresh', () => {
    // ==================== State ====================
    /** 刷新键值，用于触发组件重新渲染 */
    const key = ref(0)

    /** 是否正在刷新 */
    const isRefreshing = ref(false)

    let beforeRefresh: RefreshGuard | undefined
    let confirming = false

    /** 当前页面可在重挂载前确认是否继续，离开时移除自己的确认函数。 */
    const registerGuard = (guard: RefreshGuard) => {
        beforeRefresh = guard
        return () => {
            if (beforeRefresh === guard) beforeRefresh = undefined
        }
    }

    /** 确认后更新刷新键值。等待期间离开原页面时取消这次刷新。 */
    const setKey = async () => {
        if (isRefreshing.value || confirming) return
        const guard = beforeRefresh
        confirming = true
        try {
            if (guard && (!(await guard()) || beforeRefresh !== guard)) return
            key.value += 1
        } finally {
            confirming = false
        }
    }

    return {
        key,
        isRefreshing,
        setKey,
        registerGuard,
    }
})
