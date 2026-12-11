import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MESSAGE_ERROR_DURATION } from '@/modules/shared/constants'

const hoisted = vi.hoisted(() => {
    const mockAuthStore = {
        token: '',
        get access_token() {
            return this.token
        },
        sessionVersion: 0,
        updateToken: vi.fn(),
        handleTokenExpired: vi.fn(),
        resetAuthStore: vi.fn(),
        refreshAccessToken: vi.fn(),
    }
    const mockSettingStore = {
        locale: 'zh-CN',
    }

    const mockLogger = {
        error: vi.fn(),
        warn: vi.fn(),
        info: vi.fn(),
        debug: vi.fn(),
    }

    let requestOnFulfilled: ((config: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>) | undefined
    let requestOnRejected: ((error: unknown) => Promise<never>) | undefined
    let responseOnFulfilled: ((response: Record<string, unknown>) => unknown | Promise<unknown>) | undefined
    let responseOnRejected: ((error: unknown) => Promise<never>) | undefined

    const mockService = {
        interceptors: {
            request: {
                use: vi.fn((onFulfilled, onRejected) => {
                    requestOnFulfilled = onFulfilled
                    requestOnRejected = onRejected
                    return 0
                }),
            },
            response: {
                use: vi.fn((onFulfilled, onRejected) => {
                    responseOnFulfilled = onFulfilled
                    responseOnRejected = onRejected
                    return 0
                }),
            },
        },
        request: vi.fn(),
    }

    return {
        mockAuthStore,
        mockSettingStore,
        mockLogger,
        mockService,
        callbacks: {
            get requestOnFulfilled() {
                return requestOnFulfilled
            },
            get requestOnRejected() {
                return requestOnRejected
            },
            get responseOnFulfilled() {
                return responseOnFulfilled
            },
            get responseOnRejected() {
                return responseOnRejected
            },
        },
    }
})

vi.mock('axios', async (original) => ({
    default: {
        ...(await original<typeof import('axios')>()).default,
        create: vi.fn(() => hoisted.mockService),
    },
}))

vi.mock('element-plus', () => ({
    ElMessage: vi.fn(),
}))

vi.mock('@/stores/auth', () => ({
    useAuthStore: () => hoisted.mockAuthStore,
}))

vi.mock('@/stores/setting', () => ({
    useSettingStore: () => hoisted.mockSettingStore,
}))

vi.mock('@/utils/logger', () => ({
    Logger: hoisted.mockLogger,
}))

import axios, { type AxiosRequestConfig } from 'axios'
import { ElMessage } from 'element-plus'
import { getSystemFileList, getSystemFileTrashList, submitSystemFileExport } from '@/api/system'
import service, { get, normalizeApiData, post, request, upload } from '@/utils/request'
import * as mockModule from '@/mock'

const getCallback = <T>(value: T | undefined, name: string): T => {
    if (!value) {
        throw new Error(`回调未初始化: ${name}`)
    }
    return value
}

describe('utils/request.ts', () => {
    beforeEach(() => {
        vi.stubEnv('VITE_ENABLE_MOCK', 'false')
        vi.stubEnv('VITE_ENABLE_MOCK_FALLBACK', 'false')
        hoisted.mockAuthStore.token = ''
        hoisted.mockAuthStore.sessionVersion = 0
        hoisted.mockSettingStore.locale = 'zh-CN'
        hoisted.mockService.request.mockReset()
        hoisted.mockAuthStore.updateToken.mockClear()
        hoisted.mockAuthStore.handleTokenExpired.mockClear()
        hoisted.mockAuthStore.resetAuthStore.mockClear()
        hoisted.mockAuthStore.refreshAccessToken.mockReset()
        hoisted.mockLogger.error.mockClear()
        hoisted.mockLogger.warn.mockClear()
        vi.mocked(ElMessage).mockClear()
    })

    it('文件列表和回收站 GET 共用 file_type 参数，导出 JSON 保留数字数组', async () => {
        const filters = { file_type: [2, 3, 7], storage_status: 3 }
        for (const list of [getSystemFileList, getSystemFileTrashList]) {
            await list(filters)
            const config = hoisted.mockService.request.mock.lastCall![0] as AxiosRequestConfig
            const query = new URL(axios.getUri(config), 'https://example.test').searchParams
            expect(query.get('file_type')).toBe('2,3,7')
            expect(query.has('file_type[]')).toBe(false)
            expect(query.get('storage_status')).toBe('3')
        }
        await submitSystemFileExport(filters)
        expect(hoisted.mockService.request.mock.lastCall![0].data.file_type).toEqual([2, 3, 7])
    })

    it('应导出 axios.create 生成的 service 实例并注册拦截器', () => {
        expect(service).toBe(hoisted.mockService as unknown as typeof service)
        expect(hoisted.callbacks.requestOnFulfilled).toBeTypeOf('function')
        expect(hoisted.callbacks.requestOnRejected).toBeTypeOf('function')
        expect(hoisted.callbacks.responseOnFulfilled).toBeTypeOf('function')
        expect(hoisted.callbacks.responseOnRejected).toBeTypeOf('function')
    })

    it('请求拦截器应自动注入 token 与默认 Content-Type', async () => {
        hoisted.mockAuthStore.token = 'access-token'
        const onFulfilled = getCallback(hoisted.callbacks.requestOnFulfilled, 'requestOnFulfilled')
        const config = await onFulfilled({
            headers: {},
            data: { name: 'test' },
        })

        expect(config.headers).toMatchObject({
            Authorization: 'Bearer access-token',
            'Accept-Language': 'zh-CN',
            'X-Requested-With': 'XMLHttpRequest',
            'Content-Type': 'application/json',
        })
        expect(config._authSessionVersion).toBe(0)
    })

    it('请求拦截器应自动注入当前语言标记头', async () => {
        hoisted.mockSettingStore.locale = 'en-US'
        const onFulfilled = getCallback(hoisted.callbacks.requestOnFulfilled, 'requestOnFulfilled')
        const config = await onFulfilled({
            headers: {},
        })

        expect(config.headers).toMatchObject({
            'Accept-Language': 'en-US',
            'X-Requested-With': 'XMLHttpRequest',
        })
    })

    it('请求拦截器在无 token 时应移除 Authorization 且不覆盖 FormData Content-Type', async () => {
        const onFulfilled = getCallback(hoisted.callbacks.requestOnFulfilled, 'requestOnFulfilled')
        const config = await onFulfilled({
            headers: {
                Authorization: 'Bearer old-token',
            },
            data: new FormData(),
        })

        expect((config.headers as Record<string, unknown>).Authorization).toBeUndefined()
        expect((config.headers as Record<string, unknown>)['Content-Type']).toBeUndefined()
    })

    it('请求拦截器错误回调应记录日志并透传异常', async () => {
        const onRejected = getCallback(hoisted.callbacks.requestOnRejected, 'requestOnRejected')
        const error = new Error('request interceptor error')
        await expect(onRejected(error)).rejects.toBe(error)
        expect(hoisted.mockLogger.error).toHaveBeenCalledWith('请求拦截器错误:', error)
    })

    it('get 应清洗空查询参数并使用 GET 方法', async () => {
        hoisted.mockService.request.mockResolvedValueOnce({ list: [] })
        await get('/users', {
            page: 1,
            keyword: '',
            nickname: '   ',
            ids: [],
            enabled: false,
        })

        expect(hoisted.mockService.request).toHaveBeenCalledWith(
            expect.objectContaining({
                url: '/users',
                method: 'GET',
                params: { page: 1, enabled: false },
            })
        )
    })

    it('request/post/upload 应使用标准请求参数', async () => {
        hoisted.mockService.request.mockResolvedValue({})

        await request('/custom', 'patch', { params: { id: 1 } })
        expect(hoisted.mockService.request).toHaveBeenCalledWith(
            expect.objectContaining({
                url: '/custom',
                method: 'PATCH',
                params: { id: 1 },
            })
        )

        await post('/create', { name: 'demo' })
        expect(hoisted.mockService.request).toHaveBeenCalledWith(
            expect.objectContaining({
                url: '/create',
                method: 'POST',
                data: { name: 'demo' },
            })
        )

        const file = new File(['content'], 'demo.txt', { type: 'text/plain' })
        await upload('/upload', file, { path: 'avatar' })
        const lastCall = hoisted.mockService.request.mock.calls.at(-1)?.[0] as Record<string, unknown>
        expect(lastCall.url).toBe('/upload')
        expect(lastCall.method).toBe('POST')
        expect(lastCall.headers).toBeUndefined()
        expect(lastCall.data).toBeInstanceOf(FormData)
    })

    it('响应拦截器成功分支应解包业务数据', async () => {
        const onFulfilled = getCallback(hoisted.callbacks.responseOnFulfilled, 'responseOnFulfilled')
        const result = await onFulfilled({
            headers: {},
            data: {
                code: 0,
                data: { id: 1 },
            },
            config: {},
        })

        expect(hoisted.mockAuthStore.updateToken).not.toHaveBeenCalled()
        expect(result).toEqual({ id: 1 })
    })

    it('normalizeApiData 应解包 result 与后端分页结构', () => {
        expect(normalizeApiData({ result: [{ id: 1 }] })).toEqual([{ id: 1 }])
        expect(
            normalizeApiData({
                data: [{ id: 2 }],
                total: 8,
                current_page: 3,
                per_page: 20,
                last_page: 1,
            })
        ).toEqual({
            list: [{ id: 2 }],
            total: 8,
            page: 3,
            pageSize: 20,
            last_page: 1,
        })
    })

    it('保留分页响应附带的全量状态汇总', () => {
        expect(normalizeApiData({
            data: [{ id: 2 }],
            total: 1,
            current_page: 1,
            per_page: 10,
            summary: { total: 3, pending: 2 },
        })).toEqual({
            list: [{ id: 2 }],
            total: 1,
            page: 1,
            pageSize: 10,
            summary: { total: 3, pending: 2 },
        })
    })

    it('响应拦截器遇到业务 401 应刷新 access token 并重放请求', async () => {
        hoisted.mockAuthStore.refreshAccessToken.mockResolvedValueOnce('new-access-token')
        hoisted.mockService.request.mockResolvedValueOnce({ id: 1 })
        const onFulfilled = getCallback(hoisted.callbacks.responseOnFulfilled, 'responseOnFulfilled')
        const payload = { code: 401, msg: 'unauthorized' }
        const result = await onFulfilled({
            headers: {},
            data: payload,
            config: { url: '/v1/admin-user/get', method: 'GET', headers: { Authorization: 'Bearer old-token' } },
        })

        expect(result).toEqual({ id: 1 })
        expect(hoisted.mockAuthStore.refreshAccessToken).toHaveBeenCalledTimes(1)
        expect(hoisted.mockService.request).toHaveBeenCalledWith(
            expect.objectContaining({
                _retry: true,
                headers: expect.objectContaining({ Authorization: 'Bearer new-access-token' }),
            })
        )
    })

    it('响应拦截器遇到业务错误应提示并拒绝', async () => {
        const onFulfilled = getCallback(hoisted.callbacks.responseOnFulfilled, 'responseOnFulfilled')
        const payload = { code: 500, msg: '业务失败' }
        await expect(
            onFulfilled({
                headers: {},
                data: payload,
            })
        ).rejects.toEqual(payload)
        expect(ElMessage).toHaveBeenCalledWith({
            message: '业务失败',
            type: 'error',
        })
    })

    it('rejects intentional cancellation without showing a network error', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const { CanceledError } = await vi.importActual<typeof import('axios')>('axios')
        const canceled = new CanceledError()
        await expect(onRejected(canceled)).rejects.toBe(canceled)
        expect(ElMessage).not.toHaveBeenCalled()
    })

    it('响应拦截器应解析 Blob 中的 JSON 业务 401 并刷新重放', async () => {
        hoisted.mockAuthStore.refreshAccessToken.mockResolvedValueOnce('new-access-token')
        hoisted.mockService.request.mockResolvedValueOnce({ ok: true })
        const onFulfilled = getCallback(hoisted.callbacks.responseOnFulfilled, 'responseOnFulfilled')
        const payload = { code: 401, msg: 'unauthorized', data: null }
        const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' })

        await expect(
            onFulfilled({
                config: { responseType: 'blob' },
                headers: { 'content-type': 'application/json' },
                data: blob,
            })
        ).resolves.toEqual({ ok: true })
        expect(hoisted.mockAuthStore.refreshAccessToken).toHaveBeenCalledTimes(1)
    })

    it('文件接口返回与业务信封形态相同的合法 JSON 时保留 Blob', async () => {
        const onFulfilled = getCallback(hoisted.callbacks.responseOnFulfilled, 'responseOnFulfilled')
        const blob = new Blob(['{"code":401,"msg":"file contents","data":{}}'], { type: 'application/json' })
        await expect(onFulfilled({ status: 200, config: { responseType: 'blob', rawBlob: true }, headers: { 'content-type': 'application/json' }, data: blob })).resolves.toBe(blob)
        expect(hoisted.mockAuthStore.refreshAccessToken).not.toHaveBeenCalled()
    })

    it('文件接口的非 2xx JSON Blob 应返回业务错误', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 403, msg: 'file denied', data: {} }
        const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' })
        const config = { responseType: 'blob', rawBlob: true }
        const response = { status: 403, config, headers: { 'content-type': 'application/json' }, data: blob }
        await expect(onRejected({ config, response })).rejects.toEqual(payload)
        expect(ElMessage).toHaveBeenCalledWith(expect.objectContaining({ message: payload.msg }))
    })

    it.each([
        { message: 'Network Error' },
        { code: 'ECONNABORTED', message: 'timeout of 10000ms exceeded' },
        { message: 'Bad Gateway', response: { status: 502, data: '<html>Bad Gateway</html>' } },
        { message: 'Too Many Requests', response: { status: 429, data: '<html>Rate limited</html>' } },
    ])('silent 应静默传输错误并保持拒绝: $message', async (failure) => {
        const error = { ...failure, config: { silent: true } }
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        await expect(onRejected(error)).rejects.toBe(error)
        expect(ElMessage).not.toHaveBeenCalled()
    })

    it('HTTP 429 按 Retry-After 提示秒数，合并相同提示并保留业务错误', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 429, msg: 'Too Many Requests', data: null }
        hoisted.mockService.request.mockImplementation(async (config: AxiosRequestConfig) =>
            onRejected({ config, response: { status: 429, headers: { 'retry-after': '12' }, data: payload } })
        )

        const results = await Promise.allSettled([post('/create', { name: 'demo' }), get('/list')])

        expect(results).toEqual([
            { status: 'rejected', reason: payload },
            { status: 'rejected', reason: payload },
        ])
        expect(hoisted.mockService.request).toHaveBeenCalledTimes(2)
        expect(hoisted.mockAuthStore.refreshAccessToken).not.toHaveBeenCalled()
        expect(ElMessage).toHaveBeenCalledTimes(2)
        expect(ElMessage).toHaveBeenNthCalledWith(1, {
            message: '请求过于频繁，请在 12 秒后重试',
            type: 'warning',
            grouping: true,
        })
        expect(ElMessage).toHaveBeenNthCalledWith(2, vi.mocked(ElMessage).mock.calls[0]?.[0])
    })

    it('HTTP 429 支持 HTTP-date 并向上取整等待秒数', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 3, 4, 0, 0, 250))
        const error = {
            message: 'Request failed with status code 429',
            response: { status: 429, headers: { 'retry-after': 'Thu, 03 Dec 2026 04:00:12 GMT' }, data: '' },
        }
        try {
            await expect(onRejected(error)).rejects.toBe(error)
            expect(ElMessage).toHaveBeenCalledWith(expect.objectContaining({ message: '请求过于频繁，请在 12 秒后重试' }))
        } finally {
            clock.mockRestore()
        }
    })

    it.each([
        { name: '缺失', headers: {} },
        { name: '无效', headers: { 'retry-after': 'invalid' } },
        { name: '零秒', headers: { 'retry-after': '0' } },
    ])('HTTP 429 在 Retry-After $name 时提示稍后重试并保留原错误', async ({ headers }) => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const error = {
            message: 'Request failed with status code 429',
            response: { status: 429, headers, data: '<html>Rate limited</html>' },
        }

        await expect(onRejected(error)).rejects.toBe(error)
        expect(ElMessage).toHaveBeenCalledWith({
            message: '请求过于频繁，请稍后重试',
            type: 'warning',
            grouping: true,
        })
    })

    it.each([
        { name: 'silent', config: { silent: true } },
        { name: 'silentCodes', config: { silentCodes: [429] } },
    ])('HTTP 429 遵守 $name 并继续拒绝原业务错误', async ({ config }) => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 429, msg: 'Too Many Requests', data: null }

        await expect(onRejected({ config, response: { status: 429, headers: { 'retry-after': '12' }, data: payload } })).rejects.toBe(payload)
        expect(ElMessage).not.toHaveBeenCalled()
    })

    it('响应错误拦截器应处理网络错误、超时和兜底错误', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')

        const networkError = { message: 'Network Error' }
        await expect(onRejected(networkError)).rejects.toBe(networkError)
        expect(ElMessage).toHaveBeenCalledWith({
            message: '服务器连接异常，请检查服务器！',
            type: 'error',
            duration: MESSAGE_ERROR_DURATION,
        })

        const timeoutError = { code: 'ECONNABORTED', message: 'timeout of 10000ms exceeded' }
        await expect(onRejected(timeoutError)).rejects.toBe(timeoutError)
        expect(ElMessage).toHaveBeenCalledWith({
            message: '请求超时，请稍后重试',
            type: 'error',
            duration: MESSAGE_ERROR_DURATION,
        })

        const fallbackError = { response: { data: { msg: '服务异常' } }, message: 'unknown error' }
        await expect(onRejected(fallbackError)).rejects.toBe(fallbackError)
        expect(ElMessage).toHaveBeenCalledWith({
            message: '服务异常',
            type: 'error',
            duration: MESSAGE_ERROR_DURATION,
        })
    })

    it('响应拦截器应返回 undefined（HTTP 204 No Content）', async () => {
        const onFulfilled = getCallback(hoisted.callbacks.responseOnFulfilled, 'responseOnFulfilled')
        const result = await onFulfilled({
            status: 204,
            headers: {},
            data: '',
            config: {},
        })
        expect(result).toBeUndefined()
    })

    it('HTTP 400 + API payload 应 reject 业务 payload 并弹后端 msg', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 10000, msg: '参数错误', data: null }
        await expect(
            onRejected({
                response: { status: 400, data: payload, headers: {} },
                config: {},
                message: 'Request failed with status code 400',
            })
        ).rejects.toEqual(payload)
        expect(ElMessage).toHaveBeenCalledWith(expect.objectContaining({ message: '参数错误', type: 'error' }))
    })

    it('登录接口 HTTP 401 + API payload 应 reject 业务 payload 且不触发 handleTokenExpired', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 20001, msg: '账号或密码错误', data: null }
        await expect(
            onRejected({
                response: { status: 401, data: payload, headers: {} },
                config: { authErrorMode: 'credential' },
                message: 'Request failed with status code 401',
            })
        ).rejects.toEqual(payload)
        expect(hoisted.mockAuthStore.handleTokenExpired).not.toHaveBeenCalled()
        expect(ElMessage).toHaveBeenCalledWith(expect.objectContaining({ message: '账号或密码错误', type: 'error' }))
    })

    it('会话失效 HTTP 401 + API payload 应刷新并重放原请求', async () => {
        hoisted.mockAuthStore.refreshAccessToken.mockResolvedValueOnce('new-access-token')
        hoisted.mockService.request.mockResolvedValueOnce({ ok: true })
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 401, msg: '登录已过期', data: null }
        await expect(
            onRejected({
                response: { status: 401, data: payload, headers: {} },
                config: { url: '/v1/admin-user/get', method: 'GET' },
                message: 'Request failed with status code 401',
            })
        ).resolves.toEqual({ ok: true })
        expect(hoisted.mockAuthStore.refreshAccessToken).toHaveBeenCalledTimes(1)
        expect(hoisted.mockService.request).toHaveBeenCalledWith(
            expect.objectContaining({
                _retry: true,
                headers: expect.objectContaining({ Authorization: 'Bearer new-access-token' }),
            })
        )
    })

    it('并发 401 应只发起一次 refresh，并分别重放请求', async () => {
        let resolveRefresh!: (value: string) => void
        hoisted.mockAuthStore.refreshAccessToken.mockReturnValueOnce(
            new Promise((resolve) => {
                resolveRefresh = resolve
            })
        )
        hoisted.mockService.request.mockResolvedValue({ ok: true })
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 401, msg: '登录已过期', data: null }

        const first = onRejected({
            response: { status: 401, data: payload, headers: {} },
            config: { url: '/v1/a', method: 'GET' },
            message: 'Request failed with status code 401',
        })
        const second = onRejected({
            response: { status: 401, data: payload, headers: {} },
            config: { url: '/v1/b', method: 'GET' },
            message: 'Request failed with status code 401',
        })

        resolveRefresh('shared-access-token')
        await expect(Promise.all([first, second])).resolves.toEqual([{ ok: true }, { ok: true }])
        expect(hoisted.mockAuthStore.refreshAccessToken).toHaveBeenCalledTimes(1)
        expect(hoisted.mockService.request).toHaveBeenCalledTimes(2)
    })

    it('刷新完成后迟到的 401 应使用已轮换的 token，让两个在途请求都能完成', async () => {
        const { mockAuthStore, mockService } = hoisted
        mockAuthStore.token = 'original-token'
        const onRequest = getCallback(hoisted.callbacks.requestOnFulfilled, 'requestOnFulfilled')
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 401, msg: '登录已过期', data: null }
        const response = { status: 401, data: payload }
        const firstConfig = await onRequest({ url: '/v1/a', method: 'GET', headers: new axios.AxiosHeaders() })
        const secondConfig = await onRequest({ url: '/v1/b', method: 'GET', headers: new axios.AxiosHeaders() })
        mockAuthStore.refreshAccessToken
            .mockImplementationOnce(async () => (mockAuthStore.token = 'first-rotation'))
            .mockImplementationOnce(async () => (mockAuthStore.token = 'unnecessary-rotation'))
        let startFirstReplay!: () => void
        let finishFirstReplay!: () => void
        const firstReplayStarted = new Promise<void>((resolve) => {
            startFirstReplay = resolve
        })
        const waitForSecondRequest = new Promise<void>((resolve) => {
            finishFirstReplay = resolve
        })
        mockService.request.mockImplementation(async (config: Record<string, unknown>) => {
            const dispatched = await onRequest(config)
            if (dispatched.url === '/v1/a') {
                startFirstReplay()
                await waitForSecondRequest
            }
            const authorization = (dispatched.headers as { Authorization?: string }).Authorization
            return authorization === `Bearer ${mockAuthStore.token}` ? { ok: true } : onRejected({ config: dispatched, response })
        })

        const first = onRejected({ config: firstConfig, response })
        await firstReplayStarted
        const second = onRejected({ config: secondConfig, response }).finally(finishFirstReplay)

        await expect(Promise.all([first, second])).resolves.toEqual([{ ok: true }, { ok: true }])
        expect(mockAuthStore.refreshAccessToken).toHaveBeenCalledTimes(1)
        expect(mockService.request).toHaveBeenCalledTimes(2)
        expect(mockAuthStore.resetAuthStore).not.toHaveBeenCalled()
    })

    it.each([
        { name: '已被轮换', token: 'later-token', expires: false },
        { name: '仍在使用', token: 'replayed-token', expires: true },
    ])('重放返回 401 时按令牌状态判断是否清理登录态：$name', async ({ token, expires }) => {
        const { mockAuthStore } = hoisted
        mockAuthStore.token = 'replayed-token'
        const onRequest = getCallback(hoisted.callbacks.requestOnFulfilled, 'requestOnFulfilled')
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const config = await onRequest({ _retry: true, _authSessionVersion: mockAuthStore.sessionVersion, headers: new axios.AxiosHeaders() })
        mockAuthStore.token = token
        const payload = { code: 401, msg: '登录已过期', data: null }

        await expect(onRejected({ config, response: { status: 401, data: payload } })).rejects.toBe(payload)
        expect(mockAuthStore.refreshAccessToken).not.toHaveBeenCalled()
        expect(mockAuthStore.resetAuthStore).toHaveBeenCalledTimes(Number(expires))
        expect(mockAuthStore.handleTokenExpired).toHaveBeenCalledTimes(Number(expires))
    })

    it('刷新接口的认证错误抵达前已收到有效的新 token 时应继续重放', async () => {
        const { mockAuthStore, mockService } = hoisted
        mockAuthStore.token = 'original-token'
        const onRequest = getCallback(hoisted.callbacks.requestOnFulfilled, 'requestOnFulfilled')
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const config = await onRequest({ headers: new axios.AxiosHeaders() })
        mockAuthStore.refreshAccessToken.mockImplementationOnce(async () => {
            mockAuthStore.token = 'rotation-from-another-tab'
            throw { code: 20048, msg: '刷新令牌失效', data: null }
        })
        mockService.request.mockResolvedValueOnce({ ok: true })
        const payload = { code: 401, msg: '登录已过期', data: null }

        await expect(onRejected({ config, response: { status: 401, data: payload } })).resolves.toEqual({ ok: true })
        expect(mockService.request).toHaveBeenCalledWith(
            expect.objectContaining({
                headers: expect.objectContaining({ Authorization: 'Bearer rotation-from-another-tab' }),
            })
        )
        expect(mockAuthStore.resetAuthStore).not.toHaveBeenCalled()
    })

    it('重放进入请求拦截器前若已切换账号，应取消重放', async () => {
        const { mockAuthStore, mockService } = hoisted
        mockAuthStore.token = 'original-token'
        const onRequest = getCallback(hoisted.callbacks.requestOnFulfilled, 'requestOnFulfilled')
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const config = await onRequest({ headers: new axios.AxiosHeaders() })
        mockAuthStore.refreshAccessToken.mockImplementationOnce(async () => (mockAuthStore.token = 'refreshed-token'))
        mockService.request.mockImplementationOnce(async (retry: Record<string, unknown>) => {
            mockAuthStore.sessionVersion++
            mockAuthStore.token = 'another-account'
            return onRequest(retry)
        })
        const payload = { code: 401, msg: '登录已过期', data: null }

        await expect(onRejected({ config, response: { status: 401, data: payload } })).rejects.toThrow('认证会话已变化')
        expect(mockAuthStore.resetAuthStore).not.toHaveBeenCalled()
    })

    it('账号会话变化后不应复用上一会话未完成的 refresh', async () => {
        let resolveOldRefresh!: (value: string) => void
        hoisted.mockAuthStore.sessionVersion = 1
        hoisted.mockAuthStore.refreshAccessToken
            .mockReturnValueOnce(
                new Promise((resolve) => {
                    resolveOldRefresh = resolve
                })
            )
            .mockResolvedValueOnce('new-session-token')
        hoisted.mockService.request.mockResolvedValue({ ok: true })
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const buildError = (url: string) => ({
            response: { status: 401, data: { code: 401, msg: '登录已过期', data: null }, headers: {} },
            config: { url, method: 'GET' },
            message: 'Request failed with status code 401',
        })

        const oldRequest = onRejected(buildError('/v1/old-session'))
        hoisted.mockAuthStore.sessionVersion = 2
        const newRequest = onRejected(buildError('/v1/new-session'))

        resolveOldRefresh('old-session-token')
        await expect(oldRequest).rejects.toThrow('认证会话已变化')
        await expect(newRequest).resolves.toEqual({ ok: true })

        expect(hoisted.mockAuthStore.refreshAccessToken).toHaveBeenCalledTimes(2)
        expect(hoisted.mockService.request).toHaveBeenCalledWith(
            expect.objectContaining({
                url: '/v1/new-session',
                headers: expect.objectContaining({ Authorization: 'Bearer new-session-token' }),
            })
        )
    })

    it('旧会话请求在新会话才返回 401 时不应触发刷新或重放', async () => {
        hoisted.mockAuthStore.sessionVersion = 2
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')

        await expect(
            onRejected({
                response: { status: 401, data: { code: 401, msg: '登录已过期', data: null }, headers: {} },
                config: { url: '/v1/old-session', method: 'GET', _authSessionVersion: 1 },
                message: 'Request failed with status code 401',
            })
        ).rejects.toThrow('认证会话已变化')

        expect(hoisted.mockAuthStore.refreshAccessToken).not.toHaveBeenCalled()
        expect(hoisted.mockService.request).not.toHaveBeenCalled()
    })

    it('refresh 接口自身 401 不应递归刷新', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 401, msg: 'refresh invalid', data: null }
        await expect(
            onRejected({
                response: { status: 401, data: payload, headers: {} },
                config: { url: '/v1/auth/refresh', method: 'POST', authErrorMode: 'refresh' },
                message: 'Request failed with status code 401',
            })
        ).rejects.toEqual(payload)
        expect(hoisted.mockAuthStore.refreshAccessToken).not.toHaveBeenCalled()
        expect(hoisted.mockAuthStore.handleTokenExpired).not.toHaveBeenCalled()
    })

    it('refresh 返回 HTTP 401 时应清空登录态并提示过期', async () => {
        const refreshError = { response: { status: 401, data: { code: 401, msg: 'refresh invalid', data: null } } }
        hoisted.mockAuthStore.refreshAccessToken.mockRejectedValueOnce(refreshError)
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')

        await expect(
            onRejected({
                response: { status: 401, data: { code: 401, msg: '登录已过期', data: null }, headers: {} },
                config: { url: '/v1/admin-user/get', method: 'GET' },
                message: 'Request failed with status code 401',
            })
        ).rejects.toBe(refreshError)

        expect(hoisted.mockAuthStore.resetAuthStore).toHaveBeenCalledTimes(1)
        expect(hoisted.mockAuthStore.handleTokenExpired).toHaveBeenCalledTimes(1)
    })

    it('refresh 返回 RefreshTokenInvalid 业务码时应清空登录态并提示过期', async () => {
        const refreshPayload = { code: 20048, msg: 'refresh invalid', data: null }
        hoisted.mockAuthStore.refreshAccessToken.mockRejectedValueOnce(refreshPayload)
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')

        await expect(
            onRejected({
                response: { status: 401, data: { code: 401, msg: '登录已过期', data: null }, headers: {} },
                config: { url: '/v1/admin-user/get', method: 'GET' },
                message: 'Request failed with status code 401',
            })
        ).rejects.toEqual(refreshPayload)

        expect(hoisted.mockAuthStore.resetAuthStore).toHaveBeenCalledTimes(1)
        expect(hoisted.mockAuthStore.handleTokenExpired).toHaveBeenCalledTimes(1)
    })

    it('refresh 网络异常、超时或 5xx 时不应清空登录态', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const original401 = {
            response: { status: 401, data: { code: 401, msg: '登录已过期', data: null }, headers: {} },
            config: { url: '/v1/admin-user/get', method: 'GET' },
            message: 'Request failed with status code 401',
        }

        for (const refreshError of [{ message: 'Network Error' }, { code: 'ECONNABORTED', message: 'timeout of 10000ms exceeded' }, { response: { status: 503, data: { code: 500, msg: '服务不可用', data: null } } }]) {
            hoisted.mockAuthStore.refreshAccessToken.mockRejectedValueOnce(refreshError)
            await expect(onRejected(original401)).rejects.toBe(refreshError)
        }

        expect(hoisted.mockAuthStore.resetAuthStore).not.toHaveBeenCalled()
        expect(hoisted.mockAuthStore.handleTokenExpired).not.toHaveBeenCalled()
    })

    it('HTTP 403 + API payload 应 reject 业务 payload 并弹后端 msg', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 403, msg: '权限不足', data: null }
        await expect(
            onRejected({
                response: { status: 403, data: payload, headers: {} },
                config: {},
                message: 'Request failed with status code 403',
            })
        ).rejects.toEqual(payload)
        expect(ElMessage).toHaveBeenCalledWith(expect.objectContaining({ message: '权限不足', type: 'error' }))
    })

    it('HTTP 500 + API payload 应 reject 业务 payload 并弹后端 msg', async () => {
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const payload = { code: 500, msg: '服务器内部错误', data: null }
        await expect(
            onRejected({
                response: { status: 500, data: payload, headers: {} },
                config: {},
                message: 'Request failed with status code 500',
            })
        ).rejects.toEqual(payload)
        expect(ElMessage).toHaveBeenCalledWith(expect.objectContaining({ message: '服务器内部错误', type: 'error' }))
    })

    it('当开启 Mock 时，匹配的请求应直接返回 Mock 数据而不发起网络请求', async () => {
        vi.stubEnv('VITE_ENABLE_MOCK', 'true')
        const result = await request('/v1/login-captcha', 'GET')
        expect(result).toMatchObject({
            id: 'mock-captcha-id',
            answer: '1234',
        })
        expect(hoisted.mockService.request).not.toHaveBeenCalled()
    })

    it('当开启 Mock 时，未匹配 Mock 的请求应直接拒绝并弹错提示', async () => {
        vi.stubEnv('VITE_ENABLE_MOCK', 'true')
        await expect(request('/v1/non-existent-api', 'GET')).rejects.toMatchObject({
            code: 404,
        })
        expect(hoisted.mockService.request).not.toHaveBeenCalled()
        expect(ElMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                message: expect.stringContaining('未找到 Mock 接口匹配规则'),
                type: 'error',
            })
        )
    })

    it('当关闭 Mock 时，发生 HTTP 5xx 错误时应直接拒绝，不再走 Mock 降级', async () => {
        vi.stubEnv('VITE_ENABLE_MOCK', 'false')
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const error = {
            response: { status: 500, data: 'Proxy error: ECONNREFUSED', headers: {} },
            config: { url: '/admin/v1/login-captcha', method: 'get' },
            message: 'Request failed with status code 500',
        }
        await expect(onRejected(error)).rejects.toBe(error)
        expect(ElMessage).toHaveBeenCalledWith({
            message: 'Proxy error: ECONNREFUSED',
            type: 'error',
            duration: MESSAGE_ERROR_DURATION,
        })
    })

    it('当关闭 Mock 时，发生网络错误时应直接拒绝，不再走 Mock 降级', async () => {
        vi.stubEnv('VITE_ENABLE_MOCK', 'false')
        const onRejected = getCallback(hoisted.callbacks.responseOnRejected, 'responseOnRejected')
        const error = {
            config: { url: '/admin/v1/login', method: 'post', data: { username: 'super_admin' } },
            message: 'Network Error',
        }
        await expect(onRejected(error)).rejects.toBe(error)
        expect(ElMessage).toHaveBeenCalledWith({
            message: '服务器连接异常，请检查服务器！',
            type: 'error',
            duration: MESSAGE_ERROR_DURATION,
        })
    })

    it('当开启 Mock 且 Mock 遇到 handler 抛错时应返回 500 并弹后端 msg', async () => {
        vi.stubEnv('VITE_ENABLE_MOCK', 'true')
        const spy = vi.spyOn(mockModule, 'getMockFallback').mockReturnValue({
            matched: true,
            error: new Error('mock handler crash'),
        })

        await expect(request('/v1/crash-api', 'GET')).rejects.toMatchObject({
            code: 500,
            msg: expect.stringContaining('mock handler crash'),
        })
        expect(ElMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                message: expect.stringContaining('mock handler crash'),
                type: 'error',
            })
        )
        spy.mockRestore()
    })

    it('当开启 Mock 且 options.responseType === "blob" 时应正确返回 Blob 数据', async () => {
        vi.stubEnv('VITE_ENABLE_MOCK', 'true')
        const spy = vi.spyOn(mockModule, 'getMockFallback').mockReturnValue({
            matched: true,
            response: {
                code: 0,
                msg: 'ok',
                data: { content: 'test' },
            },
        })

        const blobResult = await request<Blob>('/v1/blob-api', 'GET', { responseType: 'blob' })
        expect(blobResult).toBeInstanceOf(Blob)
        const text = await blobResult.text()
        expect(text).toBe(JSON.stringify({ content: 'test' }))
        spy.mockRestore()
    })
})
