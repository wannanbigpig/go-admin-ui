import { taskMock } from './task'
import { configurationMock } from './configuration'
import { mockPage, mockParams } from '../helpers'
import { notificationMock } from './notification'
import dayjs from 'dayjs'
import type { DashboardStatistics } from '@/api/dashboard'
import { TaskKind, TaskSource, ExportState, enumKey } from '@/constants/businessEnums'
import type { DictOption, SystemFile, SystemFileFolder, SystemFileBatchDeleteFailure, SystemFileReference } from '@/types/system'
import type { MockRoute } from '../index'
import type { ExportRecord, ExportSummary } from '@/types/exportCenter'

// 模拟系统字典选项
const dictOptionsMap: Record<string, DictOption[]> = {
    common_status: [
        { label: '正常', value: 1, tag_type: 'success' },
        { label: '禁用', value: 0, tag_type: 'danger' },
    ],
    yes_no: [
        { label: '是', value: 1, tag_type: 'success' },
        { label: '否', value: 0, tag_type: 'info' },
    ],
    task_kind: [
        { label: '异步任务', value: TaskKind.async },
        { label: '定时任务', value: TaskKind.cron },
    ],
    task_source: [
        { label: '队列', value: TaskSource.queue },
        { label: '定时调度', value: TaskSource.cron },
        { label: '手动触发', value: TaskSource.manual },
    ],
}

