// 授权表单接受接口整数和旧选择器的十进制字符串，不隐式转换布尔值、空串或非整数。
export function parseBindingId(value: unknown): number | null {
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) value = Number(value)
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null
}
