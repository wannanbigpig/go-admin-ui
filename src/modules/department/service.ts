import * as departmentApi from '@/api/department'
import { normalizeArrayData, normalizeDetailData } from '@/modules/shared/response'
import type { Department } from '@/types/department'

export async function fetchDepartmentList(params?: Record<string, unknown>, refresh = false) {
    const response = await departmentApi.getDepartmentList(params, refresh)
    return normalizeArrayData<Department>(response)
}

export async function fetchDepartmentDetail(id: number | string) {
    const response = await departmentApi.getDepartmentDetail({ id })
    return normalizeDetailData(response, {} as Department)
}

export async function removeDepartment(id: number | string) {
    return await departmentApi.deleteDepartment({ id })
}

export async function bindDepartmentRoles(deptId: number | string, roleIds: number[]) {
    return await departmentApi.bindDepartmentRole({
        dept_id: deptId,
        role_ids: roleIds,
    })
}

export { createDepartment as createDepartmentItem, updateDepartment as updateDepartmentItem } from '@/api/department'
