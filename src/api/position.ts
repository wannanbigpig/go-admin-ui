import { get, post, request } from '@/utils/request'
import type { PageData, PageParams } from '@/types/common'

export interface PositionFields {
    code: string
    name: string
    status: number
    sort: number
    remark: string
}

export interface Position extends PositionFields {
    id: number
}

export interface PositionRole {
    id: number
    name: string
    code: string
    status: number
}

export interface PositionRolePreview extends PositionRole {
    data_scope: number
    menus: { id: number; code: string; title: string; type: number; status: number }[]
    departments: { id: number; name: string }[]
}

export interface PositionDetail extends Position {
    assigned_user_count: number
    role_ids: number[]
    roles: PositionRolePreview[]
}

export interface PositionOption {
    id: number
    name: string
    code: string
    status: number
    has_roles: boolean
    roles: PositionRole[]
}

export interface DepartmentPositions {
    dept_id: number
    can_assign_positions: boolean
    department_roles: PositionRole[]
    dept_name: string
    can_assign_role_positions: boolean
    positions: PositionOption[]
}

export function getPositions(params: PageParams & { keyword?: string; status?: number }) {
    return get<PageData<Position>>('/v1/position/list', params)
}

export function getPositionDetail(id: number) {
    return get<PositionDetail>('/v1/position/detail', { id })
}

export function previewPositionRoles(id: number, roleIds: number[]) {
    return request<PositionDetail & { preview_roles: PositionRolePreview[] }>('/v1/position/detail', 'GET', {
        params: { id, preview_roles: 1, role_ids: roleIds },
        paramsSerializer: { indexes: null },
    })
}

export function getPositionOptions(keyword?: string) {
    return get<PositionOption[]>('/v1/position/options', { keyword })
}

export function createPosition(data: PositionFields) {
    return post('/v1/position/create', data)
}

export function updatePosition(data: Position) {
    return post('/v1/position/update', data)
}

export function deletePosition(id: number) {
    return post('/v1/position/delete', { id })
}

export function bindPositionRoles(position_id: number, role_ids: number[]) {
    return post('/v1/position/bind-role', { position_id, role_ids })
}

export function getAdminUserPositions(user_id: string | number) {
    return get<{ direct_roles: PositionRole[]; departments: DepartmentPositions[]; can_assign_role_positions: boolean }>('/v1/admin-user/positions', { user_id })
}

export function bindAdminUserPositions(user_id: string | number, dept_id: number, position_ids: number[]) {
    return post('/v1/admin-user/bind-position', { user_id, dept_id, position_ids })
}
