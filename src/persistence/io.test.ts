import { describe, expect, it } from 'vitest';
import { createSampleProject } from '../domain/sampleData';
import { parseProjectFromJson, serializeProjectToJson } from './jsonIO';
import { parseProjectFromCsv, serializeProjectToCsv } from './csvIO';
import {
  buildProjectFromExcelSheet,
  exportProjectToExcelBuffer,
  guessExcelColumnMapping,
  inspectExcelWorkbook,
} from './excelIO';

describe('JSON, CSV & Excel (.xlsx) persistence roundtrip', () => {
  it('roundtrips project snapshot via JSON', () => {
    const sample = createSampleProject();
    const json = serializeProjectToJson(sample);
    const restored = parseProjectFromJson(json);

    expect(restored.tasks.length).toBe(sample.tasks.length);
    expect(restored.dependencies.length).toBe(sample.dependencies.length);
    expect(restored.project.members.length).toBe(sample.project.members.length);
  });

  it('roundtrips hierarchy and predecessors via CSV', () => {
    const sample = createSampleProject();
    const csv = serializeProjectToCsv(sample);
    expect(csv.startsWith('\uFEFF')).toBe(true);

    const restored = parseProjectFromCsv(csv, 'Restored CSV');
    expect(restored.tasks.length).toBe(sample.tasks.length);
    // 親階層が復元されている
    const childTasks = restored.tasks.filter((t) => t.parentId !== null);
    expect(childTasks.length).toBeGreaterThan(0);
    // 依存関係が復元されている
    expect(restored.dependencies.length).toBe(sample.dependencies.length);
  });

  it('roundtrips styled Gantt workbook via Excel (.xlsx) with column mapping & custom fields (S2)', async () => {
    const sample = createSampleProject();
    const buf = await exportProjectToExcelBuffer(sample, {
      includeBaselineRows: true,
      includeGanttGrid: true,
    });
    expect(buf.byteLength).toBeGreaterThan(1000);

    const inspection = await inspectExcelWorkbook(buf);
    expect(inspection.sheets.map((s) => s.name)).toContain('工程表');

    const sheet = inspection.sheets[0];
    // 2行目 (index 1) が列ヘッダー
    const headers = sheet.previewRows[1];
    const mapping = guessExcelColumnMapping(headers);
    expect(mapping.wbs).toBe(0);
    expect(mapping.title).toBe(1);
    expect(mapping.startDate).not.toBeNull();
    expect(mapping.endDate).not.toBeNull();

    const cfIndices = headers
      .map((h, idx) => ({ h, idx }))
      .filter(({ h }) => h.startsWith('CF:'))
      .map(({ idx }) => idx);

    const result = await buildProjectFromExcelSheet(buf, {
      sheetName: sheet.name,
      headerRowIndex: 1,
      projectName: 'Restored Excel',
      mapping,
      customFieldColIndices: cfIndices,
    });

    expect(result.snapshot.tasks.length).toBe(sample.tasks.length);
    expect(result.snapshot.dependencies.length).toBe(sample.dependencies.length);
    expect(result.snapshot.project.customFieldDefs?.length).toBe(cfIndices.length);
    expect(result.snapshot.tasks.some((t) => t.parentId !== null)).toBe(true);
  });
});
