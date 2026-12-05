import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIcs, parseVcf } from '../src/formats/calendar.js';

const ics = parseIcs(readFileSync(new URL('./fixtures/calendar/sample.ics', import.meta.url), 'utf8'));
const vcf = parseVcf(readFileSync(new URL('./fixtures/calendar/sample.vcf', import.meta.url), 'utf8'));

test('iCalendar：事件/全天/待办与元数据', () => {
    assert.equal(ics.total, 4);
    assert.equal(ics.meta.calendarName, '测试日历');
    const ev = ics.items.find(x => x.summary === '产品评审');
    assert.equal(ev.kind, 'event');
    assert.equal(ev.whenText, '09:00–10:30');
    assert.equal(ev.location, '会议室 A');
    assert.equal(ev.organizer.name, '张三');
    assert.equal(ev.organizer.email, 'zhang@example.com');
    assert.equal(ev.attendees.length, 1);
    assert.equal(ev.attendees[0].name, '李四');
    assert.equal(ev.attendees[0].status, 'ACCEPTED');
    assert.equal(ev.rrule, 'FREQ=WEEKLY;COUNT=4');
    assert.equal(ev.alarms, 1);
    assert.match(ev.description, /第一行\n第二行, 带逗号; 分号/);
    assert.equal(ics.items.find(x => x.summary === '全天工作坊').whenText, '全天');
    assert.equal(ics.items.find(x => x.summary === '提交报告').kind, 'todo');
    assert.equal(ics.items.find(x => x.summary === '电话会').whenText, '10:00–11:00');
});

test('vCard：FN/ORG/TEL/EMAIL/ADR/PHOTO/QP', () => {
    assert.equal(vcf.total, 3);
    const zhang = vcf.contacts.find(c => c.displayName === '张三');
    assert.equal(zhang.org, '氢离子科技 · 研发部');
    assert.equal(zhang.title, '工程师');
    assert.equal(zhang.phones[0].value, '+86 138 0000 0000');
    assert.equal(zhang.emails[0].value, 'zhang@example.com');
    assert.match(zhang.addresses[0].value, /中关村大街/);
    assert.match(zhang.photo, /^data:image\/png;base64,/);
    assert.match(zhang.note, /第一行\n第二行/);
    const li = vcf.contacts.find(c => c.displayName === '李四');
    assert.equal(li.note, 'hello\nworld');
    assert.equal(vcf.contacts.find(c => c.displayName === 'John Doe').phones[0].value, '123456');
});

test('非法输入明确报错', () => {
    assert.throws(() => parseIcs('BEGIN:VCALENDAR\nEND:VCALENDAR'), /没有 VEVENT/);
    assert.throws(() => parseVcf('BEGIN:VCARD'), /没有联系人/);
    assert.throws(() => parseIcs('hello'), /不是 iCalendar/);
    assert.throws(() => parseVcf('hello'), /不是 vCard/);
});
