import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope, reactive } from 'vue'

const store = new Map<string, string>()
const mockLocalStorage = {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
        store.set(key, value)
    }),
    removeItem: vi.fn((key: string) => {
        store.delete(key)
    }),
    clear: vi.fn(() => {
        store.clear()
    }),
    key: vi.fn((index: number) => Array.from(store.keys())[index] ?? null),
    get length() {
        return store.size
    },
} satisfies Storage
vi.stubGlobal('localStorage', mockLocalStorage)

const activeScopes: EffectScope[] = []
const createTestScope = <T>(fn: () => T): T => {
    const scope = effectScope()
    activeScopes.push(scope)
    return scope.run(fn) as T
}

const hoisted = vi.hoisted(() => {
    const mockSettingStore = {
        locale: 'zh-CN',
    }

    return {
        mockSettingStore,
        mockFetchDictOptions: vi.fn(),
        mockLogger: {
            error: vi.fn(),
        },
    }
})

vi.mock('@/modules/system/service', () => ({
    fetchDictOptions: hoisted.mockFetchDictOptions,
}))

vi.mock('@/stores/setting', () => ({
    useSettingStore: () => reactive(hoisted.mockSettingStore),
}))

vi.mock('@/locales', () => ({
    DEFAULT_LOCALE: 'zh-CN',
}))

vi.mock('@/utils/logger', () => ({
    Logger: hoisted.mockLogger,
}))

import { buildDictTagMap, invalidateDictOptionsCache, useDictOptions } from '@/composables/useDictOptions'
import { useSettingStore } from '@/stores/setting'
import type { DictOption } from '@/types/system'

const fallbackOptions: DictOption[] = [{ label: 'Fallback', value: 0, tag_type: 'info' }]

