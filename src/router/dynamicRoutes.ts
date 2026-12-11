import { RouterView, type RouteRecordRaw, type RouteLocationRaw, type RouteRecordNormalized } from 'vue-router'
import { h } from 'vue'
import router from './index'
import { isEmpty, isExternal } from '@/utils/helper'
import { Logger } from '@/utils/logger'
import { normalizeInternalActionUrl } from '@/utils/notificationAction'
import type { UserPermission } from '@/types/auth'
import componentMap from './componentMap'

// ==================== 常量定义 ====================
/** 按钮类型标识 */
const BUTTON_TYPE = 3
const BUTTON_TYPE_TEXT = 'button'

/** 降级组件 key */
const NOT_FOUND_KEY = 'other:notFound'

interface RouteKeys {
    names: Set<RouteRecordRaw['name']>
    paths: Set<string>
}

interface StaticRoutes {
    names: Map<RouteRecordRaw['name'], RouteRecordNormalized>
    paths: Set<string>
}

// ==================== 工具函数 ====================
const isButtonRouteNode = (route: UserPermission) => {
    const t = route.type
    if (typeof t === 'number') return t === BUTTON_TYPE
    if (typeof t === 'string') return t === BUTTON_TYPE_TEXT || Number(t) === BUTTON_TYPE
    return false
}

/**
 * 通过组件映射表解析组件懒加载函数
 * 后端 component_key 字段存储语义化 key（如 'system:config'），前端查表获取真实组件
 */
const resolveComponent = (componentKey?: string) => {
    if (!componentKey) return undefined

    const loader = componentMap[componentKey]
    if (loader) return loader

    Logger.warn(`组件映射未找到: ${componentKey}，将降级到 404 页面`)
    return componentMap[NOT_FOUND_KEY]
}

function normalizeRouteMatchPath(path: string) {
    // Vue Router 默认忽略路径大小写及结尾斜杠。
    return path.replace(/\/$/, '').toLowerCase()
}

function isReservedRoute(reserved: StaticRoutes, name: RouteRecordRaw['name'], path: string) {
    return (name != null && reserved.names.has(name)) || reserved.paths.has(normalizeRouteMatchPath(path))
}

/** 将后端菜单转换为侧边菜单和动态注册共用的路由配置。 */
export function convertRoute(routesData: UserPermission[]): RouteRecordRaw[] {
    const fixedRoutes = router.getRoutes().filter(({ meta }) => !meta.isDynamic)
    const reserved = {
        names: new Map(fixedRoutes.map((record) => [record.name, record])),
        // Layout 是容器，动态 Home 必须继续作为它的首页。
        paths: new Set(fixedRoutes.filter(({ name, path }) => name !== 'Layout' || path !== '/').map(({ path }) => normalizeRouteMatchPath(path))),
    }
    return convertMenuRoutes(routesData, reserved, { names: new Set(), paths: new Set() })
}

