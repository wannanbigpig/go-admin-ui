import type { WithId, WithTimestamp } from './common'

/**
 * 部门信息接口
 */
export interface DepartmentInfo extends WithId {
    name: string
    pid?: number
    code?: string
}

/**
 * 管理员用户接口
 */
export interface AdminUser extends WithId, WithTimestamp {
    username: string
    nickname: string
    avatar?: string
    phone_number?: string
    email?: string
    country_code?: string
    status: number
    status_name?: string
    is_super_admin?: number
    is_super_admin_name?: string
    dept_id?: number
    dept_ids?: number[]
    departments?: DepartmentInfo[]
    positions?: { dept_id: number; dept_name: string; position_id: number; position_name: string; status: number }[]
    password?: string
    confirm_password?: string
    last_login?: string
    last_ip?: string
    /** 直接绑定的角色，不包含继承角色。旧详情使用 role_ids。 */
    role_list?: number[]
    role_ids?: number[]
}

/**
 * 管理员查询参数
 */
export interface AdminUserQuery {
    page?: number
    per_page?: number
    username?: string | null
    phone_number?: string | null
    status?: number | null
    email?: string | null
    dept_id?: WithId['id'] | null
}

type AdminUserFields = Pick<AdminUser, 'username' | 'nickname' | 'password' | 'phone_number' | 'country_code' | 'email' | 'avatar' | 'status' | 'is_super_admin' | 'dept_ids'>
export type CreateAdminUserPayload = Partial<AdminUserFields> & Required<Pick<AdminUserFields, 'username' | 'nickname' | 'password'>> & { id?: never }
export type UpdateAdminUserPayload = WithId & Partial<AdminUserFields>
