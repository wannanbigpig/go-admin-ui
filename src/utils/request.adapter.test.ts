import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from 'vitest'
import type { AxiosAdapter } from 'axios'
import { ElMessage } from 'element-plus'
import { getArticleAttachment } from '@/api/article'
import { readOrderFile } from '@/api/workOrder'
import { downloadSystemFileBlob, fetchSystemFileBlob } from '@/modules/system/service'
import type { PageData } from '@/types/common'
import service, { request } from './request'

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ sessionVersion: 1, token: '' }) }))
vi.mock('@/stores/setting', () => ({ useSettingStore: () => ({ locale: 'zh-CN' }) }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('element-plus', () => ({ ElMessage: vi.fn() }))

const defaultAdapter = service.defaults.adapter
beforeEach(() => {
    vi.stubEnv('VITE_ENABLE_MOCK', 'false')
    vi.stubEnv('VITE_ENABLE_MOCK_FALLBACK', 'false')
})
afterEach(() => {
    service.defaults.adapter = defaultAdapter
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
})

// 只替换传输层，执行真实 Axios 拦截器链。
const respond = (data: unknown, status = 200): AxiosAdapter => async (config) => ({
    data,
    status,
    statusText: '',
    headers: { 'content-type': 'application/json' },
    config,
})

it('分页和 result 只解包一次，不向调用方暴露 AxiosResponse', async () => {
    const rows = [{ id: 1 }]
    const result = request<PageData<{ id: number }>>('/list', 'GET', {
        adapter: respond({ code: 0, msg: '', data: { data: rows, total: 3, current_page: 2, per_page: 1 } }),
    })
    expectTypeOf(result).toEqualTypeOf<Promise<PageData<{ id: number }>>>()
    await expect(result).resolves.toEqual({ list: rows, total: 3, page: 2, pageSize: 1 })
    const detail = request('/detail', 'GET', { adapter: respond({ code: 0, msg: '', data: { result: { result: 42 } } }) })
    expectTypeOf(detail).toEqualTypeOf<Promise<unknown>>()
    await expect(detail).resolves.toEqual({ result: 42 })
})

it('保留原始 JSON 文件，空响应不构造业务对象', async () => {
    const file = new Blob(['{"code":0,"msg":"","data":{}}'], { type: 'application/json' })
    const result = request('/file', 'GET', { responseType: 'blob', rawBlob: true, adapter: respond(file) })
    expectTypeOf(result).toEqualTypeOf<Promise<Blob | undefined>>()
    await expect(result).resolves.toBe(file)
    await expect(request('/file', 'GET', { responseType: 'blob', rawBlob: true, adapter: respond('', 204) })).resolves.toBeUndefined()
    await expect(request<void>('/empty', 'POST', { adapter: respond('', 204) })).resolves.toBeUndefined()
})

it('显式业务泛型不能覆盖原始文件可能无内容的契约', () => {
    type GenericOptions = Parameters<typeof request<Blob>>[2]
    expectTypeOf<{ responseType: 'blob'; rawBlob: true }>().not.toExtend<GenericOptions>()
    expectTypeOf<ReturnType<typeof fetchSystemFileBlob>>().toEqualTypeOf<Promise<Blob>>()
    expectTypeOf<ReturnType<typeof getArticleAttachment>>().toEqualTypeOf<Promise<Blob>>()
    expectTypeOf<ReturnType<typeof readOrderFile>>().toEqualTypeOf<Promise<Blob>>()
})

it.each([
    { url: '/v1/file/a%2Fb', load: () => fetchSystemFileBlob('a/b') },
    { url: '/v1/article/attachment', load: () => getArticleAttachment(1, 'doc', false, 3) },
    { url: '/v1/article-center/attachment', load: () => getArticleAttachment(1, 'doc', true) },
    { url: '/v1/work-order/attachment', load: () => readOrderFile(1, 'doc') },
])('$url 保留合法 JSON 和零字节文件，仅缺失文件响应时报错', async ({ url, load }) => {
    const json = new Blob(['{"code":401,"msg":"file","data":null}'], { type: 'application/json' })
    const empty = new Blob([])
    const adapter = vi.fn<AxiosAdapter>(respond('', 204)).mockImplementationOnce(respond(json)).mockImplementationOnce(respond(empty))
    service.defaults.adapter = adapter
    await expect(load()).resolves.toBe(json)
    await expect(load()).resolves.toBe(empty)
    expect(adapter).toHaveBeenCalledWith(expect.objectContaining({ url, method: 'get', rawBlob: true, responseType: 'blob' }))
    expect(ElMessage).not.toHaveBeenCalled()
    await expect(load()).rejects.toThrow('request.fileUnavailable')
    expect(ElMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'error', message: 'request.fileUnavailable' }))
})

it('缩略图 204 保持静默，下载 204 不会创建 URL 或触发保存', async () => {
    const createObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL })
    const adapter = vi.fn<AxiosAdapter>(respond('', 204))
    service.defaults.adapter = adapter
    const signal = new AbortController().signal
    await expect(fetchSystemFileBlob('private', 'thumb', signal)).rejects.toThrow('request.fileUnavailable')
    expect(adapter).toHaveBeenCalledWith(expect.objectContaining({ url: '/v1/file/private?variant=thumb', signal, silent: true }))
    expect(ElMessage).not.toHaveBeenCalled()
    await expect(downloadSystemFileBlob('private', 'document.pdf')).rejects.toThrow('request.fileUnavailable')
    expect(ElMessage).toHaveBeenCalledOnce()
    expect(createObjectURL).not.toHaveBeenCalled()
})
