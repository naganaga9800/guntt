import { describe, expect, it } from 'vitest';
import { createSampleProject } from '../domain/sampleData';
import { parseProjectFromJson, serializeProjectToJson } from './jsonIO';
import { parseProjectFromCsv, serializeProjectToCsv } from './csvIO';

describe('JSON & CSV persistence roundtrip', () => {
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
});
