/**
 * 用户权限信息
 */
export interface UserPermission {
    id: number
    pid: number
    title: string
    code: string
    name?: string
    type: 'menu' | 'button' | number
    icon?: string
    path?: string
    full_path?: string
    component_key?: string
    redirect?: string
    animate_enter?: string
    animate_leave?: string
    animate_duration?: number
    is_show: number | boolean
    is_auth?: number | boolean
    is_new_window?: number | boolean
    is_external_links?: number | boolean
    sort: number
    children?: UserPermission[]
}

/**
 * 用户信息模型
 */
export interface UserInfo {
    id: number
    username: string
    nickname: string
    avatar?: string
    can_bind_direct_roles?: boolean
    can_bind_department_roles?: boolean
    is_super_admin?: number
    is_super_admin_name?: string
    role_ids?: number[]
    dept_id?: number
    created_at?: string
    updated_at?: string
    status?: number
    status_name?: string
    phone_number?: string
    country_code?: string
    email?: string
    departments?: { id: number; name: string; pid?: number }[]
    role_list?: number[]
    effective_role_ids?: number[]
    last_login?: string
    last_ip?: string
}

/**
 * 服务端会话时间，截止时间使用 Unix 秒
 */
export interface SessionTiming {
    session_id: string
    server_time: number
    idle_expires_at: number
    session_expires_at: number
    access_seconds: number
    refresh_seconds: number
    warning_seconds: number
}

export interface TokenResult {
    session?: SessionTiming
    previous_session_id?: string
    access_token: string
    token_type: 'Bearer'
    expires_at: number
}

/**
 * 登录响应结果
 */
export type LoginResult = TokenResult

export interface LoginPayload {
    username: string
    password: string
    captcha_id: string
    captcha: string
}

export interface LoginOptions {
    sms_login_enabled: boolean
}

export interface SmsCodeSendPayload {
    country_code: string
    phone_number: string
    captcha: string
    captcha_id: string
}

export interface SmsCodeSendResult {
    challenge_id: string
    retry_after: number
    expires_in: number
}

export interface SmsLoginPayload {
    country_code: string
    phone_number: string
    sms_code: string
    challenge_id: string
}

export interface UpdateProfilePayload {
    nickname?: string
    email?: string
    avatar?: string
    current_password?: string
    password?: string
    sms_challenge_id?: string
    sms_code?: string
}

export interface ProfileSecurityOptions {
    sms_verification_required: boolean
}

export interface ProfileCodePayload {
    purpose: 1 | 2
    country_code?: string
    phone_number?: string
    current_password?: string
}

export interface ChangePhonePayload {
    country_code: string
    phone_number: string
    current_password: string
    sms_challenge_id?: string
    sms_code?: string
}

export interface CaptchaResult {
    b64s: string
    id: string
    answer: string
}
