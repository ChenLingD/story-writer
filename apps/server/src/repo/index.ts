import type { Db } from '../db/index.ts';
import { AgendaRepo } from './agenda.ts';
import { PromptRepo } from '../harness/prompts.ts';
import { BibleRepo } from './bible.ts';
import { ConversationRepo } from './conversations.ts';
import { ProjectRepo } from './projects.ts';
import { ProposalRepo } from './proposals.ts';
import { ProviderRepo } from './providers.ts';
import { SummaryRepo } from './summaries.ts';

export interface Repos {
  projects: ProjectRepo;
  conversations: ConversationRepo;
  providers: ProviderRepo;
  prompts: PromptRepo;
  bible: BibleRepo;
  summaries: SummaryRepo;
  proposals: ProposalRepo;
  agenda: AgendaRepo;
}

export function createRepos(db: Db): Repos {
  const bible = new BibleRepo(db.sqlite);
  return {
    projects: new ProjectRepo(db.sqlite),
    conversations: new ConversationRepo(db.sqlite),
    providers: new ProviderRepo(db.sqlite),
    prompts: new PromptRepo(db.sqlite),
    bible,
    summaries: new SummaryRepo(db.sqlite),
    proposals: new ProposalRepo(db.sqlite, bible),
    agenda: new AgendaRepo(db.sqlite),
  };
}
