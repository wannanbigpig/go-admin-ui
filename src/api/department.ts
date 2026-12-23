import { get, post } from '@/utils/request'
import { apiCache } from '@/utils/apiCache'
import { API_CACHE_PREFIX, buildApiCacheKey } from '@/utils/apiCacheKeys'
import type { Department, CreateDepartmentPayload, UpdateDepartmentPayload } from '@/types/department'

// 获取部门列表
export function getDepartmentList(params?: Record<string, unknown>, refresh = false) {
    const key = buildApiCacheKey(API_CACHE_PREFIX.DEPARTMENT_LIST, params)
    if (refresh) {
        apiCache.delete(key)
    }
    return apiCache.getOrSet(key, () => get<Department[]>('/v1/department/list', params))
}

// 获取部门详情
export function getDepartmentDetail(params: { id: number | string }) {
    return get<Department>('/v1/department/detail', params)
}

// 新增部门
export function createDepartment(data: CreateDepartmentPayload) {
    return post<unknown>('/v1/department/create', data).then((res) => {
        apiCache.deleteByPrefix(API_CACHE_PREFIX.DEPARTMENT_LIST)
        return res
    })
}

// 更新部门
export function updateDepartment(data: UpdateDepartmentPayload) {
    return post<unknown>('/v1/department/update', data).then((res) => {
        apiCache.deleteByPrefix(API_CACHE_PREFIX.DEPARTMENT_LIST)
        return res
    })
}

// 删除部门
export function deleteDepartment(data: { id: number | string }) {
    return post<unknown>('/v1/department/delete', data).then((res) => {
        apiCache.deleteByPrefix(API_CACHE_PREFIX.DEPARTMENT_LIST)
        return res
    })
}

// 绑定角色
export function bindDepartmentRole(data: { dept_id: number | string; role_ids: number[] }) {
    return post<unknown>('/v1/department/bind-role', data).then((res) => {
        apiCache.deleteByPrefix(API_CACHE_PREFIX.DEPARTMENT_LIST)
        return res
    })
}
