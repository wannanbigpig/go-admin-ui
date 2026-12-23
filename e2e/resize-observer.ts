import type { Page } from '@playwright/test'

// 应用日志会忽略此类错误，直接从浏览器的原始事件验证布局。
export function collectResizeErrors(page: Page) {
    return page.evaluateHandle(() => {
        const errors: string[] = []
        window.addEventListener('error', ({ message }) => {
            if (message.startsWith('ResizeObserver loop')) errors.push(message)
        })
        return errors
    })
}
