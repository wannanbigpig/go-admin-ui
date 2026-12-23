import { computed, reactive, ref, onBeforeUnmount, getCurrentInstance, nextTick, watch } from 'vue'
import { Logger } from '@/utils/logger'
import { ElLoading, ElMessage, ElMessageBox, type FormInstance } from 'element-plus'
import { parseBindingId } from '@/modules/permission/bindingIds'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { CANCEL_BUTTON_TEXT, CONFIRM_BUTTON_TEXT, CONFIRM_DIALOG_TITLE, CONFIRM_MESSAGES, DRAWER_EXIT_CONFIRM_MESSAGE_KEY, RESULT_MESSAGES } from '@/constants/messages'
import { createMenu, updateMenu, getMenuDetail, deleteMenu, getMenuList, getApiOptions, type ApiOption } from '@/api/permission'
import { createEmptyTitleI18n, createMenuForm, MENU_OPERATION_TYPE, MENU_STEP, MENU_SWITCH_VALUE, MENU_TITLE_LOCALES, MENU_TYPE } from '@/modules/menu/model'
import { extractListData, normalizeDetailData } from '@/modules/shared/response'
import { normalizeExternalUrl, pick } from '@/utils/helper'
import type { Menu, MenuWriteFields } from '@/types/menu'
import { translate } from '@/locales'
import { useSettingStore } from '@/stores/setting'

interface UseMenuFormOptions {
    getList: () => Promise<void>
}

type ParentMenuOption = {
    id: Menu['id']
    title?: string
    disabled?: boolean
    children?: ParentMenuOption[]
}

type MenuDraft = Omit<Menu, 'pid' | 'sort' | 'api_list'> & {
    title_i18n: Record<string, string>
    pid: Menu['pid'] | null | undefined
    sort: number | null | undefined
    api_list?: Array<number | string>
}