describe('composables/useDictOptions.ts', () => {
    beforeEach(() => {
        useSettingStore().locale = 'zh-CN'
        hoisted.mockFetchDictOptions.mockReset()
        hoisted.mockLogger.error.mockClear()
        mockLocalStorage.clear()
        invalidateDictOptionsCache()
    })

    afterEach(() => {
        activeScopes.forEach((s) => s.stop())
        activeScopes.length = 0
    })

    it('字典颜色只接受组件支持的类型，未配置或未知的颜色显示为 info', () => {
        const tags = buildDictTagMap([
            { value: 1, label: 'A', tag_type: 'primary' },
            { value: 2, label: 'B', tag_type: 'invalid' },
            { value: 3, label: 'C' },
        ])
        expect(tags).toEqual({ 1: { type: 'primary', text: 'A' }, 2: { type: 'info', text: 'B' }, 3: { type: 'info', text: 'C' } })
    })

    it('相同 typeCode 与语言的并发加载应复用同一个请求', async () => {
        const remoteOptions: DictOption[] = [{ label: 'Enabled', value: 1, tag_type: 'success' }]
        hoisted.mockFetchDictOptions.mockResolvedValue(remoteOptions)

        const first = createTestScope(() => useDictOptions('common_status', fallbackOptions))
        const second = createTestScope(() => useDictOptions('common_status', fallbackOptions))

        await Promise.all([first.load(), second.load()])

        expect(hoisted.mockFetchDictOptions).toHaveBeenCalledTimes(1)
        expect(hoisted.mockFetchDictOptions).toHaveBeenCalledWith('common_status')
        expect(first.options.value).toEqual(remoteOptions)
        expect(second.options.value).toEqual(remoteOptions)
    })

    it('同一 typeCode 在不同语言下应分别缓存', async () => {
        const zhOptions: DictOption[] = [{ label: '启用', value: 1, tag_type: 'success' }]
        const enOptions: DictOption[] = [{ label: 'Enabled', value: 1, tag_type: 'success' }]
        hoisted.mockFetchDictOptions.mockResolvedValueOnce(zhOptions).mockResolvedValueOnce(enOptions)

        const zhDict = createTestScope(() => useDictOptions('common_status', fallbackOptions))
        await zhDict.load()

        useSettingStore().locale = 'en-US'
        const enDict = createTestScope(() => useDictOptions('common_status', fallbackOptions))
        await enDict.load()

        expect(hoisted.mockFetchDictOptions).toHaveBeenCalledTimes(2)
        expect(zhDict.options.value).toEqual(enOptions)
        expect(enDict.options.value).toEqual(enOptions)
    })

    it('请求失败时应使用 fallback，且失败结果不写入缓存', async () => {
        const remoteOptions: DictOption[] = [{ label: 'Yes', value: 1, tag_type: 'success' }]
        hoisted.mockFetchDictOptions.mockRejectedValueOnce(new Error('network error')).mockResolvedValueOnce(remoteOptions)

        const dict = createTestScope(() => useDictOptions('yes_no', fallbackOptions))

        await dict.load()
        expect(dict.options.value).toEqual(fallbackOptions)
        expect(hoisted.mockLogger.error).toHaveBeenCalledTimes(1)

        await dict.load()
        expect(hoisted.mockFetchDictOptions).toHaveBeenCalledTimes(2)
        expect(dict.options.value).toEqual(remoteOptions)
    })

    it('失效指定 typeCode 后应重新请求对应 options', async () => {
        const firstOptions: DictOption[] = [{ label: 'Async', value: 'async', tag_type: 'info' }]
        const nextOptions: DictOption[] = [{ label: 'Cron', value: 'cron', tag_type: 'warning' }]
        hoisted.mockFetchDictOptions.mockResolvedValueOnce(firstOptions).mockResolvedValueOnce(nextOptions)

        const dict = createTestScope(() => useDictOptions('task_kind', fallbackOptions))

        await dict.load()
        invalidateDictOptionsCache('task_kind')
        await dict.load()

        expect(hoisted.mockFetchDictOptions).toHaveBeenCalledTimes(2)
        expect(dict.options.value).toEqual(nextOptions)
    })

    it('失效前的迟到结果不得覆盖新字典选项和本地缓存', async () => {
        const oldOptions: DictOption[] = [{ label: 'Old', value: 'old', tag_type: 'info' }]
        const newOptions: DictOption[] = [{ label: 'New', value: 'new', tag_type: 'success' }]
        let completeOld!: (options: DictOption[]) => void
        hoisted.mockFetchDictOptions.mockReturnValueOnce(new Promise((resolve) => { completeOld = resolve })).mockResolvedValueOnce(newOptions)
        const first = createTestScope(() => useDictOptions('task_kind', fallbackOptions))
        const pending = first.load()

        invalidateDictOptionsCache('task_kind')
        await createTestScope(() => useDictOptions('task_kind')).load()
        completeOld(oldOptions)
        await pending

        const cached = createTestScope(() => useDictOptions('task_kind'))
        await cached.load()
        expect(hoisted.mockFetchDictOptions).toHaveBeenCalledTimes(2)
        expect(cached.options.value).toEqual(newOptions)
        expect(first.options.value).toEqual(fallbackOptions)
        expect(JSON.parse(mockLocalStorage.getItem('dict_cache:zh-CN:task_kind') ?? '{}').data).toEqual(newOptions)
    })

    it('强制刷新后旧请求失败不得清除新的在途请求', async () => {
        const newOptions: DictOption[] = [{ label: 'New', value: 'new', tag_type: 'success' }]
        let failOld!: (reason: Error) => void
        let completeNew!: (options: DictOption[]) => void
        hoisted.mockFetchDictOptions
            .mockReturnValueOnce(new Promise((_, reject) => { failOld = reject }))
            .mockReturnValueOnce(new Promise((resolve) => { completeNew = resolve }))
            .mockResolvedValue(newOptions)
        const first = createTestScope(() => useDictOptions('task_kind'))
        const pending = first.load()
        const refresh = first.load({ force: true })
        failOld(new Error('expired request failed'))
        await pending

        const second = createTestScope(() => useDictOptions('task_kind'))
        const join = second.load()
        completeNew(newOptions)
        await Promise.all([refresh, join])
        expect(hoisted.mockFetchDictOptions).toHaveBeenCalledTimes(2)
        expect(first.options.value).toEqual(newOptions)
        expect(second.options.value).toEqual(newOptions)
    })

    it('在加载中 (loading === true) 时 locale 发生变化，应重新拉取新数据', async () => {
        const zhOptions: DictOption[] = [{ label: '启用', value: 1, tag_type: 'success' }]
        const enOptions: DictOption[] = [{ label: 'Enabled', value: 1, tag_type: 'success' }]

        let resolveZh: (value: DictOption[]) => void = () => undefined
        const zhPromise = new Promise<DictOption[]>((resolve) => {
            resolveZh = resolve
        })

        hoisted.mockFetchDictOptions.mockReturnValueOnce(zhPromise).mockResolvedValueOnce(enOptions)

        const dict = createTestScope(() => useDictOptions('common_status', fallbackOptions))
        const loadPromise = dict.load()

        useSettingStore().locale = 'en-US'
        await new Promise((resolve) => setTimeout(resolve, 0))

        resolveZh(zhOptions)
        await loadPromise
        await new Promise((resolve) => setTimeout(resolve, 50))

        expect(dict.options.value).toEqual(enOptions)
        expect(hoisted.mockFetchDictOptions).toHaveBeenCalledTimes(2)
    })
})

it('recomputes fallback labels after switching language when remote options are unavailable', async () => {
    invalidateDictOptionsCache()
    useSettingStore().locale = 'zh-CN'
    hoisted.mockFetchDictOptions.mockRejectedValue(new Error('offline'))
    const result = createTestScope(() => useDictOptions('fallback-language-test', () => [{ value: 1, label: useSettingStore().locale === 'zh-CN' ? '启用' : 'Enabled' }]))
    await result.load()
    expect(result.options.value[0].label).toBe('启用')
    useSettingStore().locale = 'en-US'
    await result.load()
    expect(result.options.value[0].label).toBe('Enabled')
    activeScopes.forEach((scope) => scope.stop())
    activeScopes.length = 0
})
