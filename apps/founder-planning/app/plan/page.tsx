import { headers } from 'next/headers';
import { env } from 'cloudflare:workers';
import { requireChatGPTUser } from '../chatgpt-auth';
import { getPlanningActor } from '../../lib/planning-model.mjs';
import Planner from './planner';
export const dynamic = 'force-dynamic';
export default async function PlanPage() {
  await requireChatGPTUser('/plan');
  try { getPlanningActor(await headers(), env.NABU_PLANNING_MEMBERS); }
  catch {
    return <main className="loading-page"><div className="loading-card"><p className="eyebrow">Nabu · Private workspace</p><h1>This plan is for Hasan and Patrick.</h1><p>Sign in with the account that has been given access.</p><a className="button" href="/signout-with-chatgpt?return_to=%2Fplan" target="_top">Change account</a></div></main>;
  }
  return <Planner />;
}
