import { describe, expect, it } from 'vitest';
import {
  addDaysISO,
  countWorkingDays,
  diffDaysISO,
  endDateFromWorkingDuration,
  getDayCalendarMeta,
  getDayOfWeek,
  isNonWorkingDay,
  isValidISODate,
  toDayIndex,
  fromDayIndex,
} from './dateUtils';
import { getJapaneseHolidayName, isJapaneseHoliday } from './calendar';
import { buildComputedRows, computeRollups, getDescendantIds } from './wbs';
import { cascadeSchedule, findViolatedDependencyIds, wouldCreateCycle } from './scheduler';
import { calculateCriticalPath } from './criticalPath';
import { computeProjectVarianceSummary, computeTaskVariance, formatVarianceDays } from './variance';
import { computeProgressLine } from './progressLine';
import {
  buildColorLegend,
  buildGroupedDisplayRows,
  formatCustomFieldValue,
  matchesCustomFilterRules,
} from './customFields';
import { parseTsvToTaskInputs, tasksToTsv } from './tsvIO';
import { computeProjectWorkloads } from './workload';
import { generateId, safeDeepClone } from './id';
import {
  DEFAULT_PROJECT_SETTINGS,
  type CustomFieldDefinition,
  type Dependency,
  type FilterState,
  type Member,
  type Project,
  type ProjectCalendar,
  type Task,
} from './types';

const defaultFilter: FilterState = {
  search: '',
  assigneeId: 'all',
  status: 'all',
  onlyCritical: false,
  customFilters: [],
};

