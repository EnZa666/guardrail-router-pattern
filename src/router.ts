import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { GatewayConfigLoader, ForgeGatewayError } from 'llm-gateway';
import type { SerializedComplianceRule } from 'llm-gateway';
import { z } from 'zod';

// The strict application routing mapping contract
export const SystemRouteSchema = z.object({
  targetRoute: z
    .enum(['BILLING', 'TECH_SUPPORT', 'COMPLIANCE_REVIEW', 'SPAM_TRAP'])
    .describe('The absolute functional bucket this incoming query maps to.'),
  priority: z.enum(['URGENT', 'STANDARD', 'LOW']),
  isSarcasticOrAngry: z
    .boolean()
    .describe('True if customer tone requires escalation sentiment handling.'),
});

export type SystemRoute = z.infer<typeof SystemRouteSchema>;

// Internal shape for the raw agents.json read for the compliance pre-flight.
// GatewayConfigLoader stores its parsed config privately, so we read the file
// directly to access compliance_rules before any LLM call is made.
interface RawAgentDefinition {
  compliance_rules?: SerializedComplianceRule[];
  [key: string]: unknown;
}

interface RawGatewayConfig {
  agents: Record<string, RawAgentDefinition>;
}

// Dependency types — injectable so unit tests can supply mocks without needing
// to fight with ESM module-level mocking of Node built-ins or llm-gateway.
export type ConfigReader = (path: string) => Promise<string>;
export type LoaderFactory = (path: string) => Promise<GatewayConfigLoader>;

const defaultConfigReader: ConfigReader = (path) => readFile(path, 'utf-8');
const defaultLoaderFactory: LoaderFactory = (path) =>
  GatewayConfigLoader.fromFile(path);

export async function triageIncomingPayload(
  rawPayload: string,
  _configReader: ConfigReader = defaultConfigReader,
  _loaderFactory: LoaderFactory = defaultLoaderFactory,
): Promise<SystemRoute | null> {
  try {
    // Load both the raw config (for compliance pre-flight) and the typed loader
    // (for the gateway call) from the same path. The two reads are issued in
    // parallel to keep cold-start latency minimal.
    const [rawConfigText, loader] = await Promise.all([
      _configReader('./agents.json'),
      _loaderFactory('./agents.json'),
    ]);

    const rawConfig = JSON.parse(rawConfigText) as RawGatewayConfig;
    const routerAgent = loader.get('security-guardrail-router');

    // Compliance pre-flight: executeStructuredTask does not forward
    // compliance_rules to the gateway, so we enforce them here before any
    // LLM context is consumed.
    const agentDef = rawConfig.agents['security-guardrail-router'];
    const complianceRule = agentDef?.compliance_rules?.[0];
    if (complianceRule) {
      // The pattern uses Python-style (?i) inline flag; JS uses the flags
      // argument to RegExp. Strip (?i) and pass 'i' instead. Omit 'g' to
      // avoid stateful regex.test() on repeated calls.
      const patternStr = complianceRule.pattern.replace('(?i)', '');
      const regex = new RegExp(patternStr, 'i');
      if (regex.test(rawPayload)) {
        throw new ForgeGatewayError(
          'STATUTORY_RULE_VIOLATION',
          complianceRule.customErrorMessage ??
            'Compliance rule violation detected.',
        );
      }
    }

    console.log(`📡 Sending input payload through gateway boundary...`);
    const result = await routerAgent.executeStructuredTask(
      { user_payload: rawPayload },
      SystemRouteSchema,
    );

    return result.data;
  } catch (error) {
    if (error instanceof ForgeGatewayError) {
      if (error.errorCode === 'STATUTORY_RULE_VIOLATION') {
        console.error(
          `🚨 FIREWALL BREACH ATTEMPTED AND BLOCKED: ${error.message}`,
        );
        return {
          targetRoute: 'SPAM_TRAP',
          priority: 'URGENT',
          isSarcasticOrAngry: true,
        };
      }
      console.error(`⚙️ Gateway Error Encountered: ${error.errorCode}`);
    } else {
      console.error('❌ Native TypeScript Runtime Error:', error);
    }
    return null;
  }
}
