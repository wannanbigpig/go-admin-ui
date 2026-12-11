import { reactive, ref } from 'vue'
import { useListPage } from '@/composables/useListPage'
import { normalizeListData } from '@/modules/shared/response'
import { getRoleList } from '@/api/permission'
import type { Role } from '@/types/role'
import type { FormInstance } from 'element-plus'

export function useRoleList() {
    const queryFormRef = ref<FormInstance>()
    const queryWhere = reactive({
        name: '',
        code: '',
        page: 1,
        per_page: 10,
    })

    const fetchRoles = async (params: typeof queryWhere, refresh = false) => {
        const response = await getRoleList(params, refresh)
        return normalizeListData<Role>(response)
    }

    const {
        loading,
        items: roleList,
        pagination,
        getList,
        handleSearch,
        handleSortChange,
        handleReset,
    } = useListPage<Role, typeof queryWhere>({
        query: queryWhere,
        sortFields: ['id', 'name', 'code', 'sort', 'created_at', 'updated_at'],
        queryFormRef,
        transformParams: (query) => ({
            ...query,
            name: query.name?.trim() || '',
            code: query.code?.trim() || '',
        }),
        fetcher: fetchRoles,
        searchFetcher: (params) => fetchRoles(params, true),
    })

    return {
        loading,
        roleList,
        queryFormRef,
        queryWhere,
        pagination,
        getList,
        handleSearch,
        handleSortChange,
        handleReset,
    }
}