describe('dateUtils & calendar', () => {
  it('roundtrips dayIndex accurately across leap years', () => {
    const dates = ['2024-02-28', '2024-02-29', '2024-03-01', '2026-12-31', '2027-01-01'];
    for (const d of dates) {
      expect(isValidISODate(d)).toBe(true);
      expect(fromDayIndex(toDayIndex(d))).toBe(d);
    }
    expect(isValidISODate('2025-02-29')).toBe(false);
    expect(diffDaysISO('2024-02-28', '2024-03-01')).toBe(2);
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('detects Japanese holidays including substitute holidays', () => {
    expect(getJapaneseHolidayName('2026-01-01')).toBe('元日');
    expect(getJapaneseHolidayName('2026-05-05')).toBe('こどもの日');
    // 2026-05-03 は日曜なので 2026-05-06 が振替休日になる
    expect(getDayOfWeek('2026-05-03')).toBe(0);
    expect(isJapaneseHoliday('2026-05-06')).toBe(true);
    expect(getJapaneseHolidayName('2026-05-06')).toBe('振替休日');
  });

  it('counts working days excluding weekends and holidays', () => {
    // 2026-05-01(金) 〜 2026-05-07(木): 5/1(稼働), 5/2(土), 5/3(日祝), 5/4(祝), 5/5(祝), 5/6(振替), 5/7(稼働) => 2営業日
    expect(countWorkingDays('2026-05-01', '2026-05-07', DEFAULT_PROJECT_SETTINGS)).toBe(2);
    expect(endDateFromWorkingDuration('2026-05-01', 2, DEFAULT_PROJECT_SETTINGS)).toBe('2026-05-07');
  });
});

describe('WBS rollup & hierarchy', () => {
  const tasks: Task[] = [
    {
      id: 'p1',
      projectId: 'p',
      parentId: null,
      order: 0,
      type: 'summary',
      title: 'Parent',
      startDate: '2026-06-01',
      endDate: '2026-06-01',
      progress: 0,
      assigneeIds: [],
      notes: '',
      collapsed: false,
    },
    {
      id: 'c1',
      projectId: 'p',
      parentId: 'p1',
      order: 0,
      type: 'task',
      title: 'Child 1',
      startDate: '2026-06-01',
      endDate: '2026-06-02', // 2 days, 100%
      progress: 100,
      assigneeIds: ['u1'],
      notes: '',
      collapsed: false,
    },
    {
      id: 'c2',
      projectId: 'p',
      parentId: 'p1',
      order: 1,
      type: 'task',
      title: 'Child 2',
      startDate: '2026-06-03',
      endDate: '2026-06-08', // 6 days, 0%
      progress: 0,
      assigneeIds: ['u2'],
      notes: '',
      collapsed: false,
    },
  ];

  it('rolls up start, end, and weighted progress to parent', () => {
    const rollups = computeRollups(tasks);
    const p1 = rollups.get('p1')!;
    expect(p1.hasChildren).toBe(true);
    expect(p1.startDate).toBe('2026-06-01');
    expect(p1.endDate).toBe('2026-06-08');
    // (2*100 + 6*0) / 8 = 25%
    expect(p1.progress).toBe(25);
    expect(getDescendantIds(tasks, 'p1')).toEqual(new Set(['c1', 'c2']));
  });

  it('keeps parent context rows when filtering', () => {
    const crit = calculateCriticalPath(tasks, [], DEFAULT_PROJECT_SETTINGS);
    const rows = buildComputedRows(
      tasks,
      { ...defaultFilter, assigneeId: 'u2' },
      crit,
      DEFAULT_PROJECT_SETTINGS,
      '2026-06-05'
    );
    expect(rows.map((r) => r.task.id)).toEqual(['p1', 'c2']);
    expect(rows[0].isAncestorOnly).toBe(true);
    expect(rows[1].isAncestorOnly).toBe(false);
    expect(rows[1].wbsNumber).toBe('1.2');
  });
});

describe('scheduler & critical path', () => {
  const baseTasks: Task[] = [
    {
      id: 'A',
      projectId: 'p',
      parentId: null,
      order: 0,
      type: 'task',
      title: 'Task A',
      startDate: '2026-06-01',
      endDate: '2026-06-03', // 3 days
      progress: 0,
      assigneeIds: [],
      notes: '',
      collapsed: false,
    },
    {
      id: 'B',
      projectId: 'p',
      parentId: null,
      order: 1,
      type: 'task',
      title: 'Task B',
      startDate: '2026-06-04',
      endDate: '2026-06-08', // 5 days (with weekend)
      progress: 0,
      assigneeIds: [],
      notes: '',
      collapsed: false,
    },
    {
      id: 'C',
      projectId: 'p',
      parentId: null,
      order: 2,
      type: 'task',
      title: 'Task C (short parallel)',
      startDate: '2026-06-01',
      endDate: '2026-06-02', // 2 days
      progress: 0,
      assigneeIds: [],
      notes: '',
      collapsed: false,
    },
  ];

  const deps: Dependency[] = [
    { id: 'd1', projectId: 'p', fromTaskId: 'A', toTaskId: 'B', type: 'FS', lagDays: 0 },
  ];

  it('detects dependency cycles accurately', () => {
    expect(wouldCreateCycle(deps, 'B', 'A')).toBe(true);
    expect(wouldCreateCycle(deps, 'A', 'A')).toBe(true);
    expect(wouldCreateCycle(deps, 'B', 'C')).toBe(false);
  });

  it('cascades successor tasks when predecessor shifts later', () => {
    const moved = baseTasks.map((t) =>
      t.id === 'A' ? { ...t, startDate: '2026-06-03', endDate: '2026-06-05' } : t
    );
    const settings = { ...DEFAULT_PROJECT_SETTINGS, workdays: [0, 1, 2, 3, 4, 5, 6] };
    const cascaded = cascadeSchedule(moved, deps, ['A'], settings);
    const b = cascaded.find((t) => t.id === 'B')!;
    expect(b.startDate).toBe('2026-06-06');
    expect(b.endDate).toBe('2026-06-10');
  });

  it('identifies violated dependencies when autoSchedule is off', () => {
    const overlap = baseTasks.map((t) =>
      t.id === 'B' ? { ...t, startDate: '2026-06-02', endDate: '2026-06-04' } : t
    );
    const settings = { ...DEFAULT_PROJECT_SETTINGS, workdays: [0, 1, 2, 3, 4, 5, 6] };
    const violated = findViolatedDependencyIds(overlap, deps, settings);
    expect(violated.has('d1')).toBe(true);
  });

  it('computes critical path correctly', () => {
    const settings = { ...DEFAULT_PROJECT_SETTINGS, workdays: [0, 1, 2, 3, 4, 5, 6] };
    const cpm = calculateCriticalPath(baseTasks, deps, settings);
    expect(cpm.criticalTaskIds.has('A')).toBe(true);
    expect(cpm.criticalTaskIds.has('B')).toBe(true);
    expect(cpm.criticalTaskIds.has('C')).toBe(false);
    expect(cpm.criticalDependencyIds.has('d1')).toBe(true);
  });
});

describe('id & clone utilities', () => {
  it('generates prefixed unique IDs even without crypto.randomUUID', () => {
    const id1 = generateId('t');
    const id2 = generateId('t');
    expect(id1).toMatch(/^t-[0-9a-f]{8}$/i);
    expect(id1).not.toBe(id2);

    const origCrypto = globalThis.crypto;
    try {
      Object.defineProperty(globalThis, 'crypto', {
        value: { getRandomValues: origCrypto.getRandomValues.bind(origCrypto) },
        configurable: true,
      });
      const fallbackId = generateId('proj', 8);
      expect(fallbackId).toMatch(/^proj-[0-9a-f]{8}$/i);
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        value: origCrypto,
        configurable: true,
      });
    }
  });

  it('deep clones objects safely', () => {
    const obj = { a: 1, nested: { list: [1, 2, 3] } };
    const cloned = safeDeepClone(obj);
    cloned.nested.list.push(4);
    expect(obj.nested.list).toEqual([1, 2, 3]);
  });
});

