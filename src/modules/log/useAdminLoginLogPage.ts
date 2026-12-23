import { reactive, ref } from 'vue'
import { Logger } from '@/utils/logger'
import { emptyListPage, useListPage } from '@/composables/useListPage'
import { fetchLoginLogList, fetchLoginLogDetail } from '@/modules/log/service'
import { useLogDetail } from '@/modules/log/useLogDetail'
import { createAdminLoginLogQuery } from '@/modules/log/model'
import { applyDateRangeToQuery, formatIpAddress } from '@/modules/log/helpers'
import type { LoginLog } from '@/types/log'
import type { FormInstance } from 'element-plus'

export function useAdminLoginLogPage() {
    const queryFormRef = ref<FormInstance>()
    const queryWhere = reactive(createAdminLoginLogQuery())
    const dateRange = ref<[string, string] | []>([])

    const detail = useLogDetail(fetchLoginLogDetail)

    const {
        loading,
        items: logList,
        pagination,
        getList,
        handleSearch,
        handleSortChange,
        handleReset: rawHandleReset,
    } = useListPage<LoginLog, typeof queryWhere>({
        query: queryWhere,
        sortFields: ['id', 'username', 'execution_time', 'created_at'],
        queryFormRef,
        transformParams: (query) => {
            const params = { ...query }
            applyDateRangeToQuery(params, dateRange.value)
            return params
        },
        fetcher: async (params) => {
            try {
                return await fetchLoginLogList(params)
            } catch (error) {
                Logger.error('获取登录日志失败:', error)
                return emptyListPage(params)
            }
        },
    })

    const handleReset = async () => {
        dateRange.value = []
        await rawHandleReset()
    }

    return {
        loading,
        logList,
        queryFormRef,
        queryWhere,
        dateRange,
        pagination,
        getList,
        handleSearch,
        handleSortChange,
        handleReset,
        ...detail,
        formatIpAddress,
    }
}
