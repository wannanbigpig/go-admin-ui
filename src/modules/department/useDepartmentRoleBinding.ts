import { ref } from 'vue'
import { Logger } from '@/utils/logger'
import { ElMessage } from 'element-plus'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { bindDepartmentRoles, fetchDepartmentDetail } from '@/modules/department/service'
import { parseBindingId } from '@/modules/permission/bindingIds'
import { useRoleTransfer } from '@/modules/permission/useRoleTransfer'
import type { Department } from '@/types/department'
import { translate } from '@/locales'
import { validateFormSafely } from '@/modules/shared/form'

interface UseDepartmentRoleBindingOptions {
    refreshList: () => Promise<void>
}

export function useDepartmentRoleBinding({ refreshList }: UseDepartmentRoleBindingOptions) {
    const showBindRoleDrawer = ref(false)
    const { isSubmitting: isBindingRole, runWithSubmitLock } = useSubmitLock()
    const currentDeptName = ref('')
    const roleOptionsLoading = ref(false)
    let detailLoaded = false
    let loadVersion = 0
    const { beginRoleBinding, setBoundRoles, getRoleSelection, ...transfer } = useRoleTransfer()
    const { bindRoleFormRef, bindRoleData } = transfer

    const handleBindRole = async (row: Department) => {
        if (!row || parseBindingId(row.id) === null) {
            ElMessage.error(translate('validation.department.invalidRow'))
            return
        }

        currentDeptName.value = row.name || ''
        showBindRoleDrawer.value = true

        const requestVersion = ++loadVersion
        detailLoaded = false
        roleOptionsLoading.value = true
        try {
            const [data] = await Promise.all([fetchDepartmentDetail(row.id), beginRoleBinding(row.id)])
            if (requestVersion !== loadVersion || !showBindRoleDrawer.value) return
            detailLoaded = setBoundRoles(data)
            if (!detailLoaded) showBindRoleDrawer.value = false
        } catch (error) {
            if (requestVersion === loadVersion) showBindRoleDrawer.value = false
            Logger.error('获取部门角色绑定数据失败:', error)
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
            await bindDepartmentRoles(bindRoleData.id, ids)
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
        currentDeptName,
        roleOptionsLoading,
        handleBindRole,
        bindRoleConfirmSubmit,
    }
}
