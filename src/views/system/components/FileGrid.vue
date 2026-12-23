<template>
    <div
        class="file-grid-view"
        :class="{
            'is-empty': !files.length && (!folders.length || selectedCategory !== 'all'),
            'has-selection': hasSelection,
        }"
    >
        <!-- Folders first -->
        <template v-if="selectedCategory === 'all'">
            <div
                v-for="folder in folders"
                :key="folder.id"
                class="file-grid-item folder-item"
                :class="{ 'is-selected': isFolderSelected(folder), 'is-drop-target': isDropTarget(folder), 'is-dragging': isDraggedFolder(folder) }"
                role="button"
                tabindex="0"
                :draggable="canUpdate"
                @click="handleFolderClick(folder)"
                @dblclick="emit('folder-click', folder)"
                @dragstart="handleFolderDragStart($event, folder)"
                @dragend="handleDragEnd"
                @dragenter="handleFolderDragEnter($event, folder)"
                @dragover="handleFolderDragOver($event, folder)"
                @dragleave="handleFolderDragLeave($event, folder)"
                @drop="handleFolderDrop($event, folder)"
                @keydown.enter.self="emit('folder-click', folder)"
                @keydown.space.self.prevent="toggleFolderSelection(folder)"
                @contextmenu.prevent.stop="openContextMenu($event, { type: 'folder', item: folder })"
            >
                <div v-if="canSelect" class="item-checkbox" @click.stop @dblclick.stop>
                    <el-checkbox :aria-label="folder.name" :model-value="isFolderSelected(folder)" @change="toggleFolderSelection(folder)" />
                </div>
                <div class="item-icon-box">
                    <div class="folder-icon">
                        <el-icon :size="48"><FolderOpened /></el-icon>
                    </div>
                </div>
                <div class="item-name" :title="folder.name">{{ folder.name }}</div>

                <div v-if="folderActions.length" class="item-actions" @click.stop="closeContextMenu" @dblclick.stop>
                    <el-dropdown trigger="click" @command="(cmd: string) => handleCommand(cmd, { type: 'folder', item: folder })">
                        <button type="button" class="action-btn" :aria-label="t('layout.more') + ' ' + folder.name">
                            <el-icon><MoreFilled /></el-icon>
                        </button>
                        <template #dropdown>
                            <el-dropdown-menu>
                                <el-dropdown-item
                                    v-for="(action, index) in folderActions"
                                    :key="action.command"
                                    :command="action.command"
                                    :disabled="isDisabled(action.command, { type: 'folder', item: folder })"
                                    :divided="action.command === 'delete' && index > 0"
                                    :class="{ 'text-danger': action.command === 'delete' }"
                                >
                                    <el-icon><component :is="action.icon" /></el-icon>{{ action.label }}
                                </el-dropdown-item>
                            </el-dropdown-menu>
                        </template>
                    </el-dropdown>
                </div>
            </div>
        </template>

        <!-- Files -->
        <div
            v-for="file in files"
            :key="file.id"
            class="file-grid-item file-item"
            :class="{ 'is-selected': isFileSelected(file), 'is-dragging': isDraggedFile(file) }"
            role="button"
            tabindex="0"
            :draggable="canUpdate"
            @click="handleFileClick(file)"
            @dragstart="handleFileDragStart($event, file)"
            @dragend="handleDragEnd"
            @keydown.enter.self="handleFileClick(file)"
            @keydown.space.self.prevent="toggleFileSelection(file)"
            @contextmenu.prevent.stop="openContextMenu($event, { type: 'file', item: file })"
        >
            <!-- Checkbox -->
            <div v-if="canSelect" class="item-checkbox" @click.stop @dblclick.stop>
                <el-checkbox :aria-label="file.origin_name" :model-value="isFileSelected(file)" @change="toggleFileSelection(file)" />
            </div>

            <div class="item-icon-box">
                <AuthenticatedFileImage v-if="isImageFile(file) && getFileThumbnailUrl(file)" :file="file" class="grid-thumbnail" lazy>
                    <template #placeholder>
                        <div class="image-slot">
                            <el-icon><Picture /></el-icon>
                        </div>
                    </template>
                </AuthenticatedFileImage>
                <div v-else class="grid-placeholder">
                    <el-icon :size="40" color="var(--el-text-color-placeholder)"><Document /></el-icon>
                    <span class="grid-ext">{{ file.ext?.toUpperCase() }}</span>
                </div>
            </div>
            <div class="item-name" :title="file.origin_name">{{ file.origin_name }}</div>
            <div class="item-size">{{ formatFileSize(file.size) }}</div>

            <div v-if="fileActions.length" class="item-actions" @click.stop="closeContextMenu" @dblclick.stop>
                <el-dropdown trigger="click" @command="(cmd: string) => handleCommand(cmd, { type: 'file', item: file })">
                    <button type="button" class="action-btn" :aria-label="t('layout.more') + ' ' + file.origin_name">
                        <el-icon><MoreFilled /></el-icon>
                    </button>
                    <template #dropdown>
                        <el-dropdown-menu>
                            <el-dropdown-item
                                v-for="(action, index) in fileActions"
                                :key="action.command"
                                :command="action.command"
                                :disabled="isDisabled(action.command, { type: 'file', item: file })"
                                :divided="action.command === 'delete' && index > 0"
                                :class="{ 'text-danger': action.command === 'delete' }"
                            >
                                <el-icon><component :is="action.icon" /></el-icon>{{ action.label }}
                            </el-dropdown-item>
                        </el-dropdown-menu>
                    </template>
                </el-dropdown>
            </div>
        </div>

        <el-empty v-if="!files.length && (!folders.length || selectedCategory !== 'all')" :description="t('common.noData')" class="empty-state" />

        <!-- Custom Context Menu -->
        <teleport to="body">
            <div
                v-if="contextMenu && contextActions.length"
                ref="contextPanel"
                class="context-menu-popover"
                tabindex="-1"
                :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
                @keydown.esc.stop="dismissContextMenu"
            >
                <button
                    v-for="action in contextActions"
                    :key="action.command"
                    type="button"
                    class="context-menu-item"
                    :class="{ danger: action.command === 'delete' }"
                    :disabled="isDisabled(action.command, contextMenu.target)"
                    @click="handleCommand(action.command, contextMenu.target)"
                >
                    <el-icon><component :is="action.icon" /></el-icon>
                    <span>{{ action.label }}</span>
                </button>
            </div>
        </teleport>
    </div>
