import { reactive, ref, shallowRef } from 'vue'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import type { RoleOption } from '@/api/permission'
import type { AdminUser } from '@/types/adminUser'
import type { Department } from '@/types/department'
import { translate } from '@/locales'
import { useRoleBindingOptions } from './useRoleBindingOptions'
import { parseRoleIds, readDirectRoleIds } from './roleBinding'

export function useRoleTransfer() {
    const bindRoleFormRef = ref<FormInstance>()
    const bindRoleRules: FormRules = { role_ids: [{ type: 'array', trigger: 'change' }] }
    const bindRoleData = reactive<{ id: string | number; role_ids: number[] }>({ id: 0, role_ids: [] })
    const { roleOptions, searchingRoleOptions, resetRoleOptions, searchRoleOptions } = useRoleBindingOptions(() => bindRoleData.role_ids)
    const roleTransferKey = shallowRef(0)
    let initialIds: number[] = []
    let initialOptions: RoleOption[] = []
    let selectionInvalid = false

    const beginRoleBinding = (id: string | number) => {
        selectionInvalid = false
        bindRoleData.id = id
        bindRoleData.role_ids = []
        resetRoleOptions()
        roleTransferKey.value++
        return searchRoleOptions()
    }

    const setBoundRoles = (detail: AdminUser | Department) => {
        const ids = readDirectRoleIds(detail, bindRoleData.id)
        if (!ids) {
            ElMessage.error(translate('permission.common.invalidRoleBinding'))
            return false
        }
        initialIds = [...ids]
        initialOptions = roleOptions.value
        bindRoleData.role_ids = ids
        return true
    }

    const updateRoleSelection = (selection: (string | number)[]) => {
        const ids = parseRoleIds(selection)
        selectionInvalid = !ids
        if (ids) bindRoleData.role_ids = ids
        else ElMessage.error(translate('permission.common.invalidRoleBinding'))
    }

    const getRoleSelection = () => {
        const ids = selectionInvalid ? null : parseRoleIds(bindRoleData.role_ids)
        if (!ids) ElMessage.error(translate('permission.common.invalidRoleBinding'))
        return ids
    }

    const resetRoleBinding = () => {
        selectionInvalid = false
        bindRoleData.role_ids = [...initialIds]
        resetRoleOptions(initialOptions)
        bindRoleFormRef.value?.clearValidate()
        // 同步清掉搜索词和穿梭框两侧尚未移动的勾选。
        roleTransferKey.value++
    }

    return { bindRoleFormRef, bindRoleData, bindRoleRules, roleOptions, searchingRoleOptions, searchRoleOptions, roleTransferKey, beginRoleBinding, setBoundRoles, resetRoleBinding, updateRoleSelection, getRoleSelection }
}
