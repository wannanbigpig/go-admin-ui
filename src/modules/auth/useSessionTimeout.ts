import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { reportActivity } from '@/api/auth'
import { resolveBaseURL } from '@/utils/env'
import { Logger } from '@/utils/logger'
import type { SessionTiming } from '@/types/auth'

const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'touchmove'] as const

export function useSessionTimeout() {
    const auth = useAuthStore()
    const route = useRoute()
    const remaining = ref(0)
    const pending = ref(false)
    const dismissed = ref(false)
    const timing = computed(() => auth.sessionTiming)
    const absolute = computed(() => !!timing.value && timing.value.session_expires_at <= timing.value.idle_expires_at)
    const warning = computed(() => !dismissed.value && remaining.value > 0 && remaining.value <= (timing.value?.warning_seconds || 0))
    const channel = typeof window.BroadcastChannel === 'function' ? new window.BroadcastChannel('admin-activity:' + resolveBaseURL()) : null
    let timer: ReturnType<typeof setTimeout> | undefined
    let clockOffset = 0
    let lastReport = 0

    // 用截止时间而非定时器执行次数计算剩余时间，休眠恢复时先检查再处理输入。
    function check() {
        clearTimeout(timer)
        const state = timing.value
        if (!state) {
            remaining.value = 0
            return false
        }
        const deadline = Math.min(state.session_expires_at, state.idle_expires_at)
        remaining.value = Math.max(0, deadline - Math.floor((Date.now() + clockOffset) / 1000))
        if (!remaining.value) {
            // 服务端已按截止时间拒绝访问。避免旧标签页用共享 Cookie 注销另一场登录。
            auth.leaveSession(route.fullPath)
            return false
        }
        const untilWarning = remaining.value - state.warning_seconds
        timer = setTimeout(check, 1000 * (untilWarning > 0 ? Math.min(untilWarning, 60) : 1))
        return true
    }

    watch(
        timing,
        (state, previous) => {
            if (state?.session_id !== previous?.session_id) {
                dismissed.value = false
                pending.value = false
                lastReport = 0
                if (state) clockOffset = state.server_time * 1000 - Date.now()
            } else if (state) {
                // 同一会话收到延迟消息时，不能将估计的服务端时间向后拨。
                clockOffset = Math.max(clockOffset, state.server_time * 1000 - Date.now())
            }
            check()
        },
        { immediate: true, flush: 'sync' }
    )

    function accept(next: SessionTiming) {
        const current = timing.value
        if (!current || next.session_id !== current.session_id || next.idle_expires_at < current.idle_expires_at || next.server_time < current.server_time) return
        auth.sessionTiming = next
        lastReport = Date.now()
    }

    if (channel) {
        channel.onmessage = ({ data }: MessageEvent<SessionTiming>) => accept(data)
    }

    async function resume() {
        const state = timing.value
        if (!state || pending.value || !check()) return
        if (absolute.value) {
            dismissed.value = true
            return
        }
        const version = auth.sessionVersion
        pending.value = true
        lastReport = Date.now()
        try {
            const next = await reportActivity()
            if (auth.sessionVersion !== version || next.session_id !== state.session_id) return
            accept(next)
            channel?.postMessage(next)
        } catch (error) {
            Logger.warn('上报用户操作失败', error)
        } finally {
            if (auth.sessionVersion === version) pending.value = false
        }
    }

    function interact(event: Event) {
        const state = timing.value
        if (!state || !event.isTrusted || document.hidden || warning.value || absolute.value || pending.value) return
        // 短时限配置也要有足够的上报机会。心跳、页面恢复和自动续期不触发上报。
        if (Date.now() - lastReport >= Math.min(60000, state.access_seconds * 250)) void resume()
    }

    onMounted(() => {
        for (const name of events) window.addEventListener(name, interact, { passive: true, capture: true })
        document.addEventListener('visibilitychange', check)
        window.addEventListener('pageshow', check)
        window.addEventListener('focus', check)
    })
    onUnmounted(() => {
        clearTimeout(timer)
        channel?.close()
        for (const name of events) window.removeEventListener(name, interact, true)
        document.removeEventListener('visibilitychange', check)
        window.removeEventListener('pageshow', check)
        window.removeEventListener('focus', check)
    })

    return { remaining, warning, absolute, pending, resume, logout: () => auth.logout(route.fullPath) }
}
