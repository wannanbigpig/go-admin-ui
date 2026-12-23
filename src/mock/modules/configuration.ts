import { SmsScene } from '@/constants/businessEnums'
import type { SmsConfig, StorageConfig, SystemConfig, SystemConfigPayload, SystemConfigQuery } from '@/types/system'
import type { TodoReminderPreference, TodoReminderPreferencePayload } from '@/types/todo'
import { mockPage, mockParams } from '../helpers'
import type { MockRoute } from '../index'

// 模拟存储配置
let storageConfig: StorageConfig = {
    active_driver: 'local',
    config: {
        local: { base_path: './storage', public_base_path: './storage/public', private_base_path: './storage/private' },
        aliyun_oss: {},
        signed_url_ttl_seconds: 600,
        export_temp_file_ttl_days: 7,
        allowed_mime_types: [],
        max_file_size_mb: 50,
        allowed_extensions: ['jpg', 'png', 'gif', 'zip', 'pdf', 'txt'],
    },
}

let smsConfig: SmsConfig = {
    enabled: true,
    providers: {
        aliyun: {
            enabled: true,
            access_key_id: 'mock-access-key-id',
            access_key_secret: '******',
            endpoint: 'https://dysmsapi.aliyuncs.com',
        },
    },
    templates: {
        aliyun: {
            login_otp: {
                sign_name: 'GinLayout',
                template_code: 'SMS_LOGIN_OTP',
                variables: ['code'],
            },
            todo_due: {
                sign_name: 'GinLayout',
                template_code: 'SMS_TODO_DUE',
                variables: ['title', 'due_at'],
            },
        },
    },
    routes: {
        [SmsScene.login_otp]: {
            provider: 'aliyun',
            template: 'login_otp',
        },
        [SmsScene.todo_due]: {
            provider: 'aliyun',
            template: 'todo_due',
        },
    },
    otp: {
        ttl_seconds: 300,
        resend_interval_seconds: 60,
        max_attempts: 5,
        ip_limit_per_10_minutes: 10,
        phone_daily_limit: 20,
        global_daily_limit: 1000,
    },
}

let reminder: TodoReminderPreference = { in_app_enabled: true, sms_enabled: false, sms_available: true, lead_minutes: 1440 }
const configs: SystemConfig[] = [
    {
        id: 3,
        config_key: 'auth.session_limits',
        config_name: '登录安全',
        config_name_i18n: { 'zh-CN': '登录安全', 'en-US': 'Login security' },
        config_value: JSON.stringify({ access_minutes: 120, refresh_minutes: 1440, max_minutes: 4320, warning_minutes: 3 }),
        value_type: 4,
        group_code: 'auth',
        is_system: 1,
        is_visible: 0,
        is_sensitive: 0,
        status: 1,
        sort: 90,
    },
    {
        id: 1,
        config_key: 'sys.name',
        config_name: '系统名称',
        config_name_i18n: { 'zh-CN': '系统名称', 'en-US': 'System name' },
        config_value: 'X-L-Admin (Mock)',
        value_type: 1,
        group_code: 'sys',
        is_visible: 1,
        is_system: 1,
        is_sensitive: 0,
        status: 1,
        sort: 10,
        updated_at: new Date().toISOString(),
    },
    {
        id: 2,
        config_key: 'storage.active_driver',
        manage_tab: 'storage',
        config_name: '当前存储驱动',
        config_name_i18n: { 'zh-CN': '当前存储驱动', 'en-US': 'Active storage driver' },
        config_value: 'local',
        value_type: 1,
        group_code: 'storage',
        is_visible: 1,
        is_system: 1,
        is_sensitive: 0,
        status: 1,
        sort: 20,
        updated_at: new Date().toISOString(),
    },
]

const findConfig = (input: unknown) => {
    const id = Number(mockParams(input).id)
    const config = configs.find((row) => row.id === id)
    if (!config) throw new Error('Unknown configuration')
    return config
}

// 表单可包含响应式扩展供应商，按 JSON 请求语义截取本次提交的快照。
function snapshot<T extends SmsConfig | StorageConfig>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T
}

let nextConfigId = 4
function writeConfig(input: unknown, current?: SystemConfig) {
    if (current?.is_system && current.manage_tab) throw new Error('Use the dedicated configuration panel')
    const draft = input as SystemConfigPayload
    if (!draft.config_key || configs.some((item) => item !== current && item.config_key === draft.config_key)) throw new Error('Invalid or duplicate configuration key')
    const names = { ...draft.config_name_i18n }
    const sensitive = draft.is_sensitive ?? current?.is_sensitive ?? 0
    const updated: SystemConfig = {
        ...current,
        id: current?.id ?? nextConfigId++,
        config_key: draft.config_key,
        config_name: names['zh-CN'] || Object.values(names)[0] || current?.config_name || draft.config_key,
        config_name_i18n: names,
        config_value: sensitive ? '******' : (draft.config_value ?? current?.config_value ?? ''),
        value_type: draft.value_type,
        group_code: draft.group_code ?? current?.group_code ?? '',
        is_system: current?.is_system ?? 0,
        is_sensitive: sensitive,
        is_visible: draft.is_visible ?? current?.is_visible ?? 1,
        status: draft.status ?? current?.status ?? 1,
        sort: draft.sort ?? current?.sort ?? 0,
        remark: draft.remark ?? current?.remark,
        updated_at: new Date().toISOString(),
    }
    if (current) Object.assign(current, updated)
    else configs.push(updated)
    return {}
}