function convertMenuRoutes(routesData: UserPermission[], reserved: StaticRoutes, seen: RouteKeys, parentPath?: string): RouteRecordRaw[] {
    return routesData
        .filter((route) => !isButtonRouteNode(route))
        .flatMap((route) => {
            const routeName = route.name || route.code
            const path = route.path || ''
            // 后端可能过滤父级并上提子菜单，完整路径仍保留原有导航地址。
            const liftedPath = parentPath === undefined && route.pid > 0 && !isExternal(path) ? normalizeInternalActionUrl(route.full_path) : undefined
            const routePath = liftedPath || path
            const resolvedPath = isExternal(routePath) ? routePath : resolveInternalPath(parentPath ?? '', routePath)
            const fixedRoute = reserved.names.get(routeName)
            const shortcut = fixedRoute?.meta.allowMenuShortcut === true &&
                Number(route.is_external_links) !== 1 && normalizeRouteMatchPath(fixedRoute.path) === normalizeRouteMatchPath(resolvedPath) ? fixedRoute : undefined
            if (!shortcut && isReservedRoute(reserved, routeName, resolvedPath)) {
                Logger.warn(`菜单路由与静态路由冲突，已跳过: ${routeName || resolvedPath}`)
                return []
            }
            if (routeName && seen.names.has(routeName)) {
                Logger.warn(`动态路由名称重复，已跳过: ${routeName}，当前菜单为: ${route.title || route.name}`)
                return []
            }
            if (routePath && seen.paths.has(resolvedPath)) {
                Logger.warn(`动态路由路径重复，已跳过: ${resolvedPath}，当前菜单为: ${route.title || route.name}`)
                return []
            }
            if (routeName) seen.names.add(routeName)
            if (routePath) seen.paths.add(resolvedPath)

            const converted = {
                path: shortcut?.path ?? routePath,
                name: routeName,
                redirect: route.redirect ? ((route.redirect.startsWith('/') ? { path: route.redirect } : { name: route.redirect }) as RouteLocationRaw) : undefined,
                meta: {
                    title: route.title || '',
                    isDynamic: true,
                    ...(shortcut ? { isStaticShortcut: true } : {}),
                    icon: route.icon || '',
                    animate_enter: route.animate_enter,
                    animate_leave: route.animate_leave,
                    animate_duration: route.animate_duration,
                    show: Number(route.is_show) === 1,
                    isAuth: Number(route.is_auth ?? 1) === 1,
                    isNewWindow: Number(route.is_new_window ?? 0) === 1,
                    isExternalLinks: Number(route.is_external_links ?? 0) === 1,
                },
            } as RouteRecordRaw & { children?: RouteRecordRaw[]; component?: unknown }

            // 处理组件映射
            const hasOwnComponent = !shortcut && !!route.component_key
            if (hasOwnComponent) {
                converted.component = resolveComponent(route.component_key)
            } else if (!shortcut && route.children && route.children.length > 0) {
                converted.component = { render: () => h(RouterView) }
            }

            // 处理子路由
            if (route.children && route.children.length > 0) {
                const validChildren = route.children.filter((child) => !isButtonRouteNode(child))
                if (validChildren.length > 0) {
                    converted.children = convertMenuRoutes(validChildren, reserved, seen, shortcut?.path ?? resolvedPath)
                }
            }

            // 过滤无效路由：无自有组件且无有效子路由的目录（子项全是按钮类型）应跳过
            const isExternalLeaf = Number(route.is_external_links ?? 0) === 1 && isExternal(routePath)
            if (!shortcut && !hasOwnComponent && !isExternalLeaf && (!converted.children || converted.children.length === 0)) {
                return []
            }

            // 写作页随文章管理菜单注册和移除，沿用管理员配置的菜单路径。
            if (!shortcut && route.component_key === 'content:article' && !isExternalLeaf) {
                const writer: RouteRecordRaw = {
                    path: `${resolvedPath.replace(/\/$/, '')}/write/:id([1-9]\\d*)?`,
                    name: `${routeName || resolvedPath}:writer`,
                    component: () => import('@/views/content/components/ArticleEditor.vue'),
                    props: (to) => ({ id: to.params.id ? Number(to.params.id) : undefined, listPath: resolvedPath }),
                    meta: { ...converted.meta, titleKey: 'article.writer', activeMenu: resolvedPath, show: false },
                }
                if (isReservedRoute(reserved, writer.name, writer.path)) {
                    Logger.warn(`文章写作路由与静态路由冲突，已跳过: ${writer.path}`)
                    return [converted as RouteRecordRaw]
                }
                return [converted as RouteRecordRaw, writer]
            }
            return [converted as RouteRecordRaw]
        })
}

/**
 * 提取第一个可访问的叶子路由路径
 */
function normalizeInternalPath(path: string) {
    if (!path) return ''
    return path.startsWith('/') ? path : `/${path}`
}

function resolveInternalPath(parentPath: string, routePath: string) {
    if (!routePath) return normalizeInternalPath(parentPath)
    if (routePath.startsWith('/')) return routePath

    const normalizedParent = normalizeInternalPath(parentPath).replace(/\/$/, '')
    return `${normalizedParent}/${routePath}`
}

function findFirstValidRoutePath(routes: RouteRecordRaw[], parentPath = ''): string | null {
    for (const route of routes) {
        const routePath = typeof route.path === 'string' ? route.path : ''
        const fullPath = resolveInternalPath(parentPath, routePath)
        if (route.children && route.children.length > 0) {
            const childPath = findFirstValidRoutePath(route.children, fullPath)
            if (childPath !== null) return childPath
        }
        // 允许 path 为空但有 component 的路由（如首页）
        if (!routePath.startsWith('http') && (route.component || route.meta?.isStaticShortcut === true)) {
            return fullPath
        }
    }
    return null
}

export function findFirstValidRoute(routes: RouteRecordRaw[]): string {
    return findFirstValidRoutePath(routes) ?? ''
}

// ==================== 路由管理 ====================
export function addDynamicRoutes(routesData: RouteRecordRaw[]) {
    if (isEmpty(routesData)) return

    if (checkDynamicRouteExists()) {
        removeDynamicRoute()
    }

    for (const route of routesData.flatMap((item) => toRegistrableRoutes(item))) {
        router.addRoute('Layout', route)
    }
}

function toRegistrableRoutes(route: RouteRecordRaw, shortcutPath?: string): RouteRecordRaw[] {
    if (route.meta?.isExternalLinks === true || isExternal(route.path)) return []

    const path = shortcutPath ? resolveInternalPath(shortcutPath, route.path) : route.path
    if (route.meta?.isStaticShortcut === true) {
        // 快捷入口只用于菜单展示，子菜单保留原路径并跳过静态页面的组件层级。
        return route.children?.flatMap((child) => toRegistrableRoutes(child, path)) ?? []
    }

    const children = route.children?.flatMap((child) => toRegistrableRoutes(child))
    if (!route.component && (!children || children.length === 0)) return []
    return [{ ...route, path, children } as RouteRecordRaw]
}

export function removeDynamicRoute() {
    const routes = router.getRoutes()
    routes.forEach((route) => {
        if (route.meta?.isDynamic) {
            router.removeRoute(route.name as string)
        }
    })
}

export function checkDynamicRouteExists() {
    return router.getRoutes().some((route) => route.meta?.isDynamic === true)
}
