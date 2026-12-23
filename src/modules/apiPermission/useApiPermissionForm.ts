import { computed, nextTick, reactive, ref } from 'vue'
import { Logger } from '@/utils/logger'
import { ElMessage, type FormInstance } from 'element-plus'
import { editPermission } from '@/api/permission'
import { API_PERMISSION_AUTH_MODE, createApiPermissionForm, toApiPermissionUpdatePayload, type ApiPermission } from '@/modules/apiPermission/model'
import { validateFormSafely } from '@/modules/shared/form'
import { translate } from '@/locales'

interface UseApiPermissionFormOptions {
    refreshList: () => Promise<void>
}

// 保留不完整的输入，避免 number 修饰符将 12ab 截断成 12。
type ApiPermissionDraft = {
    [Key in keyof ApiPermission]: Key extends 'sort' ? string | number : ApiPermission[Key]
}

const isValidSort = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2147483647

export function useApiPermissionForm({ refreshList }: UseApiPermissionFormOptions) {
    const showDrawer = ref(false)
    const formDataRef = ref<FormInstance>()
    const isSubmitting = ref(false)
    let drawerVersion = 0

    const formData = reactive<ApiPermissionDraft>(createApiPermissionForm())
    const formTitle = computed(() => translate(formData.id ? 'permission.api.editPermissionTitle' : 'permission.api.addTitle'))

    const editFormRules = computed(() => ({
        name: [
            { required: true, message: translate('permission.api.form.nameRequired'), trigger: 'blur' },
            { min: 1, max: 60, message: translate('permission.api.form.nameMax'), trigger: 'blur' },
        ],
        sort: [{ trigger: 'blur', validator: (_rule: unknown, value: unknown) => isValidSort(value), message: translate('permission.api.form.sortInvalid') }],
        is_effective: [{ required: true, message: translate('permission.api.form.effectiveRequired'), trigger: 'change' }],
    }))

    const handleSortNumberChange = (value: string | number) => {
        if (value === '') {
            formData.sort = 0
            return
        }
        const sort = typeof value === 'string' && /^[+-]?\d+$/.test(value) ? Number(value) : value
        formData.sort = isValidSort(sort) ? sort : value
    }

    const openEditDrawer = async (type: number, row?: ApiPermission) => {
        const version = ++drawerVersion
        Object.assign(formData, createApiPermissionForm())

        if (type === 2 && row) {
            if (typeof row.name_zh_cn !== 'string' || typeof row.description_zh_cn !== 'string') {
                showDrawer.value = false
                ElMessage.error(translate('permission.api.form.sourceMissing'))
                return
            }
            Object.assign(formData, {
                id: row.id,
                code: row.code || '',
                name: row.name_zh_cn,
                route: row.route || '',
                method: row.method || 'GET',
                is_auth: row.is_auth ?? API_PERMISSION_AUTH_MODE.AUTHZ,
                is_effective: row.is_effective ?? 1,
                sort: row.sort ?? 0,
                func_path: row.func_path || '',
                description: row.description_zh_cn,
            })
        }

        showDrawer.value = true

        await nextTick()
        if (version !== drawerVersion || !showDrawer.value) return
        formDataRef.value?.setInitialValues(formData)
        formDataRef.value?.clearValidate()
    }

    const editConfirmSubmit = async () => {
        if (isSubmitting.value || !showDrawer.value) return
        const version = drawerVersion

        const valid = await validateFormSafely(formDataRef.value, translate('validation.apiPermission.formName'))
        if (!valid || version !== drawerVersion || !showDrawer.value || isSubmitting.value || !isValidSort(formData.sort)) return

        isSubmitting.value = true
        try {
            await editPermission(toApiPermissionUpdatePayload({ ...formData, sort: formData.sort }))
            await refreshList()
            if (version !== drawerVersion || !showDrawer.value) return
            showDrawer.value = false
            ElMessage.success(translate('common.result.operationSuccess'))
        } catch (error) {
            Logger.error('提交失败:', error)
        } finally {
            isSubmitting.value = false
        }
    }

    return {
        showDrawer,
        currentRowRef: formDataRef,
        formTitle,
        isSubmitting,
        currentRow: formData,
        editFormRules,
        handleSortNumberChange,
        openEditDrawer,
        editConfirmSubmit,
    }
}
