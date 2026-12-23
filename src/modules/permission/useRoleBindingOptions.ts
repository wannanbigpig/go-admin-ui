import { computed, ref, shallowRef } from 'vue'
import { getRoleOptions, type RoleOption } from '@/api/permission'
import { normalizeArrayData } from '@/modules/shared/response'
import { Logger } from '@/utils/logger'
import { parseBindingId } from './bindingIds'

export function useRoleBindingOptions(selectedIds: () => number[]) {
    const matches = shallowRef<RoleOption[]>([])
    const retained = shallowRef<Map<number, RoleOption>>(new Map())
    const searchingRoleOptions = ref(false)
    let searchVersion = 0

    const roleOptions = computed(() => {
        const options = new Map(matches.value.map((role) => [role.id, role]))
        for (const id of selectedIds()) {
            if (!options.has(id)) options.set(id, retained.value.get(id) ?? { id, name: `#${id}`, code: '' })
        }
        return [...options.values()]
    })

    function rememberRoleOptions(options: RoleOption[]) {
        retained.value = new Map([...retained.value, ...options.map((role) => [role.id, role] as const)])
    }

    function resetRoleOptions(options: RoleOption[] = []) {
        searchVersion++
        matches.value = options
        retained.value = new Map()
        searchingRoleOptions.value = false
    }

    async function searchRoleOptions(input = '') {
        const requestVersion = ++searchVersion
        searchingRoleOptions.value = true
        try {
            const keyword = input.trim()
            const results = await getRoleOptions(keyword ? { keyword } : undefined)
            if (requestVersion !== searchVersion) return

            const selected = new Set(selectedIds())
            retained.value = new Map(roleOptions.value.filter((role) => selected.has(role.id)).map((role) => [role.id, role]))
            matches.value = normalizeArrayData<RoleOption>(results).flatMap((role) => {
                const id = parseBindingId(role?.id)
                return id !== null ? [{ ...role, id }] : []
            })
        } catch (error) {
            if (requestVersion === searchVersion) Logger.error('搜索可绑定角色失败', error)
        } finally {
            if (requestVersion === searchVersion) searchingRoleOptions.value = false
        }
    }

    return { roleOptions, searchingRoleOptions, rememberRoleOptions, resetRoleOptions, searchRoleOptions }
}
