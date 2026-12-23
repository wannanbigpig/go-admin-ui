import { flushPromises, shallowMount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/locales'
import type { SystemFile } from '@/types/system'

const request = vi.hoisted(() => vi.fn())
vi.mock('@/utils/request', () => ({ requestFileBlob: request, get: vi.fn(), post: vi.fn() }))

import FileDetailDrawer from './FileDetailDrawer.vue'

const file = {
    uuid: 'private-document',
    origin_name: 'untrusted.html',
    url: '/admin/v1/file/private-document',
    is_public: 0,
    file_type: 2,
    mime_type: 'image/png',
} as SystemFile
const tab = { opener: {}, location: { replace: vi.fn() }, close: vi.fn() }
let downloads: { url: string; name: string }[]

const mountDrawer = () =>
    shallowMount(FileDetailDrawer, {
        props: { modelValue: true, file, references: [], loading: false },
        global: {
            plugins: [i18n],
            renderStubDefaultSlot: true,
            directives: { loading: {} },
            stubs: {
                DetailHero: false,
                ElDrawer: { template: '<div><slot /><slot name="footer" /></div>' },
                ElButton: { template: '<button><slot /></button>' },
                ElTable: { template: '<div />' },
                ElLink: { template: '<a class="detail-link"><slot /></a>' },
            },
        },
    })

describe('private file document preview', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        downloads = []
        vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
        vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:document'), revokeObjectURL: vi.fn() })
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
            downloads.push({ url: this.href, name: this.download })
        })
    })
    afterEach(() => {
        vi.restoreAllMocks()
        vi.unstubAllGlobals()
        vi.useRealTimers()
    })

    it.each(['text/html', 'image/svg+xml', 'application/xhtml+xml', 'application/octet-stream', ''])('downloads %s without navigating to an executable same-origin blob', async (type) => {
        request.mockResolvedValue(new Blob(['<script>untrusted()</script>'], { type }))
        const wrapper = mountDrawer()
        await wrapper.get('.detail-link').trigger('click')
        await flushPromises()
        expect(request).toHaveBeenCalledTimes(1)
        expect(request).toHaveBeenCalledWith('/v1/file/private-document', expect.objectContaining({ silent: false }))
        expect(tab.location.replace).not.toHaveBeenCalled()
        expect(tab.close).toHaveBeenCalledOnce()
        expect(downloads).toEqual([{ url: 'blob:document', name: 'untrusted.html' }])
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:document')
        wrapper.unmount()
    })

    it.each(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain; charset=utf-8'])('preserves %s preview', async (type) => {
        request.mockResolvedValue(new Blob(['passive content'], { type }))
        const wrapper = mountDrawer()
        expect(wrapper.get('.detail-link').attributes()).toMatchObject({ target: '_blank', rel: 'noopener noreferrer' })
        await wrapper.get('.detail-link').trigger('click')
        await flushPromises()
        expect(request).toHaveBeenCalledOnce()
        expect(tab.location.replace).toHaveBeenCalledWith('blob:document')
        expect(downloads).toEqual([])
        expect(tab.opener).toBeNull()
        vi.runAllTimers()
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:document')
        wrapper.unmount()
    })

    it('closes the empty tab when the authenticated download fails', async () => {
        request.mockRejectedValue(new Error('download failed'))
        const wrapper = mountDrawer()
        await wrapper.get('.detail-link').trigger('click')
        await flushPromises()
        expect(tab.close).toHaveBeenCalledOnce()
        expect(tab.location.replace).not.toHaveBeenCalled()
        expect(downloads).toEqual([])
        wrapper.unmount()
    })
    it('downloads once with authentication and keeps the original filename if selection changes', async () => {
        let resolveDownload!: (blob: Blob) => void
        request.mockReturnValue(
            new Promise<Blob>((resolve) => {
                resolveDownload = resolve
            })
        )
        const wrapper = mountDrawer()
        const download = wrapper.findAll('button').find((button) => button.text() === '下载')!
        await download.trigger('click')
        await download.trigger('click')
        expect(request).toHaveBeenCalledOnce()
        await wrapper.setProps({ file: { ...file, uuid: 'different-file', origin_name: 'different.pdf' } })
        resolveDownload(new Blob(['original file'], { type: 'text/plain' }))
        await flushPromises()
        expect(downloads).toEqual([{ url: 'blob:document', name: 'untrusted.html' }])
        expect(window.open).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('does not offer file download or preview actions for folders', async () => {
        const wrapper = mountDrawer()
        await wrapper.setProps({ file: { ...file, item_type: 'folder', file_type: undefined, file_count: 0, child_folder_count: 0 } })
        expect(wrapper.find('.detail-link').exists()).toBe(false)
        expect(wrapper.findAll('button').map((button) => button.text())).toEqual(['关闭'])
        expect(request).not.toHaveBeenCalled()
        wrapper.unmount()
    })
})
