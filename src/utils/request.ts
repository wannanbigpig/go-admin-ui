import axios, { type AxiosRequestConfig, type AxiosResponse, type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { useSettingStore } from '@/stores/setting'
import type { ApiResponse } from '@/types/common'
import { MESSAGE_ERROR_DURATION, REQUEST_TIMEOUT } from '@/modules/shared/constants'
import { Logger } from '@/utils/logger'
import { DEFAULT_LOCALE, translate } from '@/locales'
import { resolveBaseURL } from '@/utils/env'
import { isAuthExpiredError } from '@/modules/auth/error'
import { ErrorCode } from '@/constants/errorCodes'

declare module 'axios' {
    interface AxiosRequestConfig {
        /** 401 处理模式：'credential' 表示登录凭证失败，'refresh' 表示刷新接口自身，'session' 表示会话失效（默认） */
        authErrorMode?: 'credential' | 'refresh' | 'session'
        /** 跳过 Authorization 头注入 */
        _skipAuth?: boolean
        /** 401 刷新后重放标记 */
        _retry?: boolean
        /** 请求发起时的认证会话代次，用于阻止旧账号响应在新会话中刷新和重放 */
        _authSessionVersion?: number
        /** 静默错误提示 */
        silent?: boolean
        /** 指定静默业务码 */
        silentCodes?: number[]
        /** 文件下载的 2xx 响应直接返回 Blob，包括合法 JSON 文件。 */
        rawBlob?: boolean
    }
}

const LANGUAGE_HEADER = 'Accept-Language'
const REQUESTED_WITH_HEADER = 'X-Requested-With'
const REQUESTED_WITH_VALUE = 'XMLHttpRequest'

/**
 * 静默业务码：响应 code 命中后不弹 ElMessage，由业务侧自行处理。
 * - LocalStorageMultipartUnsupported：本地存储不支持分片上传，业务侧根据需要自动降级
 */
export const SILENT_BUSINESS_CODES = [ErrorCode.LocalStorageMultipartUnsupported] as const

// ==================== 创建 axios 实例 ====================
/**
 * 创建 axios 实例
 * baseURL = VITE_BASE_URL + VITE_BASE_API
 */
const service = axios.create({
    baseURL: resolveBaseURL(),
    timeout: REQUEST_TIMEOUT,
    withCredentials: true,
})

let refreshTask: { sessionVersion: number; promise: Promise<string> } | null = null

const isJsonContentType = (contentType: unknown) => {
    return typeof contentType === 'string' && contentType.toLowerCase().includes('application/json')
}

const parseBlobJson = async (response: AxiosResponse<unknown>) => {
    const contentType = response.headers?.['content-type']
    if (!(response.data instanceof Blob) || !isJsonContentType(contentType)) {
        return null
    }
    try {
        const parsed: unknown = JSON.parse(await response.data.text())
        return isApiPayload(parsed) ? parsed : null
    } catch (error) {
        Logger.error('解析 Blob JSON 响应失败:', error)
        return null
    }
}

const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export const normalizeApiData = (data: unknown): unknown => {
    if (!isPlainRecord(data)) return data

    if ('result' in data) {
        return data.result
    }

    if (Array.isArray(data.data) && ('total' in data || 'current_page' in data || 'per_page' in data)) {
        return {
            list: data.data,
            total: Number(data.total ?? 0),
            page: Number(data.current_page ?? data.page ?? 1),
            pageSize: Number(data.per_page ?? data.pageSize ?? 10),
            ...(data.last_page !== undefined ? { last_page: Number(data.last_page) } : {}),
            ...(data.summary !== undefined ? { summary: data.summary } : {}),
        }
    }

    return data
}

/**
 * 判断值是否为 `{ code, msg, data }` 形态的 API payload
 */
export const isApiPayload = (value: unknown): value is ApiResponse => {
    return value !== null && typeof value === 'object' && 'code' in value && 'msg' in value && typeof value.code === 'number' && typeof value.msg === 'string'
}

const shouldSuppressApiErrorMessage = (config: AxiosRequestConfig | undefined, code: number) => {
    return Boolean(config?.silent || (Array.isArray(config?.silentCodes) && config.silentCodes.includes(code)) || SILENT_BUSINESS_CODES.some((silentCode) => silentCode === code))
}

const showApiErrorMessage = (payload: ApiResponse, config?: AxiosRequestConfig) => {
    if (shouldSuppressApiErrorMessage(config, payload.code)) return
    ElMessage({
        message: payload.msg || translate('request.failed'),
        type: 'error',
    })
}

const parseRetryAfterSeconds = (value: unknown): number | undefined => {
    if (typeof value !== 'string') return undefined

    const header = value.trim()
    if (/^\d+$/.test(header)) {
        const seconds = Number(header)
        return Number.isSafeInteger(seconds) ? seconds : undefined
    }

    // HTTP-date 以星期名称开头，避免 Date.parse 把非法秒数当成年份。
    if (!/^[A-Za-z]{3}/.test(header)) return undefined
    const retryAt = Date.parse(header)
    if (!Number.isFinite(retryAt)) return undefined
    return Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))
}