describe('fine-grained calendar & member leaves (M6)', () => {
  const calendar: ProjectCalendar = {
    workdays: [1, 2, 3, 4, 5],
    skipJapaneseHolidays: true,
    exceptions: [
      // 2026-06-06 (土) を特別稼働日へ上書き
      { date: '2026-06-06', kind: 'workday', label: '土曜振替出勤' },
      // 2026-06-03 (水) を特別休業日へ上書き
      { date: '2026-06-03', kind: 'holiday', label: '創立記念日' },
    ],
  };

  const members: Member[] = [
    {
      id: 'm1',
      name: 'Alice',
      color: '#4f46e5',
      leaves: [{ id: 'lv1', startDate: '2026-06-04', endDate: '2026-06-05', label: '有給' }],
    },
  ];

  it('respects priority: member leave > project exception > holiday > weekday', () => {
    expect(getDayCalendarMeta('2026-06-06', DEFAULT_PROJECT_SETTINGS, calendar).kind).toBe(
      'special_workday'
    );
    expect(getDayCalendarMeta('2026-06-03', DEFAULT_PROJECT_SETTINGS, calendar).kind).toBe(
      'special_holiday'
    );
    // 特別稼働日(土)は稼働扱い
    expect(isNonWorkingDay('2026-06-06', DEFAULT_PROJECT_SETTINGS, { calendar })).toBe(false);
    // 特別休業日(水)は非稼働扱い
    expect(isNonWorkingDay('2026-06-03', DEFAULT_PROJECT_SETTINGS, { calendar })).toBe(true);
    // メンバー個別休暇(6/4木)は担当者 m1 にとって非稼働扱い
    expect(
      isNonWorkingDay('2026-06-04', DEFAULT_PROJECT_SETTINGS, {
        calendar,
        members,
        assigneeIds: ['m1'],
      })
    ).toBe(true);
    // 2026-06-01(月)〜2026-06-06(土) で m1 の稼働日は 6/1, 6/2, 6/6 の 3日
    expect(
      countWorkingDays('2026-06-01', '2026-06-06', DEFAULT_PROJECT_SETTINGS, {
        calendar,
        members,
        assigneeIds: ['m1'],
      })
    ).toBe(3);
  });

  it('protects pinned tasks from auto-reschedule and flags violated dependency', () => {
    const tasks: Task[] = [
      {
        id: 't1',
        projectId: 'p',
        parentId: null,
        order: 0,
        type: 'task',
        title: 'Pred',
        startDate: '2026-06-01',
        endDate: '2026-06-05',
        progress: 0,
        assigneeIds: [],
        notes: '',
        collapsed: false,
      },
      {
        id: 't2',
        projectId: 'p',
        parentId: null,
        order: 1,
        type: 'task',
        title: 'Pinned Succ',
        startDate: '2026-06-03',
        endDate: '2026-06-04',
        progress: 0,
        assigneeIds: [],
        notes: '',
        collapsed: false,
        pinned: true,
      },
    ];
    const deps: Dependency[] = [
      { id: 'd1', projectId: 'p', fromTaskId: 't1', toTaskId: 't2', type: 'FS', lagDays: 0 },
    ];
    const cascaded = cascadeSchedule(tasks, deps, ['t1'], DEFAULT_PROJECT_SETTINGS);
    expect(cascaded.find((t) => t.id === 't2')!.startDate).toBe('2026-06-03');
    expect(findViolatedDependencyIds(cascaded, deps, DEFAULT_PROJECT_SETTINGS).has('d1')).toBe(
      true
    );
  });
});

