import { post, get, request } from '@/utils/request'
import type { ChangePhonePayload, ProfileCodePayload, ProfileSecurityOptions, SessionTiming, SmsCodeSendResult, TokenResult, UpdateProfilePayload, UserInfo, UserPermission } from '@/types/auth'

// 退出登录
export function logout() {
    return post<unknown>('/v1/auth/logout')
}

// 刷新 access token，refresh token 由浏览器自动携带 HttpOnly Cookie
export function refreshAccessToken() {
    return request<TokenResult>('/v1/auth/refresh', 'POST', {
        _skipAuth: true,
        authErrorMode: 'refresh',
        withCredentials: true,
    })
}

// 仅由登录会话的用户交互监听器调用。
export function reportActivity() {
    return request<SessionTiming>('/v1/auth/activity', 'POST', { silent: true })
}

// 校验当前 access token 是否仍有效
export function checkToken() {
    return request<unknown>('/v1/auth/check-token', 'GET', { silent: true })
}

// 获取用户信息
export function getUserInfo() {
    return get<UserInfo>('/v1/admin-user/get')
}

// 获取用户菜单列表
export function getUserMenuList() {
    return get<UserPermission[]>('/v1/admin-user/user-menu-info')
}

// 更新个人信息
export function updateProfile(data: UpdateProfilePayload) {
    return post<unknown>('/v1/admin-user/update-profile', data)
}

export function getProfileSecurityOptions() {
    return get<ProfileSecurityOptions>('/v1/admin-user/profile-security/options')
}

export function sendProfileCode(data: ProfileCodePayload) {
    return post<SmsCodeSendResult>('/v1/admin-user/profile-security/send-code', data)
}

export function changeProfilePhone(data: ChangePhonePayload) {
    return post<unknown>('/v1/admin-user/change-phone', data)
}

// 上传头像
export function uploadAvatar(data: FormData) {
    return request<{ path: string; url: string; origin_name: string }>('/v1/admin-user/avatar/upload', 'POST', {
        timeout: 0,
        data,
        headers: {
            'Content-Type': 'multipart/form-data',
        },
    })
}
