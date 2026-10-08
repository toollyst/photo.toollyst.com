// Changes an agent drafted for the person to accept or discard: the state
// (one proposal per photo), the bar and the preview over the stage. Whoever
// proposes (an outside agent over MCP, later the AI panel) goes through here.

export { useProposalCompare } from './model/compare';
export {
  type Proposal,
  proposedDocument,
  startProposalSync,
  useProposalStore,
} from './model/store';
export { ProposalBar } from './ui/proposal-bar';
export { ProposalPreview } from './ui/proposal-preview';
