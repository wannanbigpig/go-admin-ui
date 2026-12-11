import { ProtocolKind, TimeScope } from '@/constants/businessEnums'
export const LOG_METHOD_OPTIONS = [
    { value: 'POST', label: 'POST' },
    { value: 'GET', label: 'GET' },
    { value: 'PUT', label: 'PUT' },
    { value: 'DELETE', label: 'DELETE' },
    { value: 'OPTIONS', label: 'OPTIONS' },
    { value: 'HEAD', label: 'HEAD' },
    { value: 'PATCH', label: 'PATCH' },
]

export const REQUEST_KIND_ALL_VALUE = ''

export const REQUEST_KIND_OPTIONS = [
    { label: 'log.request.requestKindHttp', value: ProtocolKind.http, type: 'primary' as const },
    { label: 'log.request.requestKindWebsocket', value: ProtocolKind.websocket, type: 'warning' as const },
]

export const REQUEST_KIND_FILTER_OPTIONS = [{ label: 'log.request.requestKindAll', value: REQUEST_KIND_ALL_VALUE }, ...REQUEST_KIND_OPTIONS]

export const EXECUTION_TIME_SCOPE_ALL_VALUE = ''

export const EXECUTION_TIME_SCOPE_OPTIONS = [
    { label: 'log.request.executionTimeScopeRequest', value: TimeScope.request, type: 'primary' as const },
    { label: 'log.request.executionTimeScopeConnection', value: TimeScope.connection, type: 'warning' as const },
    { label: 'log.request.executionTimeScopeNone', value: TimeScope.none, type: 'info' as const },
]

export const EXECUTION_TIME_SCOPE_FILTER_OPTIONS = [{ label: 'log.request.executionTimeScopeAll', value: EXECUTION_TIME_SCOPE_ALL_VALUE }, ...EXECUTION_TIME_SCOPE_OPTIONS]

export const DEFAULT_REQUEST_LOG_ORDER_BY = null as string | null

export function createRequestLogQuery() {
    return {
        page: 1,
        per_page: 10,
        order_by: DEFAULT_REQUEST_LOG_ORDER_BY,
        request_id: null,
        operator_id: null,
        operation_name: null,
        method: null,
        base_url: null,
        operation_status: null,
        is_high_risk: null,
        has_change_diff: null,
        operator_account: null,
        ip: null,
        request_kind: null,
        execution_time_scope: null,
        start_time: null,
        end_time: null,
        scope: null,
    }
}

export function createAdminLoginLogQuery() {
    return {
        page: 1,
        per_page: 10,
        username: null as string | null,
        ip: null as string | null,
        login_status: null as number | null,
        start_time: null as string | null,
        end_time: null as string | null,
    }
}

export function createOnlineSessionQuery() {
    return {
        page: 1,
        per_page: 10,
        uid: null as string | number | null,
        username: null as string | null,
        ip: null as string | null,
        is_revoked: null as number | null,
        start_time: null as string | null,
        end_time: null as string | null,
    }
}