describe('plan vs actual variance (M2)', () => {
  it('calculates start/end variance days and summary metrics', () => {
    const t: Task = {
      id: 'v1',
      projectId: 'p',
      parentId: null,
      order: 0,
      type: 'task',
      title: 'Delayed Task',
      startDate: '2026-06-02',
      endDate: '2026-06-08',
      baselineStartDate: '2026-06-01',
      baselineEndDate: '2026-06-05',
      actualStartDate: '2026-06-02',
      progress: 50,
      assigneeIds: [],
      notes: '',
      collapsed: false,
    };
    const rollups = computeRollups([t]);
    const info = computeTaskVariance(t, rollups.get('v1')!, '2026-06-04');
    expect(info.startVarianceDays).toBe(1);
    expect(info.endVarianceDays).toBe(3);
    expect(info.scheduleHealth).toBe('delayed');
    expect(formatVarianceDays(3)).toBe('+3日');
    expect(formatVarianceDays(-2)).toBe('-2日');
    expect(formatVarianceDays(0)).toBe('±0');

    const cpm = calculateCriticalPath([t], [], DEFAULT_PROJECT_SETTINGS);
    const rows = buildComputedRows([t], defaultFilter, cpm, DEFAULT_PROJECT_SETTINGS, '2026-06-04');
    const summary = computeProjectVarianceSummary(rows);
    expect(summary.totalWithBaseline).toBe(1);
    expect(summary.delayedCount).toBe(1);
    expect(summary.maxDelayDays).toBe(3);
    expect(summary.onTimeRate).toBe(0);
  });
});

