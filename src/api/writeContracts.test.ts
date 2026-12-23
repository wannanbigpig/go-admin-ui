import { expectTypeOf, it } from 'vitest'
import type { createAdminUser, updateAdminUser } from './adminUser'
import type { createDepartment, updateDepartment } from './department'
import type { createMenu, createRole, updateMenu, updateRole } from './permission'
import type { createDictItem, createDictType, createSystemConfig, createSystemFileFolder, updateDictItem, updateDictType, updateSystemConfig, updateSystemFileFolder } from './system'
import type { LoginPayload, UserInfo } from '@/types/auth'
import type { ApiPermission } from '@/modules/apiPermission/model'
import type { ButtonPermissionInfo } from '@/modules/auth/permission'
import type { AdminUser } from '@/types/adminUser'
import type { Menu } from '@/types/menu'
import type { TableCellScope } from '@/types/common'

it('新增必须提供业务字段，更新必须提供 ID，角色编码不可改', () => {
    expectTypeOf<{ username: string; nickname: string }>().not.toExtend<Parameters<typeof createAdminUser>[0]>()
    expectTypeOf<{ id: number; nickname: string }>().toExtend<Parameters<typeof updateAdminUser>[0]>()
    expectTypeOf<{ nickname: string }>().not.toExtend<Parameters<typeof updateAdminUser>[0]>()
    expectTypeOf<Record<string, unknown>>().not.toExtend<Parameters<typeof createRole>[0]>()
    expectTypeOf<{ name: string }>().not.toExtend<Parameters<typeof updateRole>[0]>()
    expectTypeOf<{ id: number; name: string; code: string }>().not.toExtend<Parameters<typeof updateRole>[0]>()
    expectTypeOf<{ pid: number }>().not.toExtend<Parameters<typeof createDepartment>[0]>()
    expectTypeOf<{ name: string }>().not.toExtend<Parameters<typeof updateDepartment>[0]>()
})

it('目录、菜单、按钮分别校验标题、路由名和权限码', () => {
    type Title = { title_i18n: Record<string, string> }
    type Create = Parameters<typeof createMenu>[0]
    expectTypeOf<Title & { type: 1 }>().toExtend<Create>()
    expectTypeOf<Title & { type: 2 }>().not.toExtend<Create>()
    expectTypeOf<Title & { type: 3 }>().not.toExtend<Create>()
    expectTypeOf<{ type: 3; code: string }>().not.toExtend<Create>()
    expectTypeOf<Title & { type: 3; code: string }>().not.toExtend<Parameters<typeof updateMenu>[0]>()
})

it('字典编码只在新增类型时提交，字典项须指定所属类型', () => {
    type Name = { type_name_i18n: Record<string, string> }
    expectTypeOf<Name>().not.toExtend<Parameters<typeof createDictType>[0]>()
    expectTypeOf<Name & { id: number }>().toExtend<Parameters<typeof updateDictType>[0]>()
    expectTypeOf<Name & { id: number; type_code: string }>().not.toExtend<Parameters<typeof updateDictType>[0]>()
    type Item = { value: number; label_i18n: Record<string, string> }
    expectTypeOf<Item>().not.toExtend<Parameters<typeof createDictItem>[0]>()
    expectTypeOf<Item & { type_code: string }>().not.toExtend<Parameters<typeof updateDictItem>[0]>()
})

it('系统参数更新和目录重命名不能缺少 ID，重命名与移动分开', () => {
    type Config = { config_key: string; config_name_i18n: Record<string, string>; value_type: number }
    expectTypeOf<Config>().toExtend<Parameters<typeof createSystemConfig>[0]>()
    expectTypeOf<Config>().not.toExtend<Parameters<typeof updateSystemConfig>[0]>()
    expectTypeOf<{ parent_id: number }>().not.toExtend<Parameters<typeof createSystemFileFolder>[0]>()
    expectTypeOf<{ name: string }>().not.toExtend<Parameters<typeof updateSystemFileFolder>[0]>()
    expectTypeOf<{ id: number; name: string; parent_id: number }>().not.toExtend<Parameters<typeof updateSystemFileFolder>[0]>()
})

it('用户信息和管理表格行禁止拼错字段', () => {
    expectTypeOf<{ username: string; password: string }>().not.toExtend<LoginPayload>()
    expectTypeOf<'captch_id'>().not.toExtend<keyof LoginPayload>()
    expectTypeOf<'is_shwo'>().not.toExtend<keyof ButtonPermissionInfo>()
    expectTypeOf<'nmae'>().not.toExtend<keyof TableCellScope<ApiPermission>['row']>()
    expectTypeOf<'nickanme'>().not.toExtend<keyof UserInfo>()
    expectTypeOf<'usernaem'>().not.toExtend<keyof TableCellScope<AdminUser>['row']>()
    expectTypeOf<'titel'>().not.toExtend<keyof TableCellScope<Menu>['row']>()
})
