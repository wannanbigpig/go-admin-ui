import { computed, ref, shallowRef, reactive } from 'vue'
import { Logger } from '@/utils/logger'
import { fetchDepartmentList } from '@/modules/department/service'
import { flattenDepartmentTree } from '@/modules/department/model'
import type { Department } from '@/types/department'
import type { FormInstance } from 'element-plus'

export function useDepartmentTreeList(_tableListRef: unknown) {
    const loading = ref(false)
    let requestVersion = 0
    const departmentList = shallowRef<Department[]>([])
    const departmentOptions = shallowRef<(Department & { label: string })[]>([])
    const queryFormRef = ref<FormInstance>()
    const queryWhere = reactive({
        name: '',
    })

    let appliedQuery = { ...queryWhere }
    const getList = async (refresh = false, query = queryWhere) => {
        const version = ++requestVersion
        appliedQuery = { ...query }
        loading.value = true
        try {
            const deptData = await fetchDepartmentList(appliedQuery, refresh)
            if (version !== requestVersion) return
            departmentList.value = deptData
            departmentOptions.value = flattenDepartmentTree(deptData)
        } catch (error) {
            if (version !== requestVersion) return
            departmentList.value = []
            departmentOptions.value = []
            Logger.error('获取部门列表失败:', error)
        } finally {
            if (version === requestVersion) loading.value = false
        }
    }

    const handleSearch = () => getList(true)

    const handleReset = () => {
        if (queryFormRef.value) {
            queryFormRef.value.resetFields()
        }
        queryWhere.name = ''
        return getList()
    }

    const childIdsByParent = computed(() => {
        const index = new Map<string, Department['id'][]>()
        for (const { id, pid } of departmentOptions.value) {
            const key = String(pid)
            const childIds = index.get(key)
            if (childIds) {
                childIds.push(id)
            } else {
                index.set(key, [id])
            }
        }
        return index
    })

    const getChildrenIds = (deptId: number | string): (number | string)[] => {
        const result: (number | string)[] = [deptId]
        const visited = new Set([String(deptId)])
        const index = childIdsByParent.value
        const findChildren = (pid: number | string) => {
            const childIds = index.get(String(pid))
            if (!childIds) return
            for (const id of childIds) {
                const key = String(id)
                if (visited.has(key)) continue
                visited.add(key)
                result.push(id)
                findChildren(id)
            }
        }
        findChildren(deptId)
        return result
    }

    return {
        loading,
        departmentList,
        departmentOptions,
        queryFormRef,
        queryWhere,
        getList,
        refreshList: () => getList(false, appliedQuery),
        handleSearch,
        handleReset,
        getChildrenIds,
    }
}
