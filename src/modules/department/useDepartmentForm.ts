import { computed, nextTick, reactive, ref, watch, type Ref } from 'vue'
import { Logger } from '@/utils/logger'
import { ElMessage, type FormInstance } from 'element-plus'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { createDepartmentItem, fetchDepartmentDetail, updateDepartmentItem } from '@/modules/department/service'
import { createDepartmentForm, createDepartmentRules, DEPARTMENT_EDIT_TYPE, isProtectedDepartment } from '@/modules/department/model'
import { validateFormSafely } from '@/modules/shared/form'
import type { Department } from '@/types/department'
import { translate } from '@/locales'

interface UseDepartmentFormOptions {
    departmentOptions: Ref<Department[]>
    getChildrenIds: (id: number | string) => (number | string)[]
    refreshList: () => Promise<void>
}

export function useDepartmentForm({ departmentOptions, getChildrenIds, refreshList }: UseDepartmentFormOptions) {
    const showDrawer = ref(false)
    const formDataRef = ref<FormInstance>()
    const titleKey = ref('permission.department.addTitle')
    const formTitle = computed(() => translate(titleKey.value))
    const currentIndex = ref<number | null>(null)
    const { isSubmitting, runWithSubmitLock } = useSubmitLock()
    let detailRequestVersion = 0
    const detailLoading = ref(false)
    watch(showDrawer, (visible) => {
        if (!visible) {
            detailRequestVersion += 1
            detailLoading.value = false
        }
    }, { flush: 'sync' })

    const initialFormData = createDepartmentForm()
    const formData = reactive<Omit<Department, 'sort'> & { sort: number | null | undefined }>({ ...initialFormData })
    const editBaseline = ref<{ pid: Department['pid']; sort: number; protected: boolean } | null>(null)

    const isEditMode = computed(() => editBaseline.value !== null)
    const isProtectedEditingDepartment = computed(() => editBaseline.value?.protected === true)
    const getDynamicRules = createDepartmentRules

    const resetFormData = () => {
        Object.assign(formData, { ...createDepartmentForm() })
    }

    const filteredParentOptions = computed(() => {
        if (!isEditMode.value || !formData.id) {
            return departmentOptions.value
        }
        const excludeIds = new Set(getChildrenIds(formData.id).map(String))
        return departmentOptions.value.filter((dept: Department) => !excludeIds.has(String(dept.id)))
    })

    const handleAddChild = (parentRow: Department) => {
        openEditDrawer(DEPARTMENT_EDIT_TYPE.ADD, null, null, parentRow.id)
    }

    const openEditDrawer = async (type: number, row: Department | null, index: number | null, fixedParentId: number | string | null = null) => {
        const requestVersion = ++detailRequestVersion
        detailLoading.value = true
        editBaseline.value = null
        resetFormData()
        currentIndex.value = index
        showDrawer.value = true

        if (type === DEPARTMENT_EDIT_TYPE.EDIT && row) {
            titleKey.value = 'permission.department.editTitle'
            try {
                const deptData = await fetchDepartmentDetail(row.id)
                if (requestVersion !== detailRequestVersion) return
                const sort = deptData.sort ?? 100
                const pid = deptData.pid ?? 0
                editBaseline.value = { pid, sort, protected: isProtectedDepartment(deptData) || isProtectedDepartment(row) }
                Object.assign(formData, {
                    id: deptData.id,
                    name: deptData.name || '',
                    sort,
                    pid,
                    description: deptData.description || '',
                })
            } catch (error) {
                if (requestVersion !== detailRequestVersion) return
                Logger.error('获取部门详情失败:', error)
                showDrawer.value = false
                return
            }
        } else {
            titleKey.value = 'permission.department.addTitle'
            if (fixedParentId !== null) {
                formData.pid = fixedParentId
            }
        }

        await nextTick()
        if (requestVersion !== detailRequestVersion) return
        formDataRef.value?.setInitialValues(formData)
        formDataRef.value?.clearValidate()
        detailLoading.value = false
    }

    const editConfirmSubmit = async () => {
        if (detailLoading.value || isSubmitting.value) return
        const requestVersion = detailRequestVersion
        const wasEditing = isEditMode.value
        const valid = await validateFormSafely(formDataRef.value, translate('validation.department.formName'))
        if (!valid || requestVersion !== detailRequestVersion || formData.sort == null) return

        const submitData = { name: formData.name, pid: formData.pid, sort: formData.sort, description: formData.description }
        if (editBaseline.value?.protected) {
            submitData.pid = editBaseline.value.pid
            submitData.sort = editBaseline.value.sort
        }
        await runWithSubmitLock(async () => {
            if (wasEditing) {
                await updateDepartmentItem({ ...submitData, id: formData.id })
            } else {
                await createDepartmentItem(submitData)
            }

            // 写成功后先关抽屉+提示，再刷新列表，避免列表刷新把提交按钮卡在"提交中"。
            if (requestVersion === detailRequestVersion) showDrawer.value = false
            ElMessage.success(wasEditing ? translate('common.result.editSuccess') : translate('common.result.addSuccess'))
            await refreshList()
        }).catch((error) => {
            Logger.error('提交失败:', error)
        })
    }

    return {
        showDrawer,
        formDataRef,
        formTitle,
        currentIndex,
        isSubmitting,
        detailLoading,
        formData,
        isEditMode,
        isProtectedEditingDepartment,
        getDynamicRules,
        filteredParentOptions,
        handleAddChild,
        openEditDrawer,
        editConfirmSubmit,
    }
}
