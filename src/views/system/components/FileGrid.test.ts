import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import FileGrid from './FileGrid.vue'
import type { SystemFile, SystemFileFolder } from '@/types/system'
import { RESOURCE_DRAG_MIME } from '../composables/fileDragDrop'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/helper', () => ({ formatFileSize: () => '1 KB' }))
vi.mock('@/modules/system/service', () => ({ fetchSystemFileBlob: vi.fn() }))

describe('file grid context menu', () => {
    let wrapper: VueWrapper
    afterEach(() => wrapper?.unmount())
    it('previews numeric image categories and renders a separate folder entry', () => {
        wrapper = mount(FileGrid, {
            props: {
                files: [
                    { id: 1, file_type: 1, mime_type: 'application/octet-stream', origin_name: 'photo', thumbnail_url: '/photo.jpg' } as SystemFile,
                    { id: 2, file_type: 2, mime_type: 'application/pdf', origin_name: 'manual.pdf', url: '/manual.pdf' } as SystemFile,
                ],
                folders: [{ id: 1, name: 'docs' } as SystemFileFolder],
                selectedCategory: 'all',
            },
            global: { stubs: { AuthenticatedFileImage: true, ElIcon: true, ElCheckbox: true, ElTooltip: true } },
        })
        expect(wrapper.findAll('.file-item authenticated-file-image-stub')).toHaveLength(1)
        expect(wrapper.findAll('.file-item .grid-placeholder')).toHaveLength(1)
        expect(wrapper.findAll('.folder-item')).toHaveLength(1)
    })

    it('keeps ordered selections across loaded pages and distinguishes folders from files when dragging', async () => {
        const source = { id: 1, origin_name: 'report.csv', file_type: 7 } as SystemFile
        const later = { id: 41, origin_name: 'later.csv', file_type: 7 } as SystemFile
        const selectedFolder = { id: '1', name: 'docs', item_type: 'folder' } as SystemFileFolder & { item_type: 'folder' }
        const duplicateFolder = { ...selectedFolder, id: 1 }
        const targetFolder = { id: 2, name: 'archive' } as SystemFileFolder
        wrapper = mount(FileGrid, {
            props: {
                files: [source],
                folders: [duplicateFolder, targetFolder],
                selectedCategory: 'all',
                selectedFiles: [selectedFolder, duplicateFolder],
            },
            global: { stubs: { ElIcon: true, ElCheckbox: true, ElDropdown: true } },
        })

        const folder = wrapper.get('.folder-item')
        const file = wrapper.get('.file-item')
        expect(folder.classes()).toContain('is-selected')
        expect(file.classes()).not.toContain('is-selected')
        await folder.trigger('keydown', { key: ' ' })
        expect(wrapper.emitted('selection-change')?.at(-1)).toEqual([[duplicateFolder]])
        await wrapper.setProps({ selectedFiles: [duplicateFolder], files: [source, later] })
        expect(folder.classes()).toContain('is-selected')

        await wrapper.findAll('.file-item')[1].trigger('keydown', { key: ' ' })
        const selection = [duplicateFolder, later]
        expect(wrapper.emitted('selection-change')?.at(-1)).toEqual([selection])
        await wrapper.setProps({ selectedFiles: selection })
        const dragged = wrapper.get('.file-item.is-selected')
        const dataTransfer = { types: [RESOURCE_DRAG_MIME], setData: vi.fn() }
        await dragged.trigger('dragstart', { dataTransfer })
        expect(dataTransfer.setData).toHaveBeenCalledWith(RESOURCE_DRAG_MIME, JSON.stringify([{ id: 1, item_type: 'folder' }, { id: 41, item_type: 'file' }]))
        expect(wrapper.emitted('drag-start')?.at(-1)).toEqual([selection])
        expect(folder.classes()).toContain('is-dragging')
        expect(file.classes()).not.toContain('is-dragging')

        await folder.trigger('drop', { dataTransfer })
        expect(wrapper.emitted('folder-drop')).toBeUndefined()
        const target = wrapper.findAll('.folder-item')[1]
        await target.trigger('dragover', { dataTransfer })
        expect(target.classes()).toContain('is-drop-target')
        await target.trigger('drop', { dataTransfer })
        expect(wrapper.emitted('folder-drop')?.at(-1)).toEqual([{ folder: targetFolder, items: selection }])
        await dragged.trigger('dragend')
        expect(wrapper.findAll('.is-dragging, .is-drop-target')).toHaveLength(0)
    })

    it.each(['folder', 'file'])('keeps %s menu open until an outside event', async (type) => {
        wrapper = mount(FileGrid, {
            attachTo: document.body,
            props: {
                files: [{ id: 1, origin_name: 'report.csv', file_type: 7 } as SystemFile],
                folders: [{ id: 2, name: 'docs' } as SystemFileFolder],
                selectedCategory: 'all',
            },
            global: { stubs: { ElIcon: { template: '<span><slot /></span>' }, ElCheckbox: true, ElImage: true, ElTooltip: true } },
        })
        await wrapper.find(`.${type}-item`).trigger('contextmenu', { clientX: 30, clientY: 40 })
        expect(document.body.querySelector('.context-menu-popover')).not.toBeNull()
        window.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
        await wrapper.vm.$nextTick()
        expect(document.body.querySelector('.context-menu-popover')).toBeNull()
    })
})
