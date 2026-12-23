import { ref, watch, type WatchSource } from 'vue'

/** 按元素宽度切换布局，适用于侧栏、抽屉和 KeepAlive 中可用宽度会变化的组件。 */
export function useCompactWidth(target: WatchSource<HTMLElement | null | undefined>, breakpoint: number) {
    const compact = ref(false)

    watch(
        target,
        (element, _, onCleanup) => {
            if (!element) return
            if (element.clientWidth > 0) compact.value = element.clientWidth < breakpoint
            if (typeof ResizeObserver === 'undefined') return

            let frame: number | undefined
            const observer = new ResizeObserver(([entry]) => {
                if (frame !== undefined) {
                    cancelAnimationFrame(frame)
                    frame = undefined
                }
                const width = entry.contentRect.width
                // 忽略隐藏的 Tab。跨断点时下一帧再修改高度，避免在观察回调中反复触发布局。
                const next = width < breakpoint
                if (width > 0 && compact.value !== next) {
                    frame = requestAnimationFrame(() => {
                        compact.value = next
                        frame = undefined
                    })
                }
            })
            observer.observe(element)
            onCleanup(() => {
                observer.disconnect()
                if (frame !== undefined) cancelAnimationFrame(frame)
            })
        },
        { immediate: true, flush: 'post' }
    )

    return compact
}
