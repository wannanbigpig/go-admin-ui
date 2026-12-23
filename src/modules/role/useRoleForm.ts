import { computed, nextTick, reactive, ref, watch } from 'vue'
import { Logger } from '@/utils/logger'
import { ElMessage, type FormInstance } from 'element-plus'
import { parseBindingId } from '@/modules/permission/bindingIds'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { createRole, getRoleDetail, updateRole } from '@/api/permission'
import { fetchMenuTree } from '@/modules/permission/service'
import { createRoleForm, ROLE_STATUS, DATA_SCOPE } from '@/modules/role/model'
import { hasInvalidDepartmentBindings, numericDepartmentIds } from '@/modules/department/selection'
import { validateFormSafely } from '@/modules/shared/form'
import { normalizeDetailData } from '@/modules/shared/response'
import type { Menu } from '@/types/menu'
import type { Role, RoleFields } from '@/types/role'
import { translate } from '@/locales'

const MENU_AUTH_REQUIRED = 1
const MENU_TYPE_DIRECTORY = 1
const MENU_TYPE_PAGE = 2
const MENU_TYPE_BUTTON = 3

interface UseRoleFormOptions {
    refreshRoleList: () => Promise<void>
}

export function useRoleForm({ refreshRoleList }: UseRoleFormOptions) {
    const showDrawer = ref(false)
    const formDataRef = ref<FormInstance>()
    const currentIndex = ref<number | null>(null)
    const { isSubmitting, runWithSubmitLock } = useSubmitLock()
    const menuTreeRef = ref()
    const menuTreeData = ref<Menu[]>([])
    const menuTreeDataLoaded = ref(false)
    const menuTreeLoading = ref(false)
    let detailRequestVersion = 0
    const detailLoading = ref(false)
    const detailReady = ref(false)
    let editingRoleId: number | null = null
    watch(showDrawer, (visible) => {
        if (!visible) {
            detailRequestVersion += 1
            detailReady.value = false
            detailLoading.value = false
            menuTreeLoading.value = false
        }
    }, { flush: 'sync' })

    const initialFormData = createRoleForm()
    const formData = reactive({ ...initialFormData })

    const isEditMode = ref(false)
    const formTitle = computed(() => translate(isEditMode.value ? 'permission.role.editTitle' : 'permission.role.addTitle'))
    const isAuthRequiredMenu = (menu: Menu) => Number(menu.is_auth ?? MENU_AUTH_REQUIRED) === MENU_AUTH_REQUIRED

    const hasPermissionDescendant = (menu: Menu): boolean => {
        if (!Array.isArray(menu.children)) {
            return false
        }
        return menu.children.some((child) => {
            const childType = Number(child.type)
            if (isAuthRequiredMenu(child) && childType !== MENU_TYPE_DIRECTORY) {
                return true
            }
            return hasPermissionDescendant(child)
        })
    }

    const isRealPermissionMenu = (menu: Menu) => {
        if (Number(menu.status ?? ROLE_STATUS.NORMAL) !== ROLE_STATUS.NORMAL || !isAuthRequiredMenu(menu)) {
            return false
        }
        const menuType = Number(menu.type)
        if (menuType === MENU_TYPE_BUTTON) return true
        if (menuType === MENU_TYPE_PAGE) return !hasPermissionDescendant(menu)
        return false
    }

    const findMenuPath = (menus: Menu[], targetId: number, path: Menu[] = []): Menu[] | null => {
        for (const menu of menus) {
            const currentPath = [...path, menu]
            if (Number(menu.id) === targetId) {
                return currentPath
            }
            if (Array.isArray(menu.children) && menu.children.length > 0) {
                const childPath = findMenuPath(menu.children, targetId, currentPath)
                if (childPath) return childPath
            }
        }
        return null
    }

    const normalizeMenuList = (value: unknown[]): number[] =>
        value.map((item) => parseBindingId(item && typeof item === 'object' && 'id' in item ? item.id : item)).filter((id): id is number => id !== null)

    const normalizeSubmittedMenuList = (keys: unknown[]) => {
        const seen = new Set<number>()
        return normalizeMenuList(keys).filter((id) => {
            if (seen.has(id)) return false
            const path = findMenuPath(menuTreeData.value, id)
            const menu = path?.[path.length - 1]
            if (!menu || !isRealPermissionMenu(menu)) {
                return false
            }
            seen.add(id)
            return true
        })
    }

    const syncFormMenuListFromTree = () => {
        if (!menuTreeRef.value) return
        const checkedKeys = menuTreeRef.value.getCheckedKeys()
        const halfCheckedKeys = menuTreeRef.value.getHalfCheckedKeys()
        formData.menu_list = normalizeSubmittedMenuList([...checkedKeys, ...halfCheckedKeys])
    }

    const getSubmitData = (): RoleFields => ({
        name: formData.name,
        sort: formData.sort,
        description: formData.description || '',
        menu_list: Array.isArray(formData.menu_list) ? formData.menu_list : [],
        status: formData.status,
        data_scope: formData.data_scope ?? DATA_SCOPE.DEPT,
        dept_ids: formData.data_scope === DATA_SCOPE.CUSTOM ? formData.dept_ids || [] : [],
    })

    const resetFormData = () => {
        Object.assign(formData, createRoleForm())
        isEditMode.value = false
    }

    const setMenuTreeChecked = async (requestVersion = detailRequestVersion) => {
        const waitForNextFrame = () =>
            new Promise<void>((resolve) => {
                requestAnimationFrame(() => resolve())
            })

        for (let i = 0; i < 10; i++) {
            await nextTick()
            if (requestVersion !== detailRequestVersion) return
            if (menuTreeRef.value) break
            await waitForNextFrame()
        }

        if (requestVersion !== detailRequestVersion) return
        if (menuTreeRef.value && menuTreeData.value.length > 0) {
            const menuIds = normalizeMenuList(formData.menu_list ?? [])

            menuTreeRef.value.setCheckedKeys([], false)
            menuTreeRef.value.setCheckedKeys(menuIds, false)
            formData.menu_list = normalizeSubmittedMenuList(menuIds)
        }
    }

    const loadRoleIntoForm = async (roleId: number, requestVersion: number) => {
        const response = await getRoleDetail({ id: roleId })
        if (requestVersion !== detailRequestVersion) return
        const roleData = normalizeDetailData<Role>(response, {} as Role)
        if (roleData.id !== roleId) throw new Error('Role detail identity does not match the requested role')
        // 详情中明确返回 [] 才代表没有菜单，缺字段不能用空数组覆盖已有授权。
        const bindings = roleData.menu_list !== undefined ? roleData.menu_list : roleData.permission_ids
        const menuIds = Array.isArray(bindings) ? normalizeMenuList(bindings) : null
        if (!menuIds || menuIds.length !== bindings?.length) {
            ElMessage.warning(translate('validation.role.menuTreeIncomplete'))
            throw new Error('Invalid role menu bindings')
        }

        Object.assign(formData, {
            id: roleData.id,
            name: roleData.name || '',
            code: roleData.code || '',
            sort: roleData.sort ?? 100,
            description: roleData.description || '',
            menu_list: menuIds,
            status: roleData.status ?? ROLE_STATUS.NORMAL,
            data_scope: roleData.data_scope ?? DATA_SCOPE.DEPT,
            dept_ids: numericDepartmentIds(roleData.dept_ids),
        })
    }

    const openCreateDrawer = async () => {
        const requestVersion = ++detailRequestVersion
        detailReady.value = false
        detailLoading.value = true
        editingRoleId = null
        showDrawer.value = true
        currentIndex.value = null
        resetFormData()

        menuTreeDataLoaded.value = false

        await ensureMenuTreeLoaded(requestVersion)

        await nextTick()
        if (requestVersion !== detailRequestVersion) return
        if (!menuTreeDataLoaded.value) {
            showDrawer.value = false
            return
        }
        formDataRef.value?.setInitialValues(formData)
        formDataRef.value?.clearValidate()
        detailReady.value = true
        detailLoading.value = false
    }

    const openEditDrawer = async (row?: Partial<Role>, index?: number) => {
        const requestVersion = ++detailRequestVersion
        detailReady.value = false
        detailLoading.value = true
        editingRoleId = null
        showDrawer.value = true
        currentIndex.value = index ?? null
        resetFormData()

        if (!row || typeof row.id !== 'number') {
            ElMessage.error(translate('validation.role.invalidRow'))
            showDrawer.value = false
            return
        }

        isEditMode.value = true
        editingRoleId = row.id

        try {
            await loadRoleIntoForm(row.id, requestVersion)
            if (requestVersion !== detailRequestVersion) return
            menuTreeDataLoaded.value = false
        } catch (error) {
            if (requestVersion !== detailRequestVersion) return
            Logger.error('获取角色详情失败:', error)
            showDrawer.value = false
            return
        }

        if (requestVersion !== detailRequestVersion) return
        await ensureMenuTreeLoaded(requestVersion)
        if (requestVersion !== detailRequestVersion) return

        await nextTick()
        if (requestVersion !== detailRequestVersion) return
        if (!menuTreeDataLoaded.value) {
            showDrawer.value = false
            return
        }
        formDataRef.value?.setInitialValues(formData)
        formDataRef.value?.clearValidate()
        detailReady.value = true
        detailLoading.value = false
    }

    const ensureMenuTreeLoaded = async (requestVersion: number) => {
        if (requestVersion !== detailRequestVersion) return

        menuTreeLoading.value = true
        try {
            const menuData = await fetchMenuTree({ status: ROLE_STATUS.NORMAL })
            if (requestVersion !== detailRequestVersion) return
            if (isEditMode.value && formData.menu_list?.some((id) => !findMenuPath(menuData, id))) {
                ElMessage.warning(translate('validation.role.menuTreeIncomplete'))
                return
            }
            menuTreeData.value = menuData
            menuTreeDataLoaded.value = true
            await setMenuTreeChecked(requestVersion)
        } catch (error) {
            if (requestVersion !== detailRequestVersion) return
            Logger.error('获取菜单列表失败:', error)
            menuTreeDataLoaded.value = false
        } finally {
            if (requestVersion === detailRequestVersion) menuTreeLoading.value = false
        }
    }

    const resetEditForm = async () => {
        if (detailLoading.value || isSubmitting.value) return
        formDataRef.value?.resetFields()
        await nextTick()
        await setMenuTreeChecked()
    }

    const editConfirmSubmit = async () => {
        if (!showDrawer.value || !detailReady.value || !menuTreeDataLoaded.value || detailLoading.value || isSubmitting.value) return
        const requestVersion = detailRequestVersion
        const wasEditing = isEditMode.value
        const roleId = editingRoleId
        const valid = await validateFormSafely(formDataRef.value, translate('validation.role.formName'))
        if (!valid || requestVersion !== detailRequestVersion || !detailReady.value || !menuTreeDataLoaded.value) return
        if (formData.status !== ROLE_STATUS.NORMAL && formData.status !== ROLE_STATUS.DISABLED) return
        if (wasEditing && (roleId === null || formData.id !== roleId)) return
        if (formData.data_scope === DATA_SCOPE.CUSTOM) {
            if (!formData.dept_ids?.length) {
                ElMessage.warning(translate('validation.role.customDeptRequired'))
                return
            }
            if (hasInvalidDepartmentBindings(formData.dept_ids)) {
                ElMessage.warning(translate('validation.department.invalidBinding'))
                return
            }
        }

        await runWithSubmitLock(async () => {
            syncFormMenuListFromTree()

            const submitData = getSubmitData()
            if (wasEditing && roleId !== null) {
                await updateRole({ ...submitData, id: roleId })
            } else {
                await createRole({ ...submitData, code: formData.code })
            }

            if (requestVersion === detailRequestVersion) showDrawer.value = false
            ElMessage.success(wasEditing ? translate('common.result.editSuccess') : translate('common.result.addSuccess'))
            await refreshRoleList()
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
        resetEditForm,
        menuTreeRef,
        formData,
        isEditMode,
        menuTreeData,
        menuTreeLoading,
        handleMenuCheck: syncFormMenuListFromTree,
        openCreateDrawer,
        openEditDrawer,
        editConfirmSubmit,
    }
}
