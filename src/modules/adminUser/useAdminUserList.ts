import { computed, reactive, ref } from 'vue'
import { Logger } from '@/utils/logger'
import { emptyListPage, useListPage } from '@/composables/useListPage'
import { fetchAdminUserFullEmail, fetchAdminUserFullPhone, fetchAdminUserList } from '@/modules/adminUser/service'
import { fetchDepartmentList } from '@/modules/department/service'
import { parseBindingId } from '@/modules/permission/bindingIds'
import { flattenTree } from '@/utils/helper'
import type { AdminUser, AdminUserQuery } from '@/types/adminUser'
import type { FormInstance } from 'element-plus'

type SensitiveField = 'phone_number' | 'email'

interface FullInfoState {
    masked?: string
    full?: string
    loading: boolean
    revealed: boolean
}

export function useAdminUserList() {
    const queryFormRef = ref<FormInstance>()
    const departmentOptions = ref<{ label: string; value: string | number }[]>([])
    const departmentFormOptions = computed(() =>
        departmentOptions.value.flatMap(({ label, value }) => {
            const id = parseBindingId(value)
            return id === null ? [] : [{ label, value: id }]
        })
    )
    const queryWhere = reactive({
        page: 1,
        per_page: 10,
        username: undefined as string | undefined,
        phone_number: undefined as string | undefined,
        status: undefined as number | undefined,
        email: undefined as string | undefined,
        dept_id: null as AdminUserQuery['dept_id'],
    })

    const getDepartmentOptions = async () => {
        try {
            const departmentData = await fetchDepartmentList()
            const flattenedOptions = flattenTree(departmentData)
            departmentOptions.value = flattenedOptions
                .filter((item): item is { label: string; value: string | number } => {
                    return typeof item.value === 'string' || typeof item.value === 'number'
                })
                .map((item) => ({
                    label: item.label,
                    value: item.value,
                }))
        } catch (error) {
            Logger.error('获取部门列表失败:', error)
        }
    }

    const {
        loading,
        items: adminUserList,
        pagination,
        getList,
        handleSearch,
        handleSortChange,
        handleReset,
    } = useListPage<AdminUser, typeof queryWhere>({
        query: queryWhere,
        sortFields: ['id', 'username', 'nickname', 'created_at', 'updated_at'],
        queryFormRef,
        transformParams: (query) => ({
            ...query,
            username: query.username?.trim() || undefined,
        }),
        fetcher: async (params) => {
            try {
                return await fetchAdminUserList(params)
            } catch (error) {
                Logger.error('获取管理员列表失败:', error)
                return emptyListPage(params)
            }
        },
    })

    // 同一 ID 翻页后会产生新行。旧行的结果和展示状态都不能跨行复用。
    const states = {
        phone_number: reactive(new WeakMap<AdminUser, FullInfoState>()),
        email: reactive(new WeakMap<AdminUser, FullInfoState>()),
    }
    const getState = (row: AdminUser, field: string) => (field === 'phone_number' || field === 'email' ? states[field].get(row) : undefined)
    const isFullInfoLoading = (row: AdminUser, field: string) => Boolean(getState(row, field)?.loading)
    const isFieldRevealed = (row: AdminUser, field: string) => Boolean(getState(row, field)?.revealed)

    const toggleFullInfo = async (row: AdminUser, field: SensitiveField) => {
        const cache = states[field]
        let state = cache.get(row)
        if (!state) {
            state = reactive({ masked: row[field], loading: false, revealed: false })
            cache.set(row, state)
        }
        if (state.loading) return
        if (state.revealed) {
            row[field] = state.masked
            state.revealed = false
            return
        }
        state.loading = true
        try {
            if (state.full === undefined) {
                state.full = field === 'phone_number' ? (await fetchAdminUserFullPhone(row.id)).phone_number : (await fetchAdminUserFullEmail(row.id)).email
            }
            row[field] = state.full
            state.revealed = true
        } catch (error) {
            Logger.error('获取完整敏感信息失败:', error)
        } finally {
            state.loading = false
        }
    }

    return {
        loading,
        adminUserList,
        departmentOptions,
        departmentFormOptions,
        queryFormRef,
        queryWhere,
        pagination,
        getList,
        getDepartmentOptions,
        handleSearch,
        handleSortChange,
        handleReset,
        toggleFullInfo,
        isFullInfoLoading,
        isFieldRevealed,
    }
}
