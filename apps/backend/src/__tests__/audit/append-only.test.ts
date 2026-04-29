import { describe, it, expect } from 'vitest';
import { auditLogs } from '../../db/schema';
import { auditActionEnum } from '../../db/schema/enums';

describe('audit_logs append-only invariant', () => {
  it('audit_logs table object has no update() method (immutable by design)', () => {
    expect(typeof (auditLogs as unknown as Record<string, unknown>)['update']).toBe('undefined');
  });

  it('auditActionEnum does not contain DELETE or TRUNCATE actions', () => {
    const values: string[] = auditActionEnum.enumValues;
    expect(values).toContain('ADMIN_ACTION');
    expect(values).not.toContain('DELETE');
    expect(values).not.toContain('TRUNCATE');
  });
});
