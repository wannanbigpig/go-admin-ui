<template>
    <aside class="file-sidebar">
        <div class="sidebar-section">
            <div class="sidebar-section-title">{{ t('system.file.favorites') }}</div>
            <ul class="sidebar-nav">
                <li v-for="category in categories" :key="category.value">
                    <button
                        type="button"
                        :aria-current="selectedCategory === category.value ? 'true' : undefined"
                        @click="emit('select-category', category.value)"
                    >
                        <el-icon><component :is="category.icon" /></el-icon>
                        <span>{{ t(category.label) }}</span>
                    </button>
                </li>
            </ul>
        </div>

        <div class="sidebar-section">
            <div class="sidebar-section-title">
                <span>{{ t('system.file.folders') }}</span>
                <el-button :aria-label="t('system.file.createFolder')" v-if="canUpdate" type="primary" link @click="emit('open-folder-dialog')">
                    <el-icon><Plus /></el-icon>
                </el-button>
            </div>
            <div v-if="$slots['folder-options']" class="sidebar-folder-options">
                <slot name="folder-options" />
            </div>
            <el-tree
                class="folder-tree"
                :data="folderTree"
                node-key="id"
                highlight-current
                :current-node-key="selectedFolderId ?? undefined"
                :props="{ label: 'name', children: 'children' }"
                @node-click="(data: FolderTreeNode) => emit('select-folder', data)"
            >
                <template #default="{ node, data }: { node: { label: string }; data: FolderTreeNode }">
                    <div
                        class="folder-node-custom"
                        :class="{ 'is-drop-target': isDropTarget(data), 'is-dragging': isDraggedFolder(data) }"
                        :draggable="canUpdate && !data.isRoot"
                        @dragstart="handleFolderDragStart($event, data)"
                        @dragend="handleDragEnd"
                        @dragenter="handleFolderDragEnter($event, data)"
                        @dragover="handleFolderDragOver($event, data)"
                        @dragleave="handleFolderDragLeave($event, data)"
                        @drop="handleFolderDrop($event, data)"
                    >
                        <el-icon><Folder /></el-icon>
                        <span class="folder-name-label">{{ node.label }}</span>
                        <el-dropdown
                            v-if="!data.isRoot && (canUpdate || canDelete)"
                            trigger="click"
                            @command="(command: string) => emit('folder-command', { command, folder: data })"
                        >
                            <button type="button" class="more-icon" :aria-label="node.label + ' ' + t('layout.more')" @click.stop @keydown.stop>
                                <el-icon><MoreFilled /></el-icon>
                            </button>
                            <template #dropdown>
                                <el-dropdown-menu>
                                    <el-dropdown-item v-if="canUpdate" command="create">{{ t('system.file.createSubFolder') }}</el-dropdown-item>
                                    <el-dropdown-item v-if="canUpdate" command="rename">{{ t('system.file.rename') }}</el-dropdown-item>
                                    <el-dropdown-item v-if="canUpdate" command="move">{{ t('system.file.moveFolder') }}</el-dropdown-item>
                                    <el-dropdown-item v-if="canDelete" command="delete" :disabled="isOperationPending(toFolderOperationItem(data))" :divided="canUpdate">{{ t('common.actions.delete') }}</el-dropdown-item>
                                </el-dropdown-menu>
                            </template>
                        </el-dropdown>
                    </div>
                </template>
            </el-tree>
        </div>

        <div v-if="canDetail" class="sidebar-section mt-auto">
            <ul class="sidebar-nav">
                <li>
                    <button type="button" @click="emit('open-trash-dialog')">
                        <el-icon><Delete /></el-icon>
                        <span>{{ t('system.file.trash') }}</span>
                    </button>
                </li>
            </ul>
        </div>
    </aside>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { Files, Picture, VideoCamera, Headset, Folder, Delete, MoreFilled, Plus, Document, More } from '@element-plus/icons-vue'
import { useI18n } from 'vue-i18n'
import type { SystemFileFolder } from '@/types/system'
import { useFilePermissions } from '../composables/useFilePermissions'
import { RESOURCE_DRAG_MIME, isResourceDragEvent } from '../composables/fileDragDrop'
import type { FileOperationItem } from '../composables/useFileOperations'

const categories = [
    { value: 'all', label: 'system.file.allFiles', icon: Files },
    { value: 'image', label: 'system.file.fileTypes.image', icon: Picture },
    { value: 'video', label: 'system.file.fileTypes.video', icon: VideoCamera },
    { value: 'audio', label: 'system.file.fileTypes.audio', icon: Headset },
    { value: 'document', label: 'system.file.fileTypes.document', icon: Document },
    { value: 'archive', label: 'system.file.fileTypes.archive', icon: Files },
    { value: 'other', label: 'system.file.fileTypes.other', icon: More },
] as const

const { t } = useI18n()
const { canDetail, canUpdate, canDelete } = useFilePermissions()

type FolderTreeNode = SystemFileFolder & { isRoot?: boolean; children?: FolderTreeNode[] }

interface Props {
    folderTree: SystemFileFolder[]
    isOperationPending: (item: FileOperationItem) => boolean
    selectedFolderId: number | string | null
    selectedCategory: string
    draggingItems?: FileOperationItem[]
    dropTargetFolderId?: number | string | null
}

const props = withDefaults(defineProps<Props>(), {
    draggingItems: () => [],
    dropTargetFolderId: null,
})