describe('progress line / inazuma-sen (M4)', () => {
  it('detects behind, ahead, neutral future, and neutral completed tasks accurately', () => {
    const settings = { ...DEFAULT_PROJECT_SETTINGS, workdays: [0, 1, 2, 3, 4, 5, 6] };
    const tasks: Task[] = [
      {
        id: 'done-past',
        projectId: 'p',
        parentId: null,
        order: 0,
        type: 'task',
        title: 'Done Past',
        startDate: '2026-06-01',
        endDate: '2026-06-03',
        progress: 100,
        assigneeIds: [],
        notes: '',
        collapsed: false,
      },
      {
        id: 'behind',
        projectId: 'p',
        parentId: null,
        order: 1,
        type: 'task',
        title: 'Behind Task',
        startDate: '2026-06-01',
        endDate: '2026-06-10',
        progress: 10, // 基準日 6/05 時点で 10% なので遅れ
        assigneeIds: [],
        notes: '',
        collapsed: false,
      },
      {
        id: 'ahead',
        projectId: 'p',
        parentId: null,
        order: 2,
        type: 'task',
        title: 'Ahead Task',
        startDate: '2026-06-05',
        endDate: '2026-06-10',
        progress: 80, // 基準日 6/05 時点で 80% なので前倒し
        assigneeIds: [],
        notes: '',
        collapsed: false,
      },
      {
        id: 'future',
        projectId: 'p',
        parentId: null,
        order: 3,
        type: 'task',
        title: 'Future Task',
        startDate: '2026-06-12',
        endDate: '2026-06-15',
        progress: 0,
        assigneeIds: [],
        notes: '',
        collapsed: false,
      },
    ];
    const cpm = calculateCriticalPath(tasks, [], settings);
    const rows = buildComputedRows(tasks, defaultFilter, cpm, settings, '2026-06-05');
    const result = computeProgressLine(rows, {
      referenceDate: '2026-06-05',
      startDayIdx: toDayIndex('2026-06-01'),
      dayWidth: 36,
      rowHeight: 38,
      bodyHeight: 300,
      settings,
    });

    expect(result.points[0].status).toBe('neutral');
    expect(result.points[0].x).toBe(result.refX);

    expect(result.points[1].status).toBe('behind');
    expect(result.points[1].x).toBeLessThan(result.refX);

    expect(result.points[2].status).toBe('ahead');
    expect(result.points[2].x).toBeGreaterThan(result.refX);

    expect(result.points[3].status).toBe('neutral');
    expect(result.points[3].x).toBe(result.refX);
    expect(result.svgPath).toContain('M ');
  });
});

