import { jest, describe, it, expect } from '@jest/globals';
import { runSimulation } from '../index.js';

// TC-6: runSimulation logs the expected header line
// Mock triageIncomingPayload so no real LLM or file I/O is performed
jest.mock('../router.js', () => ({
  triageIncomingPayload: jest.fn().mockResolvedValue({
    targetRoute: 'BILLING' as const,
    priority: 'STANDARD' as const,
    isSarcasticOrAngry: false,
  }),
}));

describe('runSimulation', () => {
  it('TC-6: prints the STARTING GUARDRAIL ROUTER PERFORMANCE HARNESS header', async () => {
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await runSimulation();
      const calls = consoleSpy.mock.calls.map((args) => String(args[0]));
      const hasHeader = calls.some((line) =>
        line.includes('STARTING GUARDRAIL ROUTER PERFORMANCE HARNESS'),
      );
      expect(hasHeader).toBe(true);
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
