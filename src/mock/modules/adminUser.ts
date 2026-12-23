import type { MockRoute } from '../index'
import { mockPage, mockParams } from '../helpers'
import type { AdminUser } from '@/types/adminUser'
import { bindMockRoles, findMockRow, mockProfile } from './auth'

export const adminUserList = [
    mockProfile,
    ...Array.from({ length: 19 }, (_, i) => ({
        id: i + 2,
        username: `admin${i + 2}`,
        nickname: `管理员 ${i + 2}`,
        avatar: '',
        status: 1,
        role_list: i === 0 ? [1] : [],
        is_super_admin: 0,
        dept_id: mockProfile.dept_id,
        departments: mockProfile.departments,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    })),
] satisfies AdminUser[]

export const adminUserMock: MockRoute[] = [
    {
        pattern: /^\/v1\/admin-user\/list$/,
        method: 'GET',
        handler: (params) => {
            const query = mockParams(params)
            const username = String(query.username ?? '')
                .trim()
                .toLowerCase()
            const rows = adminUserList.filter(
                (user) => user.username.toLowerCase().includes(username) && (query.status == null || user.status === Number(query.status)) && (query.dept_id == null || user.dept_id === Number(query.dept_id))
            )
            const page = mockPage<AdminUser>(rows, query)
            for (const user of page.list) {
                if (!user.email) continue
                const [name, domain] = user.email.split('@')
                user.email = Array.from(name).slice(0, 2).join('') + '***' + (domain ? '@' + domain : '')
            }
            return page
        },
    },
    {
        pattern: /^\/v1\/admin-user\/get-full-email$/,
        method: 'GET',
        handler: (params) => {
            const user = findMockRow<AdminUser>(adminUserList, mockParams(params).id)
            return { email: user.email ?? '' }
        },
    },
    {
        pattern: /^\/v1\/admin-user\/options$/,
        method: 'GET',
        handler: (params) => {
            const keyword = String(mockParams(params).keyword ?? '')
                .trim()
                .toLowerCase()
            return adminUserList.filter((u) => u.username.toLowerCase().includes(keyword) || u.nickname.toLowerCase().includes(keyword)).map((u) => ({ id: u.id, username: u.username, nickname: u.nickname }))
        },
    },
    {
        pattern: /^\/v1\/admin-user\/detail$/,
        method: 'GET',
        handler: (params) => structuredClone(findMockRow(adminUserList, mockParams(params).id)),
    },
    {
        pattern: /^\/v1\/admin-user\/bind-role$/,
        method: 'POST',
        handler: (data) => bindMockRoles(adminUserList, 'user_id', data),
    },
    {
        pattern: /^\/v1\/product\/list$/,
        method: 'GET',
        handler: () => ({
            list: [
                {
                    id: 1,
                    name: '专业版 ERP 授权',
                    description: '适用于大中型企业的 ERP 套件',
                    price: 9999.0,
                    status: 1,
                    status_name: '销售中',
                    dept_id: 2,
                    dept_name: '研发部',
                    created_by: 1,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                },
                {
                    id: 2,
                    name: '标准版 CRM 订阅',
                    description: 'SaaS 模式的高效客户关系管理系统',
                    price: 299.0,
                    status: 1,
                    status_name: '销售中',
                    dept_id: 3,
                    dept_name: '市场部',
                    created_by: 1,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                },
            ],
            total: 2,
        }),
    },
]
