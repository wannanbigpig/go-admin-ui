import { RunState, TaskKind, TaskSource, SuccessMode, DetailMode } from '@/constants/businessEnums'
import { translate } from '@/locales'
import type { DictOption } from '@/types/system'

export const SYSTEM_DICT_TYPES = {
    commonStatus: 'common_status',
    yesNo: 'yes_no',
    menuType: 'menu_type',
    apiAuthMode: 'api_auth_mode',
    taskKind: 'task_kind',
    taskSource: 'task_source',
    taskRunStatus: 'task_run_status',
    taskRecordSuccessMode: 'task_record_success_mode',
    taskDetailRecordMode: 'task_detail_record_mode',
} as const

// 这些内置字典使用数字编号。其余字典保存文本，包括带前导零的编码。
const numericDictionaryTypes = new Set<string>(Object.values(SYSTEM_DICT_TYPES))
export const isNumericDictionary = (typeCode: string) => numericDictionaryTypes.has(typeCode)

export const commonStatusFallbackOptions = (): DictOption[] => [
    { label: translate('common.status.enabled'), value: 1, tag_type: 'success' },
    { label: translate('common.status.disabled'), value: 0, tag_type: 'danger' },
]

// common_status 只允许 0 和 1。兼容缓存中的字符串编号，空值不能被转为禁用。
export const toCommonStatusOptions = (options: readonly DictOption[]) =>
    options
        .filter(({ value }) => value === 0 || value === 1 || value === '0' || value === '1')
        .map((option) => ({ ...option, value: Number(option.value) }))

export const yesNoFallbackOptions = (): DictOption[] => [
    { label: translate('common.yes'), value: 1, tag_type: 'success' },
    { label: translate('common.no'), value: 0, tag_type: 'info' },
]

export const taskKindFallbackOptions = (): DictOption[] => [
    { value: TaskKind.async, label: translate('system.task.options.kind.async'), tag_type: 'info' },
    { value: TaskKind.cron, label: translate('system.task.options.kind.cron'), tag_type: 'warning' },
]

export const taskSourceFallbackOptions = (): DictOption[] => [
    { value: TaskSource.queue, label: translate('system.task.options.source.queue'), tag_type: 'primary' },
    { value: TaskSource.cron, label: translate('system.task.options.source.cron'), tag_type: 'warning' },
    { value: TaskSource.manual, label: translate('system.task.options.source.manual'), tag_type: 'success' },
]

export const taskRunStatusFallbackOptions = (): DictOption[] => [
    { value: RunState.pending, label: translate('system.task.options.status.pending'), tag_type: 'info' },
    { value: RunState.running, label: translate('system.task.options.status.running'), tag_type: 'warning' },
    { value: RunState.success, label: translate('system.task.options.status.succeeded'), tag_type: 'success' },
    { value: RunState.failed, label: translate('system.task.options.status.failed'), tag_type: 'danger' },
    { value: RunState.retrying, label: translate('system.task.options.status.retrying'), tag_type: 'warning' },
    { value: RunState.canceled, label: translate('system.task.options.status.canceled'), tag_type: 'info' },
    { value: RunState.timeout, label: translate('system.task.options.status.timeout'), tag_type: 'danger' },
    { value: RunState.interrupted, label: translate('system.task.options.status.interrupted'), tag_type: 'info' },
    { value: RunState.canceling, label: translate('system.task.options.status.canceling'), tag_type: 'warning' },
]

export const taskRecordSuccessModeFallbackOptions = (): DictOption[] => [
    { value: SuccessMode.all, label: translate('system.task.options.recordSuccessMode.all'), tag_type: 'success' },
    { value: SuccessMode.sample, label: translate('system.task.options.recordSuccessMode.sample'), tag_type: 'primary' },
    { value: SuccessMode.interval, label: translate('system.task.options.recordSuccessMode.interval'), tag_type: 'warning' },
    { value: SuccessMode.none, label: translate('system.task.options.recordSuccessMode.none'), tag_type: 'info' },
]

export const taskDetailRecordModeFallbackOptions = (): DictOption[] => [
    { value: DetailMode.all, label: translate('system.task.options.detailRecordMode.all'), tag_type: 'success' },
    { value: DetailMode.sampled, label: translate('system.task.options.detailRecordMode.sampled'), tag_type: 'primary' },
    { value: DetailMode.forced, label: translate('system.task.options.detailRecordMode.forced'), tag_type: 'warning' },
    { value: DetailMode.none, label: translate('system.task.options.detailRecordMode.none'), tag_type: 'info' },
]