const isMockEnabled = () => {
    return import.meta.env.DEV && (import.meta.env.VITE_ENABLE_MOCK === 'true' || import.meta.env.VITE_ENABLE_MOCK_FALLBACK === 'true')
}

const tryGetMock = async (url: string, method: string, dataOrParams: unknown) => {
    if (!import.meta.env.DEV) return { matched: false } as const
    if (!isMockEnabled()) return { matched: false } as const

    try {
        const { getMockFallback } = await import('@/mock')
        return getMockFallback(url, method, dataOrParams)
    } catch (e) {
        Logger.error('[Mock] error loading mock module:', e)
    }

    return { matched: false } as const
}

const handleApiResponse = async (payload: ApiResponse, config?: InternalAxiosRequestConfig): Promise<unknown> => {
    if (payload.code === 0) return normalizeApiData(payload.data)

    if (payload.code === 401 && config?.authErrorMode !== 'credential') {
        return retryAfterRefresh(config, payload)
    }

    showApiErrorMessage(payload, config)
    return Promise.reject(payload)
}

const isRefreshRequest = (config?: AxiosRequestConfig) => {
    return config?.authErrorMode === 'refresh' || String(config?.url || '').includes('/auth/refresh')
}

const markSessionExpired = () => {
    const authStore = useAuthStore()
    authStore.resetAuthStore()
    authStore.handleTokenExpired()
}

/**
 * access token 续期入口。
 *
 * 关键约束：
 * - 多个业务请求同时 401 时共享同一个 refreshPromise，避免并发轮换 refresh token。
 * - 后端明确返回认证失效且当前会话没有更新的可用令牌时，才清登录态。
 * - 网络错误、超时、5xx 只让当前请求失败，保留本地状态，用户下次操作可重新尝试刷新。
 */
const refreshAccessTokenOnce = async () => {
    const authStore = useAuthStore()
    const sessionVersion = authStore.sessionVersion
    if (!refreshTask || refreshTask.sessionVersion !== sessionVersion) {
        const tokenBeforeRefresh = authStore.access_token
        const promise = authStore
            .refreshAccessToken()
            .catch((error) => {
                if (isAuthExpiredError(error) && authStore.sessionVersion === sessionVersion) {
                    // 其他标签页可能在刷新请求返回前完成了同一会话的续期。
                    const currentToken = authStore.token
                    if (currentToken && currentToken !== tokenBeforeRefresh) return currentToken
                    markSessionExpired()
                }
                throw error
            })
            .finally(() => {
                if (refreshTask?.promise === promise) {
                    refreshTask = null
                }
            })
        refreshTask = { sessionVersion, promise }
    }
    return refreshTask.promise
}

