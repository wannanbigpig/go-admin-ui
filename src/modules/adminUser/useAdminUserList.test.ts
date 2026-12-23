import { expect, it, vi } from 'vitest'
import { fetchAdminUserFullEmail, fetchAdminUserFullPhone } from './service'
import { useAdminUserList } from './useAdminUserList'

vi.mock('./service', () => ({ fetchAdminUserFullPhone: vi.fn(), fetchAdminUserFullEmail: vi.fn() }))
vi.mock('@/modules/department/service', () => ({ fetchDepartmentList: vi.fn() }))

it.each(['email', 'phone_number'] as const)('ignores late %s values for a replacement row of the same ID', async (field) => {
    const pending = Promise.withResolvers<Record<string, unknown>>()
    const fetch = vi.mocked(field === 'email' ? fetchAdminUserFullEmail : fetchAdminUserFullPhone)
    fetch.mockImplementationOnce(async () => ({ email: '', phone_number: '', ...(await pending.promise) }))
    fetch.mockResolvedValue({ email: 'fresh', phone_number: 'fresh' })
    const { toggleFullInfo, isFieldRevealed, isFullInfoLoading } = useAdminUserList()
    const old = { id: 7, username: 'tester', nickname: 'tester', status: 1, [field]: '***' }
    const current = { ...old }
    const request = toggleFullInfo(old, field)
    expect(isFullInfoLoading(old, field)).toBe(true)
    await toggleFullInfo(old, field)
    expect(isFullInfoLoading(current, field)).toBe(false)
    pending.resolve({ [field]: 'stale' })
    await request
    await toggleFullInfo(current, field)
    expect(current[field]).toBe('fresh')
    expect(isFieldRevealed(current, field)).toBe(true)
    await toggleFullInfo(current, field)
    expect(current[field]).toBe('***')
    expect(isFieldRevealed(current, field)).toBe(false)
    await toggleFullInfo(current, field)
    expect(current[field]).toBe('fresh')
    expect(fetch).toHaveBeenCalledTimes(2)
})