describe('custom fields, compound filters, grouping & color-by (M5)', () => {
  const customFieldDefs: CustomFieldDefinition[] = [
    {
      id: 'cf_priority',
      name: '優先度',
      type: 'select',
      visibleInTable: true,
      order: 0,
      options: [
        { id: 'high', label: '高', color: '#dc2626' },
        { id: 'low', label: '低', color: '#64748b' },
      ],
    },
    {
      id: 'cf_points',
      name: '工数SP',
      type: 'number',
      unit: 'pt',
      visibleInTable: true,
      order: 1,
    },
    {
      id: 'cf_tags',
      name: 'タグ',
      type: 'multi_select',
      visibleInTable: false,
      order: 2,
      options: [
        { id: 'fe', label: 'FE', color: '#2563eb' },
        { id: 'be', label: 'BE', color: '#059669' },
      ],
    },
    {
      id: 'cf_reviewed',
      name: 'レビュー済',
      type: 'checkbox',
      visibleInTable: false,
      order: 3,
    },
  ];

  const members: Member[] = [
    { id: 'm1', name: '田中', color: '#4f46e5' },
    { id: 'm2', name: '佐藤', color: '#0891b2' },
  ];

  const project: Project = {
    id: 'p1',
    name: 'Test',
    description: '',
    settings: DEFAULT_PROJECT_SETTINGS,
    members,
    customFieldDefs,
    savedViews: [],
    createdAt: 1,
    updatedAt: 1,
  };

  const tasks: Task[] = [
    {
      id: 't1',
      projectId: 'p1',
      parentId: null,
      order: 0,
      type: 'task',
      title: 'API設計',
      startDate: '2026-06-01',
      endDate: '2026-06-03',
      progress: 100,
      assigneeIds: ['m1'],
      notes: '',
      collapsed: false,
      customFields: {
        cf_priority: 'high',
        cf_points: 8,
        cf_tags: ['be'],
        cf_reviewed: true,
      },
    },
    {
      id: 't2',
      projectId: 'p1',
      parentId: null,
      order: 1,
      type: 'task',
      title: '画面実装',
      startDate: '2026-06-04',
      endDate: '2026-06-05',
      progress: 40,
      assigneeIds: ['m2'],
      notes: '',
      collapsed: false,
      customFields: {
        cf_priority: 'low',
        cf_points: 3,
        cf_tags: ['fe', 'be'],
        cf_reviewed: false,
      },
    },
  ];

  it('evaluates compound AND custom filter rules across operators', () => {
    expect(
      matchesCustomFilterRules(
        tasks[0],
        [
          { id: 'r1', fieldId: 'cf_priority', operator: 'equals', value: 'high' },
          { id: 'r2', fieldId: 'cf_points', operator: 'gte', value: 5 },
          { id: 'r3', fieldId: 'cf_reviewed', operator: 'equals', value: true },
        ],
        customFieldDefs
      )
    ).toBe(true);

    expect(
      matchesCustomFilterRules(
        tasks[1],
        [{ id: 'r1', fieldId: 'cf_priority', operator: 'equals', value: 'high' }],
        customFieldDefs
      )
    ).toBe(false);

    expect(
      matchesCustomFilterRules(
        tasks[1],
        [{ id: 'r4', fieldId: 'cf_tags', operator: 'in', value: ['fe'] }],
        customFieldDefs
      )
    ).toBe(true);

    expect(formatCustomFieldValue(8, customFieldDefs[1])).toBe('8pt');
    expect(formatCustomFieldValue(['fe', 'be'], customFieldDefs[2])).toBe('FE, BE');
  });

  it('groups display rows by assignee, status, and custom field and builds color legend', () => {
    const cpm = calculateCriticalPath(tasks, [], DEFAULT_PROJECT_SETTINGS);
    const rows = buildComputedRows(tasks, defaultFilter, cpm, DEFAULT_PROJECT_SETTINGS, '2026-06-04', {
      members,
      customFieldDefs,
      colorBy: { kind: 'customField', fieldId: 'cf_priority' },
    });

    expect(rows[0].resolvedColor).toBe('#dc2626');
    expect(rows[1].resolvedColor).toBe('#64748b');

    const groupedByField = buildGroupedDisplayRows(
      rows,
      { kind: 'customField', fieldId: 'cf_priority' },
      project
    );
    expect(groupedByField[0].rowKind).toBe('group');
    expect(groupedByField.filter((r) => r.rowKind === 'group')).toHaveLength(2);

    const groupedByAssignee = buildGroupedDisplayRows(rows, { kind: 'assignee' }, project);
    expect(groupedByAssignee.filter((r) => r.rowKind === 'group')).toHaveLength(2);

    const legend = buildColorLegend({ kind: 'customField', fieldId: 'cf_priority' }, project);
    expect(legend.map((l) => l.label)).toEqual(['高', '低', '未設定']);
  });
});

describe('spreadsheet TSV copy & paste (M3)', () => {
  const members: Member[] = [
    { id: 'm1', name: '田中 太郎', color: '#4f46e5' },
    { id: 'm2', name: '佐藤 花子', color: '#0891b2' },
  ];

  it('serializes tasks to TSV and parses multi-row TSV with header auto-skip', () => {
    const tasks: Task[] = [
      {
        id: 't1',
        projectId: 'p1',
        parentId: null,
        order: 0,
        type: 'task',
        title: '要件定義',
        startDate: '2026-07-01',
        endDate: '2026-07-03',
        progress: 60,
        assigneeIds: ['m1'],
        notes: '初回レビュー',
        collapsed: false,
      },
    ];
    const cpm = calculateCriticalPath(tasks, [], DEFAULT_PROJECT_SETTINGS);
    const rows = buildComputedRows(tasks, defaultFilter, cpm, DEFAULT_PROJECT_SETTINGS, '2026-07-02');
    const tsv = tasksToTsv(rows, members);
    expect(tsv).toBe('要件定義\t2026-07-01\t2026-07-03\t60%\t田中 太郎\t初回レビュー');

    const withHeader = [
      'タスク名\t開始日\t終了日\t進捗\t担当\tメモ',
      tsv,
      '単一行タスクのみ',
      '結合テスト\t2026/7/6\t2026/7/8\t25%\t佐藤 花子',
    ].join('\n');

    const parsed = parseTsvToTaskInputs(withHeader, 'anchor-1', members);
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toMatchObject({
      afterTaskId: 'anchor-1',
      title: '要件定義',
      startDate: '2026-07-01',
      endDate: '2026-07-03',
      progress: 60,
      assigneeIds: ['m1'],
      notes: '初回レビュー',
    });
    expect(parsed[1].title).toBe('単一行タスクのみ');
    expect(parsed[2]).toMatchObject({
      title: '結合テスト',
      startDate: '2026-07-06',
      endDate: '2026-07-08',
      progress: 25,
      assigneeIds: ['m2'],
    });
  });
});