const retryAfterRefresh = async (config: InternalAxiosRequestConfig | undefined, rejectPayload: unknown) => {
    if (!config) {
        markSessionExpired()
        return Promise.reject(rejectPayload)
    }
    if (config.authErrorMode === 'credential' || isRefreshRequest(config)) {
        return Promise.reject(rejectPayload)
    }

    const authStore = useAuthStore()
    const requestSessionVersion = config._authSessionVersion ?? authStore.sessionVersion
    if (authStore.sessionVersion !== requestSessionVersion) {
        return Promise.reject(new Error('认证会话已变化，已取消旧会话请求重放'))
    }
    const latestToken = authStore.access_token
    const authorization = axios.AxiosHeaders.from(config.headers).get('Authorization')
    const tokenWasReplaced = config._authSessionVersion !== undefined && Boolean(latestToken) && authorization !== `Bearer ${latestToken}`
    if (config._retry) {
        // 每个请求最多重放一次，令牌已更新时迟到的失败不影响当前登录态。
        if (!tokenWasReplaced) markSessionExpired()
        return Promise.reject(rejectPayload)
    }
    // 首次请求使用的令牌已被轮换时，直接用当前可用令牌重放。
    const nextToken = (tokenWasReplaced && authStore.token) || (await refreshAccessTokenOnce())
    if (authStore.sessionVersion !== requestSessionVersion) {
        return Promise.reject(new Error('认证会话已变化，已取消旧会话请求重放'))
    }
    const retryConfig = {
        ...config,
        _retry: true,
        _authSessionVersion: requestSessionVersion,
        headers: axios.AxiosHeaders.concat(config.headers).set('Authorization', `Bearer ${nextToken}`, true),
    }
    return service.request<unknown, unknown>(retryConfig)
}

// ==================== 请求拦截器 ====================
/**
 * 请求拦截器
 * - 自动添加 Authorization token
 * - 设置默认 Content-Type 为 application/json（FormData 除外）
 */
service.interceptors.request.use(
    (config) => {
        const authStore = useAuthStore()
        // Axios 异步执行请求拦截器，重放进入发送链路时需要再次校验会话。
        if (config._retry && config._authSessionVersion !== authStore.sessionVersion) {
            throw new axios.CanceledError('认证会话已变化，已取消旧会话请求重放')
        }
        const settingStore = useSettingStore()
        config.headers = axios.AxiosHeaders.from(config.headers)
        // 后端不传语言头时默认中文，这里显式携带当前前端语言。
        config.headers[LANGUAGE_HEADER] = settingStore.locale || DEFAULT_LOCALE
        config.headers[REQUESTED_WITH_HEADER] = REQUESTED_WITH_VALUE
        // 添加认证 token（_skipAuth 标记的请求跳过）
        if (!config._skipAuth) {
            config._authSessionVersion = authStore.sessionVersion
            const token = authStore.token
            if (token) {
                config.headers.set('Authorization', `Bearer ${token}`, true)
            } else {
                config.headers.delete('Authorization')
            }
        } else {
            delete config._authSessionVersion
            config.headers.delete('Authorization')
        }
        // 仅在没有手动设置时才默认使用 application/json
        if (!config.headers['Content-Type'] && !(config.data instanceof FormData)) {
            config.headers['Content-Type'] = 'application/json'
        }
        return config
    },
    (error) => {
        Logger.error('请求拦截器错误:', error)
        return Promise.reject(error)
    }
)

// ==================== 响应拦截器 ====================
/**
 * 响应拦截器
 * - access token 失效后调用 /auth/refresh，并用新 token 重放原请求
 * - 统一处理业务错误码
 * - 处理网络错误
 */
// Axios 默认约束拦截器原样返回 AxiosResponse。只有本实例的最后一层负责解包，
// 解包后的数据在进入具体 API 泛型边界前保持 unknown，重放同样经过此拦截器。
const responseInterceptors = service.interceptors.response as {
    use(onSuccess: (response: AxiosResponse<ApiResponse | Blob>) => unknown, onError: (error: AxiosError<unknown>) => unknown): number
}