</template>

<script setup lang="ts">
import { FileKind } from '@/constants/businessEnums'
import { computed, shallowRef, onMounted, onBeforeUnmount, nextTick, ref, useTemplateRef, type Component } from 'vue'
import { FolderOpened, Document, Picture, MoreFilled, Edit, Rank, Delete, InfoFilled } from '@element-plus/icons-vue'
import { useI18n } from 'vue-i18n'
import { formatFileSize } from '@/utils/helper'
import type { SystemFile, SystemFileFolder } from '@/types/system'
import { RESOURCE_DRAG_MIME, isResourceDragEvent } from '../composables/fileDragDrop'
import type { FileOperationItem } from '../composables/useFileOperations'
import AuthenticatedFileImage from './AuthenticatedFileImage.vue'

const { t } = useI18n()

interface Props {
    files: SystemFile[]
    folders: SystemFileFolder[]
    selectedCategory: string
    selectedFiles?: FileOperationItem[]
    canDetail: boolean
    canUpdate: boolean
    canDelete: boolean
    isOperationPending?: (item: Pick<SystemFile, 'id' | 'item_type'>) => boolean
}

const props = withDefaults(defineProps<Props>(), {
    selectedFiles: () => [],
})

const emit = defineEmits<{
    (e: 'folder-click', folder: SystemFileFolder): void
    (e: 'file-click', file: SystemFile): void
    (e: 'selection-change', selection: FileOperationItem[]): void
    (e: 'folder-command', payload: { command: string; folder: SystemFileFolder }): void
    (e: 'folder-drop', payload: { folder: SystemFileFolder; items: FileOperationItem[] }): void
    (e: 'drag-start', items: FileOperationItem[]): void
    (e: 'drag-end'): void
    (e: 'rename-file', file: SystemFile): void
    (e: 'delete-file', file: SystemFile): void
    (e: 'move-file', file: SystemFile): void
}>()

const isImageFile = (file: SystemFile) => {
    return file.file_type === FileKind.image || String(file.mime_type || '').startsWith('image/')
}

const getFileThumbnailUrl = (file: SystemFile) => file.thumbnail_url || file.url || ''

const getItemType = (item: FileOperationItem) => (item.item_type === 'folder' ? 'folder' : 'file')

const getItemKey = (type: 'folder' | 'file', id: number | string) => `${type}-${id}`
const getOperationItemKey = (item: FileOperationItem) => getItemKey(getItemType(item), item.id)
const canSelect = computed(() => props.canUpdate || props.canDelete)
const hasSelection = computed(() => canSelect.value && props.selectedFiles.length > 0)
const selectedItemKeys = computed(() => new Set(hasSelection.value ? props.selectedFiles.map(getOperationItemKey) : []))

