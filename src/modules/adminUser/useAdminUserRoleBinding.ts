import { ref } from 'vue'
import { Logger } from '@/utils/logger'
import { ElMessage } from 'element-plus'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { updateAdminUserRoles, fetchAdminUserDetail } from '@/modules/adminUser/service'
import { parseBindingId } from '@/modules/permission/bindingIds'
import { useRoleTransfer } from '@/modules/permission/useRoleTransfer'
import { isRootAdminUser } from '@/modules/adminUser/model'
import type { AdminUser } from '@/types/adminUser'
import { translate } from '@/locales'
import { validateFormSafely } from '@/modules/shared/form'

interface UseAdminUserRoleBindingOptions {
    refreshList: () => Promise<void>
}

export function useAdminUserRoleBinding({ refreshList }: UseAdminUserRoleBindingOptions) {
    const showBindRoleDrawer = ref(false)
    const { isSubmitting: isBindingRole, runWithSubmitLock } = useSubmitLock()
    const currentAdminUserName = ref('')
    const roleOptionsLoading = ref(false)
    let detailLoaded = false
    let loadVersion = 0
    const { beginRoleBinding, setBoundRoles, getRoleSelection, ...transfer } = useRoleTransfer()
    const { bindRoleFormRef, bindRoleData } = transfer

    const handleBindRole = async (row: AdminUser) => {
        if (!row || parseBindingId(row.id) === null) {
            ElMessage.error(translate('validation.adminUser.invalidRow'))
            return
        }

        if (isRootAdminUser(row)) {
            ElMessage.warning(translate('permission.adminUser.rootRoleBindingForbidden'))
            return
        }

        currentAdminUserName.value = row.nickname || row.username || ''
        showBindRoleDrawer.value = true

        const requestVersion = ++loadVersion
        detailLoaded = false
        roleOptionsLoading.value = true
        try {
            const [data] = await Promise.all([fetchAdminUserDetail(row.id), beginRoleBinding(row.id)])
            if (requestVersion !== loadVersion || !showBindRoleDrawer.value) return
            detailLoaded = setBoundRoles(data)
            if (!detailLoaded) showBindRoleDrawer.value = false
        } catch (error) {
            if (requestVersion === loadVersion) showBindRoleDrawer.value = false
            Logger.error('获取管理员角色绑定数据失败:', error)
        } finally {
            if (requestVersion === loadVersion) roleOptionsLoading.value = false
        }
    }

    const bindRoleConfirmSubmit = async () => {
        if (isBindingRole.value || roleOptionsLoading.value || !detailLoaded || !showBindRoleDrawer.value) return
        const requestVersion = loadVersion
        const valid = await validateFormSafely(bindRoleFormRef.value, translate('common.placeholders.selectRole'))
        if (!valid || requestVersion !== loadVersion || !showBindRoleDrawer.value) return
        const ids = getRoleSelection()
        if (!ids) return
        await runWithSubmitLock(async () => {
            await updateAdminUserRoles(bindRoleData.id, ids)
            if (requestVersion === loadVersion && showBindRoleDrawer.value) {
                ElMessage.success(translate('common.result.bindRoleSuccess'))
                showBindRoleDrawer.value = false
            }
            await refreshList()
        }).catch((error) => {
            Logger.error('绑定角色失败:', error)
        })
    }

    return {
        showBindRoleDrawer,
        ...transfer,
        isBindingRole,
        currentAdminUserName,
        roleOptionsLoading,
        handleBindRole,
        bindRoleConfirmSubmit,
    }
}