export function useMenuForm({ getList }: UseMenuFormOptions) {
    const showDrawer = ref(false)
    const step = ref(MENU_STEP.BASIC_INFO)
    const formDataRef = ref<FormInstance>()
    const isParentFixed = ref(false)
    const currentIndex = ref<number | null>(null)
    const { isSubmitting, runWithSubmitLock } = useSubmitLock()
    const initialFormData = createMenuForm()
    const formData = reactive<MenuDraft>(createMenuForm())
    const formTitle = computed(() => translate(Number(formData.id) > 0 ? 'permission.menu.editTitle' : 'permission.menu.addTitle'))
    const isButton = computed(() => formData.type === MENU_TYPE.BUTTON)
    // 按钮保存时固定鉴权，切回菜单或目录后仍使用原草稿。
    const effectiveAuth = computed(() => (isButton.value ? MENU_SWITCH_VALUE.YES : formData.is_auth))
    const formDataKeys = Object.keys(initialFormData) as Array<keyof typeof initialFormData>

    // 菜单树、权限选项和详情可能跨越下一次打开，只有当前操作可以回填或关闭抽屉。
    let drawerVersion = 0
    watch(showDrawer, (visible) => {
        if (!visible) drawerVersion++
    }, { flush: 'sync' })

    let originalFormSnapshot = JSON.stringify(formData)
    const hasUnsavedChanges = () => JSON.stringify(formData) !== originalFormSnapshot

    // 权限列表相关
    const permissionListLoading = ref(false)
    const permissionList = ref<Array<{ id: number | string; name: string; route: string; method: string; display_name: string }>>([])
    const settingStore = useSettingStore()
    let loadedPermissionLocale = ''
    let permissionRequest = 0

    let invalidApiList = false
    const normalizePermissionSelection = (value: unknown): number[] => {
        const selection: readonly unknown[] = Array.isArray(value) ? value : []
        return selection.map((item) => {
            if (!item || typeof item !== 'object') return parseBindingId(item)
            const id = 'id' in item ? item.id : undefined
            const permissionId = 'permission_id' in item ? item.permission_id : undefined
            return parseBindingId(id ?? permissionId ?? ('api_id' in item ? item.api_id : undefined))
        }).filter((id): id is number => id !== null)
    }

    const buildPermissionDisplayName = (item: ApiOption, fallbackId: number | string) => {
        const name = item.name || item.code || translate('permission.menu.historicalApi', { id: fallbackId })
        const method = item.method ? `[${item.method}]` : ''
        const route = item.route || ''
        return [name, method, route].filter(Boolean).join(' ')
    }

    const fetchPermissionList = async () => {
        const locale = settingStore.locale
        if (loadedPermissionLocale === locale) return
        const request = ++permissionRequest
        permissionListLoading.value = true
        try {
            const allOptions = new Map<number, ApiOption>()
            for (let page = 1; ; page++) {
                const rows = await getApiOptions({ is_auth: 2, page })
                if (request !== permissionRequest || locale !== settingStore.locale) return
                const previousSize = allOptions.size
                for (const option of rows) allOptions.set(option.id, option)
                // 旧版后端会忽略 page，第二次返回相同的一页。
                if (rows.length < 200 || allOptions.size === previousSize) break
            }
            permissionList.value = [...allOptions.values()]
                .map((item) => {
                    const normalizedId = parseBindingId(item.id)
                    if (normalizedId === null) return null

                    return {
                        id: normalizedId,
                        name: item.name || item.code || item.route || String(normalizedId),
                        route: item.route || '',
                        method: item.method || '',
                        display_name: buildPermissionDisplayName(item, normalizedId),
                    }
                })
                .filter(item => item !== null)
            loadedPermissionLocale = locale
            appendMissingSelectedPermissions(formData.api_list ?? [])
        } catch (error) {
            if (request !== permissionRequest) return
            Logger.error('获取权限列表失败:', error)
            permissionList.value = []
        } finally {
            if (request === permissionRequest) permissionListLoading.value = false
        }
    }

    const clearPermissionListCache = () => {
        permissionRequest++
        loadedPermissionLocale = ''
        permissionListLoading.value = false
        permissionList.value = []
    }

    watch(() => settingStore.locale, () => {
        clearPermissionListCache()
        if (showDrawer.value) void fetchPermissionList()
    })
    if (getCurrentInstance()) {
        onBeforeUnmount(() => {
            drawerVersion++
            clearPermissionListCache()
        })
    }

    const appendMissingSelectedPermissions = (selectedIds: Array<number | string>) => {
        const existedIds = new Set(permissionList.value.map((item) => String(item.id)))
        const missingItems = selectedIds
            .filter((id) => !existedIds.has(String(id)))
            .map((id) => ({
                id,
                name: translate('permission.menu.historicalApi', { id }),
                route: '',
                method: '',
                display_name: translate('permission.menu.historicalApi', { id }),
            }))

        if (missingItems.length > 0) {
            permissionList.value = [...permissionList.value, ...missingItems]
        }
    }

    const normalizeTitleI18n = (value: unknown): Record<string, string> => {
        const normalized = createEmptyTitleI18n()
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            return normalized
        }

        for (const locale of MENU_TITLE_LOCALES) {
            if (Object.prototype.hasOwnProperty.call(value, locale)) {
                const localeValue = (value as Record<string, unknown>)[locale]
                normalized[locale] = typeof localeValue === 'string' ? localeValue : ''
            } else {
                normalized[locale] = ''
            }
        }

        return normalized
    }

    const sanitizeTitleI18n = (value: unknown): Record<string, string> => {
        const normalized = normalizeTitleI18n(value)
        return Object.entries(normalized).reduce<Record<string, string>>((result, [locale, title]) => {
            const trimmedTitle = title.trim()
            if (trimmedTitle) {
                result[locale] = trimmedTitle
            }
            return result
        }, {})
    }

    // 菜单级联选项
    const menuCascaderOptions = computed(() => {
        // 返回菜单列表用于级联选择器，需要排除当前菜单本身
        const currentId = formData.id
        const processMenuItem = (item: Menu, parentDisabled = false): ParentMenuOption => {
            const disabled = parentDisabled || item.id === currentId || item.type === MENU_TYPE.BUTTON || Boolean(item.disabled)
            return {
                id: item.id,
                title: item.title,
                disabled,
                children: item.children?.map((child) => processMenuItem(child, disabled)),
            }
        }
        const topMenuOption: ParentMenuOption = { id: 0, title: translate('permission.common.topMenu') }
        const options = menuList.value.filter((menu) => menu.id !== currentId).map((menu) => processMenuItem(menu))
        return [topMenuOption, ...options]
    })

    const editedMenuHasChildren = computed(() => {
        const hasChildren = (nodes: Menu[]): boolean => nodes.some(node =>
            node.id === formData.id ? Boolean(node.children?.length) : hasChildren(node.children ?? [])
        )
        return Boolean(formData.id) && hasChildren(menuList.value)
    })

    const loadMenuList = async () => {
        try {
            const response = await getMenuList()
            return extractListData<Menu>(response)
        } catch (error) {
            Logger.error('获取菜单列表失败:', error)
            return []
        }
    }

    // 输入中的小数点和尾零只用于展示，提交和脏值比较始终使用当前菜单的数值。
    const durationInput = ref<string>()
    // 接口用 float32 接收，数据库只保留两位小数。转成后端精度后必须仍是同一数值。
    const canStoreDuration = (value: number) =>
        value >= 0 && value <= 99_999_999 && Number(Math.fround(value).toFixed(2)) === value
    const durationInvalid = computed(() => !isButton.value && !canStoreDuration(Number(durationInput.value ?? formData.animate_duration ?? 0)))
    const finishDurationInput = () => {
        if (!durationInvalid.value) durationInput.value = undefined
    }

    const resetFormData = () => {
        invalidApiList = false
        durationInput.value = undefined
        Object.assign(formData, createMenuForm())
    }

    const handleAnimateDurationChange = (value: string | number) => {
        if (value === '') {
            durationInput.value = undefined
            formData.animate_duration = 0
            return
        }
        const text = String(value).replace(/^0+(?=\d)/, '').replace(/^\./, '0.')
        if (!/^\d+(?:\.\d{0,2})?$/.test(text)) return
        const duration = Number(text)
        durationInput.value = text
        if (canStoreDuration(duration)) formData.animate_duration = duration
    }

    const handlePathChange = (val: string) => {
        const isExternalLink = val.startsWith('http://') || val.startsWith('https://')
        formData.is_external_links = isExternalLink ? MENU_SWITCH_VALUE.YES : MENU_SWITCH_VALUE.NO
    }

    const editFormRules = {
        title_i18n: [
            {
                required: true,
                trigger: ['blur', 'change'],
                validator: (_rule: unknown, _value: unknown, callback: (error?: string | Error) => void) => {
                    const sanitizedTitles = sanitizeTitleI18n(formData.title_i18n)
                    if (Object.keys(sanitizedTitles).length === 0) {
                        callback(translate('permission.menu.form.titleI18nRequired'))
                    } else {
                        callback()
                    }
                },
            },
        ],
        pid: [
            {
                required: true,
                message: translate('permission.menu.form.parentRequired'),
                trigger: 'blur',
                validator: (_rule: unknown, value: unknown, callback: (error?: string | Error) => void) => {
                    if (value === null || value === undefined || value === '') {
                        callback(translate('permission.menu.form.parentRequired'))
                    } else {
                        callback()
                    }
                },
            },
        ],
        type: [{ required: true, message: translate('permission.menu.form.typeRequired'), trigger: 'blur' }],
        is_auth: [{ required: true, message: translate('permission.menu.form.authRequired'), trigger: 'blur' }],
        is_show: [{ required: true, message: translate('permission.menu.form.showRequired'), trigger: 'blur' }],
        sort: [{ trigger: 'blur', type: 'integer', message: translate('permission.menu.form.sortInteger') }],
        path: [
            {
                trigger: 'blur',
                validator: (_rule: unknown, value: unknown, callback: (error?: string | Error) => void) => {
                    if (!isButton.value && formData.is_external_links === MENU_SWITCH_VALUE.YES && !normalizeExternalUrl(value)) {
                        return callback(new Error(translate('permission.menu.form.externalUrlInvalid')))
                    }
                    return callback()
                },
            },
        ],
        name: [
            {
                trigger: 'blur',
                validator: (_rule: unknown, value: unknown, callback: (error?: string | Error) => void) => {
                    const strValue = typeof value === 'string' ? value.trim() : ''
                    if (formData.type === MENU_TYPE.MENU && !strValue) {
                        return callback(new Error(translate('permission.menu.form.routeNameRequired')))
                    }
                    return callback()
                },
            },
        ],
        component_key: [
            {
                trigger: 'blur',
                validator: (_rule: unknown, value: unknown, callback: (error?: string | Error) => void) => {
                    if (isButton.value) return callback()
                    const strValue = typeof value === 'string' ? value.trim() : ''
                    if (formData.type === MENU_TYPE.MENU && formData.is_external_links !== MENU_SWITCH_VALUE.YES && !strValue) {
                        return callback(new Error(translate('permission.menu.form.componentRequired')))
                    }
                    if (strValue) {
                        if (strValue.startsWith('/')) {
                            return callback(new Error(translate('permission.menu.form.componentCannotStartWithSlash')))
                        }
                        if (!/^[a-zA-Z0-9/:._-]+$/.test(strValue)) {
                            return callback(new Error(translate('permission.menu.form.componentInvalid')))
                        }
                    }
                    return callback()
                },
            },
        ],
        code: [
            {
                trigger: 'blur',
                validator: (_rule: unknown, value: unknown, callback: (error?: string | Error) => void) => {
                    const strValue = typeof value === 'string' ? value.trim() : ''
                    if (isButton.value && !strValue) {
                        return callback(new Error(translate('permission.menu.form.permissionCodeRequired')))
                    }
                    return callback()
                },
            },
        ],
    }

    const handleStepChange = async (targetStep: number) => {
        if (targetStep === MENU_STEP.PERMISSION) {
            if (durationInvalid.value) {
                formDataRef.value?.scrollToField('animate_duration')
                return
            }
            const version = drawerVersion
            try {
                await formDataRef.value?.validate()
                if (version !== drawerVersion) return
                step.value = targetStep
                await fetchPermissionList()
            } catch (fields) {
                if (version !== drawerVersion) return
                if (fields && typeof fields === 'object') {
                    const firstErrorField = Object.keys(fields)[0]
                    if (firstErrorField && formDataRef.value) {
                        formDataRef.value.scrollToField(firstErrorField)
                    }
                }
                ElMessage.warning(translate('permission.menu.form.completeBasicInfo'))
            }
        } else {
            step.value = targetStep
        }
    }

    const handleSubmit = async () => {
        if (!showDrawer.value) return
        const apiIds = normalizePermissionSelection(formData.api_list)
        if (invalidApiList || !Array.isArray(formData.api_list) || apiIds.length !== formData.api_list.length) {
            ElMessage.error(translate('permission.menu.form.invalidApiList'))
            return
        }
        if (durationInvalid.value) {
            step.value = MENU_STEP.BASIC_INFO
            return
        }
        const version = drawerVersion
        await runWithSubmitLock(async () => {
            const titleI18n = sanitizeTitleI18n(formData.title_i18n)
            if (Object.keys(titleI18n).length === 0) {
                ElMessage.warning(translate('permission.menu.form.titleI18nRequired'))
                step.value = MENU_STEP.BASIC_INFO
                return
            }

            const fields = {
                title_i18n: titleI18n,
                pid: formData.pid ?? undefined,
                sort: formData.sort,
                icon: formData.icon,
                is_show: formData.is_show,
                is_auth: effectiveAuth.value,
                status: formData.status,
                description: formData.description,
                api_list: apiIds,
            }
            const type = formData.type
            if (type !== MENU_TYPE.DIRECTORY && type !== MENU_TYPE.MENU && type !== MENU_TYPE.BUTTON) return
            const submitData: MenuWriteFields = {
                ...fields,
                type,
                code: isButton.value ? formData.code : '',
                name: isButton.value ? '' : formData.name ?? '',
                path: isButton.value ? '' : formData.path,
                redirect: isButton.value ? '' : formData.redirect,
                component_key: isButton.value ? '' : formData.component_key,
                is_external_links: isButton.value ? MENU_SWITCH_VALUE.NO : formData.is_external_links,
                is_new_window: isButton.value ? MENU_SWITCH_VALUE.NO : formData.is_new_window,
                animate_duration: isButton.value ? 0 : formData.animate_duration,
                animate_enter: isButton.value ? '' : formData.animate_enter,
                animate_leave: isButton.value ? '' : formData.animate_leave,
            }

            if (Number(formData.id) > 0) {
                await updateMenu({ ...submitData, id: formData.id })
            } else {
                await createMenu({ ...submitData, id: 0 })
            }
            ElMessage.success(translate('permission.menu.form.operationSuccess'))
            // 先关抽屉再刷新列表：刷新仍在锁内但抽屉已隐藏，避免成功后按钮还"提交中"卡顿。
            if (version === drawerVersion) showDrawer.value = false
            await getList()
        }).catch((error) => {
            Logger.error('提交失败:', error)
        })
    }

    const closeDrawer = () => {
        showDrawer.value = false
        isParentFixed.value = false
    }

    const handleCancel = () => {
        if (hasUnsavedChanges()) {
            const version = drawerVersion
            ElMessageBox.confirm(translate(DRAWER_EXIT_CONFIRM_MESSAGE_KEY, { formTitle: formTitle.value }), translate(CONFIRM_DIALOG_TITLE))
                .then(() => {
                    if (version === drawerVersion) closeDrawer()
                })
                .catch(() => {
                    // 取消操作
                })
        } else {
            closeDrawer()
        }
    }

    const handleDrawerClose = (done: () => void) => {
        if (hasUnsavedChanges()) {
            const version = drawerVersion
            ElMessageBox.confirm(translate(DRAWER_EXIT_CONFIRM_MESSAGE_KEY, { formTitle: formTitle.value }), translate(CONFIRM_DIALOG_TITLE))
                .then(() => {
                    if (version !== drawerVersion) return
                    isParentFixed.value = false
                    done()
                })
                .catch(() => {
                    // 取消操作
                })
        } else {
            isParentFixed.value = false
            done()
        }
    }

    const loadMenuDetail = async (menuId: number, index: number, version: number) => {
        const loadingInstance = ElLoading.service({
            lock: true,
            text: translate('log.request.loadingText'),
            background: 'rgba(0, 0, 0, 0.7)',
        })

        try {
            const response = await getMenuDetail({ id: menuId })
            if (version !== drawerVersion) return
            const menuDetail = normalizeDetailData<Menu>(response, {} as Menu)
            if (Number(menuDetail.id) === menuId) {
                Object.assign(formData, pick(menuDetail, formDataKeys))
                formData.title_i18n = normalizeTitleI18n(menuDetail.title_i18n)
                const rawPermissionSelection = [menuDetail.api_list, menuDetail.api_ids, menuDetail.permission_ids, menuDetail.permission_list]
                    .find(value => value !== undefined)
                formData.api_list = normalizePermissionSelection(rawPermissionSelection)
                // 历史数据仍展示能识别的项，但不能把部分结果作为完整授权覆盖回去。
                invalidApiList = !Array.isArray(rawPermissionSelection) || rawPermissionSelection.length !== formData.api_list.length
                if (invalidApiList) ElMessage.error(translate('permission.menu.form.invalidApiList'))
                appendMissingSelectedPermissions(formData.api_list)
                currentIndex.value = index
                showDrawer.value = true
            } else {
                throw new Error(translate('common.unknown'))
            }
        } catch (error) {
            if (version !== drawerVersion) return
            ElMessage.error(translate('request.failed'))
            Logger.error(error)
        } finally {
            loadingInstance.close()
        }
    }

    const openEditDrawer = async (type: number, row?: Partial<Menu>, index?: number, fixedParentId: number | string | null = null) => {
        if (typeof type !== 'number' || ![MENU_OPERATION_TYPE.ADD, MENU_OPERATION_TYPE.EDIT].includes(type)) {
            return
        }

        if (type === MENU_OPERATION_TYPE.EDIT && (!row || typeof row.id !== 'number')) {
            ElMessage.error(translate('validation.menu.invalidRow'))
            return
        }

        const menuId = type === MENU_OPERATION_TYPE.EDIT ? Number(row?.id) : 0
        showDrawer.value = false
        const version = ++drawerVersion
        resetFormData()
        currentIndex.value = null
        step.value = MENU_STEP.BASIC_INFO

        // 加载菜单列表用于级联选择器
        const menus = await loadMenuList()
        if (version !== drawerVersion) return
        menuList.value = menus

        // 预加载权限列表（只加载一次）
        await fetchPermissionList()
        if (version !== drawerVersion) return

        if (type === MENU_OPERATION_TYPE.EDIT) {
            isParentFixed.value = false
            await loadMenuDetail(menuId, index ?? 0, version)
            if (version !== drawerVersion || !showDrawer.value) return
        } else {
            if (fixedParentId !== null) {
                formData.pid = fixedParentId
                isParentFixed.value = true
            } else {
                isParentFixed.value = false
            }
            showDrawer.value = true
        }

        originalFormSnapshot = JSON.stringify(formData)
        await nextTick()
        if (version !== drawerVersion) return
        formDataRef.value?.setInitialValues(formData)
        formDataRef.value?.clearValidate()
    }

    const handleAddChild = (parentRow: Menu) => {
        if (!parentRow || typeof parentRow.id !== 'number') {
            ElMessage.error(translate('validation.menu.invalidRow'))
            return
        }
        openEditDrawer(MENU_OPERATION_TYPE.ADD, undefined, 0, parentRow.id)
    }

    const handleDelete = async (row: Menu) => {
        try {
            await ElMessageBox.confirm(translate(CONFIRM_MESSAGES.DELETE_MENU), translate(CONFIRM_DIALOG_TITLE), {
                confirmButtonText: translate(CONFIRM_BUTTON_TEXT),
                cancelButtonText: translate(CANCEL_BUTTON_TEXT),
                beforeClose: async (action, instance, done) => {
                    if (action === 'confirm') {
                        instance.confirmButtonLoading = true
                        instance.confirmButtonText = translate('common.actions.submitting')
                        try {
                            await deleteMenu({ id: row.id })
                            ElMessage.success(translate(RESULT_MESSAGES.DELETE_SUCCESS))
                            await getList()
                            done()
                        } catch (error) {
                            Logger.error('删除失败:', error)
                            instance.confirmButtonLoading = false
                            instance.confirmButtonText = translate(CONFIRM_BUTTON_TEXT)
                        }
                    } else {
                        done()
                    }
                },
            })
        } catch (error) {
            if (error === 'cancel' || error === 'close') return
        }
    }

    const filterPermission = (query: string, item: { name?: string; route?: string; method?: string; display_name?: string }) => {
        const keyword = query.toLowerCase()
        return [item.name, item.route, item.method, item.display_name].some((value) => value?.toLowerCase().includes(keyword))
    }

    // 需要从 useMenuList 获取 menuList
    const menuList = ref<Menu[]>([])

    return {
        showDrawer,
        step,
        formTitle,
        isButton,
        effectiveAuth,
        formDataRef,
        isParentFixed,
        currentIndex,
        isSubmitting,
        formData,
        editFormRules,
        menuCascaderOptions,
        editedMenuHasChildren,
        permissionListLoading,
        permissionList,
        durationInput,
        durationInvalid,
        finishDurationInput,
        handleAnimateDurationChange,
        handlePathChange,
        handleStepChange,
        handleSubmit,
        handleCancel,
        handleDrawerClose,
        openEditDrawer,
        handleAddChild,
        handleDelete,
        filterPermission,
        clearPermissionListCache,
    }
}
