import { get, post } from '@/utils/request'
import type { PageData, PageParams } from '@/types/common'

export interface WorkOption {
    id: number
    name: string
}
export interface UserOption extends WorkOption {
    dept_id: number
}
export const fieldTypes = ['text', 'textarea', 'number', 'money', 'date', 'datetime', 'select'] as const
export interface FlowField {
    key: string
    label: string
    type: (typeof fieldTypes)[number]
    required: boolean
    options?: string[]
}
export interface FlowNode {
    name: string
    dept_mode: 'applicant' | 'fixed'
    dept_id: number
    assignee_mode: 'person' | 'position' | 'department'
    user_id: number
    position_id: number
    backup_position_id?: number
}
export interface FlowDefinition {
    department_ids: number[]
    fields: FlowField[]
    nodes: FlowNode[]
}
export interface FlowRow extends WorkOption {
    code: string
    enabled: boolean
    version: number
    published_version_id: number
    draft: FlowDefinition
}
export interface FlowVersion {
    id: number
    number: number
    name: string
    definition: FlowDefinition
    created_at: string
}
export interface FlowPreview {
    ready: boolean
    issues: string[]
    nodes: { name: string; dept_id: number; department_name: string; candidates: WorkOption[]; backup_candidates?: WorkOption[] }[]
}
export interface FlowOptions {
    departments: WorkOption[]
    positions: WorkOption[]
    users: UserOption[]
}

const base = '/v1/workflow/'
export const listFlows = (params: PageParams) => get<PageData<FlowRow>>(base + 'list', params)
export const getFlow = (id: number) => get<FlowRow>(base + 'detail', { id })
export const flowOptions = (dept_id?: number) => get<FlowOptions>(base + 'options', { dept_id })
export const flowVersions = (id: number) => get<{ versions: FlowVersion[] }>(base + 'versions', { id })
export const previewFlow = (id: number, dept_id: number) => get<FlowPreview>(base + 'preview', { id, dept_id })
export const saveFlow = (data: Pick<FlowRow, 'code' | 'name' | 'draft'> & { id?: number; version?: number }) => post<FlowRow>(base + 'save', data)
export const setFlowStatus = (action: 'publish' | 'disable', row: Pick<FlowRow, 'id' | 'version'>) => post<FlowRow>(base + action, { id: row.id, version: row.version })