responseInterceptors.use(
    async (response) => {
        if (response.status === 204) return undefined

        if (response.config?.responseType === 'blob' || response.data instanceof Blob) {
            const jsonPayload = response.config?.rawBlob ? null : await parseBlobJson(response)
            return jsonPayload ? handleApiResponse(jsonPayload, response.config) : response.data
        }

        return handleApiResponse(response.data, response.config)
    },
    async (error) => {
        if (axios.isCancel(error)) return Promise.reject(error)

        const response = error.response
        const config = error.config ?? response?.config
        const payload = response && (isApiPayload(response.data) ? response.data : await parseBlobJson(response))

        // 网关也可能返回 HTML 或空响应，HTTP 401 仍按原请求的认证模式处理。
        if (response?.status === 401) {
            if (payload) return handleApiResponse(payload, config)
            if (config?.authErrorMode === 'credential') {
                // 登录凭证失败：不触发过期弹窗，直接拒绝
                return Promise.reject(response.data ?? error)
            }
            return retryAfterRefresh(config, response.data ?? error)
        }

        if (response?.status === 429) {
            const silent = payload ? shouldSuppressApiErrorMessage(config, payload.code) : config?.silent
            if (!silent) {
                const seconds = parseRetryAfterSeconds(response.headers?.['retry-after'])
                ElMessage({
                    message: seconds ? translate('request.rateLimitedWithRetryAfter', { seconds }) : translate('request.rateLimited'),
                    type: 'warning',
                    grouping: true,
                })
            }
            return Promise.reject(payload ?? error)
        }

        // 如果响应体是 API payload（{ code, msg, data }），走 handleApiResponse 统一处理
        if (payload) return handleApiResponse(payload, config)

        // 静默请求仍向调用方拒绝，但不由全局层重复提示传输或网关错误。
        if (config?.silent) {
            return Promise.reject(error)
        }

        // 处理网络错误
        if (!error.response && (error.message === 'Network Error' || error.message.includes('ECONNREFUSED'))) {
            ElMessage({
                message: translate('request.networkError'),
                type: 'error',
                duration: MESSAGE_ERROR_DURATION,
            })
            return Promise.reject(error)
        }

        // 处理请求超时
        if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
            ElMessage({
                message: translate('request.timeout'),
                type: 'error',
                duration: MESSAGE_ERROR_DURATION,
            })
            return Promise.reject(error)
        }

        // 处理其他错误（非 API payload）
        const data = error.response?.data
        let responseMsg: string | undefined
        if (typeof data === 'string') {
            responseMsg = data
        } else if (data && typeof data === 'object' && 'msg' in data) {
            const msgVal = data.msg
            if (typeof msgVal === 'string') {
                responseMsg = msgVal
            }
        }
        const errorMessage = responseMsg || error.message || translate('request.failed')
        ElMessage({
            message: errorMessage,
            type: 'error',
            duration: MESSAGE_ERROR_DURATION,
        })

        return Promise.reject(error)
    }
)

// ==================== 请求方法封装 ====================
/** 原始文件响应有独立返回类型，不能用业务泛型覆盖 204 的 undefined。 */
export type BusinessRequestConfig = AxiosRequestConfig & { rawBlob?: false }

/**
 * 通用请求方法
 * @param {string} url - 请求地址
 * @param {string} method - HTTP 方法（GET、POST、PUT、DELETE 等）
 * @param {AxiosRequestConfig} options - 请求配置选项（data、params、headers 等）
 * @returns {Promise<T>} 业务数据 Promise (ApiResponse.data)
 */