const toFolderSelectionItem = (folder: SystemFileFolder): FileOperationItem => ({
    ...folder,
    item_type: 'folder',
    origin_name: folder.name,
})

const isItemSelected = (item: FileOperationItem) => {
    return selectedItemKeys.value.has(getOperationItemKey(item))
}

// 多选判断
const isFileSelected = (file: SystemFile) => {
    return isItemSelected(file)
}

const isFolderSelected = (folder: SystemFileFolder) => {
    return selectedItemKeys.value.has(getItemKey('folder', folder.id))
}

const draggingItems = ref<FileOperationItem[]>([])
const draggingItemKeys = computed(() => new Set(draggingItems.value.map(getOperationItemKey)))
const dragOverFolderId = ref<number | string | null>(null)

// 切换选择
const toggleItemSelection = (item: FileOperationItem) => {
    if (!canSelect.value) return
    const key = getOperationItemKey(item)
    const index = props.selectedFiles.findIndex((selected) => getOperationItemKey(selected) === key)
    const newSelection = [...props.selectedFiles]
    if (index > -1) {
        newSelection.splice(index, 1)
    } else {
        newSelection.push(item)
    }
    emit('selection-change', newSelection)
}

const toggleFileSelection = (file: SystemFile) => {
    toggleItemSelection(file)
}

const toggleFolderSelection = (folder: SystemFileFolder) => {
    toggleItemSelection(toFolderSelectionItem(folder))
}

const getDraggedItems = (item: FileOperationItem) => {
    return isItemSelected(item) && props.selectedFiles.length > 0 ? [...props.selectedFiles] : [item]
}

const isDraggedFile = (file: SystemFile) => {
    return draggingItemKeys.value.has(getItemKey('file', file.id))
}

const isDraggedFolder = (folder: SystemFileFolder) => {
    return draggingItemKeys.value.has(getItemKey('folder', folder.id))
}

const canDropToFolder = (folder: SystemFileFolder) => {
    if (!props.canUpdate || draggingItems.value.length === 0) return false
    return !isDraggedFolder(folder)
}

const isDropTarget = (folder: SystemFileFolder) => {
    return dragOverFolderId.value !== null && String(dragOverFolderId.value) === String(folder.id)
}

const handleDragStart = (event: DragEvent, item: FileOperationItem) => {
    if (!props.canUpdate) {
        event.preventDefault()
        return
    }
    draggingItems.value = getDraggedItems(item)
    dragOverFolderId.value = null
    event.dataTransfer?.setData(RESOURCE_DRAG_MIME, JSON.stringify(draggingItems.value.map((dragItem) => ({ id: dragItem.id, item_type: getItemType(dragItem) }))))
    event.dataTransfer?.setData('text/plain', getItemType(item) === 'folder' ? item.name : item.origin_name || item.name || '')
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move'
    }
    emit('drag-start', [...draggingItems.value])
}

const handleFolderDragStart = (event: DragEvent, folder: SystemFileFolder) => {
    handleDragStart(event, toFolderSelectionItem(folder))
}

const handleFileDragStart = (event: DragEvent, file: SystemFile) => {
    handleDragStart(event, file)
}

const handleFolderDragEnter = (event: DragEvent, folder: SystemFileFolder) => {
    if (!isResourceDragEvent(event)) return
    dragOverFolderId.value = canDropToFolder(folder) ? folder.id : null
}

const handleFolderDragOver = (event: DragEvent, folder: SystemFileFolder) => {
    if (!isResourceDragEvent(event)) return
    if (!canDropToFolder(folder)) {
        dragOverFolderId.value = null
        return
    }
    event.preventDefault()
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move'
    }
    dragOverFolderId.value = folder.id
}

const handleFolderDragLeave = (event: DragEvent, folder: SystemFileFolder) => {
    if (!isResourceDragEvent(event)) return
    const current = event.currentTarget as HTMLElement | null
    const related = event.relatedTarget as Node | null
    if (current && related && current.contains(related)) return
    if (String(dragOverFolderId.value) === String(folder.id)) {
        dragOverFolderId.value = null
    }
}

const handleFolderDrop = (event: DragEvent, folder: SystemFileFolder) => {
    if (!isResourceDragEvent(event)) return
    event.preventDefault()
    event.stopPropagation()
    if (!canDropToFolder(folder)) {
        dragOverFolderId.value = null
        return
    }
    emit('folder-drop', { folder, items: [...draggingItems.value] })
    dragOverFolderId.value = null
    draggingItems.value = []
}

const handleDragEnd = () => {
    dragOverFolderId.value = null
    draggingItems.value = []
    emit('drag-end')
}

