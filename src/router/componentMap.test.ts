import { describe, expect, it } from 'vitest'
import componentMap from './componentMap'

const backendMenuComponentKeys = [
    'home:index',
    'about:index',
    'permission:adminUser',
    'permission:api',
    'permission:department',
    'permission:menuList',
    'permission:position',
    'permission:role',
    'log:adminLogin',
    'log:request',
    'log:session',
    'system:config',
    'system:dict',
    'system:file',
    'system:notificationManage',
    'system:task',
    'system:taskStats',
    'product:index',
    'todo:index',
    'work:orders',
    'work:flows',
    'other:notFound',
]

describe('componentMap', () => {
    it('resolves the previous generator key to the same top-level view', () => {
        expect(componentMap['login:index']).toBe(componentMap.login)
    })

    it('should keep backend menu component keys mapped', () => {
        for (const key of backendMenuComponentKeys) {
            expect(componentMap[key], key).toBeTypeOf('function')
        }
    })
})
