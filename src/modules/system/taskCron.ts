type NumberInput = number | null | undefined

interface CronConfig {
    mode: 'every_seconds' | 'every_minutes' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'advanced'
    secondInterval: NumberInput
    minuteInterval: NumberInput
    minute: NumberInput
    time: string | null
    weekday: number
    dayOfMonth: NumberInput
    advancedSpec: string
}

const inRange = (value: NumberInput, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

const parseNumber = (field: string, min: number, max: number) => {
    const value = Number(field)
    return /^\d+$/.test(field) && inRange(value, min, max) ? value : null
}

const parseStep = (field: string) => {
    if (field === '*') return 1
    const match = /^(?:0|\*)\/(\d+)$/.exec(field)
    return match && parseNumber(match[1], 1, 59)
}

// 仅将简易表单可以完整表示的调度交给数值控件，避免控件自动截断原值。
export function parseCronSpecToConfig(spec: string): CronConfig {
    const fallback: CronConfig = {
        mode: 'advanced',
        secondInterval: 5,
        minuteInterval: 5,
        minute: 0,
        time: '04:00',
        weekday: 1,
        dayOfMonth: 1,
        advancedSpec: spec,
    }
    const fields = spec.trim().split(/\s+/)
    const [second, minute, hour, day, month, weekday] = fields
    if (fields.length !== 6 || month !== '*') return fallback
    const fixedMinute = parseNumber(minute, 0, 59)
    if (hour === '*' && day === '*' && weekday === '*') {
        const secondStep = parseStep(second)
        if (secondStep && minute === '*') return { ...fallback, mode: 'every_seconds', secondInterval: secondStep }
        if (second !== '0') return fallback
        const minuteStep = parseStep(minute)
        if (minuteStep) return { ...fallback, mode: 'every_minutes', minuteInterval: minuteStep }
        if (fixedMinute !== null) return { ...fallback, mode: 'hourly', minute: fixedMinute }
        return fallback
    }
    const fixedHour = parseNumber(hour, 0, 23)
    if (second !== '0' || fixedMinute === null || fixedHour === null) return fallback
    const time = `${String(fixedHour).padStart(2, '0')}:${String(fixedMinute).padStart(2, '0')}`
    if (day === '*' && weekday === '*') return { ...fallback, mode: 'daily', time }
    const fixedWeekday = parseNumber(weekday, 0, 6)
    if (day === '*' && fixedWeekday !== null) return { ...fallback, mode: 'weekly', time, weekday: fixedWeekday }
    const dayOfMonth = parseNumber(day, 1, 31)
    if (weekday === '*' && dayOfMonth !== null) return { ...fallback, mode: 'monthly', time, dayOfMonth }
    return fallback
}

function serializeCron(config: CronConfig) {
    const { mode, secondInterval, minuteInterval, minute, weekday, dayOfMonth, time } = config
    if (mode === 'advanced') return config.advancedSpec.trim()
    if (mode === 'every_seconds') return inRange(secondInterval, 1, 59) ? `0/${secondInterval} * * * * *` : ''
    if (mode === 'every_minutes') {
        if (!inRange(minuteInterval, 1, 59)) return ''
        return minuteInterval === 1 ? '0 * * * * *' : `0 0/${minuteInterval} * * * *`
    }
    if (mode === 'hourly') return inRange(minute, 0, 59) ? `0 ${minute} * * * *` : ''
    if (!time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return ''
    const [hours, minutes] = time.split(':').map(Number)
    if (mode === 'weekly' && !inRange(weekday, 0, 6)) return ''
    if (mode === 'monthly' && !inRange(dayOfMonth, 1, 31)) return ''
    return `0 ${minutes} ${hours} ${mode === 'monthly' ? dayOfMonth : '*'} * ${mode === 'weekly' ? weekday : '*'}`
}

export function buildCronSpec(config: CronConfig, original?: string) {
    const generated = serializeCron(config)
    // 仅修改其他任务开关时，保留原表达式的 */N、前导零等写法。
    if (generated && original && generated === serializeCron(parseCronSpecToConfig(original))) return original
    return generated
}