// 点击卡片
const handleFileClick = (file: SystemFile) => {
    if (hasSelection.value) {
        toggleFileSelection(file)
    } else if (props.canDetail) {
        emit('file-click', file)
    }
}

const handleFolderClick = (folder: SystemFileFolder) => {
    if (hasSelection.value) {
        toggleFolderSelection(folder)
    }
}

// 更多和右键菜单共用操作定义，命令执行前再次检查当前权限。
type GridTarget = { type: 'folder'; item: SystemFileFolder } | { type: 'file'; item: SystemFile }
type GridAction = { command: 'detail' | 'rename' | 'move' | 'delete'; label: string; icon: Component }

const actionsFor = (type: GridTarget['type']) => {
    const actions: GridAction[] = []
    if (type === 'file' && props.canDetail) actions.push({ command: 'detail', label: t('common.actions.detail'), icon: InfoFilled })
    if (props.canUpdate) {
        actions.push({ command: 'rename', label: t(type === 'folder' ? 'system.file.renameFolder' : 'system.file.renameFile'), icon: Edit })
        actions.push({ command: 'move', label: t(type === 'folder' ? 'system.file.moveFolder' : 'system.file.moveFile'), icon: Rank })
    }
    if (props.canDelete) actions.push({ command: 'delete', label: t('common.actions.delete'), icon: Delete })
    return actions
}

const fileActions = computed(() => actionsFor('file'))
const folderActions = computed(() => actionsFor('folder'))
const menuActions = (type: GridTarget['type']) => type === 'file' ? fileActions.value : folderActions.value
const isDisabled = (command: string, target: GridTarget) => command === 'delete' && props.isOperationPending?.({ id: target.item.id, item_type: target.type })
const handleCommand = (command: string, target: GridTarget) => {
    if (!menuActions(target.type).some((action) => action.command === command) || isDisabled(command, target)) return
    if (target.type === 'folder') {
        emit('folder-command', { command, folder: target.item })
    } else if (command === 'detail') {
        emit('file-click', target.item)
    } else if (command === 'rename') {
        emit('rename-file', target.item)
    } else if (command === 'delete') {
        emit('delete-file', target.item)
    } else if (command === 'move') {
        emit('move-file', target.item)
    }
}

const contextPanel = useTemplateRef<HTMLElement>('contextPanel')
const contextMenu = shallowRef<{ x: number; y: number; target: GridTarget; trigger: HTMLElement }>()
const contextActions = computed(() => contextMenu.value ? menuActions(contextMenu.value.target.type) : [])

const closeContextMenu = () => {
    contextMenu.value = undefined
}

const dismissContextMenu = () => {
    contextMenu.value?.trigger.focus()
    closeContextMenu()
}

const openContextMenu = async (event: MouseEvent, target: GridTarget) => {
    const trigger = event.currentTarget
    if (!(trigger instanceof HTMLElement) || !menuActions(target.type).length) return closeContextMenu()
    let { clientX: x, clientY: y } = event
    if (!x && !y) {
        const rect = trigger.getBoundingClientRect()
        x = rect.left + rect.width / 2
        y = rect.top + rect.height / 2
    }
    contextMenu.value = { x, y, target, trigger }
    await nextTick()
    const panel = contextPanel.value
    if (panel) (panel.querySelector<HTMLButtonElement>('button:enabled') ?? panel).focus()
}

onMounted(() => {
    window.addEventListener('click', closeContextMenu)
    window.addEventListener('contextmenu', closeContextMenu) // 另外右键其他区域也应关闭
})

onBeforeUnmount(() => {
    window.removeEventListener('click', closeContextMenu)
    window.removeEventListener('contextmenu', closeContextMenu)
})
</script>

<style scoped lang="scss">
.file-grid-view {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 20px;
    padding: 10px;
    position: relative;

    &.is-empty {
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 300px;
        height: 100%;
        box-sizing: border-box;
    }
}

