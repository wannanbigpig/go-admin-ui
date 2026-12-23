import { describe, expect, it, vi } from 'vitest'
import { useFileFolder } from './useFileFolder'
import type { SystemFileFolder } from '@/types/system'

const mocks = vi.hoisted(() => ({ create: vi.fn(), tree: vi.fn() }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn(), warning: vi.fn() } }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn() } }))
vi.mock('@/modules/system/service', () => ({
    fetchSystemFileFolderTree: mocks.tree,
    addSystemFileFolder: mocks.create,
    modifySystemFileFolder: vi.fn(),
    removeSystemFileFolder: vi.fn(),
    fetchSystemFileFolderStats: vi.fn(),
}))

describe('file folder creation target', () => {
    it('keeps the descending server order in the folder picker and current directory', async () => {
        const folders = [
            {
                id: 2,
                name: 'Priority',
                sort: 20,
                children: [
                    { id: 8, parent_id: 2, sort: 10 },
                    { id: 6, parent_id: 2, sort: 5 },
                    { id: 7, parent_id: 2, sort: 5 },
                ],
            },
            { id: 1, name: 'Archive', sort: 0 },
        ] as SystemFileFolder[]
        mocks.tree.mockResolvedValue(folders)
        const flow = useFileFolder()
        await flow.loadFolderTree()
        expect(flow.folderSelectOptions.value[0].children?.map((f) => f.id)).toEqual([2, 1])
        expect(flow.currentLevelFolders.value.map((f) => f.id)).toEqual([2, 1])
        flow.handleFolderSelect(folders[0])
        expect(flow.currentLevelFolders.value.map((f) => f.id)).toEqual([8, 6, 7])
    })

    it('creating inside B keeps the current navigation and file query in A', async () => {
        const onSelectFolder = vi.fn()
        const folders = [
            { id: 1, name: 'A', parent_id: null, children: [{ id: 3, parent_id: 1, name: 'A child' }] },
            { id: 2, name: 'B', parent_id: null },
        ] as SystemFileFolder[]
        mocks.tree.mockResolvedValue(folders)
        mocks.create.mockResolvedValue({ id: 4 })
        const flow = useFileFolder({ onSelectFolder })
        await flow.loadFolderTree()
        flow.handleFolderSelect(folders[0])
        flow.openCreateFolderDialog(folders[1])
        expect(flow.selectedFolderId.value).toBe(1)
        expect(flow.folderPath.value.map((folder) => folder.name)).toEqual(['A'])
        expect(flow.currentLevelFolders.value.map((folder) => folder.name)).toEqual(['A child'])
        expect(flow.folderForm.parent_id).toBe(2)
        flow.showFolderDialog.value = false
        expect(onSelectFolder).toHaveBeenCalledExactlyOnceWith(1)

        flow.openCreateFolderDialog(folders[1])
        flow.folderForm.name = 'B child'
        await flow.submitFolderDialog()
        expect(mocks.create).toHaveBeenCalledWith({ name: 'B child', parent_id: 2 })
        expect(flow.selectedFolderId.value).toBe(1)
        expect(onSelectFolder).toHaveBeenCalledTimes(1)

        flow.openCreateFolderDialog()
        expect(flow.folderForm.parent_id).toBe(1)
    })
})

it('创建完成时刷新目录且保留随后重新打开的草稿', async () => {
    const savingRequest = Promise.withResolvers<void>()
    mocks.create.mockReturnValueOnce(savingRequest.promise)
    mocks.tree.mockResolvedValue([])
    const flow = useFileFolder()
    flow.openCreateFolderDialog()
    flow.folderForm.name = 'A'
    const saving = flow.submitFolderDialog()
    flow.showFolderDialog.value = false
    flow.openCreateFolderDialog()
    flow.folderForm.name = 'B'
    savingRequest.resolve()
    await saving
    expect(flow.showFolderDialog.value).toBe(true)
    expect(flow.folderForm.name).toBe('B')
    expect(mocks.tree).toHaveBeenCalled()
})
