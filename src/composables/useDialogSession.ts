import { onScopeDispose, watch, type Ref } from 'vue'

/** 关闭后即使同步重开同一条记录，之前的校验、加载和提交也不能操作新表单。 */
export function useDialogSession(visible: Readonly<Ref<boolean>>) {
    let version = 0
    const invalidate = () => {
        version++
    }
    watch(visible, invalidate, { flush: 'sync' })
    onScopeDispose(invalidate, true)

    return function captureSession() {
        const current = version
        return () => current === version
    }
}
