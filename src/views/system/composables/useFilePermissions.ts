import { computed } from 'vue'
import { hasPermission } from '@/utils/auth'

// 文件上传使用 create，新建目录使用 update。回收站恢复和永久删除分别授权。
export function useFilePermissions() {
    const canDetail = computed(() => hasPermission('file:list', true))
    const canUpdate = computed(() => hasPermission('file:update', true))
    const canUpload = computed(() => hasPermission('file:create', true))
    const canDelete = computed(() => hasPermission('file:delete', true))
    const canRestore = computed(() => hasPermission('file:restore', true))
    const canDestroy = computed(() => hasPermission('file:destroy', true))
    const canUploadDirectory = computed(() => canUpload.value && canUpdate.value)
    return { canDetail, canUpdate, canUpload, canUploadDirectory, canDelete, canRestore, canDestroy }
}
