import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SystemFile } from '@/types/system'

const fetchBlob = vi.hoisted(() => vi.fn())
vi.mock('@/modules/system/service', () => ({ fetchSystemFileBlob: fetchBlob }))

import AuthenticatedFileImage from './AuthenticatedFileImage.vue'

const file = (isPublic: number) => ({
    uuid: '0123456789abcdef0123456789abcdef',
    origin_name: 'photo.jpg',
    thumbnail_url: 'https://example.com/thumb.jpg',
    url: 'https://example.com/photo.jpg',
    is_public: isPublic,
}) as SystemFile

const mockThumbnailVisibility = () => {
    const observers: Array<{ observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; intersect: (isIntersecting: boolean) => void }> = []
    class MockIntersectionObserver {
        observe = vi.fn()
        disconnect = vi.fn()

        constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
            observers.push({ observe: this.observe, disconnect: this.disconnect, intersect: (isIntersecting) => callback([{ isIntersecting }]) })
        }
    }
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
    return observers
}

describe('AuthenticatedFileImage', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        fetchBlob.mockResolvedValue(new Blob(['image'], { type: 'image/jpeg' }))
        vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:private-image'), revokeObjectURL: vi.fn() })
    })
    afterEach(() => vi.unstubAllGlobals())

    it('fetches private thumbnail and preview with the authenticated request', async () => {
        const wrapper = mount(AuthenticatedFileImage, {
            props: { file: file(0), preview: true },
            global: { stubs: { ElImage: { props: ['src'], emits: ['click'], template: '<img :src="src" @click="$emit(\'click\', $event)" />' }, ElImageViewer: true, ElIcon: true } },
        })
        await flushPromises()
        expect(fetchBlob).toHaveBeenCalledWith(file(0).uuid, 'thumb', expect.any(AbortSignal))
        expect(wrapper.get('img').attributes('src')).toBe('blob:private-image')

        await wrapper.get('img').trigger('click')
        await flushPromises()
        expect(fetchBlob).toHaveBeenCalledWith(file(0).uuid, undefined, expect.any(AbortSignal))
        expect(wrapper.findComponent({ name: 'ElImageViewer' }).exists()).toBe(true)
        wrapper.unmount()
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:private-image')
    })

    it('keeps public images on their direct URL without fetching blobs', async () => {
        const observers = mockThumbnailVisibility()
        const wrapper = mount(AuthenticatedFileImage, {
            props: { file: file(1), lazy: true },
            global: { stubs: { ElImage: { props: ['src', 'lazy'], template: '<img :src="src" :data-lazy="lazy" />' }, ElImageViewer: true, ElIcon: true } },
        })
        await flushPromises()
        expect(wrapper.get('img').attributes('src')).toBe('https://example.com/thumb.jpg')
        expect(wrapper.get('img').attributes('alt')).toBe('photo.jpg')
        expect(wrapper.get('img').attributes('data-lazy')).toBe('true')
        expect(fetchBlob).not.toHaveBeenCalled()
        expect(observers).toHaveLength(0)
        wrapper.unmount()
    })

    it('requests a lazy private thumbnail exactly once, after it enters the visible area', async () => {
        const observers = mockThumbnailVisibility()
        const wrapper = mount(AuthenticatedFileImage, {
            props: { file: file(0), lazy: true },
            global: { stubs: { ElImage: { props: ['src'], template: '<img :src="src" />' }, ElImageViewer: true, ElIcon: true } },
        })
        await flushPromises()
        expect(fetchBlob).toHaveBeenCalledTimes(0)
        expect(observers[0].observe).toHaveBeenCalledWith(wrapper.element)
        observers[0].intersect(false)
        expect(fetchBlob).toHaveBeenCalledTimes(0)

        observers[0].intersect(true)
        await flushPromises()
        expect(fetchBlob).toHaveBeenCalledTimes(1)
        expect(fetchBlob).toHaveBeenCalledWith(file(0).uuid, 'thumb', expect.any(AbortSignal))
        expect(wrapper.get('img').attributes('src')).toBe('blob:private-image')
        expect(observers[0].disconnect).toHaveBeenCalled()

        observers[0].intersect(false)
        observers[0].intersect(true)
        expect(fetchBlob).toHaveBeenCalledTimes(1)
        expect(URL.revokeObjectURL).not.toHaveBeenCalled()
        wrapper.unmount()
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:private-image')
    })

    it('drops an old visibility callback and an in-flight request when the file changes', async () => {
        const observers = mockThumbnailVisibility()
        const wrapper = mount(AuthenticatedFileImage, {
            props: { file: file(0), lazy: true },
            global: { stubs: { ElImage: { props: ['src'], template: '<img :src="src" />' }, ElImageViewer: true, ElIcon: true } },
        })
        await flushPromises()
        await wrapper.setProps({ file: { ...file(0), uuid: 'next-file' } })
        expect(observers[0].disconnect).toHaveBeenCalled()
        observers[0].intersect(true)
        expect(fetchBlob).toHaveBeenCalledTimes(0)

        let finishRequest!: (blob: Blob) => void
        fetchBlob.mockReturnValueOnce(new Promise<Blob>((resolve) => (finishRequest = resolve)))
        observers[1].intersect(true)
        const signal: AbortSignal = fetchBlob.mock.calls[0][2]
        expect(fetchBlob).toHaveBeenCalledWith('next-file', 'thumb', signal)
        await wrapper.setProps({ file: { ...file(0), uuid: 'third-file' } })
        expect(signal.aborted).toBe(true)
        finishRequest(new Blob(['late image']))
        await flushPromises()
        expect(URL.createObjectURL).not.toHaveBeenCalled()
        expect(fetchBlob).toHaveBeenCalledTimes(1)

        wrapper.unmount()
        expect(observers[2].disconnect).toHaveBeenCalled()
        observers[2].intersect(true)
        expect(fetchBlob).toHaveBeenCalledTimes(1)
    })

    it('falls back to eager private thumbnail display without IntersectionObserver', async () => {
        vi.stubGlobal('IntersectionObserver', undefined)
        const wrapper = mount(AuthenticatedFileImage, {
            props: { file: file(0), lazy: true },
            global: { stubs: { ElImage: { props: ['src', 'lazy'], template: '<img :src="src" :data-lazy="lazy" />' }, ElImageViewer: true, ElIcon: true } },
        })
        await flushPromises()
        expect(fetchBlob).toHaveBeenCalledExactlyOnceWith(file(0).uuid, 'thumb', expect.any(AbortSignal))
        expect(wrapper.get('img').attributes('data-lazy')).toBe('false')
        expect(wrapper.get('img').attributes('src')).toBe('blob:private-image')
        wrapper.unmount()
    })
})

it('authenticates a saved picker value containing only its protected preview URL', async () => {
    fetchBlob.mockResolvedValue(new Blob(['image']))
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:saved-image'), revokeObjectURL: vi.fn() })
    const wrapper = mount(AuthenticatedFileImage, {
        props: { file: { url: '/admin/v1/file/saved-private-uuid?variant=thumb' } },
        global: { stubs: { ElImage: { props: ['src'], template: '<img :src="src" />' }, ElImageViewer: true, ElIcon: true } },
    })
    await flushPromises()
    expect(fetchBlob).toHaveBeenCalledWith('saved-private-uuid', 'thumb', expect.any(AbortSignal))
    expect(wrapper.get('img').attributes('src')).toBe('blob:saved-image')
    wrapper.unmount()
    vi.unstubAllGlobals()
})