describe('advanced scheduling engine: strict CPM, TF/FF & constraints (S4)', () => {
  it('separates Total Float (TF) and Free Float (FF) accurately on branching network', () => {
    // すべて稼働日にして数値検証を明確化
    // Path1 (Critical): A(3d) -> B(5d) => Total 8d
    // Path2 (Non-critical): C(2d) -> D(2d) => Total 4d (TF=4d for both C & D, FF=0d for C, FF=4d for D)
    const settings = { ...DEFAULT_PROJECT_SETTINGS, workdays: [0, 1, 2, 3, 4, 5, 6] };
    const tasks: Task[] = [
      {
        id: 'A',
        projectId: 'p',
        parentId: null,
        order: 0,
        type: 'task',
        title: 'A',
        startDate: '2026-08-01',
        endDate: '2026-08-03', // 3d
        progress: 0,
        assigneeIds: [],
        notes: '',
        collapsed: false,
      },
      {
        id: 'B',
        projectId: 'p',
        parentId: null,
        order: 1,
        type: 'task',
        title: 'B',
        startDate: '2026-08-04',
        endDate: '2026-08-08', // 5d
        progress: 0,
        assigneeIds: [],
        notes: '',
        collapsed: false,
      },
      {
        id: 'C',
        projectId: 'p',
        parentId: null,
        order: 2,
        type: 'task',
        title: 'C',
        startDate: '2026-08-01',
        endDate: '2026-08-02', // 2d
        progress: 0,
        assigneeIds: [],
        notes: '',
        collapsed: false,
      },
      {
        id: 'D',
        projectId: 'p',
        parentId: null,
        order: 3,
        type: 'task',
        title: 'D',
        startDate: '2026-08-03',
        endDate: '2026-08-04', // 2d
        progress: 0,
        assigneeIds: [],
        notes: '',
        collapsed: false,
      },
    ];
    const deps: Dependency[] = [
      { id: 'd1', projectId: 'p', fromTaskId: 'A', toTaskId: 'B', type: 'FS', lagDays: 0 },
      { id: 'd2', projectId: 'p', fromTaskId: 'C', toTaskId: 'D', type: 'FS', lagDays: 0 },
    ];
    const cpm = calculateCriticalPath(tasks, deps, settings);
    expect(cpm.projectDurationDays).toBe(8);
    expect(cpm.taskInfo.get('A')!.totalFloatDays).toBe(0);
    expect(cpm.taskInfo.get('B')!.totalFloatDays).toBe(0);
    expect(cpm.taskInfo.get('C')!.totalFloatDays).toBe(4);
    expect(cpm.taskInfo.get('C')!.freeFloatDays).toBe(0);
    expect(cpm.taskInfo.get('D')!.totalFloatDays).toBe(4);
    expect(cpm.taskInfo.get('D')!.freeFloatDays).toBe(4);
  });

  it('detects FNLT / MSO constraint violations and computes workday-based CPM', () => {
    const tasks: Task[] = [
      {
        id: 't1',
        projectId: 'p',
        parentId: null,
        order: 0,
        type: 'task',
        title: 'Pred',
        startDate: '2026-06-01', // 月
        endDate: '2026-06-05', // 金 (5営業日)
        progress: 0,
        assigneeIds: [],
        notes: '',
        collapsed: false,
      },
      {
        id: 't2',
        projectId: 'p',
        parentId: null,
        order: 1,
        type: 'task',
        title: 'Constrained FNLT',
        startDate: '2026-06-08', // 月
        endDate: '2026-06-10', // 水 (3営業日)
        progress: 0,
        assigneeIds: [],
        notes: '',
        collapsed: false,
        constraintType: 'FNLT',
        constraintDate: '2026-06-09', // 火までに完了必須 -> 超過違反
      },
    ];
    const deps: Dependency[] = [
      { id: 'd1', projectId: 'p', fromTaskId: 't1', toTaskId: 't2', type: 'FS', lagDays: 0 },
    ];
    const cpm = calculateCriticalPath(tasks, deps, DEFAULT_PROJECT_SETTINGS);
    expect(cpm.projectDurationDays).toBe(8); // 5営業日 + 3営業日
    expect(cpm.taskInfo.get('t2')!.constraintViolated).toBe(true);
    expect(cpm.taskInfo.get('t2')!.totalFloatDays).toBeLessThan(0);
  });
});

