import { USERNAME_MIN_LENGTH, USERNAME_MAX_LENGTH, USERNAME_PATTERN, PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH } from '@/modules/auth/validation'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { Logger } from '@/utils/logger'
import { ElMessage, type FormInstance } from 'element-plus'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { createAdminUserItem, updateAdminUserItem, fetchAdminUserDetail } from '@/modules/adminUser/service'
import { ADMIN_USER_STATUS, createAdminUserForm, isRootAdminUser } from '@/modules/adminUser/model'
import { hasInvalidDepartmentBindings, numericDepartmentIds } from '@/modules/department/selection'
import { validateFormSafely } from '@/modules/shared/form'
import type { AdminUser, CreateAdminUserPayload, UpdateAdminUserPayload } from '@/types/adminUser'
import { translate } from '@/locales'

interface UseAdminUserFormOptions {
    currentUserId: () => number
    refreshList: () => Promise<void>
}

export function useAdminUserForm({ currentUserId, refreshList }: UseAdminUserFormOptions) {
    const showDrawer = ref(false)
    const formDataRef = ref<FormInstance>()
    const avatarUploadRef = ref<{ loading: boolean }>()
    const titleKey = ref('permission.adminUser.addTitle')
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
    const initialFormData = createAdminUserForm()
    const formData = reactive({ ...initialFormData })
    const originalFormData = ref<Partial<AdminUser> | null>(null)
    const isEditMode = computed(() => !!originalFormData.value)
    const isRootAdminEditing = computed(() => isEditMode.value && isRootAdminUser(originalFormData.value))

    const editingSelf = computed(() => isEditMode.value && Number(originalFormData.value?.id) === currentUserId())
    const canSetPassword = computed(() => !editingSelf.value && !isRootAdminEditing.value)

    const getDynamicRules = (id: number | string) => {
        const isEdit = !!id && id !== 0
        const trigger = ['blur', 'change']

        return {
            nickname: [{ required: true, message: translate('validation.adminUser.nicknameRequired'), trigger }],
            status: [{ type: 'number' as const, required: true, message: translate('common.placeholders.selectStatus'), trigger: 'change' }],
            username: [
                { required: true, message: translate('validation.adminUser.usernameRequired'), trigger },
                { min: USERNAME_MIN_LENGTH, max: USERNAME_MAX_LENGTH, message: translate('validation.adminUser.usernameLength'), trigger },
                { pattern: USERNAME_PATTERN, message: translate('validation.adminUser.usernamePattern'), trigger },
            ],
            password: [
                !isEdit && { required: true, message: translate('validation.adminUser.passwordRequired'), trigger },
                { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH, message: translate('validation.adminUser.passwordLength'), trigger },
            ].filter(Boolean),
            confirm_password: [
                (!isEdit || formData.password) && { required: true, message: translate('validation.adminUser.confirmPasswordRequired'), trigger },
                {
                    validator: (_: unknown, value: string, callback: (error?: Error) => void) => {
                        if (formData.password && value !== formData.password) {
                            callback(new Error(translate('validation.adminUser.passwordNotMatch')))
                        } else {
                            callback()
                        }
                    },
                    trigger,
                },
            ].filter(Boolean),
        }
    }

    const isArrayEqual = (arr1: unknown[], arr2: unknown[]) => {
        if (!Array.isArray(arr1) || !Array.isArray(arr2)) return false
        if (arr1.length !== arr2.length) return false
        const sorted1 = [...arr1].sort()
        const sorted2 = [...arr2].sort()
        return sorted1.every((val, index) => val === sorted2[index])
    }

    const isEmptyValue = (value: unknown) => {
        if (value == null) return true
        if (typeof value === 'string' && !value.trim()) return true
        if (Array.isArray(value) && !value.length) return true
        return false
    }

    const getAddSubmitData = (): CreateAdminUserPayload => ({
        nickname: formData.nickname,
        username: formData.username,
        password: formData.password,
        status: formData.status,
        is_super_admin: formData.is_super_admin ?? 0,
        ...(!isEmptyValue(formData.phone_number) && { phone_number: formData.phone_number }),
        ...(!isEmptyValue(formData.email) && { email: formData.email }),
        ...(!isEmptyValue(formData.avatar) && { avatar: formData.avatar }),
        ...(!isEmptyValue(formData.dept_ids) && { dept_ids: formData.dept_ids }),
    })

    const getEditSubmitData = (): UpdateAdminUserPayload => {
        const data: UpdateAdminUserPayload = { id: formData.id }
        const original = originalFormData.value
        if (formData.nickname !== original?.nickname) data.nickname = formData.nickname
        if (formData.username !== original?.username) data.username = formData.username
        if (!isRootAdminEditing.value) {
            if (formData.status !== original?.status) data.status = formData.status
            if (formData.is_super_admin !== original?.is_super_admin) data.is_super_admin = formData.is_super_admin
        }
        if (!editingSelf.value && formData.phone_number !== original?.phone_number) data.phone_number = formData.phone_number
        if (formData.email !== original?.email) data.email = formData.email
        if (formData.avatar !== original?.avatar) data.avatar = formData.avatar
        if (!isArrayEqual(formData.dept_ids || [], original?.dept_ids || [])) data.dept_ids = formData.dept_ids || []
        if (canSetPassword.value && !isEmptyValue(formData.password)) data.password = formData.password
        return data
    }

    const resetFormData = () => {
        Object.assign(formData, createAdminUserForm())
    }

    const extractDeptIds = (
        row: Partial<AdminUser> & {
            departments?: Array<{ id: string | number }>
            dept_ids?: number[]
            department_ids?: number[]
            department_id?: number | number[]
        }
    ) => {
        if (row.departments?.length) {
            return numericDepartmentIds(row.departments.map((dept) => dept.id))
        }
        if (row.dept_ids) {
            return numericDepartmentIds(row.dept_ids)
        }
        if (row.department_ids) {
            return numericDepartmentIds(row.department_ids)
        }
        if (row.department_id != null) {
            return numericDepartmentIds(Array.isArray(row.department_id) ? row.department_id : [row.department_id])
        }
        return []
    }

    const saveOriginalData = () => {
        originalFormData.value = JSON.parse(
            JSON.stringify({
                id: formData.id,
                nickname: formData.nickname,
                username: formData.username,
                status: formData.status,
                is_super_admin: formData.is_super_admin,
                phone_number: formData.phone_number,
                email: formData.email,
                avatar: formData.avatar,
                dept_ids: [...(formData.dept_ids || [])],
            })
        )
    }

    const openEditDrawer = async (type: number, row?: Partial<AdminUser>, index?: number) => {
        const requestVersion = ++detailRequestVersion
        detailLoading.value = true
        resetFormData()
        originalFormData.value = null
        currentIndex.value = index ?? null

        if (type === 2) {
            if (!row || (typeof row.id !== 'number' && typeof row.id !== 'string')) {
                ElMessage.error(translate('validation.adminUser.invalidRow'))
                detailLoading.value = false
                return
            }

            titleKey.value = 'permission.adminUser.editTitle'
            showDrawer.value = true
            try {
                const userData = await fetchAdminUserDetail(row.id)
                if (requestVersion !== detailRequestVersion) return
                const mergedUserData = { ...row, ...userData }

                Object.assign(formData, {
                    id: mergedUserData.id,
                    nickname: mergedUserData.nickname || '',
                    username: mergedUserData.username || '',
                    status: mergedUserData.status ?? ADMIN_USER_STATUS.NORMAL,
                    is_super_admin: mergedUserData.is_super_admin ?? 0,
                    phone_number: mergedUserData.phone_number || '',
                    email: mergedUserData.email || '',
                    avatar: mergedUserData.avatar || '',
                    dept_ids: extractDeptIds(mergedUserData),
                })
                saveOriginalData()
            } catch (error) {
                if (requestVersion !== detailRequestVersion) return
                Logger.error('获取管理员详情失败:', error)
                showDrawer.value = false
                return
            }
        } else {
            titleKey.value = 'permission.adminUser.addTitle'
            originalFormData.value = null
        }

        showDrawer.value = true

        await nextTick()
        if (requestVersion !== detailRequestVersion) return
        formDataRef.value?.setInitialValues(formData)
        formDataRef.value?.clearValidate()
        detailLoading.value = false
    }

    const editConfirmSubmit = async () => {
        if (isSubmitting.value || detailLoading.value || avatarUploadRef.value?.loading) return
        const requestVersion = detailRequestVersion
        const wasEditing = isEditMode.value
        const valid = await validateFormSafely(formDataRef.value, translate('permission.adminUser.title'))
        if (!valid || requestVersion !== detailRequestVersion || avatarUploadRef.value?.loading) return
        if (formData.status !== ADMIN_USER_STATUS.NORMAL && formData.status !== ADMIN_USER_STATUS.DISABLED) return

        // 更新仅提交差异字段。未修改的历史部门不应阻止保存其他资料。
        const editData = wasEditing ? getEditSubmitData() : null
        if (hasInvalidDepartmentBindings(editData ? editData.dept_ids : formData.dept_ids)) {
            ElMessage.warning(translate('validation.department.invalidBinding'))
            return
        }

        await runWithSubmitLock(async () => {
            if (editData) {
                await updateAdminUserItem(editData)
            } else {
                await createAdminUserItem(getAddSubmitData())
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
        avatarUploadRef,
        formTitle,
        currentIndex,
        isSubmitting,
        detailLoading,
        formData,
        isEditMode,
        isRootAdminEditing,
        editingSelf,
        canSetPassword,
        getDynamicRules,
        openEditDrawer,
        editConfirmSubmit,
    }
}
