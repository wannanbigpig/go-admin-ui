import { describe, expect, it } from 'vitest'
import { createRouter, createWebHistory } from 'vue-router'
import { addDynamicRoutes, convertRoute, findFirstValidRoute, removeDynamicRoute } from './dynamicRoutes'
import appRouter from './index'
import type { UserPermission } from '@/types/auth'

describe('dynamicRoutes', () => {
    it('跳过静态路由名称和等价路径的菜单，保留旧首页及正常菜单的名称导航', () => {
        let nextID = 1
        const page = (name: string, path: string, component_key = 'about:index'): UserPermission => ({
            id: nextID++,
            pid: 0,
            title: name,
            code: '',
            name,
            type: 2,
            path,
            component_key,
            is_show: 1,
            sort: 0,
        })
        const layout = page('Layout', '/overlap-layout')
        const login = page('Login', '/overlap-login')
        const duplicatePath = page('LoginAlias', '/LOGIN/')
        const parent = page('Parent', '/parent')
        const nested = {
            ...parent,
            children: [
                { ...page('ProfileAlias', '/PROFILE/'), pid: parent.id },
                { ...page('Child', 'child'), pid: parent.id },
            ],
        }
        const lifted = { ...page('Lifted', 'profile'), pid: 9, full_path: '/profile' }
        const homepage = page('Home', '/', 'home:index')
        const routes = convertRoute([layout, login, duplicatePath, nested, lifted, homepage])

        expect(routes.map(({ name }) => name)).toEqual(['Parent', 'Home'])
        expect(routes[0].children?.map(({ name }) => name)).toEqual(['Child'])
        expect(findFirstValidRoute(routes)).toBe('/parent/child')

        addDynamicRoutes(routes)
        try {
            expect(appRouter.resolve({ name: 'Login' }).path).toBe('/login')
            expect(appRouter.resolve('/LOGIN/').name).toBe('Login')
            expect(appRouter.resolve('/profile').name).toBe('Profile')
            expect(appRouter.resolve('/').matched.map(({ name }) => name)).toEqual(['Layout', 'Home'])
            expect(appRouter.resolve({ name: 'Child' }).path).toBe('/parent/child')
        } finally {
            removeDynamicRoute()
        }
        expect(appRouter.resolve({ name: 'Login' }).path).toBe('/login')
        expect(appRouter.hasRoute('Profile')).toBe(true)
        expect(appRouter.hasRoute('Child')).toBe(false)
    })

    it('保留同名同址的静态页面快捷菜单及合法子菜单，注册和移除均不替换固定记录', () => {
        const shortcut = (id: number, name: string, path: string): UserPermission => ({
            id,
            pid: 0,
            title: `快捷访问 ${name}`,
            code: '',
            name,
            type: 2,
            path,
            component_key: 'about:index',
            is_show: 1,
            is_auth: 0,
            sort: 0,
        })
        const profile = {
            ...shortcut(1, 'Profile', '/PROFILE/'),
            children: [{ ...shortcut(2, 'ProfileHelp', 'help'), pid: 1 }],
        }
        const log = shortcut(3, 'MyRequestLog', '/my-request-log')
        const invalid = [shortcut(4, 'Login', '/login'), shortcut(5, 'Layout', '/'), shortcut(6, 'NotFound', '/:pathMatch(.*)*')]
        const profileRecord = appRouter.resolve('/profile').matched.at(-1)
        const requestLogRecord = appRouter.resolve('/my-request-log').matched.at(-1)
        const routes = convertRoute([log, profile, ...invalid])

        expect(routes.map(({ name }) => name)).toEqual(['MyRequestLog', 'Profile'])
        expect(routes[1]).toMatchObject({ path: '/profile', meta: { show: true, title: '快捷访问 Profile' } })
        expect(findFirstValidRoute(routes)).toBe('/my-request-log')

        addDynamicRoutes(routes)
        try {
            expect(appRouter.resolve({ name: 'ProfileHelp' }).path).toBe('/profile/help')
            expect(appRouter.resolve('/profile').matched.at(-1)).toBe(profileRecord)
            expect(appRouter.resolve('/my-request-log').matched.at(-1)).toBe(requestLogRecord)
            expect(requestLogRecord).toMatchObject({ props: { default: { mode: 'self' } }, meta: { show: false } })
        } finally {
            removeDynamicRoute()
        }
        expect(appRouter.resolve({ name: 'Profile' }).matched.at(-1)).toBe(profileRecord)
        expect(appRouter.hasRoute('ProfileHelp')).toBe(false)
    })

    it('以完整路径注册父级被过滤后上提的菜单，并保留动画配置', () => {
        const menu = {
            id: 126,
            pid: 125,
            title: '工单中心',
            code: 'work',
            name: 'WorkOrders',
            type: 2,
            path: 'orders',
            full_path: '/work/orders',
            component_key: 'work:orders',
            is_show: 1,
            sort: 1,
            animate_enter: 'animate__fadeInUp',
            animate_leave: 'animate__fadeOutDown',
            animate_duration: 0.5,
        }
        const routes = convertRoute([menu])
        const router = createRouter({ history: createWebHistory(), routes: [{ path: '/', name: 'Layout', component: { render: () => null } }] })
        routes.forEach((route) => router.addRoute('Layout', route))

        expect(findFirstValidRoute(routes)).toBe('/work/orders')
        expect(router.resolve('/work/orders?id=23')).toMatchObject({
            name: 'WorkOrders',
            query: { id: '23' },
            meta: { animate_enter: 'animate__fadeInUp', animate_leave: 'animate__fadeOutDown', animate_duration: 0.5 },
        })
        expect(router.hasRoute('WorkOrders')).toBe(true)
        expect(router.getRoutes().map((route) => route.path)).not.toContain('/orders')
    })

    it('上提菜单缺少可信的完整路径时兼容旧后端的相对路径', () => {
        const menu = { id: 126, pid: 125, title: '工单中心', code: 'work', type: 2, path: 'orders', component_key: 'work:orders', is_show: 1, sort: 1 }
        expect(convertRoute([menu])[0].path).toBe('orders')
        expect(convertRoute([{ ...menu, full_path: '//example.test/orders' }])[0].path).toBe('orders')
    })

    it('registers the hidden writer under the granted article menu, including custom paths', () => {
        const articles: UserPermission = {
            id: 104, pid: 0, type: 2, title: '文章管理', code: 'article', name: 'Articles',
            path: '/editorial/library', component_key: 'content:article', is_show: 1, sort: 0, children: [],
        }
        const routes = convertRoute([articles])
        const router = createRouter({ history: createWebHistory(), routes })
        expect(findFirstValidRoute(routes)).toBe('/editorial/library')
        expect(router.resolve('/editorial/library/write').name).toBe('Articles:writer')
        const edit = router.resolve('/editorial/library/write/17')
        expect(edit.params.id).toBe('17')
        expect(edit.meta).toMatchObject({ show: false, activeMenu: '/editorial/library' })
        expect(convertRoute([{ ...articles, component_key: 'content:reader' }])).toHaveLength(1)
    })

    it('convertRoute 应该正确处理嵌套的 Task/TaskCenter 路由并能正常跳转', async () => {
        // 模拟数据库里 54 号和 55 号的菜单树
        const menuTree: UserPermission[] = [
            {
                id: 54,
                pid: 0,
                title: 'Task',
                code: '',
                name: 'Task',
                type: 1,
                icon: 'ri:task-line',
                path: 'task',
                redirect: 'TaskCenter',
                component_key: '',
                is_show: 1,
                is_auth: 1,
                is_new_window: 0,
                is_external_links: 0,
                sort: 97,
                children: [
                    {
                        id: 55,
                        pid: 54,
                        title: 'TaskCenter',
                        code: '',
                        name: 'TaskCenter',
                        type: 2,
                        icon: 'ri:task-line',
                        path: 'center',
                        redirect: '',
                        component_key: 'system:task',
                        is_show: 1,
                        is_auth: 1,
                        is_new_window: 0,
                        is_external_links: 0,
                        sort: 100,
                        children: [],
                    },
                ],
            },
        ]

        const routes = convertRoute(menuTree)

        // 验证转换后的父路由组件已被成功定义为占位组件
        expect(routes[0].component).toBeDefined()
        expect(typeof (routes[0].component as { render?: unknown })?.render).toBe('function')
        expect(findFirstValidRoute(routes)).toBe('/task/center')

        // 创建一个真实的路由实例进行测试
        const router = createRouter({
            history: createWebHistory(),
            routes: [
                {
                    path: '/',
                    name: 'Layout',
                    component: { render: () => null },
                    children: [],
                },
                {
                    path: '/:pathMatch(.*)*',
                    name: 'NotFound',
                    component: { render: () => null },
                },
            ],
        })

        // 添加动态路由
        routes.forEach((route) => {
            router.addRoute('Layout', route)
        })

        // 任务运维只保留自身的执行记录 Tab。
        await router.push('/task/center?tab=run')

        expect(router.currentRoute.value.name).not.toBe('NotFound')
        expect(router.currentRoute.value.name).toBe('TaskCenter')
        expect(router.currentRoute.value.query.tab).toBe('run')
    })

    it('findFirstValidRoute 应该支持空 path 首页路由', () => {
        const routes = convertRoute([
            {
                id: 1,
                pid: 0,
                title: '首页',
                code: '',
                name: 'Home',
                type: 2,
                icon: 'ep:menu',
                path: '',
                redirect: '',
                component_key: 'home:index',
                is_show: 1,
                is_auth: 0,
                is_new_window: 0,
                is_external_links: 0,
                sort: 100,
                children: [],
            },
        ])

        expect(findFirstValidRoute(routes)).toBe('')
    })

    it('隐藏菜单应保留为可访问动态路由', () => {
        const routes = convertRoute([
            {
                id: 99,
                pid: 0,
                title: '隐藏页面',
                code: '',
                name: 'HiddenPage',
                type: 2,
                icon: 'ep:list',
                path: 'hidden-page',
                redirect: '',
                component_key: 'about:index',
                is_show: 0,
                is_auth: 0,
                is_new_window: 0,
                is_external_links: 0,
                sort: 97,
                children: [],
            },
        ])

        expect(routes).toHaveLength(1)
        expect(routes[0].path).toBe('hidden-page')
        expect(routes[0].meta?.show).toBe(false)
        expect(routes[0].component).toBeDefined()
    })

    it('不同父路由下相同相对 path 的子菜单都应保留', () => {
        const child = (id: number, pid: number, name: string): UserPermission => ({
            id,
            pid,
            title: name,
            code: '',
            name,
            type: 2,
            path: 'list',
            component_key: 'home:index',
            is_show: 1,
            sort: 1,
            children: [],
        })
        const parent = (id: number, path: string, childRoute: UserPermission): UserPermission => ({
            id,
            pid: 0,
            title: path,
            code: '',
            name: `${path}Parent`,
            type: 1,
            path,
            component_key: '',
            is_show: 1,
            sort: 1,
            children: [childRoute],
        })

        const routes = convertRoute([parent(1, 'a', child(2, 1, 'AList')), parent(3, 'b', child(4, 3, 'BList'))])

        expect(routes).toHaveLength(2)
        expect(routes[0].children).toHaveLength(1)
        expect(routes[1].children).toHaveLength(1)
    })

    it('合法 HTTP 外链叶子菜单应保留在菜单树中', () => {
        const routes = convertRoute([
            {
                id: 1,
                pid: 0,
                title: '项目文档',
                code: '',
                name: 'Docs',
                type: 2,
                path: 'https://example.com/docs',
                component_key: '',
                is_show: 1,
                is_external_links: 1,
                is_new_window: 1,
                sort: 1,
                children: [],
            },
        ])

        expect(routes).toHaveLength(1)
        expect(routes[0].path).toBe('https://example.com/docs')
        expect(routes[0].component).toBeUndefined()
    })
})
