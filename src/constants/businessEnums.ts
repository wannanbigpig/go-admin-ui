// 后端固定业务枚举的数值用于请求和响应；键供界面选择对应的翻译和图标。
const sharedRunStates = { pending: 1, running: 2, success: 3, failed: 4, canceled: 5, retrying: 6, timeout: 7, interrupted: 8 } as const
export const RunState = { ...sharedRunStates, canceling: 9 } as const
export const ExportState = sharedRunStates
export const TodoState = { pending: 1, processing: 2, completed: 3, canceled: 5 } as const
export const Priority = { low: 1, normal: 2, high: 3, urgent: 4 } as const
export const DueScope = { all: 0, overdue: 1, today: 2, upcoming: 3, no_due: 4 } as const
export const TaskKind = { async: 1, cron: 2 } as const
export const TaskSource = { queue: 1, cron: 2, manual: 3 } as const
export const SuccessMode = { all: 1, sample: 2, interval: 3, none: 4 } as const
export const DetailMode = { undecided: 0, all: 1, sampled: 2, forced: 3, none: 4 } as const
export const TimeBasis = { created_at: 1, finished_at: 2 } as const
export const StatsWindow = { hour: 1, day: 2 } as const
export const TaskEvent = { enqueue: 1, start: 2, success: 3, fail: 4, cancel: 5, retry: 6, timeout: 7, interrupted: 8, cancel_request: 9, result: 10 } as const
export const ExportCategory = { request_log: 1, file_list: 2 } as const
export const ExportStage = { queued: 1, processing: 2, completed: 3, failed: 4, canceled: 5, retrying: 6, timeout: 7, interrupted: 8, expired: 9, download_ready: 10 } as const
export const FileKind = { image: 1, pdf: 2, word: 3, excel: 4, ppt: 5, archive: 6, text: 7, audio: 8, video: 9, other: 10 } as const
export const FileState = { uploading: 2, stored: 3, delete_failed: 4, missing: 11 } as const
export const FileUploadState = { pending: 1, uploaded: 3, failed: 4 } as const
export const FileSource = { backend: 1, direct: 2, system: 3 } as const
export const ConfigType = { string: 1, number: 2, bool: 3, json: 4 } as const
export const ProtocolKind = { http: 1, websocket: 2 } as const
export const TimeScope = { request: 1, connection: 2, none: 3 } as const
export const Audience = { all: 1, user_ids: 2 } as const
export const MessageTopic = { 'export.finished': 1, 'export.progress': 2, 'manual.notification': 3, 'todo.due_soon': 4, 'todo.overdue': 5, 'work_order.updated': 6 } as const
export const DashboardMetricKind = { users: 1, requests: 2, errors: 3, tasks: 4 } as const
export const AuditScope = { regular: 1, all: 2, important: 3, changes: 4, failed: 5, high_risk: 6, self_reads: 7 } as const
export const ChangeKind = { created: 1, updated: 2, removed: 3, changed: 4, action: 5 } as const
export const Format = { csv: 1 } as const
export const SmsScene = { login_otp: 1, todo_due: 2 } as const
export const ArticleState = { draft: 1, pending: 2, approved: 3, published: 4, rejected: 5, offline: 6 } as const
export const ArticleScope = { public: 1, department: 2, selected: 3 } as const
export const ArticleOperation = { create: 1, update: 2, submit: 3, approve: 4, reject: 5, publish: 6, 'publish-public': 7, unpublish: 8, 'publish-immediately': 9 } as const
export const ArticleActionPermission = {
    [ArticleOperation.create]: 'article:create',
    [ArticleOperation.update]: 'article:update',
    [ArticleOperation.submit]: 'article:submit',
    [ArticleOperation.approve]: 'article:approve',
    [ArticleOperation.reject]: 'article:reject',
    [ArticleOperation.publish]: 'article:publish',
    [ArticleOperation['publish-public']]: 'article:publishPublic',
    [ArticleOperation.unpublish]: 'article:unpublish',
    [ArticleOperation['publish-immediately']]: 'article:publishImmediately',
} as const
export const OTPPurpose = { phone: 1, password: 2 } as const

/** 将接口枚举值转换为对应的展示键；未定义的值交给界面显示占位符。 */
export function enumKey<T extends Record<string, number>>(values: T, value: number | null | undefined): (keyof T & string) | undefined {
    return Object.keys(values).find((key) => values[key] === value)
}

/** 等待、执行以及下次自动重试期间仍需刷新进度。 */
export function isActiveRun(status?: number | null) {
    return status === RunState.pending || status === RunState.running || status === RunState.retrying
}

/** 可进入人工重试资格判断的三个终态。 */
export function isFailedRun(status?: number | null) {
    return status === RunState.failed || status === RunState.timeout || status === RunState.interrupted
}
