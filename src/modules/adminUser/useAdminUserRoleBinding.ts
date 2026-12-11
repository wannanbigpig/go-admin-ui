import { computed, reactive, ref } from 'vue'
import { Logger } from '@/utils/logger'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { updateAdminUserRoles, fetchAdminUserDetail } from '@/modules/adminUser/service'
import { useRoleBindingOptions } from '@/modules/permission/useRoleBindingOptions'
import { isRootAdminUser } from '@/modules/adminUser/model'
import type { AdminUser } from '@/types/adminUser'
import { translate } from '@/locales'
import { validateFormSafely } from '@/modules/shared/form'

interface UseAdminUserRoleBindingOptions {
    refreshList: () => Promise<void>
}

export function useAdminUserRoleBinding({ refreshList }: UseAdminUserRoleBindingOptions) {
    const showBindRoleDrawer = ref(false)
    const bindRoleFormRef = ref<FormInstance>()
    const { isSubmitting: isBindingRole, runWithSubmitLock } = useSubmitLock()
    const currentAdminUserName = ref('')
    const roleOptionsLoading = ref(false)
    const roleSearch = ref('')
    const hasDirectRoleList = ref(false)
    let detailLoaded = false
    let loadVersion = 0
    const bindRoleData = reactive({
        id: 0 as string | number,
        role_ids: [] as number[],
    })

    const { roleOptions, searchingRoleOptions, resetRoleOptions, searchRoleOptions } = useRoleBindingOptions(() => bindRoleData.role_ids)

    const normalizeRoleId = (value: unknown): number | null => {
        if (value === null || value === undefined || value === '') return null
        const roleId = typeof value === 'number' ? value : Number(value)
        return Number.isNaN(roleId) ? null : roleId
    }

    const normalizeRoleIds = (value: unknown): number[] => {
        if (!Array.isArray(value)) return []

        return value
            .map((item) => {
                if (typeof item === 'object' && item !== null) {
                    return normalizeRoleId((item as Record<string, unknown>).id ?? (item as Record<string, unknown>).role_id)
                }
                return normalizeRoleId(item)
            })
            .filter((item): item is number => item !== null)
    }

    const handleBindRole = async (row: AdminUser) => {
        if (!row || !row.id) {
            ElMessage.error(translate('validation.adminUser.invalidRow'))
            return
        }

        if (isRootAdminUser(row)) {
            ElMessage.warning(translate('permission.adminUser.rootRoleBindingForbidden'))
            return
        }

        currentAdminUserName.value = row.nickname || row.username || ''
        bindRoleData.id = row.id
        bindRoleData.role_ids = []
        roleSearch.value = ''
        resetRoleOptions()
        showBindRoleDrawer.value = true

        const requestVersion = ++loadVersion
        detailLoaded = false
        hasDirectRoleList.value = false
        roleOptionsLoading.value = true
        try {
            const [data] = await Promise.all([fetchAdminUserDetail(row.id), searchRoleOptions()])
            if (requestVersion !== loadVersion || !showBindRoleDrawer.value) return
            const detailData = data as AdminUser & {
                role_list?: unknown
                roles?: unknown
            }
            const directRoles = detailData.role_list ?? detailData.role_ids ?? detailData.roles
            hasDirectRoleList.value = Array.isArray(directRoles)
            bindRoleData.role_ids = normalizeRoleIds(directRoles)

            detailLoaded = true
        } catch (error) {
            if (requestVersion === loadVersion) showBindRoleDrawer.value = false
            Logger.error('获取管理员角色绑定数据失败:', error)
        } finally {
            if (requestVersion === loadVersion) roleOptionsLoading.value = false
        }
    }

    const bindRoleRules = computed<FormRules>(() => ({
        role_ids: [{ type: 'array', required: !hasDirectRoleList.value, message: translate('common.placeholders.selectRole'), trigger: 'change' }],
    }))

    const bindRoleConfirmSubmit = async () => {
        if (isBindingRole.value || roleOptionsLoading.value || !detailLoaded || !showBindRoleDrawer.value) return
        const requestVersion = loadVersion
        const valid = await validateFormSafely(bindRoleFormRef.value, translate('common.placeholders.selectRole'))
        if (!valid || requestVersion !== loadVersion || !showBindRoleDrawer.value) return
        await runWithSubmitLock(async () => {
            await updateAdminUserRoles(bindRoleData.id, normalizeRoleIds(bindRoleData.role_ids))
            ElMessage.success(translate('common.result.bindRoleSuccess'))
            showBindRoleDrawer.value = false
            await refreshList()
        }).catch((error) => {
            Logger.error('绑定角色失败:', error)
        })
    }

    return {
        showBindRoleDrawer,
        bindRoleFormRef,
        isBindingRole,
        currentAdminUserName,
        roleOptions,
        roleOptionsLoading,
        roleSearch,
        searchingRoleOptions,
        searchRoleOptions,
        bindRoleData,
        bindRoleRules,
        handleBindRole,
        bindRoleConfirmSubmit,
    }
}
