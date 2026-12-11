import axios from 'axios'

/**
 * 环境敏感日志工具
 *
 * 根据当前环境自动调整日志输出行为：
 * - development: 输出所有日志
 * - production: 仅输出 error 级别日志
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

interface LoggerConfig {
    /** 是否启用日志 */
    enabled: boolean
    /** 是否输出 debug 日志 */
    debugEnabled: boolean
    /** 是否输出 info 日志 */
    infoEnabled: boolean
    /** 是否输出 warn 日志 */
    warnEnabled: boolean
    /** 是否输出 error 日志 */
    errorEnabled: boolean
}

/**
 * 根据环境创建日志配置
 */
function createLoggerConfig(): LoggerConfig {
    const isProduction = import.meta.env.PROD

    return {
        enabled: true,
        debugEnabled: !isProduction,
        infoEnabled: !isProduction,
        warnEnabled: !isProduction,
        errorEnabled: true, // 生产环境也输出错误日志
    }
}

const config = createLoggerConfig()

interface LogSnapshotContext {
    ancestors: WeakSet<object>
    redacted: boolean
}

function snapshotLogValue(value: unknown, context: LogSnapshotContext, depth: number): unknown {
    if (value === null || typeof value !== 'object') return value
    if (axios.isAxiosError<{ request_id?: unknown }>(value)) {
        context.redacted = true
        const status = value.response?.status ?? value.status
        const requestId = value.response?.data?.request_id
        // AxiosError 持有完整请求和响应，只复制定位故障需要的字段。
        return {
            name: 'AxiosError',
            ...(value.code && /^[A-Z][A-Z0-9_]{0,39}$/.test(value.code) ? { code: value.code } : {}),
            ...(typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599 ? { status } : {}),
            ...(typeof requestId === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId) ? { request_id: requestId } : {}),
        }
    }

    const isError = value instanceof Error
    const isArray = Array.isArray(value)
    const prototype = Object.getPrototypeOf(value)
    if (!isError && !isArray && prototype !== Object.prototype && prototype !== null) return value
    if (context.ancestors.has(value)) return '[Circular]'
    if (depth >= 12) {
        context.redacted = true
        return '[日志对象超出可检查深度]'
    }

    context.ancestors.add(value)
    try {
        if (isArray) return value.map((item) => snapshotLogValue(item, context, depth + 1))

        // 只读取数据属性，避免在日志处理中运行 getter。
        const ownFields = Object.fromEntries(
            Object.entries(Object.getOwnPropertyDescriptors(value))
                .filter(([, descriptor]) => descriptor.enumerable && 'value' in descriptor)
                .map(([key, descriptor]) => [key, snapshotLogValue(descriptor.value, context, depth + 1)])
        )
        if (!isError) return ownFields

        return {
            ...ownFields,
            name: value.name,
            message: value.message,
            stack: value.stack,
            ...(Object.hasOwn(value, 'cause') ? { cause: snapshotLogValue(value.cause, context, depth + 1) } : {}),
            ...(value instanceof AggregateError ? { errors: snapshotLogValue(value.errors, context, depth + 1) } : {}),
        }
    } finally {
        context.ancestors.delete(value)
    }
}

function createLogSnapshot(value: unknown) {
    const context: LogSnapshotContext = { ancestors: new WeakSet(), redacted: false }
    try {
        const snapshot = snapshotLogValue(value, context, 0)
        return { value: context.redacted ? snapshot : value, redacted: context.redacted }
    } catch {
        return { value: '[日志详情无法安全读取]', redacted: true }
    }
}

export function sanitizeLogValue(value: unknown): unknown {
    return createLogSnapshot(value).value
}

/**
 * 日志工具类
 */
export const Logger = {
    /**
     * Debug 级别日志
     * 仅在开发环境输出
     */
    debug(message?: unknown, ...optionalParams: unknown[]): void {
        if (config.enabled && config.debugEnabled) {
            globalThis.console.debug('[DEBUG]', sanitizeLogValue(message), ...optionalParams.map(sanitizeLogValue))
        }
    },

    /**
     * Info 级别日志
     * 仅在开发环境输出
     */
    info(message?: unknown, ...optionalParams: unknown[]): void {
        if (config.enabled && config.infoEnabled) {
            globalThis.console.info('[INFO]', sanitizeLogValue(message), ...optionalParams.map(sanitizeLogValue))
        }
    },

    /**
     * Warn 级别日志
     * 仅在开发环境输出
     */
    warn(message?: unknown, ...optionalParams: unknown[]): void {
        if (config.enabled && config.warnEnabled) {
            globalThis.console.warn('[WARN]', sanitizeLogValue(message), ...optionalParams.map(sanitizeLogValue))
        }
    },

    /**
     * Error 级别日志
     * 所有环境都输出
     */
    error(message?: unknown, ...optionalParams: unknown[]): void {
        if (config.enabled && config.errorEnabled) {
            globalThis.console.error('[ERROR]', sanitizeLogValue(message), ...optionalParams.map(sanitizeLogValue))
        }
    },
}

/**
 * 全局错误拦截器
 * 捕获 Vue 应用未处理的错误
 */
export function setupGlobalErrorHandlers(): void {
    // 过滤控制台警告（例如 Vue3 的 Suspense 实验性警告）
    const originalWarn = globalThis.console.warn
    globalThis.console.warn = (...args: unknown[]) => {
        const msg = args[0]
        if (typeof msg === 'string' && msg.includes('<Suspense> is an experimental feature')) {
            return
        }
        originalWarn.apply(globalThis.console, args)
    }

    // 捕获未处理的 Promise rejection
    window.addEventListener('unhandledrejection', (event) => {
        const log = createLogSnapshot(event.reason)
        // 防止浏览器再次打印包含原始请求的拒绝原因。
        if (log.redacted) event.preventDefault()
        Logger.error('[全局错误] 未处理的 Promise rejection:', log.value)
    })

    // 捕获全局 JavaScript 错误
    window.addEventListener('error', (event) => {
        const log = createLogSnapshot(event.error)
        if (log.redacted) {
            event.preventDefault()
            Logger.error('[全局错误] JavaScript 错误:', log.value)
            return
        }

        // 忽略 Element Plus 等组件频繁触发的无害 ResizeObserver 错误
        const msg = event.message || ''
        if (msg.includes('ResizeObserver loop limit exceeded') || msg.includes('ResizeObserver loop completed with undelivered notifications.')) {
            // 阻止浏览器向控制台输出未捕获的错误
            event.preventDefault()
            return
        }

        Logger.error('[全局错误] JavaScript 错误:', {
            message: event.message,
            filename: event.filename,
            lineno: event.lineno,
            colno: event.colno,
        })
    })
}

export default Logger