.file-grid-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: var(--xl-space-4);
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.2s var(--xl-ease-standard);
    border: 1px solid var(--el-border-color-lighter);
    background: var(--el-bg-color);
    position: relative;

    &:hover {
        background: var(--el-fill-color-light);
        border-color: var(--el-color-primary-light-7);
        transform: translateY(-2px);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
    }

    &:hover .item-actions,
    &:focus-within .item-actions {
        opacity: 1;
    }

    &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 2px;
        background: var(--el-fill-color-light);
    }

    &.is-selected {
        border-color: var(--el-color-primary);
        background: var(--el-color-primary-light-9);
    }

    &.is-dragging {
        opacity: 0.45;
        transform: scale(0.98);
    }

    &.is-drop-target {
        border-color: var(--el-color-primary);
        background: var(--el-color-primary-light-8);
        box-shadow: 0 0 0 2px rgba(var(--el-color-primary-rgb), 0.18);
    }

    .item-checkbox {
        position: absolute;
        top: var(--xl-space-2);
        left: var(--xl-space-2);
        z-index: 10;
        opacity: 0;
        transition: opacity 0.2s;

        .file-grid-view.has-selection & {
            opacity: 0.5;
        }
    }

    // !important 用于覆盖 .has-selection 提升后的特定性（0,3,0 > 当前 0,2,1）
    &:focus-within .item-checkbox,
    &:hover .item-checkbox,
    &.is-selected .item-checkbox {
        opacity: 1 !important;
    }

    .item-icon-box {
        width: 80px;
        height: 80px;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: var(--xl-space-3);
        position: relative;
    }

    .item-name {
        width: 100%;
        text-align: center;
        font-size: var(--xl-font-md);
        color: var(--el-text-color-primary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        margin-bottom: var(--xl-space-1);
        font-weight: 500;
    }

    .item-size {
        font-size: var(--xl-font-xs);
        color: var(--el-text-color-placeholder);
    }

    /* 右上角操作下拉按钮 */
    .item-actions {
        position: absolute;
        top: var(--xl-space-2);
        right: var(--xl-space-2);
        opacity: 0;
        transition: opacity 0.2s;
        z-index: 9;

        .action-btn {
            border: 0;
            padding: 0;
            cursor: pointer;
            width: 24px;
            height: 24px;
            border-radius: var(--xl-radius-sm);
            display: flex;
            align-items: center;
            justify-content: center;
            color: var(--el-text-color-regular);
            background: var(--el-fill-color);
            transition: all 0.2s;

            &:focus-visible {
                outline: 2px solid var(--el-color-primary);
                outline-offset: 2px;
            }
            &:hover {
                background: var(--el-color-primary);
                color: #fff;
            }
        }
    }
}

.folder-icon {
    color: var(--el-color-warning);
}

.grid-thumbnail {
    width: 100%;
    height: 100%;
    border-radius: var(--xl-radius-sm);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.grid-placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    background: var(--el-fill-color-lighter);
    border-radius: var(--xl-radius-sm);

    .grid-ext {
        position: absolute;
        bottom: var(--xl-space-3);
        font-size: 9px;
        font-weight: 700;
        color: #fff;
        background: var(--el-text-color-placeholder);
        padding: 1px var(--xl-space-1);
        border-radius: 2px;
        text-transform: uppercase;
    }
}

.image-slot {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 100%;
    height: 100%;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-placeholder);
}

// !important 用于覆盖 EP el-dropdown-item 自带文字色
.text-danger {
    color: var(--el-color-danger) !important;
}
</style>

<style lang="scss">
/* 绝对定位的右键菜单浮层，使用 Teleport 渲染到 body */
.context-menu-popover {
    position: fixed;
    z-index: 99999;
    background: rgba(255, 255, 255, 0.85);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    border: 1px solid rgba(255, 255, 255, 0.4);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
    border-radius: 8px;
    padding: 6px;
    min-width: 130px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    animation: menu-show 0.18s cubic-bezier(0.34, 1.56, 0.64, 1);
    pointer-events: auto;

    .dark & {
        background: rgba(25, 25, 30, 0.85);
        border-color: rgba(255, 255, 255, 0.06);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
    }
}

@keyframes menu-show {
    from {
        opacity: 0;
        transform: scale(0.92) translateY(-4px);
    }
    to {
        opacity: 1;
        transform: scale(1) translateY(0);
    }
}

.context-menu-item {
    background: transparent;
    border: 0;
    font-family: inherit;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: var(--xl-space-2) 14px;
    font-size: var(--xl-font-md);
    color: var(--el-text-color-regular);
    cursor: pointer;
    border-radius: var(--xl-radius-md);
    transition: all 0.15s ease;

    &:disabled {
        cursor: not-allowed;
        opacity: 0.5;
    }

    &:focus-visible {
        outline: 2px solid var(--el-color-primary);
    }

    &:enabled:hover {
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);

        .dark & {
            background: rgba(var(--el-color-primary-rgb), 0.15);
        }
    }

    &.danger {
        color: var(--el-color-danger);
        &:enabled:hover {
            background: var(--el-color-danger-light-9);
            color: var(--el-color-danger);

            .dark & {
                background: rgba(var(--el-color-danger-rgb), 0.15);
            }
        }
    }

    .el-icon {
        font-size: var(--xl-font-lg);
    }
}
</style>
