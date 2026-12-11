import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { Logger, setupGlobalErrorHandlers } from '@/utils/logger'

// 保存原始 console 方法
const originalConsole = {
    debug: console.debug,
    info: console.info,
    warn: console.warn,
    error: console.error,
}

describe('logger.ts', () => {
    beforeEach(() => {
        // 重置所有 mock
        vi.clearAllMocks()
    })

    afterEach(() => {
        vi.restoreAllMocks()
        // 恢复原始 console 方法
        console.debug = originalConsole.debug
        console.info = originalConsole.info
        console.warn = originalConsole.warn
        console.error = originalConsole.error
    })

    describe('Logger', () => {
        it('debug 方法应该调用 console.debug', () => {
            console.debug = vi.fn()
            Logger.debug('test message')
            expect(console.debug).toHaveBeenCalledWith('[DEBUG]', 'test message')
        })

        it('info 方法应该调用 console.info', () => {
            console.info = vi.fn()
            Logger.info('test message')
            expect(console.info).toHaveBeenCalledWith('[INFO]', 'test message')
        })

        it('warn 方法应该调用 console.warn', () => {
            console.warn = vi.fn()
            Logger.warn('test message')
            expect(console.warn).toHaveBeenCalledWith('[WARN]', 'test message')
        })

        it('error 方法应该调用 console.error', () => {
            console.error = vi.fn()
            Logger.error('test message')
            expect(console.error).toHaveBeenCalledWith('[ERROR]', 'test message')
        })

        it('应该支持多个参数', () => {
            console.debug = vi.fn()
            Logger.debug('message', { key: 'value' }, [1, 2, 3])
            expect(console.debug).toHaveBeenCalledWith('[DEBUG]', 'message', { key: 'value' }, [1, 2, 3])
        })

        it.each(['debug', 'info', 'warn', 'error'] as const)('%s 仅输出 Axios 错误允许的诊断字段', (level) => {
            const output = vi.spyOn(console, level).mockImplementation(() => undefined)
            const requestConfig = { headers: new AxiosHeaders({ 'X-Example': 'metadata' }), data: 'sample body' }
            const error = new AxiosError(
                'sample transport detail',
                AxiosError.ERR_BAD_RESPONSE,
                requestConfig,
                { context: 'request' },
                {
                    data: { request_id: '00000000-0000-4000-8000-000000000001', result: 'sample response' },
                    status: 503,
                    statusText: 'Service Unavailable',
                    headers: {},
                    config: requestConfig,
                }
            )

            Logger[level](error)

            expect(output).toHaveBeenCalledWith(`[${level.toUpperCase()}]`, {
                name: 'AxiosError',
                code: 'ERR_BAD_RESPONSE',
                status: 503,
                request_id: '00000000-0000-4000-8000-000000000001',
            })
            expect(error.config).toBe(requestConfig)
        })

        it('保留普通诊断上下文并净化数组、包装错误和循环引用中的 Axios 错误', () => {
            const output = vi.spyOn(console, 'error').mockImplementation(() => undefined)
            const error = new AxiosError('sample transport detail', AxiosError.ERR_NETWORK)
            const summary = { name: 'AxiosError', code: 'ERR_NETWORK' }
            const details: { items: unknown[]; circular?: unknown } = { items: [error, new Error('wrapper', { cause: error })] }
            details.circular = details

            Logger.error('operation failed', details)

            expect(output).toHaveBeenCalledWith('[ERROR]', 'operation failed', {
                items: [summary, expect.objectContaining({ name: 'Error', message: 'wrapper', cause: summary })],
                circular: '[Circular]',
            })
        })

        it('普通诊断参数保留原始对象和错误实例', () => {
            const output = vi.spyOn(console, 'error').mockImplementation(() => undefined)
            const details = { at: new Date(2026, 0, 1), element: document.createElement('div'), error: new Error('ordinary error') }

            Logger.error('operation failed', details)

            expect(output.mock.calls[0]?.[2]).toBe(details)
        })

        it('诊断对象不可读取时输出固定提示', () => {
            const output = vi.spyOn(console, 'error').mockImplementation(() => undefined)
            const details = new Proxy(
                {},
                {
                    ownKeys: () => {
                        throw new Error('sample inspection failure')
                    },
                }
            )

            Logger.error('operation failed', details)

            expect(output).toHaveBeenCalledWith('[ERROR]', 'operation failed', '[日志详情无法安全读取]')
        })
    })

    describe('setupGlobalErrorHandlers', () => {
        it('应该设置 unhandledrejection 监听器', () => {
            const addEventListenerSpy = vi.spyOn(window, 'addEventListener')
            setupGlobalErrorHandlers()
            expect(addEventListenerSpy).toHaveBeenCalledWith('unhandledrejection', expect.any(Function))
        })

        it('应该设置 error 监听器', () => {
            const addEventListenerSpy = vi.spyOn(window, 'addEventListener')
            setupGlobalErrorHandlers()
            expect(addEventListenerSpy).toHaveBeenCalledWith('error', expect.any(Function))
        })

        it('全局拒绝的 Axios 错误只由净化后的日志输出', () => {
            const register = vi.spyOn(window, 'addEventListener').mockImplementation(() => undefined)
            const output = vi.spyOn(console, 'error').mockImplementation(() => undefined)
            setupGlobalErrorHandlers()
            const listener = register.mock.calls.find(([name]) => name === 'unhandledrejection')?.[1]
            if (typeof listener !== 'function') throw new Error('Missing rejection listener')
            const transport = Object.assign(new Event('unhandledrejection', { cancelable: true }), { reason: new AxiosError('sample transport detail', AxiosError.ERR_NETWORK) })
            const ordinary = Object.assign(new Event('unhandledrejection', { cancelable: true }), { reason: new Error('ordinary error') })

            listener(transport)
            listener(ordinary)

            expect(transport.defaultPrevented).toBe(true)
            expect(ordinary.defaultPrevented).toBe(false)
            expect(output).toHaveBeenCalledWith('[ERROR]', '[全局错误] 未处理的 Promise rejection:', { name: 'AxiosError', code: 'ERR_NETWORK' })
            expect(output).toHaveBeenCalledWith('[ERROR]', '[全局错误] 未处理的 Promise rejection:', expect.objectContaining({ name: 'Error', message: 'ordinary error' }))
        })

        it('普通 WindowError 保留位置诊断，Axios 错误仅输出净化快照', () => {
            const register = vi.spyOn(window, 'addEventListener').mockImplementation(() => undefined)
            const output = vi.spyOn(console, 'error').mockImplementation(() => undefined)
            setupGlobalErrorHandlers()
            const listener = register.mock.calls.find(([name]) => name === 'error')?.[1]
            if (typeof listener !== 'function') throw new Error('Missing error listener')
            const transport = new ErrorEvent('error', { cancelable: true, error: new AxiosError('sample transport detail', AxiosError.ERR_NETWORK), message: 'transport failure' })
            const ordinary = new ErrorEvent('error', { cancelable: true, message: 'ordinary error', filename: 'example.js', lineno: 5, colno: 10 })

            listener(transport)
            listener(ordinary)

            expect(transport.defaultPrevented).toBe(true)
            expect(ordinary.defaultPrevented).toBe(false)
            expect(output).toHaveBeenCalledWith('[ERROR]', '[全局错误] JavaScript 错误:', { name: 'AxiosError', code: 'ERR_NETWORK' })
            expect(output).toHaveBeenCalledWith('[ERROR]', '[全局错误] JavaScript 错误:', { message: 'ordinary error', filename: 'example.js', lineno: 5, colno: 10 })
        })
    })
})