const emit = defineEmits<{
    (e: 'select-category', category: string): void
    (e: 'select-folder', folder: FolderTreeNode): void
    (e: 'open-folder-dialog'): void
    (e: 'open-trash-dialog'): void
    (e: 'folder-command', payload: { command: string; folder: SystemFileFolder }): void
    (e: 'drag-start', items: FileOperationItem[]): void
    (e: 'drag-end'): void
    (e: 'folder-drop', folder: FolderTreeNode): void
    (e: 'folder-drag-enter', folder: FolderTreeNode): void
    (e: 'folder-drag-leave', folder: FolderTreeNode): void
}>()

const draggingFolderId = ref<number | string | null>(null)

const toFolderOperationItem = (folder: FolderTreeNode): FileOperationItem => ({
    ...folder,
    item_type: 'folder',
    origin_name: folder.name,
})

const isDraggedFolder = (folder: FolderTreeNode) => {
    if (draggingFolderId.value !== null) {
        return String(draggingFolderId.value) === String(folder.id)
    }
    return props.draggingItems.some((item) => item.item_type === 'folder' && String(item.id) === String(folder.id))
}

const isDropTarget = (folder: FolderTreeNode) => {
    return props.dropTargetFolderId !== null && String(props.dropTargetFolderId) === String(folder.id)
}

const handleFolderDragStart = (event: DragEvent, folder: FolderTreeNode) => {
    if (!canUpdate.value || folder.isRoot) return event.preventDefault()
    draggingFolderId.value = folder.id
    const draggingItems = [toFolderOperationItem(folder)]
    event.dataTransfer?.setData(RESOURCE_DRAG_MIME, JSON.stringify([{ id: folder.id, item_type: 'folder' }]))
    event.dataTransfer?.setData('text/plain', folder.name)
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move'
    }
    emit('drag-start', draggingItems)
}

const handleFolderDragEnter = (event: DragEvent, folder: FolderTreeNode) => {
    if (!canUpdate.value || !isResourceDragEvent(event) || folder.isRoot) return
    emit('folder-drag-enter', folder)
}

const handleFolderDragOver = (event: DragEvent, folder: FolderTreeNode) => {
    if (!canUpdate.value || !isResourceDragEvent(event) || folder.isRoot) return
    event.preventDefault()
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move'
    }
    emit('folder-drag-enter', folder)
}

const handleFolderDragLeave = (event: DragEvent, folder: FolderTreeNode) => {
    if (!canUpdate.value || !isResourceDragEvent(event) || folder.isRoot) return
    const current = event.currentTarget as HTMLElement | null
    const related = event.relatedTarget as Node | null
    if (current && related && current.contains(related)) return
    emit('folder-drag-leave', folder)
}

const handleFolderDrop = (event: DragEvent, folder: FolderTreeNode) => {
    if (!canUpdate.value || !isResourceDragEvent(event) || folder.isRoot) return
    event.preventDefault()
    event.stopPropagation()
    emit('folder-drop', folder)
}

const handleDragEnd = () => {
    draggingFolderId.value = null
    emit('drag-end')
}
</script>

<style scoped lang="scss">
.file-sidebar {
    background: var(--el-fill-color-light);
    border-right: 1px solid var(--el-border-color-lighter);
    padding: 20px 0;
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow-y: auto;
}

.sidebar-section {
    padding: 0 var(--xl-space-3);
    margin-bottom: var(--xl-space-5);
}

.sidebar-section-title {
    padding: 0 var(--xl-space-3);
    font-size: var(--xl-font-sm);
    font-weight: 600;
    color: var(--el-text-color-secondary);
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: var(--xl-space-2);
    display: flex;
    justify-content: space-between;
    align-items: center;
}

.sidebar-nav {
    list-style: none;
    padding: 0;
    margin: 0;

    button {
        width: 100%;
        border: 0;
        background: transparent;
        font: inherit;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: var(--xl-space-2) var(--xl-space-3);
        border-radius: var(--xl-radius-md);
        cursor: pointer;
        transition: all 0.2s;
        color: var(--el-text-color-regular);
        font-size: 14px;

        &:hover {
            background: var(--el-fill-color);
        }

        &[aria-current="true"] {
            background: var(--el-color-primary-light-9);
            color: var(--el-color-primary);
            font-weight: 600;
        }

        .el-icon {
            font-size: 16px;
        }
    }
}

.sidebar-folder-options {
    padding: 0 var(--xl-space-3);
    margin-bottom: var(--xl-space-2);
}

.folder-tree {
    background: transparent;

    :deep(.el-tree-node__content) {
        height: 36px;
        border-radius: var(--xl-radius-md);
        margin-bottom: 2px;

        &:hover {
            background: var(--el-fill-color);
        }
    }

    :deep(.el-tree-node.is-current > .el-tree-node__content) {
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);
    }
}

.folder-node-custom {
    display: flex;
    align-items: center;
    gap: var(--xl-space-2);
    flex: 1;
    min-width: 0;
    border-radius: var(--xl-radius-sm);
    padding-right: var(--xl-space-1);
    transition:
        background-color 0.2s ease,
        box-shadow 0.2s ease,
        opacity 0.2s ease;

    &.is-drop-target {
        background: var(--el-color-primary-light-8);
        box-shadow: inset 0 0 0 1px var(--el-color-primary);
    }

    &.is-dragging {
        opacity: 0.5;
    }

    .el-icon {
        color: var(--el-color-primary);
        font-size: 14px;
    }

    .folder-name-label {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .more-icon {
        display: inline-flex;
        align-items: center;
        background: transparent;
        border: 0;
        padding: 4px;
        cursor: pointer;
        opacity: 0;
        font-size: var(--xl-font-sm);
        transition: opacity 0.2s;
        margin-right: var(--xl-space-1);
    }

    &:hover .more-icon,
    &:focus-within .more-icon,
    .more-icon[aria-expanded="true"] {
        opacity: 1;
    }
}

.mt-auto {
    margin-top: auto;
}
</style>
