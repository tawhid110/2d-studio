export {
  AiApiError,
  fetchAiQuota,
  requestFixDsl,
  requestGenerateDsl,
  type AiDslResponse,
  type AiQuotaInfo,
} from './api';
export { AiCopilotView, type AiCopilotViewProps } from './components/AiCopilotView';
export {
  generateAndHealDsl,
  repairDslWithAi,
  type CopilotGenerateOutcome,
} from './logic';
