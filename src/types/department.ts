import type { WithId, WithTimestamp } from './common'

export interface Department extends WithId, WithTimestamp {
    pid: number | string
    name: string
    code?: string
    sort: number
    description?: string
    children?: Department[]
    is_system?: number
    /** 直接绑定的角色，不包含继承角色。旧详情使用 role_ids。 */
    role_list?: number[]
    role_ids?: number[]
}

export interface DepartmentQuery {
    name?: string
}

type DepartmentFields = Pick<Department, 'name'> & Partial<Pick<Department, 'pid' | 'sort' | 'description'>>
export type CreateDepartmentPayload = DepartmentFields & { id?: never }
export type UpdateDepartmentPayload = WithId & DepartmentFields
