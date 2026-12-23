import { describe, expect, it, vi } from 'vitest'
import { useClipboard } from '@/composables/useClipboard'

vi.mock('@/utils/logger', () => ({
    Logger: {
        error: vi.fn(),
    },
}))

describe('composables/useClipboard.ts', () => {
    it.each([true, false])('回退复制结束后恢复键盘焦点，复制结果 %s', async (success) => {
        const button = document.createElement('button')
        document.body.appendChild(button)
        button.focus()
        const original = Object.getOwnPropertyDescriptor(document, 'execCommand')
        Object.defineProperty(document, 'execCommand', { configurable: true, value: () => success })
        try {
            expect(await useClipboard().copyText('menu')).toBe(success)
            expect(document.activeElement).toBe(button)
        } finally {
            button.remove()
            if (original) Object.defineProperty(document, 'execCommand', original)
            else Reflect.deleteProperty(document, 'execCommand')
        }
    })

    it('fallback 复制抛错时也应移除临时 textarea', async () => {
        const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: undefined,
        })
        const originalExecCommand = document.execCommand
        Object.defineProperty(document, 'execCommand', {
            configurable: true,
            value: vi.fn(() => {
                throw new Error('boom')
            }),
        })

        const { copyText } = useClipboard()
        const result = await copyText('hello')

        expect(result).toBe(false)
        expect(document.querySelectorAll('textarea')).toHaveLength(0)

        Object.defineProperty(document, 'execCommand', {
            configurable: true,
            value: originalExecCommand,
        })
        if (clipboard) {
            Object.defineProperty(navigator, 'clipboard', clipboard)
        }
    })
})
