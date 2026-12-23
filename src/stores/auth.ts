import { defineStore } from 'pinia'
import { fetchCurrentUser, fetchUserMenuTree, loginWithCredentials as submitLogin, loginWithSmsCode as submitSmsLogin } from '@/modules/auth/service'
import { checkToken as checkTokenApi, refreshAccessToken as refreshAccessTokenApi, logout as logoutApi } from '@/api/auth'
import { createEmptyUserInfo } from '@/modules/auth/model'
import router from '@/router'
import { removeDynamicRoute, convertRoute, addDynamicRoutes, findFirstValidRoute } from '@/router/dynamicRoutes'
import { ref, computed, toRef, onScopeDispose } from 'vue'
import { resolveBaseURL } from '@/utils/env'
import { buildButtonPermissionMap, extractButtonPermissions } from '@/modules/auth/permission'
import { ElMessageBox } from 'element-plus'
import { Logger } from '@/utils/logger'
import type { LoginPayload, LoginResult, TokenResult, SmsLoginPayload, UserInfo, UserPermission } from '@/types/auth'
import { translate } from '@/locales'
import { apiCache } from '@/utils/apiCache'
import { invalidateDictOptionsCache } from '@/composables/useDictOptions'

// JWT 仅用于关联同一浏览器会话的轮换消息，服务端负责凭证验证。
function readTokenIdentity(token: string): { jti?: string; user_id?: number } {
    try {
        return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    } catch {
        return {}
    }
}

// ==================== 常量定义 ====================
/** 当前刷新用户信息的 Promise（用于并发控制） */
let refreshingPromise: Promise<void> | null = null
let checkingTokenPromise: Promise<boolean> | null = null
/** 与 checkingTokenPromise 配对：避免不同 token 的在途校验结果被复用 */
let checkingTokenPromiseKey = ''
const AUTH_PERSIST_KEY = 'auth'

