import { get, post, request, requestFileBlob } from '@/utils/request'
import type { PageData, PageParams } from '@/types/common'
import type { FlowDefinition, FlowField, WorkOption } from './workflow'

export type OrderScope = 'mine' | 'pending' | 'handled' | 'department'
export const orderStatuses = [1, 2, 3, 4] as const
export type OrderStatus = (typeof orderStatuses)[number]
export type OrderAction = 'claim' | 'assign' | 'approve' | 'reject' | 'return' | 'resubmit' | 'transfer'
export type WorkValues = Record<string, string | number>
export interface WorkFile {
    uuid: string
    name: string
    mime_type: string
    size: number
}
export interface OrderRow {
    id: number
    version: number
    title: string
    status: OrderStatus
    template_id: number
    template_name: string
    dept_id: number
    dept_name: string
    applicant_id: number
    applicant_name: string
    responsible_id?: number
    responsible_name?: string
    round: number
    step_no: number
    step_name: string
    handling_dept_id: number
    handling_dept_name: string
    assignee_id: number
    assignee_name: string
    blocked: boolean
    allowed_actions: OrderAction[]
    can_view: boolean
    updated_at: string
}
export interface OrderEvent {
    step_no: number
    step_name: string
    handling_dept_id: number
    handling_dept_name: string
    assignee_name: string
    id: number
    round: number
    action: string
    actor_id: number
    actor_name: string
    assignee_id: number
    reason: string
    title?: string
    form_data?: WorkValues
    attachments?: WorkFile[]
    created_at: string
}
export interface OrderDetail extends OrderRow {
    reject_to_applicant?: boolean
    reject_to_node?: string
    form_data: WorkValues
    fields: FlowField[]
    attachments: WorkFile[]
    history: OrderEvent[]
}
export interface WorkTemplate extends WorkOption {
    definition: FlowDefinition
}
export interface OrderOptions {
    departments: WorkOption[]
    templates: WorkTemplate[]
}
export interface OrderApplicationReadiness {
    ready: boolean
    reason?: string
}
export interface OrderSubmission {
    title: string
    form_data: WorkValues
    attachment_uuids: string[]
}
export interface OrderResult {
    id: number
    version: number
}
const base = '/v1/work-order/'
export const listOrders = (scope: OrderScope, params: PageParams) => (scope === 'department' ? get<PageData<OrderRow>>(base + 'department-list', params) : get<PageData<OrderRow>>(base + 'list', { ...params, scope }))
export const getOrder = (id: number) => get<OrderDetail>(base + 'detail', { id })
export const orderOptions = () => get<OrderOptions>(base + 'options')
export const checkOrderApplication = (template_id: number, dept_id: number, signal: AbortSignal) =>
    request<OrderApplicationReadiness>(base + 'options', 'GET', { params: { template_id, dept_id }, signal, silent: true })
export const orderCandidates = (id: number) => get<{ users: WorkOption[] }>(base + 'candidates', { id })
export const orderTransferOptions = (id: number) => get<{ users: WorkOption[] }>(base + 'transfer-options', { id })
export const submitOrder = (input: OrderSubmission & { template_id: number; dept_id: number }) => post<OrderResult>(base + 'submit', input)
export const resubmitOrder = (input: OrderSubmission & { id: number; version: number }) => post<OrderResult>(base + 'resubmit', input)
export const actOnOrder = (action: Exclude<OrderAction, 'resubmit' | 'transfer'>, id: number, version: number, reason?: string, assignee_id?: number) => post<OrderResult>(base + action, { id, version, reason, assignee_id })
export const transferOrder = (data: { id: number; version: number; responsible_id: number; reason: string }) => post<OrderResult>(base + 'transfer', data)
export function uploadOrderFile(file: File, signal?: AbortSignal) {
    const data = new FormData()
    data.set('file', file)
    return request<WorkFile>(base + 'upload', 'POST', { data, signal })
}
export const readOrderFile = (id: number, uuid: string) => requestFileBlob(base + 'attachment', { params: { id, uuid } })