export function request(url: string, method: string, options: AxiosRequestConfig & { responseType: 'blob'; rawBlob: true }): Promise<Blob | undefined>
export function request<T = unknown>(url: string, method: string, options?: BusinessRequestConfig): Promise<T>
export async function request(url: string, method: string, options: AxiosRequestConfig = {}): Promise<unknown> {
    if (isMockEnabled()) {
        const targetMethod = (method || 'GET').toUpperCase()
        const fallback = await tryGetMock(url, targetMethod, options.data ?? options.params)
        if (fallback.matched) {
            if ('error' in fallback && fallback.error) {
                const mockErr: ApiResponse = {
                    code: 500,
                    msg: `Mock handler 执行出错: [${targetMethod}] ${url} - ${fallback.error.message}`,
                    data: null,
                }
                ElMessage({
                    message: mockErr.msg,
                    type: 'error',
                    duration: MESSAGE_ERROR_DURATION,
                })
                return Promise.reject(mockErr)
            }
            if ('response' in fallback && fallback.response) {
                if (options.responseType === 'blob') {
                    const resData = fallback.response.data
                    if (resData instanceof Blob) {
                        return resData
                    }
                    return new Blob([JSON.stringify(resData)], { type: 'application/json' })
                }
                return fallback.response.data
            }
        }
        const mockErr: ApiResponse = {
            code: 404,
            msg: `未找到 Mock 接口匹配规则: [${targetMethod}] ${url}`,
            data: null,
        }
        ElMessage({
            message: mockErr.msg,
            type: 'error',
            duration: MESSAGE_ERROR_DURATION,
        })
        return Promise.reject(mockErr)
    }

    return service.request<unknown, unknown>({
        url,
        method: method.toUpperCase(),
        ...options,
    })
}

/** 文件读取必须得到 Blob，零字节文件合法，204 则不能交给预览或下载。 */
export async function requestFileBlob(url: string, options: { params?: Record<string, unknown>; signal?: AbortSignal; silent?: boolean } = {}): Promise<Blob> {
    const file = await request(url, 'GET', { ...options, responseType: 'blob', rawBlob: true })
    if (file instanceof Blob) return file
    const message = translate('request.fileUnavailable')
    if (!options.silent) ElMessage({ message, type: 'error' })
    throw new Error(message)
}

const isEmptyQueryValue = (value: unknown) => {
    if (value === null || value === undefined) return true
    if (typeof value === 'string') return value.trim() === ''
    if (Array.isArray(value)) return value.length === 0
    return false
}

const sanitizeQueryParams = (params?: Record<string, unknown>) => {
    if (!params) return undefined

    const nextParams = Object.fromEntries(Object.entries(params).filter(([, value]) => !isEmptyQueryValue(value)))
    return Object.keys(nextParams).length > 0 ? nextParams : undefined
}

/**
 * GET 请求
 * @param {string} url - 请求地址
 * @param {Object} params - 查询参数
 * @returns {Promise<T>} 请求 Promise
 */
export const get = <T = unknown>(url: string, params?: Record<string, unknown>): Promise<T> => request<T>(url, 'GET', { params: sanitizeQueryParams(params) })

/**
 * POST 请求
 * @param {string} url - 请求地址
 * @param {Object} data - 请求体数据
 * @returns {Promise<T>} 请求 Promise
 */
export const post = <T = unknown>(url: string, data?: unknown): Promise<T> => request<T>(url, 'POST', { data })

/**
 * 文件上传方法（支持单文件/多文件上传）
 * @param {string} url - 上传接口路径
 * @param {File|File[]} files - 单个 File 对象或 File 数组
 * @param {Object} extra - 额外附带的字段（可选）
 * @returns {Promise<T>} 上传请求 Promise
 */
export const upload = <T = unknown>(url: string, files: File | File[], extra: Record<string, unknown> = {}, options: BusinessRequestConfig = {}): Promise<T> => {
    const formData = new FormData()

    // 处理多文件上传
    if (Array.isArray(files)) {
        files.forEach((file) => {
            formData.append('files', file)
        })
    } else {
        // 单文件上传
        formData.append('files', files)
    }

    // 添加额外参数
    Object.entries(extra).forEach(([key, value]) => {
        formData.append(key, value instanceof Blob ? value : String(value))
    })

    return request<T>(url, 'POST', {
        timeout: 0,
        ...options,
        data: formData,
    })
}

export default service