describe('resource & workload management (S1)', () => {
  it('computes daily capacity, plannedHours, allocationPercent, overload, and leave conflicts', () => {
    const members: Member[] = [
      {
        id: 'm1',
        name: '田中',
        color: '#4f46e5',
        dailyCapacityHours: 8,
        leaves: [{ id: 'lv1', startDate: '2026-06-03', endDate: '2026-06-03', label: '有給' }],
      },
    ];
    const tasks: Task[] = [
      {
        id: 'w1',
        projectId: 'p',
        parentId: null,
        order: 0,
        type: 'task',
        title: 'API設計',
        startDate: '2026-06-01', // 月
        endDate: '2026-06-02', // 火 (2営業日)
        progress: 0,
        assigneeIds: ['m1'],
        notes: '',
        collapsed: false,
        allocations: [{ memberId: 'm1', plannedHours: 12 }], // 6h/日
      },
      {
        id: 'w2',
        projectId: 'p',
        parentId: null,
        order: 1,
        type: 'task',
        title: 'レビュー対応',
        startDate: '2026-06-02', // 火 (w1 と重複 -> 6h + 4h = 10h > 8h 過負荷!)
        endDate: '2026-06-02',
        progress: 0,
        assigneeIds: ['m1'],
        notes: '',
        collapsed: false,
        allocations: [{ memberId: 'm1', allocationPercent: 50 }], // 4h/日
      },
      {
        id: 'w3',
        projectId: 'p',
        parentId: null,
        order: 2,
        type: 'task',
        title: '休暇日固定作業',
        startDate: '2026-06-03', // 水 (m1 の有給日にピン留め配置 -> leave_conflict!)
        endDate: '2026-06-03',
        progress: 0,
        assigneeIds: ['m1'],
        notes: '',
        collapsed: false,
        pinned: true,
        estimatedHours: 4,
      },
    ];

    const summary = computeProjectWorkloads(
      tasks,
      members,
      DEFAULT_PROJECT_SETTINGS,
      undefined,
      toDayIndex('2026-06-01'),
      toDayIndex('2026-06-03')
    );

    expect(summary.rows).toHaveLength(1);
    const row = summary.rows[0];
    // 6/1: 6h / 8h (75% -> ok)
    expect(row.days[0].allocatedHours).toBe(6);
    expect(row.days[0].status).toBe('ok');
    // 6/2: 6h + 4h = 10h / 8h (125% -> overloaded)
    expect(row.days[1].allocatedHours).toBe(10);
    expect(row.days[1].status).toBe('overloaded');
    // 6/3: 有給日に 4h 割当 -> leave_conflict
    expect(row.days[2].capacityHours).toBe(0);
    expect(row.days[2].allocatedHours).toBe(4);
    expect(row.days[2].status).toBe('leave_conflict');
    expect(row.overloadedDays).toBe(2);
    expect(row.leaveConflictDays).toBe(1);
    expect(summary.overloadedMemberCount).toBe(1);
  });
});
