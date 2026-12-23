import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { ElCheckbox, ElDropdown, ElDropdownMenu, ElDropdownItem } from 'element-plus'
import FileGrid from './FileGrid.vue'
import type { SystemFile, SystemFileFolder } from '@/types/system'
import { RESOURCE_DRAG_MIME } from '../composables/fileDragDrop'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/helper', () => ({ formatFileSize: () => '1 KB' }))
vi.mock('@/modules/system/service', () => ({ fetchSystemFileBlob: vi.fn() }))

describe('file grid context menu', () => {
    let wrapper: VueWrapper
    const file = { id: 1, origin_name: 'report.csv', file_type: 7 } as SystemFile
    const folder = { id: 1, name: 'docs' } as SystemFileFolder
    const mountGrid = (canUpdate: boolean, canDelete: boolean) => mount(FileGrid, {
        attachTo: document.body,
        props: { files: [file], folders: [folder], selectedCategory: 'all', canDetail: true, canUpdate, canDelete },
        global: { components: { ElCheckbox, ElDropdown, ElDropdownMenu, ElDropdownItem }, stubs: { ElIcon: true } },
    })
    afterEach(() => wrapper?.unmount())
    it('previews numeric image categories and renders a separate folder entry', () => {
        wrapper = mount(FileGrid, {
            props: {
                canDetail: true,
                canUpdate: true,
                canDelete: true,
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
                canDetail: true,
                canUpdate: true,
                canDelete: true,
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
                canDetail: true,
                canUpdate: true,
                canDelete: true,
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

    it.each(['file', 'folder'])('网格 %s 的键盘事件仅对当前控件生效', async (type) => {
        wrapper = mountGrid(true, true)
        const card = wrapper.get(`.${type}-item`)
        const more = card.get('button.action-btn')
        expect(more.attributes('aria-label')).toContain(type === 'folder' ? folder.name : file.origin_name)
        await more.trigger('keydown', { key: 'Enter', code: 'Enter' })
        await more.trigger('keydown', { key: ' ', code: 'Space' })
        await more.trigger('dblclick')
        await card.get('input[type="checkbox"]').trigger('keydown', { key: ' ', code: 'Space' })
        expect(wrapper.emitted('selection-change')).toBeUndefined()
        expect(wrapper.emitted(type + '-click')).toBeUndefined()
        await card.trigger('keydown', { key: 'Enter' })
        await card.trigger('keydown', { key: ' ' })
        expect(wrapper.emitted(type + '-click')).toHaveLength(1)
        expect(wrapper.emitted('selection-change')).toHaveLength(1)
    })

    it('只读时不显示修改或删除入口，拖动也不会发出移动事件', async () => {
        wrapper = mountGrid(false, false)
        await wrapper.setProps({ selectedFiles: [file] })
        expect(wrapper.find('.item-checkbox, .is-selected').exists()).toBe(false)
        for (const card of wrapper.findAll('.file-grid-item')) {
            expect(card.attributes('draggable')).toBe('false')
            await card.trigger('keydown', { key: ' ' })
            await card.trigger('dragstart')
            await card.trigger('contextmenu', { clientX: 10, clientY: 20 })
            const menu = document.body.querySelector('.context-menu-popover')
            expect(menu?.textContent || '').not.toMatch(/rename|move|delete/i)
        }
        expect(wrapper.emitted('drag-start')).toBeUndefined()
        expect(wrapper.emitted('selection-change')).toBeUndefined()
        expect(document.body.querySelector('.context-menu-popover')?.textContent).toContain('common.actions.detail')
        document.body.querySelector<HTMLButtonElement>('.context-menu-item')?.click()
        await wrapper.get('.file-item').trigger('keydown', { key: 'Enter' })
        expect(wrapper.emitted('file-click')).toEqual([[file], [file]])
    })

    it('没有详情和操作权限时禁用文件卡片及菜单入口，保留目录打开', async () => {
        wrapper = mountGrid(false, false)
        await wrapper.setProps({ canDetail: false })
        expect(wrapper.find('.item-actions').exists()).toBe(false)
        const card = wrapper.get('.file-item')
        await card.trigger('click')
        await card.trigger('keydown', { key: 'Enter' })
        await card.trigger('contextmenu')
        expect(document.body.querySelector('.context-menu-popover')).toBeNull()
        expect(wrapper.emitted('file-click')).toBeUndefined()
        await card.trigger('keydown', { key: ' ' })
        expect(wrapper.emitted('selection-change')).toBeUndefined()
        await wrapper.get('.folder-item').trigger('keydown', { key: 'Enter' })
        expect(wrapper.emitted('folder-click')).toEqual([[folder]])
    })

    it('同 ID 文件不影响目录删除，右键操作可用键盘聚焦和退出', async () => {
        wrapper = mountGrid(false, true)
        await wrapper.setProps({ isOperationPending: (item: Pick<SystemFile, 'id' | 'item_type'>) => item.item_type === 'file' })
        const card = wrapper.get('.folder-item')
        await card.trigger('contextmenu')
        const button = document.body.querySelector<HTMLButtonElement>('.context-menu-item.danger')!
        expect(button.disabled).toBe(false)
        expect(document.activeElement).toBe(button)
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        await wrapper.vm.$nextTick()
        expect(document.body.querySelector('.context-menu-popover')).toBeNull()
        expect(document.activeElement).toBe(card.element)
        const dropdown = card.getComponent(ElDropdown)
        dropdown.vm.$emit('command', 'move')
        dropdown.vm.$emit('command', 'delete')
        expect(wrapper.emitted('folder-command')).toEqual([[{ command: 'delete', folder }]])
    })

    it('权限变化时两种菜单同时更新，已经打开的菜单命令也须校验权限与条目锁', async () => {
        wrapper = mountGrid(true, true)
        const row = wrapper.get('.file-item')
        const dropdown = row.getComponent(ElDropdown)
        const commands = () => dropdown.findAllComponents(ElDropdownItem).map((item) => item.props('command'))
        await row.trigger('contextmenu', { clientX: 10, clientY: 20 })
        expect(commands()).toEqual(['detail', 'rename', 'move', 'delete'])
        await wrapper.setProps({ canUpdate: false, isOperationPending: () => true })
        expect(commands()).toEqual(['detail', 'delete'])
        expect(document.body.querySelector('.context-menu-popover')?.textContent).not.toMatch(/rename|move/i)
        expect(document.body.querySelector<HTMLButtonElement>('.context-menu-item.danger')?.disabled).toBe(true)
        dropdown.vm.$emit('command', 'rename')
        dropdown.vm.$emit('command', 'move')
        dropdown.vm.$emit('command', 'delete')
        expect(wrapper.emitted('rename-file')).toBeUndefined()
        expect(wrapper.emitted('move-file')).toBeUndefined()
        expect(wrapper.emitted('delete-file')).toBeUndefined()
        await wrapper.setProps({ canUpdate: true, canDelete: false, isOperationPending: undefined })
        expect(commands()).toEqual(['detail', 'rename', 'move'])
        dropdown.vm.$emit('command', 'move')
        expect(wrapper.emitted('move-file')).toEqual([[file]])
        expect(document.body.querySelector('.context-menu-item.danger')).toBeNull()
    })
})