export const configurationMock: MockRoute[] = [
    {
        pattern: /^\/v1\/todo\/reminder-preference$/,
        method: 'GET',
        handler: () => ({ ...reminder }),
    },
    {
        pattern: /^\/v1\/todo\/reminder-preference$/,
        method: 'POST',
        handler: (input) => {
            const { in_app_enabled, sms_enabled, lead_minutes } = input as TodoReminderPreferencePayload
            reminder = { in_app_enabled, sms_enabled, lead_minutes, sms_available: true }
            return { ...reminder }
        },
    },
    {
        pattern: /^\/v1\/system\/sms\/config$/,
        method: 'GET',
        handler: () => structuredClone(smsConfig),
    },
    {
        pattern: /^\/v1\/system\/sms\/config$/,
        method: 'POST',
        handler: (input) => {
            const draft = input as SmsConfig
            const aliyun = { ...draft.providers.aliyun, access_key_secret: draft.providers.aliyun.access_key_secret ? '******' : '' }
            smsConfig = snapshot({ ...draft, providers: { ...draft.providers, aliyun } })
            return {}
        },
    },
    {
        pattern: /^\/v1\/system\/sms\/test$/,
        method: 'POST',
        handler: (input) => ({ success: Boolean((input as { config?: unknown })?.config), message: 'Mock 短信测试，不实际发送' }),
    },
    {
        pattern: /^\/v1\/system\/storage\/config$/,
        method: 'GET',
        handler: () => structuredClone(storageConfig),
    },
    {
        pattern: /^\/v1\/system\/storage\/config$/,
        method: 'POST',
        handler: (input) => {
            const draft = input as StorageConfig
            const aliyun_oss = { ...draft.config.aliyun_oss }
            if (aliyun_oss.access_key_secret) aliyun_oss.access_key_secret = '******'
            storageConfig = snapshot({ active_driver: draft.active_driver, config: { ...draft.config, aliyun_oss } })
            const driver = configs.find((row) => row.config_key === 'storage.active_driver')
            if (driver) driver.config_value = storageConfig.active_driver
            return {}
        },
    },
    {
        pattern: /^\/v1\/system\/storage\/test$/,
        method: 'POST',
        handler: (input) => ({ success: Boolean((input as StorageConfig)?.config), message: 'Mock 存储测试，不连接外部服务' }),
    },
    {
        pattern: /^\/v1\/system\/config\/list$/,
        method: 'GET',
        handler: (input) => {
            const q: SystemConfigQuery = mockParams(input)
            const rows = configs.filter(
                (row) =>
                    (q.include_hidden === 1 || row.is_visible === 1) &&
                    (q.is_visible == null || row.is_visible === q.is_visible) &&
                    (q.status == null || row.status === q.status) &&
                    (q.value_type == null || row.value_type === q.value_type) &&
                    (!q.group_code || row.group_code === q.group_code) &&
                    (!q.config_key || row.config_key.includes(q.config_key)) &&
                    (!q.config_name || row.config_name.includes(q.config_name))
            )
            return mockPage(rows, q)
        },
    },
    {
        pattern: /^\/v1\/system\/config\/detail$/,
        method: 'GET',
        handler: (input) => structuredClone(findConfig(input)),
    },
    {
        pattern: /^\/v1\/system\/config\/create$/,
        method: 'POST',
        handler: (input) => writeConfig(input),
    },
    {
        pattern: /^\/v1\/system\/config\/update$/,
        method: 'POST',
        handler: (input) => writeConfig(input, findConfig(input)),
    },
    {
        pattern: /^\/v1\/system\/config\/delete$/,
        method: 'POST',
        handler: (input) => {
            const row = findConfig(input)
            if (row.is_system) throw new Error('Cannot delete a built-in configuration')
            configs.splice(configs.indexOf(row), 1)
            return {}
        },
    },
    { pattern: /^\/v1\/system\/config\/refresh$/, method: 'POST', handler: () => ({}) },
    {
        pattern: /^\/v1\/system\/config\/value$/,
        method: 'GET',
        handler: (input) => {
            const key = mockParams(input).config_key
            return { value: configs.find((row) => row.config_key === key)?.config_value ?? '' }
        },
    },
]
