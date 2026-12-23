import type { FormInstance } from 'element-plus'
import { Logger } from '@/utils/logger'

// 面板切换或变宽时，让下拉列表跟随选择框在同一 DOM 子树内布局，避免跨层回写宽度触发 ResizeObserver 循环。
// fixed 让长列表可以越过面板的滚动边界。
export const panelSelectProps = { teleported: false, popperOptions: { strategy: 'fixed' } } as const

/**
 * 统一处理表单校验：
 * - 校验通过返回 true
 * - 校验失败（包括缺失 formRef）返回 false
 */
export async function validateFormSafely(formRef: FormInstance | undefined | null, formName: string): Promise<boolean> {
    if (!formRef) {
        Logger.warn(`[${formName}] 表单实例不存在，已跳过提交`)
        return false
    }

    try {
        return (await formRef.validate()) === true
    } catch (error) {
        // 校验失败属于预期分支，统一在此处收敛处理，避免业务层使用空 catch。
        Logger.warn(`[${formName}] 表单校验未通过`, error)
        return false
    }
}
