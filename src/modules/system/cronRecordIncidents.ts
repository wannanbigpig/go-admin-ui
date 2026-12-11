import type { CronRecordIncident } from '@/types/system'

export function formatCronIncidentReason(incident: CronRecordIncident, translate: (key: string) => string) {
    if (!incident.reason) return '—'
    const reason = translate(`system.task.incidents.reasons.${incident.reason}`)
    return incident.mysql_code ? `${reason} (MySQL ${incident.mysql_code})` : reason
}
