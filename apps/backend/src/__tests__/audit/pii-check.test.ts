import { describe, it, expect } from 'vitest';
import { auditLogs } from '../../db/schema';

describe('audit_logs schema — PII assertion', () => {
  it('audit_logs table has no PII columns (email, name, bio, linkedin_url, avatar_url)', () => {
    const columns = Object.keys(auditLogs);
    const piiColumns = ['email', 'name', 'bio', 'linkedin_url', 'avatar_url'];
    for (const col of piiColumns) {
      expect(columns, `Unexpected PII column: ${col}`).not.toContain(col);
    }
  });

  it('metadata column exists for storing non-PII event context', () => {
    expect(Object.keys(auditLogs)).toContain('metadata');
  });

  it('all 5 auth action enum values are present in schema', () => {
    const config = (auditLogs.action as unknown as { enumValues: string[] }).enumValues;
    expect(config).toContain('SIGN_IN');
    expect(config).toContain('SIGN_OUT');
    expect(config).toContain('SIGN_UP');
    expect(config).toContain('TOKEN_REFRESH');
    expect(config).toContain('AUTH_FAILURE');
  });
});