export const useAuthStore = defineStore(
    'auth',
    () => {
        // ==================== State ====================
        const access_token = ref<string>('')
        const expires_at = ref<number>(0)
        const sessionTiming = ref<TokenResult['session']>()
        const userInfo = ref<UserInfo>(createEmptyUserInfo())
        const menu = ref<UserPermission[]>([])
        const isTokenExpiredModalShown = ref<boolean>(false)
        const authStateVersion = ref(0)
        const authSessionVersion = ref(0)
        const tokenCheckedKey = ref('')
        let tokenRefreshPromise: Promise<string> | null = null
        let userInfoRequestVersion = 0

        // ==================== Getters ====================
        /**
         * 检查 token 是否过期
         */
        const isTokenExpired = toRef(() => {
            return Date.now() / 1000 >= expires_at.value
        })

        const token = toRef(() => {
            return isTokenExpired.value ? '' : access_token.value
        })
        const sessionVersion = computed(() => authSessionVersion.value)

        /**
         * 路由数据（转换为 Vue Router 格式）
         */
        const routerData = computed(() => {
            // 显式声明依赖版本号，保障响应式刷新
            void authStateVersion.value
            return convertRoute(menu.value)
        })

        /**
         * 第一个可访问的路由路径
         */
        const firstPath = computed(() => findFirstValidRoute(routerData.value))

        /**
         * 提取所有按钮权限的 code 列表
         */
        const buttonPermissions = computed(() => {
            return extractButtonPermissions(menu.value)
        })

        /**
         * 按钮权限信息映射
         */
        const buttonPermissionMap = computed(() => {
            // 显式声明依赖版本号，保障响应式刷新
            void authStateVersion.value
            return buildButtonPermissionMap(menu.value)
        })

        const syncDynamicRoutesFromMenu = (menuList: UserPermission[]) => {
            const routes = convertRoute(menuList)
            if (routes.length === 0) {
                removeDynamicRoute()
                return
            }
            addDynamicRoutes(routes)
        }

        /**
         * 根据权限 code 获取按钮信息
         */
        const getButtonInfo = (code: string) => {
            const info = buttonPermissionMap.value.get(code)
            if (!info) return null
            return info.icon || info.title || code
        }

        /**
         * 根据权限 code 获取完整的按钮信息对象
         */
        const getButtonInfoFull = (code: string) => {
            return buttonPermissionMap.value.get(code) || null
        }

        /**
         * 检查按钮是否应该显示
         */
        const shouldShowButton = (code: string) => {
            const info = buttonPermissionMap.value.get(code)
            if (!info) return false
            if (!info.is_show) return false
            return buttonPermissions.value.includes(code)
        }

        // ==================== Actions ====================
        /**
         * 使用凭证登录
         */
        const completeLogin = async (submit: () => Promise<LoginResult>) => {
            resetAuthStore()
            const result = await submit()
            updateToken(result.access_token, result.expires_at, result.session)
            try {
                await refreshUserInfo({ force: true })
                tokenCheckedKey.value = `${result.access_token}:${result.expires_at}`
            } catch (error) {
                Logger.error('登录后刷新用户信息失败:', error)
                resetAuthStore()
                throw error
            }
            return result
        }

        const loginWithCredentials = (credentials: LoginPayload) => completeLogin(() => submitLogin(credentials))

        const loginWithSmsCode = (credentials: SmsLoginPayload) => completeLogin(() => submitSmsLogin(credentials))

        /**
         * 刷新用户信息（支持并发控制，多次调用共享同一个 Promise）
         * force=true 时跳过共享 promise，强制发起新的请求（用于登录后必须拿到新鲜数据的场景）
         */
        const refreshUserInfo = async ({ force = false }: { force?: boolean } = {}) => {
            // 复用未完成的 promise，避免重复请求
            if (!force && refreshingPromise) {
                return refreshingPromise
            }

            const requestVersion = ++userInfoRequestVersion
            let refreshPromise: Promise<void> | null = null
            refreshPromise = (async () => {
                const requestSessionVersion = authSessionVersion.value
                try {
                    const [userInfoRes, menuListRes] = await Promise.all([fetchCurrentUser(), fetchUserMenuTree()])
                    if (requestSessionVersion !== authSessionVersion.value || requestVersion !== userInfoRequestVersion) {
                        return
                    }
                    userInfo.value = userInfoRes
                    menu.value = menuListRes
                    authStateVersion.value++ // 更新权限相关状态的版本号，触发 Computed 重算
                    syncDynamicRoutesFromMenu(menuListRes)
                } catch (error) {
                    if (refreshingPromise === refreshPromise) {
                        refreshingPromise = null
                    }
                    throw error
                } finally {
                    // 仅清理仍指向当前 promise 的引用，避免覆盖后续 force 调用挂上的新 promise
                    if (refreshingPromise === refreshPromise) {
                        refreshingPromise = null
                    }
                }
            })()

            refreshingPromise = refreshPromise
            return refreshingPromise
        }

        /**
         * 更新 access token
         */
        const updateToken = (token: string, exp: number, timing?: TokenResult['session']) => {
            // 同秒轮换的 token 过期时间相同；在途刷新由 refreshAccessToken 校验请求身份。
            if (exp >= expires_at.value) {
                access_token.value = token
                expires_at.value = exp
                // 续期响应可能晚于另一个标签页的活跃上报，不能将截止时间回退。
                if (timing && (timing.session_id !== sessionTiming.value?.session_id || timing.idle_expires_at >= sessionTiming.value.idle_expires_at)) {
                    sessionTiming.value = timing
                }
                tokenCheckedKey.value = ''
                authStateVersion.value++
            }
        }

        const refreshLockName = 'admin-refresh:' + resolveBaseURL()
        const channel = typeof window.BroadcastChannel === 'function' ? new window.BroadcastChannel(refreshLockName) : null
        if (channel) {
            channel.onmessage = ({ data }: MessageEvent<TokenResult>) => {
                const current = readTokenIdentity(access_token.value)
                if (!data?.previous_session_id || data.previous_session_id !== current.jti) return
                if (readTokenIdentity(data.access_token).user_id !== current.user_id) return
                if (typeof data.access_token === 'string' && Number.isFinite(data.expires_at)) {
                    updateToken(data.access_token, data.expires_at, data.session)
                }
            }
            onScopeDispose(() => channel.close())
        }

        const ensureTokenValid = async () => {
            if (!token.value) return false
            const currentKey = `${access_token.value}:${expires_at.value}`
            const requestSessionVersion = authSessionVersion.value
            if (tokenCheckedKey.value === currentKey) return true
            // 按 token key 隔离在途校验：轮换/刷新后不得复用旧 promise 结果
            if (!checkingTokenPromise || checkingTokenPromiseKey !== currentKey) {
                const promiseKey = currentKey
                const nextPromise = checkTokenApi()
                    .then(() => {
                        if (requestSessionVersion !== authSessionVersion.value) return false
                        if (!token.value || `${access_token.value}:${expires_at.value}` !== promiseKey) return false
                        tokenCheckedKey.value = promiseKey
                        return true
                    })
                    .catch(async (error) => {
                        if (requestSessionVersion !== authSessionVersion.value) return false
                        Logger.warn('access token 校验失败，尝试静默刷新:', error)
                        await refreshAccessToken()
                        return Boolean(token.value)
                    })
                    .finally(() => {
                        if (checkingTokenPromise === nextPromise) {
                            checkingTokenPromise = null
                            checkingTokenPromiseKey = ''
                        }
                    })
                checkingTokenPromise = nextPromise
                checkingTokenPromiseKey = promiseKey
            }
            return checkingTokenPromise
        }

        /**
         * 通过 HttpOnly Cookie 静默刷新 access token
         */
        const refreshAccessToken = () => {
            if (tokenRefreshPromise) return tokenRefreshPromise
            const requestSessionVersion = authSessionVersion.value
            const requestToken = access_token.value
            const refresh = async () => {
                if (requestSessionVersion !== authSessionVersion.value) {
                    throw new Error('认证会话已变化')
                }
                if (access_token.value !== requestToken && token.value) return token.value
                const result = await refreshAccessTokenApi()
                if (result.previous_session_id) {
                    channel?.postMessage(result)
                }
                const requestUserId = readTokenIdentity(requestToken).user_id
                const refreshedUserId = readTokenIdentity(result.access_token).user_id
                if (requestUserId && refreshedUserId && requestUserId !== refreshedUserId && requestSessionVersion === authSessionVersion.value) {
                    leaveSession(router.currentRoute.value.fullPath)
                    throw new Error('浏览器登录账号已切换')
                }
                if (requestSessionVersion !== authSessionVersion.value) {
                    throw new Error('认证会话已变化，已丢弃过期的 token 刷新结果')
                }
                // 其他页签可能已刷新凭证。此时只接受由当前会话轮换出的 token。
                const currentToken = access_token.value
                if (requestToken === currentToken || (result.previous_session_id && result.previous_session_id === readTokenIdentity(currentToken).jti)) {
                    updateToken(result.access_token, result.expires_at, result.session)
                }
                return access_token.value
            }
            const refreshRequest = navigator.locks ? navigator.locks.request(refreshLockName, refresh) : refresh()
            const promise = refreshRequest.finally(() => {
                if (tokenRefreshPromise === promise) {
                    tokenRefreshPromise = null
                }
            })
            tokenRefreshPromise = promise
            return promise
        }

        /**
         * 重置认证状态
         */
        const resetAuthStore = () => {
            authSessionVersion.value++
            authStateVersion.value++
            access_token.value = ''
            expires_at.value = 0
            sessionTiming.value = undefined
            tokenCheckedKey.value = ''
            userInfo.value = createEmptyUserInfo()
            menu.value = []
            isTokenExpiredModalShown.value = false
            refreshingPromise = null
            checkingTokenPromise = null
            checkingTokenPromiseKey = ''
            tokenRefreshPromise = null
            apiCache.clear()
            invalidateDictOptionsCache()
            localStorage.removeItem(AUTH_PERSIST_KEY)
            removeDynamicRoute()
        }

        /**
         * 退出登录
         */
        const leaveSession = (redirectUrl?: string) => {
            resetAuthStore()
            void router.push({ name: 'Login', query: { redirect: redirectUrl } })
        }

        const logout = async (redirectUrl?: string) => {
            try {
                await logoutApi()
                return true
            } catch {
                return false
            } finally {
                leaveSession(redirectUrl)
            }
        }

        /**
         * 处理 token 过期
         */
        const handleTokenExpired = () => {
            if (isTokenExpiredModalShown.value) return

            isTokenExpiredModalShown.value = true
            const session = authSessionVersion.value

            ElMessageBox.alert(translate('validation.tokenExpired.content'), translate('validation.tokenExpired.title'), {
                type: 'warning',
                confirmButtonText: translate('validation.tokenExpired.relogin'),
                callback: (action: string) => {
                    if (session !== authSessionVersion.value) return
                    if (action === 'confirm') {
                        isTokenExpiredModalShown.value = false
                        const redirectUrl = router.currentRoute.value.fullPath
                        leaveSession(redirectUrl)
                    } else {
                        isTokenExpiredModalShown.value = false
                    }
                },
            })
        }

        return {
            // State
            access_token,
            expires_at,
            sessionTiming,
            userInfo,
            menu,
            // Getters
            isTokenExpired,
            token,
            sessionVersion,
            routerData,
            firstPath,
            buttonPermissions,
            buttonPermissionMap,
            // Actions
            loginWithCredentials,
            loginWithSmsCode,
            refreshUserInfo,
            ensureTokenValid,
            refreshAccessToken,
            updateToken,
            resetAuthStore,
            logout,
            leaveSession,
            handleTokenExpired,
            // Button Permission Helpers
            getButtonInfo,
            getButtonInfoFull,
            shouldShowButton,
        }
    },
    {
        persist: false,
    }
)