// 模拟文件资源文件夹
const mockFolders = [
    { id: 1, name: '全部文件', parent_id: 0, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { id: 2, name: '图片', parent_id: 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { id: 3, name: '文档', parent_id: 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
] satisfies SystemFileFolder[]

// 模拟文件资源列表
let mockFiles = [
    {
        id: 1,
        uuid: 'file-uuid-1',
        uid: 'user-1',
        uploader_name: '超级管理员',
        uploader_username: 'admin',
        folder_id: 0,
        logical_path: '/',
        origin_name: '用户头像.png',
        name: 'user_avatar_2026.png',
        path: 'uploads/images/user_avatar_2026.png',
        size: 10240,
        ext: 'png',
        hash: 'hash1',
        mime_type: 'image/png',
        file_type: 1,
        is_public: 1,
        url: 'https://placehold.co/200x200.png',
        thumbnail_url: 'https://placehold.co/200x200.png',
        storage_driver: 'local',
        storage_status: 3,
        storage_status_name: '已存储',
        reference_count: 2,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    },
    {
        id: 2,
        uuid: 'file-uuid-2',
        uid: 'user-1',
        uploader_name: '超级管理员',
        uploader_username: 'admin',
        folder_id: 0,
        logical_path: '/',
        origin_name: '系统背景图.jpg',
        name: 'bg_dashboard.jpg',
        path: 'uploads/images/bg_dashboard.jpg',
        size: 204800,
        ext: 'jpg',
        hash: 'hash2',
        mime_type: 'image/jpeg',
        file_type: 1,
        is_public: 1,
        url: 'https://placehold.co/800x600.jpg',
        thumbnail_url: 'https://placehold.co/800x600.jpg',
        storage_driver: 'local',
        storage_status: 3,
        storage_status_name: '已存储',
        reference_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    },
    {
        id: 3,
        uuid: 'file-uuid-3',
        uid: 'user-1',
        uploader_name: '超级管理员',
        uploader_username: 'admin',
        folder_id: 3,
        logical_path: '/全部文件/文档',
        origin_name: '2026年年度财务报告.pdf',
        name: 'annual_report_2026.pdf',
        path: 'uploads/docs/annual_report_2026.pdf',
        size: 512000,
        ext: 'pdf',
        hash: 'hash3',
        mime_type: 'application/pdf',
        file_type: 2,
        is_public: 1,
        url: 'https://placehold.co/pdf',
        thumbnail_url: '',
        storage_driver: 'local',
        storage_status: 3,
        storage_status_name: '已存储',
        reference_count: 5,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    },
    {
        id: 4,
        uuid: 'file-uuid-4',
        uid: 'user-1',
        uploader_name: '超级管理员',
        uploader_username: 'admin',
        folder_id: 3,
        logical_path: '/全部文件/文档',
        origin_name: '员工手册.docx',
        name: 'employee_handbook.docx',
        path: 'uploads/docs/employee_handbook.docx',
        size: 154000,
        ext: 'docx',
        hash: 'hash4',
        mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        file_type: 3,
        is_public: 1,
        url: '',
        thumbnail_url: '',
        storage_driver: 'local',
        storage_status: 3,
        storage_status_name: '已存储',
        reference_count: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    },
    {
        id: 5,
        uuid: 'file-uuid-5',
        uid: 'user-1',
        uploader_name: '超级管理员',
        uploader_username: 'admin',
        folder_id: 0,
        logical_path: '/',
        origin_name: '产品价格清单.xlsx',
        name: 'price_list_v2.xlsx',
        path: 'uploads/docs/price_list_v2.xlsx',
        size: 45600,
        ext: 'xlsx',
        hash: 'hash5',
        mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        file_type: 4,
        is_public: 1,
        url: '',
        thumbnail_url: '',
        storage_driver: 'local',
        storage_status: 3,
        storage_status_name: '已存储',
        reference_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    },
    {
        id: 6,
        uuid: 'file-uuid-6',
        uid: 'user-1',
        uploader_name: '测试用户',
        uploader_username: 'test',
        folder_id: 1,
        logical_path: '/全部文件',
        origin_name: '项目演示视频.mp4',
        name: 'demo_video.mp4',
        path: 'uploads/videos/demo_video.mp4',
        size: 12500000,
        ext: 'mp4',
        hash: 'hash6',
        mime_type: 'video/mp4',
        file_type: 9,
        is_public: 1,
        url: '',
        thumbnail_url: '',
        storage_driver: 'aliyun_oss',
        storage_status: 3,
        storage_status_name: '已存储',
        reference_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    },
    {
        id: 7,
        uuid: 'file-uuid-7',
        uid: 'user-1',
        uploader_name: '测试用户',
        uploader_username: 'test',
        folder_id: 1,
        logical_path: '/全部文件',
        origin_name: '会议录音.mp3',
        name: 'meeting_record.mp3',
        path: 'uploads/audios/meeting_record.mp3',
        size: 4500000,
        ext: 'mp3',
        hash: 'hash7',
        mime_type: 'audio/mpeg',
        file_type: 8,
        is_public: 0,
        url: '',
        thumbnail_url: '',
        storage_driver: 'local',
        storage_status: 3,
        storage_status_name: '已存储',
        reference_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    },
    {
        id: 8,
        uuid: 'file-uuid-8',
        uid: 'user-1',
        uploader_name: '超级管理员',
        uploader_username: 'admin',
        folder_id: 1,
        logical_path: '/全部文件',
        origin_name: '临时备忘录.txt',
        name: 'memo.txt',
        path: 'uploads/docs/memo.txt',
        size: 1024,
        ext: 'txt',
        hash: 'hash8',
        mime_type: 'text/plain',
        file_type: 7,
        is_public: 1,
        url: '',
        thumbnail_url: '',
        storage_driver: 'local',
        storage_status: 3,
        storage_status_name: '已存储',
        reference_count: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    },
] satisfies SystemFile[]

type MockFolder = (typeof mockFolders)[number] & { path: string; children: MockFolder[] }
type MockFile = (typeof mockFiles)[number]
type MockTrashFile = MockFile & {
    deleted_at: string
    deleted_by: string
    deleted_reason: string
}

// 列表和回收站使用相同的数字分类与存储状态筛选。
function filterFileEnums<T extends MockFile>(files: T[], params: Record<string, unknown>): T[] {
    const types = params.file_type ? String(params.file_type).split(',').map(Number) : []
    const status = Number(params.storage_status || 0)
    return files.filter((file) => (!types.length || types.includes(file.file_type)) && (!status || file.storage_status === status))
}

// 模拟回收站文件
let mockTrashFiles: MockTrashFile[] = [
    {
        id: 99,
        uuid: 'trash-uuid-1',
        uid: 'user-1',
        uploader_name: '超级管理员',
        uploader_username: 'admin',
        folder_id: 3,
        logical_path: '/全部文件/文档',
        origin_name: '被删除的无效报告.pdf',
        name: 'deleted_report.pdf',
        path: 'uploads/docs/deleted_report.pdf',
        size: 512000,
        ext: 'pdf',
        hash: 'hash99',
        mime_type: 'application/pdf',
        file_type: 2,
        is_public: 0,
        url: 'https://placehold.co/pdf',
        thumbnail_url: '',
        storage_driver: 'local',
        storage_status: 3,
        storage_status_name: '已存储',
        reference_count: 0,
        deleted_at: new Date().toISOString(),
        deleted_by: 'admin',
        deleted_reason: '过期清理',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    },
]

// 保留已删除目录的父链，恢复文件时可一并恢复其上级目录。
const deletedFolders = new Set<number>()
const findFolder = (id: number) => mockFolders.find((folder) => folder.id === id)
const folderChildren = (id: number) => mockFolders.filter((folder) => folder.parent_id === id && !deletedFolders.has(folder.id))

function targetFolderId(value: unknown) {
    const id = Number(value ?? 0)
    if (id !== 0 && (!findFolder(id) || deletedFolders.has(id))) throw new Error('Mock target folder not found')
    return id
}

function folderScope(id: number) {
    const ids = new Set([id])
    for (const parent of ids) {
        for (const child of folderChildren(parent)) ids.add(child.id)
    }
    return ids
}

function folderPath(id: number) {
    const names: string[] = []
    for (let folder = findFolder(id); folder; folder = findFolder(folder.parent_id)) names.unshift(folder.name)
    return '/' + names.join('/')
}

function folderTree(parentId = 0): MockFolder[] {
    return folderChildren(parentId).map((folder) => ({ ...folder, path: folderPath(folder.id), children: folderTree(folder.id) }))
}

function fileWithPath(file: MockFile) {
    return { ...file, display_name: file.origin_name, logical_path: folderPath(file.folder_id) }
}

function fileNameTaken(folderId: number, name: string, exceptId?: number) {
    return mockFiles.some(file => file.id !== exceptId && file.folder_id === folderId && file.origin_name === name)
}

function folderNameTaken(parentId: number, name: string, exceptId?: number) {
    return folderChildren(parentId).some(folder => folder.id !== exceptId && folder.name === name)
}

function resourceName(value: unknown) {
    const name = String(value ?? '').trim()
    if (!name || name === '.' || name === '..' || /[/\\]/.test(name)) throw new Error('Invalid Mock resource name')
    return name
}

// 恢复时对同名目录和文件自动编号。文件编号放在扩展名前。
function restoredName(name: string, isFile: boolean, taken: (candidate: string) => boolean) {
    const dot = isFile ? name.lastIndexOf('.') : -1
    const base = dot < 0 ? name : name.slice(0, dot)
    const extension = dot < 0 ? '' : name.slice(dot)
    let candidate = name
    for (let i = 1; taken(candidate); i++) {
        const suffix = ' (' + i + ')' + extension
        const room = (isFile ? 255 : 120) - Array.from(suffix).length
        candidate = Array.from(base).slice(0, room).join('') + suffix
    }
    return candidate
}

function fileReferences(file: MockFile): SystemFileReference[] {
    const avatar = file.id === 1
    return Array.from({ length: file.reference_count }, (_, index) => ({
        id: file.id * 100 + index,
        file_id: file.id,
        owner_id: index + 1,
        owner_type: avatar ? 'admin_user' : 'article',
        owner_field: avatar ? 'avatar' : 'attachment',
        source_name: avatar ? '管理员' : '文章',
        field_name: avatar ? '头像' : '附件',
        created_at: file.created_at,
    }))
}

function moveToTrash(file: MockFile, reason: string) {
    mockTrashFiles.push({ ...file, deleted_at: new Date().toISOString(), deleted_by: 'admin', deleted_reason: reason })
    mockFiles = mockFiles.filter((item) => item.id !== file.id)
}

function restoreFiles(ids: number[]) {
    const files = mockTrashFiles.filter(file => ids.includes(file.id))
    if (!files.length && ids.length) throw new Error('Mock trash file not found')
    for (const file of files) {
        for (let folder = findFolder(file.folder_id); folder; folder = findFolder(folder.parent_id)) {
            if (!deletedFolders.delete(folder.id)) continue
            const { id, parent_id } = folder
            folder.name = restoredName(folder.name, false, name => folderNameTaken(parent_id, name, id))
        }
        const restored: MockFile & Partial<MockTrashFile> = { ...file }
        delete restored.deleted_at
        delete restored.deleted_by
        delete restored.deleted_reason
        restored.origin_name = restoredName(file.origin_name, true, name => fileNameTaken(file.folder_id, name))
        mockFiles.push(restored)
    }
    mockTrashFiles = mockTrashFiles.filter((file) => !ids.includes(file.id))
    return {}
}

function destroyTrashFile(id: number) {
    const index = mockTrashFiles.findIndex(file => file.id === id)
    if (index < 0) return { id, message: '文件不存在' }
    const file = mockTrashFiles[index]
    if (file.reference_count) return { id, message: '文件已被引用', references: fileReferences(file) }
    mockTrashFiles.splice(index, 1)
}

let todoMockGroups: Array<{ id: number; name: string }> = []
let nextTodoMockGroupID = 1

const exportRecords: ExportRecord[] = [
    {
        public_id: 'cf70a3fa-d3f6-4a76-ac5c-f9ae04272001',
        export_name: '请求日志',
        scene: 1,
        status: 4,
        stage: 4,
        progress: 0,
        total_count: 0,
        processed_count: 0,
        file_uuid: '',
        file_name: '',
        file_size: 0,
        download_ready: false,
        format: 1,
        finished_at: '2026-06-10 16:56:54',
        created_at: '2026-06-10 16:56:54',
    },
    {
        public_id: 'cf70a3fa-d3f6-4a76-ac5c-f9ae04272002',
        export_name: '请求日志',
        scene: 1,
        status: 3,
        stage: 10,
        progress: 100,
        total_count: 10,
        processed_count: 10,
        file_uuid: '3181079ac2ea4ea780dc58373adbe656',
        file_name: 'request_logs_20260610113047.csv',
        file_size: 3383,
        download_ready: true,
        format: 1,
        finished_at: '2026-06-10 11:30:47',
        created_at: '2026-06-10 11:16:00',
    },
    ...([1, 2, 6, 5, 7, 8] as const).map((status, index) => ({
        public_id: `cf70a3fa-d3f6-4a76-ac5c-f9ae0427200${index + 3}`,
        export_name: '文件资源',
        scene: 2 as const,
        status,
        stage: status,
        progress: status === 2 ? 25 : 0,
        total_count: 20,
        processed_count: status === 2 ? 5 : 0,
        file_uuid: '',
        file_name: '',
        file_size: 0,
        download_ready: false,
        format: 1,
        created_at: '2026-10-21 10:00:00',
    })),
]

const exportSummary = (): ExportSummary => {
    const result: ExportSummary = { total: exportRecords.length, pending: 0, running: 0, retrying: 0, success: 0, failed: 0, canceled: 0, timeout: 0, interrupted: 0 }
    for (const record of exportRecords) {
        const key = enumKey(ExportState, record.status)
        if (key) result[key]++
    }
    return result
}

export const systemMock: MockRoute[] = [
    {
        pattern: /^\/v1\/todo\/list$/,
        method: 'GET',
        handler: () => ({
            data: [],
            total: 0,
            per_page: 5,
            current_page: 1,
            last_page: 1,
        }),
    },
    {
        pattern: /^\/v1\/todo\/summary$/,
        method: 'GET',
        handler: () => ({ pending: 0, processing: 0, overdue: 0, due_today: 0 }),
    },
    {
        pattern: /^\/v1\/todo\/groups$/,
        method: 'GET',
        handler: () => ({ groups: todoMockGroups }),
    },
    {
        pattern: /^\/v1\/todo\/group\/create$/,
        method: 'POST',
        handler: (data: unknown) => {
            const group = { id: nextTodoMockGroupID++, name: String((data as { name?: string }).name || '') }
            todoMockGroups = [...todoMockGroups, group]
            return group
        },
    },
    {
        pattern: /^\/v1\/todo\/group\/rename$/,
        method: 'POST',
        handler: (data: unknown) => {
            const input = data as { id: number; name: string }
            todoMockGroups = todoMockGroups.map((group) => (group.id === input.id ? { ...group, name: input.name } : group))
            return todoMockGroups.find((group) => group.id === input.id)
        },
    },
    {
        pattern: /^\/v1\/todo\/group\/delete$/,
        method: 'POST',
        handler: (data: unknown) => {
            todoMockGroups = todoMockGroups.filter((group) => group.id !== (data as { id: number }).id)
            return {}
        },
    },
    {
        pattern: /^\/v1\/todo\/group\/move$/,
        method: 'POST',
        handler: (data: unknown) => data,
    },
    ...configurationMock,
    {
        pattern: /^\/v1\/system\/dict\/options$/,
        method: 'GET',
        handler: (params: unknown) => {
            const p = (params || {}) as Record<string, unknown>
            const raw = p['type_code']
            const typeCode = typeof raw === 'string' ? raw : ''
            return dictOptionsMap[typeCode] || []
        },
    },
    {
        pattern: /^\/v1\/common\/ws-ticket$/,
        method: 'POST',
        handler: () => ({
            ticket: 'mock-ws-ticket-uuid-123456789',
        }),
    },
    ...notificationMock,
    {
        pattern: /^\/v1\/system\/dict\/type\/list$/,
        method: 'GET',
        handler: () => ({
            list: [
                { id: 1, type_name: '系统状态', type_code: 'common_status', status: 1, sort: 10, remark: '系统通用状态枚举', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
                { id: 2, type_name: '是否状态', type_code: 'yes_no', status: 1, sort: 20, remark: '系统是否枚举', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
            ],
            total: 2,
        }),
    },
    {
        pattern: /^\/v1\/system\/file\/folder\/tree$/,
        method: 'GET',
        handler: () => folderTree(),
    },
    {
        pattern: /^\/v1\/system\/file\/list$/,
        method: 'GET',
        handler: (params) => {
            const p = mockParams(params)
            let filtered = filterFileEnums(mockFiles, p)
            if (p.folder_id != null) {
                const folderId = Number(p.folder_id)
                const ids = Number(p.include_subfolder) === 1 ? folderScope(folderId) : new Set([folderId])
                filtered = filtered.filter((file) => ids.has(file.folder_id))
            }
            if (p.origin_name) {
                const queryStr = String(p.origin_name).toLowerCase()
                filtered = filtered.filter((file) => file.origin_name.toLowerCase().includes(queryStr))
            }
            return mockPage(filtered.map(fileWithPath), p)
        },
    },
    {
        pattern: /^\/v1\/system\/file\/folder\/create$/,
        method: 'POST',
        handler: (params) => {
            const p = mockParams(params)
            const parent_id = targetFolderId(p.parent_id)
            const name = resourceName(p.name)
            if (folderNameTaken(parent_id, name)) throw new Error('Mock folder name already used')
            const newFolder = {
                id: mockFolders.length + 1,
                name,
                parent_id,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
            }
            mockFolders.push(newFolder)
            return { ...newFolder }
        },
    },
    {
        pattern: /^\/v1\/system\/file\/folder\/update$/,
        method: 'POST',
        handler: (params) => {
            const p = mockParams(params)
            const folder = findFolder(Number(p.id))
            if (!folder || deletedFolders.has(folder.id)) throw new Error('Mock folder not found')
            const name = resourceName(p.name)
            if (folderNameTaken(folder.parent_id, name, folder.id)) throw new Error('Mock folder name already used')
            folder.name = name
            folder.updated_at = new Date().toISOString()
            return { ...folder }
        },
    },
    {
        pattern: /^\/v1\/system\/file\/folder\/delete$/,
        method: 'POST',
        handler: (params) => {
            const ids = folderScope(Number(mockParams(params).id))
            const files = mockFiles.filter((file) => ids.has(file.folder_id))
            const references = files.flatMap(fileReferences)
            if (references.length) return Promise.reject({ references })
            files.forEach((file) => moveToTrash(file, '目录删除'))
            ids.forEach((id) => deletedFolders.add(id))
            return {}
        },
    },
    {
        pattern: /^\/v1\/system\/file\/folder\/move$/,
        method: 'POST',
        handler: (params) => {
            const p = mockParams(params)
            const folder = findFolder(Number(p.id))
            const target = targetFolderId(p.target_parent_id)
            if (!folder || deletedFolders.has(folder.id) || folderScope(folder.id).has(target)) throw new Error('Invalid Mock folder move')
            if (folderNameTaken(target, folder.name, folder.id)) throw new Error('Mock folder name already used')
            folder.parent_id = target
            folder.updated_at = new Date().toISOString()
            return { ...folder }
        },
    },
    {
        pattern: /^\/v1\/system\/file\/move$/,
        method: 'POST',
        handler: (params) => {
            const p = mockParams(params)
            const ids = Array.isArray(p.ids) ? p.ids.map(Number) : [Number(p.id)]
            const target = targetFolderId(p.folder_id)
            let moved = 0
            for (const file of mockFiles) {
                if (!ids.includes(file.id)) continue
                if (fileNameTaken(target, file.origin_name, file.id)) continue
                file.folder_id = target
                file.updated_at = new Date().toISOString()
                moved++
            }
            return { total: ids.length, moved, skipped: ids.length - moved }
        },
    },
    {
        pattern: /^\/v1\/system\/file\/update$/,
        method: 'POST',
        handler: (params) => {
            const p = mockParams(params)
            const file = mockFiles.find((item) => item.id === Number(p.id))
            if (!file) throw new Error('Mock file not found')
            const name = resourceName(p.origin_name)
            if (fileNameTaken(file.folder_id, name, file.id)) throw new Error('Mock file name already used')
            file.origin_name = name
            file.ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : ''
            file.updated_at = new Date().toISOString()
            return fileWithPath(file)
        },
    },
    {
        pattern: /^\/v1\/system\/file\/delete$/,
        method: 'POST',
        handler: (params) => {
            const p = mockParams(params)
            const file = mockFiles.find((item) => item.id === Number(p.id))
            if (!file) throw new Error('Mock file not found')
            // 同步 throw 会被 Mock 层转换成通用错误，保留引用给二次确认弹窗。
            if (file.reference_count && !Number(p.force)) return Promise.reject({ references: fileReferences(file) })
            moveToTrash(file, '用户主动删除')
            return {}
        },
    },
    {
        pattern: /^\/v1\/system\/file\/batch-delete$/,
        method: 'POST',
        handler: (params) => {
            const p = mockParams(params)
            const ids = Array.isArray(p.ids) ? p.ids.map(Number) : []
            const failures: SystemFileBatchDeleteFailure[] = []
            for (const id of ids) {
                const file = mockFiles.find((item) => item.id === id)
                if (!file) failures.push({ id, message: '文件不存在' })
                else if (file.reference_count) failures.push({ id, message: '文件已被引用', references: fileReferences(file) })
                else moveToTrash(file, '批量删除')
            }
            return { total: ids.length, deleted: ids.length - failures.length, failed: failures.length, failures }
        },
    },
    {
        pattern: /^\/v1\/system\/file\/folder\/stats$/,
        method: 'GET',
        handler: (params) => {
            const ids = folderScope(Number(mockParams(params).id))
            const files = mockFiles.filter((file) => ids.has(file.folder_id))
            return { file_count: files.length, child_folder_count: ids.size - 1, total_size: files.reduce((sum, file) => sum + file.size, 0) }
        },
    },
    {
        pattern: /^\/v1\/system\/file\/references$/,
        method: 'GET',
        handler: (params) => {
            const p = mockParams(params)
            const id = Number(p.file_id || p.id)
            if (!id && !p.uuid) return []
            const file = [...mockFiles, ...mockTrashFiles].find(item => (!id || item.id === id) && (!p.uuid || item.uuid === p.uuid))
            return file ? fileReferences(file) : []
        },
    },
    {
        pattern: /^\/v1\/system\/file\/detail$/,
        method: 'GET',
        handler: (params) => {
            const id = Number(mockParams(params).id)
            const file = mockFiles.find((item) => item.id === id) || mockTrashFiles.find((item) => item.id === id)
            return file ? fileWithPath(file) : {}
        },
    },
    {
        pattern: /^\/v1\/dashboard\/overview$/,
        method: 'GET',
        handler: () => ({
            metrics: [
                { key: 1, title: '活跃用户', value: 5, compare: '较昨日', change: '+20.0%', type: 'success' },
                { key: 2, title: '请求总量', value: 1234, compare: '较昨日', change: '+15.5%', type: 'success' },
                { key: 3, title: '异常告警', value: 3, compare: '较昨日', change: '-25.0%', type: 'success' },
                { key: 4, title: '任务完成率', value: 98.5, suffix: '%', compare: '计划完成', change: '+0.0%', type: 'primary' },
            ],
            activities: [
                {
                    key: '4',
                    request_log_id: 4,
                    request_id: 'mock-request-4',
                    title: '更新系统配置',
                    operation_name: '更新系统配置',
                    desc: 'super_admin',
                    operator_account: 'super_admin',
                    operator_name: '超级管理员',
                    time: '17:42',
                    created_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
                    type: 'success',
                    operation_status: 0,
                    method: 'POST',
                    base_url: '/admin/v1/system/config/update',
                    is_high_risk: 1,
                    has_change_diff: true,
                },
                {
                    key: '3',
                    request_log_id: 3,
                    request_id: 'mock-request-3',
                    title: '删除文件',
                    operation_name: '删除文件',
                    desc: 'super_admin',
                    operator_account: 'super_admin',
                    operator_name: '超级管理员',
                    time: '17:40',
                    created_at: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
                    type: 'warning',
                    operation_status: 10001,
                    method: 'POST',
                    base_url: '/admin/v1/system/file/delete',
                    is_high_risk: 0,
                    has_change_diff: false,
                },
                {
                    key: '2',
                    request_log_id: 2,
                    request_id: 'mock-request-2',
                    title: '更新角色权限',
                    operation_name: '更新角色权限',
                    desc: 'super_admin',
                    operator_account: 'super_admin',
                    operator_name: '超级管理员',
                    time: '16:35',
                    created_at: new Date(Date.now() - 67 * 60 * 1000).toISOString(),
                    type: 'success',
                    operation_status: 0,
                    method: 'POST',
                    base_url: '/admin/v1/role/update',
                    is_high_risk: 0,
                    has_change_diff: true,
                },
            ],
            user_login: {
                last_login: new Date().toISOString(),
                last_ip: '127.0.0.1',
            },
            trend: {
                dates: ['06-04', '06-05', '06-06', '06-07', '06-08', '06-09', '06-10'],
                requests: [120, 150, 110, 180, 210, 250, 300],
                errors: [2, 1, 0, 4, 3, 5, 1],
                logins: [5, 8, 6, 7, 9, 10, 5],
            },
            response_time: {
                buckets: [
                    { label: 'lt_100ms', lower_ms: 0, upper_ms: 100, count: 950 },
                    { label: '100_300ms', lower_ms: 100, upper_ms: 300, count: 50 },
                ],
                avg_ms: 25.4,
            },
            error_codes: [
                { status_code: 400, count: 8 },
                { status_code: 401, count: 2 },
            ],
            storage: {
                total_count: 120,
                total_size_bytes: 45000000,
                by_type: [
                    { file_type: 1, count: 80, size_bytes: 15000000 },
                    { file_type: 2, count: 40, size_bytes: 30000000 },
                ],
            },
        }),
    },
    {
        pattern: /^\/v1\/dashboard\/personal$/,
        method: 'GET',
        handler: () => ({
            activities: [
                {
                    key: '4',
                    request_log_id: 4,
                    request_id: 'mock-request-4',
                    title: '更新个人资料',
                    operation_name: '更新个人资料',
                    desc: 'super_admin',
                    operator_account: 'super_admin',
                    operator_name: '超级管理员',
                    time: '17:42',
                    created_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
                    type: 'success',
                    operation_status: 0,
                    method: 'POST',
                    base_url: '/admin/v1/admin-user/update-profile',
                    is_high_risk: 1,
                    has_change_diff: true,
                },
                {
                    key: '3',
                    request_log_id: 3,
                    request_id: 'mock-request-3',
                    title: '查看产品示例',
                    operation_name: '查看产品示例',
                    desc: 'super_admin',
                    operator_account: 'super_admin',
                    operator_name: '超级管理员',
                    time: '17:40',
                    created_at: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
                    type: 'success',
                    operation_status: 0,
                    method: 'GET',
                    base_url: '/admin/v1/product/list',
                    is_high_risk: 0,
                    has_change_diff: false,
                },
            ],
            user_login: {
                last_login: new Date().toISOString(),
                last_ip: '127.0.0.1',
            },
        }),
    },
    {
        pattern: /^\/v1\/dashboard\/statistics$/,
        method: 'GET',
        handler: (params: unknown): DashboardStatistics => {
            const query = mockParams(params)
            const today = dayjs().startOf('day')
            const end = query.end_date ? dayjs(String(query.end_date)) : today
            const start = query.start_date ? dayjs(String(query.start_date)) : end.subtract(6, 'day')
            const length = end.diff(start, 'day') + 1
            if (length < 1 || length > 90 || !start.isValid() || !end.isValid()) throw new Error('Invalid dashboard date range')

            // 按距今天的天数循环取样，切换区间时相同日期的数量不变。
            const days = Array.from({ length }, (_, index) => {
                const date = start.add(index, 'day')
                const sample = Math.abs(today.diff(date, 'day')) % 7
                return {
                    date: date.format('MM-DD'),
                    request_count: [1234, 1068, 1175, 810, 970, 880, 735][sample],
                    error_count: [3, 4, 1, 0, 2, 5, 2][sample],
                    login_count: [10, 8, 6, 7, 9, 10, 5][sample],
                }
            })
            const requests = days.reduce((total, day) => total + day.request_count, 0)
            const errors = days.reduce((total, day) => total + day.error_count, 0)
            const logins = days.reduce((total, day) => total + day.login_count, 0)
            const [medium, slow, slower, slowest] = [0.05, 0.015, 0.004, 0.001].map((share) => Math.round(requests * share))
            const failed = Math.floor(errors / 5)
            const unauthorized = Math.floor(errors / 6)
            const server = Math.floor(errors / 7)
            const badRequest = errors - failed - unauthorized - server
            return {
                window_days: length,
                window_start: start.format('YYYY-MM-DD'),
                window_end: end.endOf('day').format(),
                generated_at: new Date().toISOString(),
                summary: {
                    total_requests: requests,
                    total_errors: errors,
                    total_logins: logins,
                    avg_response_ms: 25.4,
                    storage_total_count: 120,
                    storage_total_size_bytes: 45000000,
                },
                trend: { days },
                response_time: {
                    buckets: [
                        { label: 'lt_100ms', lower_ms: 0, upper_ms: 100, count: requests - medium - slow - slower - slowest },
                        { label: '100_300ms', lower_ms: 100, upper_ms: 300, count: medium },
                        { label: '300_1000ms', lower_ms: 300, upper_ms: 1000, count: slow },
                        { label: '1s_3s', lower_ms: 1000, upper_ms: 3000, count: slower },
                        { label: 'gt_3s', lower_ms: 3000, upper_ms: 0, count: slowest },
                    ],
                    avg_ms: 25.4,
                },
                errors: {
                    total: errors,
                    categories: [
                        { key: 1, title: 'HTTP 4xx', count: badRequest + unauthorized },
                        { key: 2, title: 'HTTP 5xx', count: server },
                        { key: 3, title: '业务失败', count: failed },
                    ],
                    status_codes: [
                        { status_code: 400, count: badRequest },
                        { status_code: 401, count: unauthorized },
                        { status_code: 500, count: server },
                    ].filter((item) => item.count > 0),
                    biz_status_codes: failed ? [{ status_code: 10001, count: failed }] : [],
                },
                storage: {
                    total_count: 120,
                    total_size_bytes: 45000000,
                    by_type: [
                        { file_type: 1, count: 80, size_bytes: 15000000 },
                        { file_type: 9, count: 10, size_bytes: 25000000 },
                        { file_type: 2, count: 30, size_bytes: 5000000 },
                    ],
                },
            }
        },
    },
    {
        pattern: /^\/v1\/dashboard\/monitor$/,
        method: 'GET',
        handler: () => ({
            host: {
                cpu: { usage_percent: 12.5, cores: 8 },
                memory: { total: 16384, used: 8192, available: 8192, usage_percent: 50.0 },
                disk: { total: 512, used: 256, free: 256, usage_percent: 50.0 },
                load: { load1: 0.5, load5: 0.6, load15: 0.7 },
                uptime: 86400,
                hostname: 'local-mock-server',
                os: 'macOS',
                platform: 'darwin',
                updated_at: new Date().toISOString(),
            },
            runtime: {
                goroutines: 32,
                heap_alloc: 45000000,
                heap_inuse: 60000000,
                heap_sys: 80000000,
                heap_released: 20000000,
                gc_cycles: 120,
                gc_pause_total_ns: 2500000,
                go_version: 'go1.22.0',
            },
            app: {
                online_sessions: 5,
                ws_online: 3,
                queue_pending: 0,
                queue_retrying: 0,
                queue_running: 0,
            },
        }),
    },
    {
        pattern: /^\/v1\/system\/dict\/item\/list$/,
        method: 'GET',
        handler: (params: unknown) => {
            const p = (params || {}) as Record<string, unknown>
            const typeCode = String(p.type_code || 'common_status')
            const list = (dictOptionsMap[typeCode] || []).map((option, index) => ({
                ...option, id: index + 1, type_code: typeCode, sort: (index + 1) * 10,
                is_system: 1, is_default: 0, status: 1, created_at: new Date().toISOString(),
            }))
            return { list, total: list.length }
        },
    },
    {
        pattern: /^\/v1\/system\/file\/trash\/list$/,
        method: 'GET',
        handler: (params) => {
            const p = mockParams(params)
            return mockPage(filterFileEnums(mockTrashFiles, p).map(fileWithPath), p)
        },
    },
    {
        pattern: /^\/v1\/system\/file\/trash\/restore$/,
        method: 'POST',
        handler: (params) => restoreFiles([Number(mockParams(params).id)]),
    },
    {
        pattern: /^\/v1\/system\/file\/trash\/batch-restore$/,
        method: 'POST',
        handler: (params) => {
            const { ids } = mockParams(params)
            return restoreFiles(Array.isArray(ids) ? ids.map(Number) : [])
        },
    },
    {
        pattern: /^\/v1\/system\/file\/trash\/destroy$/,
        method: 'POST',
        handler: (params) => {
            const failure = destroyTrashFile(Number(mockParams(params).id))
            if (failure) throw new Error(failure.message)
            return {}
        },
    },
    {
        pattern: /^\/v1\/system\/file\/trash\/batch-destroy$/,
        method: 'POST',
        handler: (params) => {
            const p = mockParams(params)
            const ids = Array.isArray(p.ids) ? p.ids.map(Number) : []
            const failures = ids.map(destroyTrashFile).filter(failure => failure !== undefined)
            return { total: ids.length, destroyed: ids.length - failures.length, failed: failures.length, failures }
        },
    },
    {
        pattern: /^\/v1\/log\/request\/list$/,
        method: 'GET',
        handler: () => ({
            list: [
                { id: 1, ip: '127.0.0.1', method: 'GET', path: '/v1/admin-user/get', status: 200, duration_ms: 15, created_at: new Date().toISOString() },
                { id: 2, ip: '127.0.0.1', method: 'POST', path: '/v1/login', status: 200, duration_ms: 45, created_at: new Date().toISOString() },
            ],
            total: 2,
        }),
    },
    {
        pattern: /^\/v1\/log\/request\/detail$/,
        method: 'GET',
        handler: (params: unknown) => {
            const id = Number(mockParams(params).id)
            return {
                id,
                request_id: `mock-request-${id}`,
                operation_name: id === 4 ? '更新系统配置' : '请求日志详情',
                operator_id: 1,
                operator_account: 'super_admin',
                operator_name: '超级管理员',
                method: 'POST',
                base_url: '/admin/v1/system/config/update',
                operation_status: 0,
                response_status: 200,
                is_high_risk: id === 4 ? 1 : 0,
                created_at: new Date().toISOString(),
            }
        },
    },
    {
        pattern: /^\/v1\/log\/request\/self-list$/,
        method: 'GET',
        handler: () => ({
            data: [
                {
                    id: 4,
                    request_id: 'mock-request-4',
                    request_kind: 1,
                    operator_id: 1,
                    operation_name: '更新个人资料',
                    method: 'POST',
                    base_url: '/admin/v1/admin-user/update-profile',
                    operation_status: 0,
                    operation_status_name: '成功',
                    is_high_risk: 1,
                    operator_account: 'super_admin',
                    operator_name: '超级管理员',
                    ip: '127.0.0.1',
                    execution_time_us: 18500,
                    execution_time_scope: 1,
                    response_status: 200,
                    created_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
                    change_summary: {
                        has_changes: true,
                        items: [
                            { label: '昵称', change_type: 2, before_text: '管理员', after_text: '超级管理员' },
                            { label: '密码', change_type: 4 },
                        ],
                        omitted_count: 0,
                    },
                },
                {
                    id: 3,
                    request_id: 'mock-request-3',
                    request_kind: 1,
                    operator_id: 1,
                    operation_name: '查看产品示例',
                    method: 'GET',
                    base_url: '/admin/v1/product/list',
                    operation_status: 0,
                    operation_status_name: '成功',
                    is_high_risk: 0,
                    operator_account: 'super_admin',
                    operator_name: '超级管理员',
                    ip: '127.0.0.1',
                    execution_time_us: 9200,
                    execution_time_scope: 1,
                    response_status: 200,
                    created_at: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
                },
            ],
            total: 2,
            per_page: 10,
            current_page: 1,
            last_page: 1,
        }),
    },
    {
        pattern: /^\/v1\/log\/request\/self-detail$/,
        method: 'GET',
        handler: (params: unknown) => {
            const id = Number(mockParams(params).id)
            return {
                id,
                request_id: `mock-request-${id}`,
                request_kind: 1,
                operator_id: 1,
                operation_name: id === 4 ? '更新个人资料' : '查看产品示例',
                operator_account: 'super_admin',
                operator_name: '超级管理员',
                method: id === 4 ? 'POST' : 'GET',
                base_url: id === 4 ? '/admin/v1/admin-user/update-profile' : '/admin/v1/product/list',
                operation_status: 0,
                operation_status_name: '成功',
                response_status: 200,
                is_high_risk: id === 4 ? 1 : 0,
                ip: '127.0.0.1',
                browser: 'Chrome',
                os: 'macOS',
                user_agent: 'Mozilla/5.0 (Mock)',
                execution_time_us: id === 4 ? 18500 : 9200,
                execution_time_scope: 1,
                created_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
                change_summary:
                    id === 4
                        ? {
                              has_changes: true,
                              items: [
                                  { label: '昵称', change_type: 2, before_text: '管理员', after_text: '超级管理员' },
                                  { label: '密码', change_type: 4 },
                              ],
                              omitted_count: 0,
                          }
                        : null,
            }
        },
    },
    {
        pattern: /^\/v1\/log\/login\/list$/,
        method: 'GET',
        handler: () => ({
            list: [{ id: 1, username: 'admin', ip: '127.0.0.1', status: 1, msg: '登录成功', user_agent: 'Mozilla/5.0', created_at: new Date().toISOString() }],
            total: 1,
        }),
    },
    {
        pattern: /^\/v1\/log\/request\/mask-config$/,
        method: 'GET',
        handler: () => ({
            is_enabled: 1,
            masked_fields: ['password', 'token', 'access_token'],
        }),
    },
    {
        pattern: /^\/v1\/auth\/session\/list$/,
        method: 'GET',
        handler: () => ({
            list: [
                {
                    id: 'sess-12345',
                    username: 'admin',
                    nickname: '超级管理员',
                    ip: '127.0.0.1',
                    is_current: 1,
                    location: '本地局域网',
                    user_agent: 'Chrome',
                    login_at: new Date().toISOString(),
                    active_at: new Date().toISOString(),
                },
            ],
            total: 1,
        }),
    },
    {
        pattern: /^\/v1\/system\/export\/list$/,
        method: 'GET',
        handler: (params: unknown) => {
            const query = (params || {}) as Record<string, unknown>
            const page = Math.max(1, Number(query.page) || 1)
            const perPage = Math.max(1, Number(query.per_page) || 10)
            const rows = exportRecords.filter((record) => (!query.status || record.status === query.status) && (!query.scene || record.scene === query.scene) && (!query.public_id || record.public_id === query.public_id))
            return {
                total: rows.length,
                per_page: perPage,
                current_page: page,
                last_page: Math.max(1, Math.ceil(rows.length / perPage)),
                data: rows.slice((page - 1) * perPage, page * perPage),
                summary: exportSummary(),
            }
        },
    },
    {
        pattern: /^\/v1\/system\/export\/summary$/,
        method: 'GET',
        handler: exportSummary,
    },
    {
        pattern: /^\/v1\/system\/export\/detail$/,
        method: 'GET',
        handler: (params: unknown) => {
            const { public_id: publicID } = (params || {}) as Record<string, unknown>
            const record = exportRecords.find((item) => item.public_id === publicID)
            if (!record) throw new Error('Mock export record not found')
            return { ...record }
        },
    },
    ...taskMock,
    {
        pattern: /^\/v1\/file\/[a-f0-9]{32}$/,
        method: 'GET',
        handler: () => new Blob(['mock file content'], { type: 'text/csv' }),
    },
]
