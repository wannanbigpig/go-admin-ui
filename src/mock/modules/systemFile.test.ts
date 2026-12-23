import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '@/api/system'

vi.mock('@/stores/auth', () => ({}))
vi.mock('@/stores/setting', () => ({}))
vi.mock('@/locales', () => ({}))
vi.mock('element-plus', () => ({ ElMessage: vi.fn() }))

describe('文件资源开发 Mock', () => {
    beforeEach(() => {
        // 走页面使用的请求入口，每次重新加载动态导入的 Mock 数据。
        vi.resetModules()
        vi.stubEnv('VITE_ENABLE_MOCK', 'true')
    })
    afterEach(() => {
        vi.unstubAllEnvs()
    })

    it('根目录只展示直属文件，递归或未指定目录才包含下级文件', async () => {
        const root = await api.getSystemFileList({ folder_id: 0, include_subfolder: 0 })
        expect(root.list.map((item) => item.id)).toEqual([1, 2, 5])
        expect(root.list.every((item) => item.logical_path === '/')).toBe(true)
        const recursive = await api.getSystemFileList({ folder_id: 0, include_subfolder: 1 })
        expect(recursive.total).toBeGreaterThan(root.total)
        expect(recursive).toEqual(await api.getSystemFileList())
    })

    it('按 folder_id 移动并返回移动和跳过数，根目录对应 0', async () => {
        expect(await api.moveSystemFile({ ids: [1, 404], folder_id: 3 })).toEqual({ total: 2, moved: 1, skipped: 1 })
        expect(await api.getSystemFileDetail({ id: 1 })).toMatchObject({ folder_id: 3, logical_path: '/全部文件/文档' })
        expect(await api.moveSystemFile({ ids: [1], folder_id: null })).toEqual({ total: 1, moved: 1, skipped: 0 })
        expect(await api.getSystemFileDetail({ id: 1 })).toMatchObject({ folder_id: 0, logical_path: '/' })
    })

    it('重命名后详情和按文件名筛选的列表保持一致', async () => {
        const previous = await api.getSystemFileList({ page: 2, per_page: 1 })
        const data = { id: 2, origin_name: '背景图新版.jpg' }
        expect(await api.updateSystemFile(data)).toMatchObject(data)
        expect(await api.getSystemFileDetail({ id: 2 })).toMatchObject(data)
        expect(await api.getSystemFileList({ origin_name: '新版' })).toMatchObject({ total: 1, list: [data] })
        expect(previous).toMatchObject({ page: 2, pageSize: 1, list: [{ id: 2, origin_name: '系统背景图.jpg' }] })
    })

    it('多层目录创建、移动、改名后同步树、路径、子目录过滤与递归统计', async () => {
        await api.moveSystemFile({ ids: [1, 2], folder_id: 2 })
        const folder = await api.createSystemFileFolder({ name: '示例', parent_id: 2 })
        const [root] = await api.getSystemFileFolderTree()
        expect(root.children?.find((item) => item.id === 2)?.children).toMatchObject([{ id: folder.id }])
        await api.moveSystemFile({ ids: [5], folder_id: folder.id })
        await api.moveSystemFileFolder({ id: 2, target_parent_id: null })
        await api.updateSystemFileFolder({ id: 2, name: '作品' })
        expect((await api.getSystemFileFolderTree()).find((item) => item.id === 2)).toMatchObject({ name: '作品', children: [{ id: folder.id }] })
        expect(await api.getSystemFileDetail({ id: 5 })).toMatchObject({ logical_path: '/作品/示例' })
        expect(await api.getSystemFileList({ folder_id: 2, include_subfolder: 1 })).toMatchObject({ total: 3 })
        expect(await api.getSystemFileList({ folder_id: 2 })).toMatchObject({ total: 2 })
        expect(await api.getSystemFileFolderStats({ id: 2 })).toEqual({ child_folder_count: 1, file_count: 3, total_size: 260640 })
    })

    it('按 id、file_id 或 uuid 查询引用，与列表展示的数量一致', async () => {
        const { list } = await api.getSystemFileList()
        for (const file of list) {
            const references = await api.getSystemFileReferences({ id: file.id })
            expect(references.length).toBe(file.reference_count)
            expect(await api.getSystemFileReferences({ file_id: file.id })).toEqual(references)
            expect(await api.getSystemFileReferences({ uuid: file.uuid })).toEqual(references)
        }
        expect(await api.getSystemFileReferences({ id: 1, file_id: 3 })).toHaveLength(5)
        expect(await api.getSystemFileReferences({ id: 1, uuid: 'file-uuid-3' })).toEqual([])
    })

    it('强制移入回收站后依旧保留引用，单项和批量永久删除都不能销毁引用中的文件', async () => {
        const references = await api.getSystemFileReferences({ id: 1 })
        await api.deleteSystemFile({ id: 1, force: 1 })
        expect(await api.getSystemFileReferences({ id: 1 })).toEqual(references)
        await expect(api.destroySystemFile({ id: 1 })).rejects.toBeDefined()
        expect(await api.destroySystemFileBatch({ ids: [1, 99, 99] })).toMatchObject({ total: 3, destroyed: 1, failed: 2, failures: [{ id: 1 }, { id: 99 }] })
        expect(await api.getSystemFileTrashList()).toMatchObject({ total: 1, list: [{ id: 1, reference_count: 2 }] })
        await api.restoreSystemFile({ id: 1 })
        expect(await api.getSystemFileReferences({ id: 1 })).toEqual(references)
    })

    it('恢复时遇到同名活动文件保留扩展名并追加编号，改名同步展示名及扩展名', async () => {
        await api.deleteSystemFile({ id: 2 })
        await api.updateSystemFile({ id: 1, origin_name: '系统背景图.jpg' })
        expect(await api.getSystemFileDetail({ id: 1 })).toMatchObject({ display_name: '系统背景图.jpg', ext: 'jpg' })
        await api.restoreSystemFile({ id: 2 })
        expect(await api.getSystemFileDetail({ id: 2 })).toMatchObject({ origin_name: '系统背景图 (1).jpg', display_name: '系统背景图 (1).jpg' })
        await expect(api.updateSystemFile({ id: 2, origin_name: '系统背景图.jpg' })).rejects.toBeDefined()
    })

    it('恢复删除目录的文件时区分新建的同名目录并更新路径', async () => {
        await api.moveSystemFile({ ids: [1, 2], folder_id: 2 })
        await api.deleteSystemFile({ id: 1, force: 1 })
        await api.deleteSystemFileFolder({ id: 2 })
        const folder = await api.createSystemFileFolder({ name: '图片', parent_id: 1 })
        await api.restoreSystemFile({ id: 2 })
        expect(await api.getSystemFileDetail({ id: 2 })).toMatchObject({ logical_path: '/全部文件/图片 (1)' })
        expect((await api.getSystemFileFolderTree())[0].children).toContainEqual(expect.objectContaining({ id: folder.id, name: '图片' }))
        await expect(api.updateSystemFileFolder({ id: folder.id, name: '图片 (1)' })).rejects.toBeDefined()
    })

    it('批量删除和销毁只统计实际成功的文件，返回失败详情', async () => {
        const result = await api.deleteSystemFileBatch({ ids: [1, 2, 404] })
        expect(result).toMatchObject({ total: 3, deleted: 1, failed: 2, failures: [{ id: 1 }, { id: 404 }] })
        expect(result.failures?.[0].references).toHaveLength(2)
        expect((await api.getSystemFileTrashList()).list.map((file) => file.id)).toEqual([99, 2])
        expect(await api.getSystemFileTrashList({ page: 2, per_page: 1 })).toMatchObject({ total: 2, page: 2, pageSize: 1, list: [{ id: 2 }] })
        expect(await api.destroySystemFileBatch({ ids: [2, 404] })).toMatchObject({ total: 2, destroyed: 1, failed: 1, failures: [{ id: 404 }] })
    })

    it('单删和级联删除保留被引用的文件并返回引用明细，强制删除后允许移入回收站', async () => {
        await api.moveSystemFile({ ids: [1, 2], folder_id: 2 })
        const references = await api.getSystemFileReferences({ id: 1 })
        await expect(api.deleteSystemFile({ id: 1 })).rejects.toMatchObject({ references })
        await expect(api.deleteSystemFileFolder({ id: 2 })).rejects.toMatchObject({ references })
        expect(await api.getSystemFileList({ folder_id: 2 })).toMatchObject({ total: 2 })
        await api.deleteSystemFile({ id: 1, force: 1 })
        await api.deleteSystemFileFolder({ id: 2 })
        expect(await api.getSystemFileList({ folder_id: 2 })).toMatchObject({ total: 0 })
        expect(await api.getSystemFileTrashList()).toMatchObject({ total: 3 })
        await api.restoreSystemFile({ id: 2 })
        expect((await api.getSystemFileFolderTree())[0].children).toContainEqual(expect.objectContaining({ id: 2 }))
    })

    it('根目录中新建目录后可批量移动和恢复，重名文件跳过', async () => {
        const folder = await api.createSystemFileFolder({ name: '归档', parent_id: null })
        expect(await api.getSystemFileFolderTree()).toContainEqual(expect.objectContaining({ id: folder.id, parent_id: 0 }))
        await api.updateSystemFile({ id: 6, origin_name: '系统背景图.jpg' })
        expect(await api.moveSystemFile({ ids: [2, 5, 6], folder_id: folder.id })).toEqual({ total: 3, moved: 2, skipped: 1 })
        expect(await api.deleteSystemFileBatch({ ids: [2, 5] })).toMatchObject({ total: 2, deleted: 2, failed: 0 })
        await api.restoreSystemFileBatch({ ids: [2, 5] })
        expect(await api.getSystemFileList({ folder_id: folder.id })).toMatchObject({ total: 2, list: [{ id: 2 }, { id: 5 }] })
    })
})
