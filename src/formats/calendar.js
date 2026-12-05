// formats/calendar.js — ICS/VCF 解析统一入口（纯逻辑，无 DOM）
// 从 HHub calendar_data.js / calendar_ics.js / calendar_vcf.js 迁入；Apache-2.0。
export { parseIcs } from './calendar_ics.js';
export { parseVcf } from './calendar_vcf.js';
